// The previous-cycle overlay switch is off by default and remembered for the
// running app only: the profile record syncs as a whole, so a field there would
// make a per-device chart choice an account setting (ovumcy-web keeps it in
// browser storage, never on the account).
let previousCycleOverlayVisible = false;

export function readBBTOverlayPreference(): boolean {
  return previousCycleOverlayVisible;
}

export function writeBBTOverlayPreference(visible: boolean): void {
  previousCycleOverlayVisible = visible;
}
