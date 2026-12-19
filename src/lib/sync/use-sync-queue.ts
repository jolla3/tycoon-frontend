'use client';

import { useEffect, useState } from 'react';
import type { SyncQueueItem } from '@/lib/storage/db';
import { listQueue, QUEUE_CHANGED_EVENT } from './sync-queue';

/** Live view of the durable offline queue for status panels and local submission lists. */
export function useSyncQueue(): SyncQueueItem[] {
  const [items, setItems] = useState<SyncQueueItem[]>([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      void listQueue()
        .then((rows) => {
          if (active) setItems(rows);
        })
        .catch(() => {
          if (active) setItems([]);
        });
    };
    load();
    window.addEventListener(QUEUE_CHANGED_EVENT, load);
    window.addEventListener('storage', load);
    return () => {
      active = false;
      window.removeEventListener(QUEUE_CHANGED_EVENT, load);
      window.removeEventListener('storage', load);
    };
  }, []);

  return items;
}
