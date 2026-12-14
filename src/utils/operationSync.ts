// How rows from the cloud and this device are reconciled.
//
// The cloud is the record. A row that exists only in the device cache is NOT
// automatically an unsynced row: after the data is cleared in Supabase (or a
// row is deleted from another device), the stale cache copy looks exactly the
// same, and treating it as unsynced resurrects it and uploads it back. That
// is why cleared/deleted operations kept coming back, and the same pattern
// applied to every other mirrored table (drivers, vehicles, universities,
// maintenance, wallet, payments, settlements, hotel tables).
//
// A device-only row is kept (and uploaded) only when the write queue proves
// this device created/edited it while the cloud was unreachable. Every create
// path therefore parks an insert in the write queue when the cloud write does
// not land. Deleted operation ids are additionally tombstoned on the device
// so a cloud row that has not been deleted yet (offline, or a delete the
// cloud refused) never reappears on screen.

export interface OperationSyncResult<T extends { id: string }> {
  merged: T[];
  /** Device-only rows proven pending by the write queue; safe to upload. */
  toUpload: T[];
  /** Local rows dropped as stale cache (not in cloud, not pending, or deleted). */
  droppedStale: T[];
}

export function reconcileOperations<T extends { id: string }>(
  remote: T[],
  local: T[],
  deletedIds: ReadonlySet<string>,
  pendingIds: ReadonlySet<string>,
  isEqual: (a: T, b: T) => boolean
): OperationSyncResult<T> {
  const cleanRemote = (remote || []).filter((op) => op && op.id && !deletedIds.has(op.id));
  const toUpload: T[] = [];
  const droppedStale: T[] = [];

  for (const locOp of local || []) {
    if (!locOp || !locOp.id) continue;
    if (deletedIds.has(locOp.id)) {
      droppedStale.push(locOp);
      continue;
    }
    const matchedRemote = cleanRemote.find((rem) => rem.id === locOp.id || isEqual(rem, locOp));
    if (matchedRemote) continue;
    if (pendingIds.has(locOp.id)) {
      toUpload.push(locOp);
    } else {
      // In the cache but not in the cloud and never queued as a write:
      // cleared or deleted elsewhere. Drop it instead of resurrecting it.
      droppedStale.push(locOp);
    }
  }

  return { merged: [...cleanRemote, ...toUpload], toUpload, droppedStale };
}

export interface QueuedWriteLike {
  table: string;
  op: string;
  targetId?: string;
  payload?: Record<string, any>;
}

/**
 * Ids of rows in `table` this device still owes the cloud, from the write
 * queue: a queued insert (payload id) or update (target id) proves the row
 * was created/edited here and has not landed yet. A queued delete for the
 * same id wins over an earlier queued insert/update, so a row deleted on
 * this device is never treated as pending and resurrected.
 */
export function pendingRowIds(table: string, entries: QueuedWriteLike[]): Set<string> {
  const ids = new Set<string>();
  const deletedIds = new Set<string>();
  for (const entry of entries || []) {
    if (!entry || entry.table !== table) continue;
    if (entry.op === 'delete') {
      if (entry.targetId) deletedIds.add(String(entry.targetId));
      continue;
    }
    const id = entry.op === 'update'
      ? entry.targetId || entry.payload?.id
      : entry.payload?.id || entry.targetId;
    if (id) ids.add(String(id));
  }
  for (const id of deletedIds) ids.delete(id);
  return ids;
}

/** Ids of operations this device still owes the cloud, from the write queue. */
export function pendingOperationIds(entries: QueuedWriteLike[]): Set<string> {
  return pendingRowIds('operations', entries);
}

export interface CloudRowsSyncResult<T extends { id: string }> {
  merged: T[];
  /** Device-only rows proven pending by the write queue; safe to upload. */
  toUpload: T[];
  /** Local rows dropped as stale cache (not in cloud, not pending). */
  droppedStale: T[];
}

/**
 * Reconcile a mirrored table that has no tombstones or duplicate matching:
 * cloud rows as-is, plus device-only rows the write queue proves pending.
 * Any other device-only row was cleared/deleted in the cloud and is dropped
 * from the cache instead of being resurrected and re-uploaded.
 */
export function reconcileCloudRows<T extends { id: string }>(
  remote: T[],
  local: T[],
  pendingIds: ReadonlySet<string>
): CloudRowsSyncResult<T> {
  const cleanRemote = (remote || []).filter((row) => row && row.id);
  const remoteIds = new Set(cleanRemote.map((row) => row.id));
  const toUpload: T[] = [];
  const droppedStale: T[] = [];

  for (const locRow of local || []) {
    if (!locRow || !locRow.id || remoteIds.has(locRow.id)) continue;
    if (pendingIds.has(locRow.id)) {
      toUpload.push(locRow);
    } else {
      droppedStale.push(locRow);
    }
  }

  return { merged: [...cleanRemote, ...toUpload], toUpload, droppedStale };
}
