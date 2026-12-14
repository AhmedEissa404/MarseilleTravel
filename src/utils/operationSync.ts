// How operations from the cloud and this device are reconciled.
//
// The cloud is the record. A row that exists only in the device cache is NOT
// automatically an unsynced row: after the data is cleared in Supabase (or a
// row is deleted from another device), the stale cache copy looks exactly the
// same, and treating it as unsynced resurrects it and uploads it back. That
// is why cleared/deleted operations kept coming back.
//
// A device-only row is kept (and uploaded) only when the write queue proves
// this device created/edited it while the cloud was unreachable. Deleted ids
// are tombstoned on the device so a cloud row that has not been deleted yet
// (offline, or a delete the cloud refused) never reappears on screen.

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

/** Ids of operations this device still owes the cloud, from the write queue. */
export function pendingOperationIds(
  entries: { table: string; op: string; targetId?: string; payload?: Record<string, any> }[]
): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries || []) {
    if (entry.table !== 'operations' || entry.op === 'delete') continue;
    const id = entry.payload?.id || entry.targetId;
    if (id) ids.add(String(id));
  }
  return ids;
}
