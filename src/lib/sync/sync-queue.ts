// src/lib/sync/sync-queue.ts
//
// The ONE sync queue. Only operations explicitly whitelisted as safe offline
// (update-profile and unapproved utility reading capture) ever enter this queue.
// Financial mutations never go through it.
//
// - Idempotency via operationId (dedupe on enqueue)
// - Durable original user/estate/operation/timestamp context
// - Exponential backoff via nextAttemptAt
// - Visible pending/syncing/succeeded/failed/conflict states
// - Conflict = backend rejected this payload (needs operator review, not blind retry)
// - Cross-tab execution guarded with Web Locks when available
// - Identity-scoped: items are never sent under a different signed-in identity

import { getDb, type SyncQueueItem, type SyncOperation } from '../storage/db';
import { ApiError } from '../api/client';
import { readLocalSessionMarker } from '../session/local-session-marker';

const MAX_ATTEMPTS = 5;
const LOCK_NAME = 'tycoon-sync-queue-v1';
const STALE_SYNC_MS = 2 * 60 * 1000;

export const QUEUE_CHANGED_EVENT = 'pm:sync-queue-changed';

/** Thrown by an executor when the payload can never succeed without operator action. */
export class SyncConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncConflictError';
  }
}

type QueueExecutor = (payload: unknown, item: SyncQueueItem) => Promise<void>;
const executors = new Map<SyncOperation, QueueExecutor>();

export function registerQueueExecutor(operation: SyncOperation, executor: QueueExecutor) {
  executors.set(operation, executor);
}

function notifyQueueChanged() {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(QUEUE_CHANGED_EVENT));
    } catch {
      // best-effort UI refresh
    }
  }
}

function backoffMs(attempts: number): number {
  // 2s, 4s, 8s, 16s, 32s (capped)
  return Math.min(32_000, 1000 * Math.pow(2, Math.max(1, attempts)));
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError || err instanceof Error) return err.message || fallback;
  return fallback;
}

function isNonRetryable(err: unknown): boolean {
  if (err instanceof SyncConflictError) return true;
  if (err instanceof ApiError) {
    if (err.code === 'V2_BILLING_INDEXES_UNAVAILABLE') return false;
    return [400, 403, 404, 409, 422].includes(err.status);
  }
  return false;
}

export interface EnqueueItemInput {
  operationId: string;
  operation: SyncOperation;
  entity: string;
  payload: unknown;
  identityKey?: string | null;
  userId?: string | null;
  estateId?: string | null;
  occurredAt?: string;
}

export async function enqueue(
  item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'occurredAt' | 'status' | 'attempts' | 'nextAttemptAt'> & {
    operationId: string;
    occurredAt?: string;
  }
): Promise<SyncQueueItem> {
  const db = await getDb();
  const existing = (await db.getAll('sync-queue')) as SyncQueueItem[];
  const duplicate = existing.find((e) => e.operationId === item.operationId);
  if (duplicate) return duplicate;

  const marker = readLocalSessionMarker();
  const now = new Date().toISOString();
  const queued: SyncQueueItem = {
    ...item,
    identityKey: item.identityKey ?? marker?.identityKey ?? undefined,
    occurredAt: item.occurredAt ?? now,
    id: crypto.randomUUID(),
    createdAt: now,
    status: 'pending',
    attempts: 0,
  };
  await db.put('sync-queue', queued);
  notifyQueueChanged();
  return queued;
}

