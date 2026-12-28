// One maintenance record marked as a driver expense links to exactly one
// driver-expenses row, tagged in its (undisplayed) notes. Editing or
// deleting either side syncs the other, so it is never entered twice.
export const maintenanceExpenseMarker = (maintenanceId: string) => `صيانة:${maintenanceId}`;
export const linkedMaintenanceId = (notes?: string | null): string | null => {
  const match = /^صيانة:(.+)$/.exec((notes || '').trim());
  return match ? match[1] : null;
};
export const findLinkedDriverExpense = <T extends { notes?: string | null }>(
  expenses: T[], maintenanceId: string,
): T | undefined => expenses.find((e) => linkedMaintenanceId(e.notes) === maintenanceId);
