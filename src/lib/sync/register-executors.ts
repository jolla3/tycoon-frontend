// src/lib/sync/register-executors.ts
//
// Safe offline-capable operations ONLY:
//   1. update-profile — low-risk account detail edit
//   2. capture-utility-reading — saved locally as an UNAPPROVED submission;
//      the backend validates the reading, baseline and idempotency key when
//      connectivity returns. It is never approved locally and never posts a
//      financial charge by itself.
// Financial mutations must never gain an executor here.
import type { QueryClient } from '@tanstack/react-query';
import { registerQueueExecutor, SyncConflictError } from './sync-queue';
import { profileApi, type UpdateProfileInput } from '@/lib/api/profile';
import { utilitiesApi, type CaptureReadingInput } from '@/lib/api/utilities';
import { ApiError } from '@/lib/api/client';

export interface CaptureUtilityReadingPayload {
  houseId: string;
  estateId?: string | null;
  input: CaptureReadingInput;
  /** Original time the operator captured the reading on this device. */
  capturedAt: string;
}

let registered = false;
let syncQueryClient: QueryClient | null = null;

export function bindSyncQueryClient(client: QueryClient | null) {
  syncQueryClient = client;
}

function invalidateAfterUtilitySync() {
  if (!syncQueryClient) return;
  void syncQueryClient.invalidateQueries({ queryKey: ['utilities'] });
  void syncQueryClient.invalidateQueries({ queryKey: ['house'] });
  void syncQueryClient.invalidateQueries({ queryKey: ['house-billing-account'] });
  void syncQueryClient.invalidateQueries({ queryKey: ['house-workspace'] });
  void syncQueryClient.invalidateQueries({ queryKey: ['estate-workspace'] });
  void syncQueryClient.invalidateQueries({ queryKey: ['reports'] });
}

export function registerSyncExecutors() {
  if (registered) return;
  registered = true;

  registerQueueExecutor('update-profile', async (payload) => {
    await profileApi.update(payload as UpdateProfileInput);
    if (syncQueryClient) {
      void syncQueryClient.invalidateQueries({ queryKey: ['session', 'me'] });
    }
  });

  registerQueueExecutor('capture-utility-reading', async (payload) => {
    const typed = payload as CaptureUtilityReadingPayload;
    if (!typed?.houseId || !typed?.input) {
      throw new SyncConflictError('Queued reading is missing its house or reading details.');
    }
    try {
      await utilitiesApi.captureReading(typed.houseId, {
        ...typed.input,
        readingAt: typed.input.readingAt ?? typed.capturedAt,
        idempotencyKey: typed.input.idempotencyKey,
      });
      invalidateAfterUtilitySync();
    } catch (err) {
      // Backend validation of a queued reading is authoritative. Surface it as
      // a conflict so the operator can review and re-enter rather than silently
      // retrying an invalid reading forever.
      if (err instanceof ApiError && [400, 403, 404, 409, 422].includes(err.status)) {
        throw new SyncConflictError(err.message || 'The server rejected this queued reading.');
      }
      throw err;
    }
  });
}