export async function listQueue(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  const items = (await db.getAll('sync-queue')) as SyncQueueItem[];
  return items.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

export async function pendingCount(): Promise<number> {
  const items = await listQueue();
  return items.filter((i) => i.status === 'pending' || i.status === 'syncing' || i.status === 'failed').length;
}

export async function permanentlyFailedCount(): Promise<number> {
  const items = await listQueue();
  return items.filter((i) => i.status === 'permanently-failed').length;
}

export async function conflictCount(): Promise<number> {
  const items = await listQueue();
  return items.filter((i) => i.status === 'conflict').length;
}

export async function succeededCount(): Promise<number> {
  const items = await listQueue();
  return items.filter((i) => i.status === 'succeeded').length;
}

async function updateItem(item: SyncQueueItem) {
  const db = await getDb();
  await db.put('sync-queue', item);
  notifyQueueChanged();
}

async function removeItem(id: string) {
  const db = await getDb();
  await db.delete('sync-queue', id);
  notifyQueueChanged();
}

async function itemStillExists(id: string): Promise<boolean> {
  const db = await getDb();
  return Boolean(await db.get('sync-queue', id));
}

async function pruneSucceeded() {
  const items = await listQueue();
  const succeeded = items
    .filter((item) => item.status === 'succeeded')
    .sort((a, b) => String(b.completedAt || b.createdAt).localeCompare(String(a.completedAt || a.createdAt)));
  const extra = succeeded.slice(20);
  if (!extra.length) return;
  const db = await getDb();
  for (const item of extra) await db.delete('sync-queue', item.id);
  notifyQueueChanged();
}

/** Drop queue entries that do not belong to the current identity. */
export async function clearQueueExceptIdentity(identityKey: string | null): Promise<void> {
  const items = await listQueue();
  const db = await getDb();
  let changed = false;
  for (const item of items) {
    if (!identityKey || item.identityKey !== identityKey) {
      await db.delete('sync-queue', item.id);
      changed = true;
    }
  }
  if (changed) notifyQueueChanged();
}

export async function clearEntireQueue(): Promise<void> {
  const db = await getDb();
  await db.clear('sync-queue');
  notifyQueueChanged();
}

export type SyncQueueOutcome = {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: number;
  permanentlyFailed: number;
  skipped: number;
};

async function processQueueUnlocked(): Promise<SyncQueueOutcome> {
  const items = await listQueue();
  const outcome: SyncQueueOutcome = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    conflicts: 0,
    permanentlyFailed: 0,
    skipped: 0,
  };
  const marker = readLocalSessionMarker();
  if (!marker?.identityKey) return outcome;

  for (const item of items) {
    if (item.status === 'succeeded' || item.status === 'conflict' || item.status === 'permanently-failed') continue;
    // Never send another identity's queued operation under this session.
    if (item.identityKey && item.identityKey !== marker.identityKey) {
      outcome.skipped += 1;
      continue;
    }
    const now = Date.now();
    const staleSyncing = item.status === 'syncing'
      && (!item.lastAttemptAt || now - new Date(item.lastAttemptAt).getTime() > STALE_SYNC_MS);
    if (item.status === 'syncing' && !staleSyncing) continue;
    if (item.nextAttemptAt && new Date(item.nextAttemptAt).getTime() > now) continue;

    const executor = executors.get(item.operation);
    if (!executor) {
      await updateItem({
        ...item,
        status: 'conflict',
        completedAt: new Date().toISOString(),
        conflictReason: 'No executor is registered for this queued operation.',
      });
      outcome.conflicts += 1;
      continue;
    }

    outcome.processed += 1;
    const attemptAt = new Date().toISOString();
    await updateItem({ ...item, status: 'syncing', lastAttemptAt: attemptAt });

    try {
      await executor(item.payload, item);
      if (!(await itemStillExists(item.id))) continue;
      await updateItem({
        ...item,
        status: 'succeeded',
        attempts: item.attempts + 1,
        lastAttemptAt: attemptAt,
        completedAt: new Date().toISOString(),
        lastError: undefined,
        conflictReason: undefined,
        nextAttemptAt: undefined,
      });
      outcome.succeeded += 1;
    } catch (err) {
      // Session expiry / identity switch may have cleared the queue mid-request.
      if (!(await itemStillExists(item.id))) continue;
      const attempts = item.attempts + 1;
      const message = errorMessage(err, 'Synchronization failed.');
      if (isNonRetryable(err)) {
        await updateItem({
          ...item,
          status: 'conflict',
          attempts,
          lastAttemptAt: attemptAt,
          completedAt: new Date().toISOString(),
          lastError: message,
          conflictReason: message,
          nextAttemptAt: undefined,
        });
        outcome.conflicts += 1;
        continue;
      }
      const isPermanent = attempts >= MAX_ATTEMPTS;
      await updateItem({
        ...item,
        status: isPermanent ? 'permanently-failed' : 'failed',
        attempts,
        lastAttemptAt: attemptAt,
        lastError: message,
        completedAt: isPermanent ? new Date().toISOString() : undefined,
        nextAttemptAt: isPermanent ? undefined : new Date(Date.now() + backoffMs(attempts)).toISOString(),
      });
      if (isPermanent) outcome.permanentlyFailed += 1;
      else outcome.failed += 1;
    }
  }

  await pruneSucceeded();
  return outcome;
}

export async function processQueue(): Promise<SyncQueueOutcome> {
  const locks = typeof navigator !== 'undefined'
    ? (navigator as Navigator & {
        locks?: { request: <T>(name: string, callback: () => Promise<T>) => Promise<T> };
      }).locks
    : undefined;
  if (locks?.request) {
    return locks.request(LOCK_NAME, () => processQueueUnlocked());
  }
  return processQueueUnlocked();
}

export async function retryItem(id: string): Promise<void> {
  const items = await listQueue();
  const item = items.find((i) => i.id === id);
  if (!item) return;
  await updateItem({
    ...item,
    status: 'pending',
    attempts: 0,
    lastError: undefined,
    conflictReason: undefined,
    nextAttemptAt: undefined,
    completedAt: undefined,
  });
}

export async function retryAllFailed(): Promise<void> {
  const items = await listQueue();
  for (const item of items) {
    if (item.status === 'permanently-failed' || item.status === 'failed') {
      await updateItem({
        ...item,
        status: 'pending',
        attempts: item.status === 'permanently-failed' ? 0 : item.attempts,
        lastError: undefined,
        conflictReason: undefined,
        nextAttemptAt: undefined,
        completedAt: undefined,
      });
    }
  }
}

export async function retryConflicts(): Promise<number> {
  const items = await listQueue();
  let count = 0;
  for (const item of items) {
    if (item.status === 'conflict') {
      await updateItem({
        ...item,
        status: 'pending',
        attempts: 0,
        lastError: undefined,
        conflictReason: undefined,
        nextAttemptAt: undefined,
        completedAt: undefined,
      });
      count += 1;
    }
  }
  return count;
}

export async function discardItem(id: string): Promise<void> {
  await removeItem(id);
}

export async function clearSucceeded(): Promise<void> {
  const items = await listQueue();
  const db = await getDb();
  let changed = false;
  for (const item of items) {
    if (item.status === 'succeeded') {
      await db.delete('sync-queue', item.id);
      changed = true;
    }
  }
  if (changed) notifyQueueChanged();
}
