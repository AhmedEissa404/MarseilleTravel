/**
 * Decide whether the cloud fuel-station settings row replaces what this
 * device has. A device with nothing saved (fresh browser, or prices purged
 * on sign-out) must adopt the cloud row — including the diesel/oil prices —
 * instead of falling back to factory defaults. The old rule also required a
 * remote opening-balance date, so a cloud row that never had its account
 * reset (empty date) was ignored and the defaults showed as "changed
 * prices" after sign-out/in, even though clear-data kept the settings row.
 */
export function shouldAdoptRemoteFuelSettings(input: {
  hasLocalSettings: boolean;
  localOpeningBalanceDate: string;
  remoteOpeningBalanceDate: string;
}): boolean {
  if (!input.hasLocalSettings) return true;
  return !input.localOpeningBalanceDate && Boolean(input.remoteOpeningBalanceDate);
}
