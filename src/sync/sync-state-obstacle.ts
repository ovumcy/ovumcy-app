import type { SyncStateContext } from "./sync-state-read";
import type { RestartObstacle } from "./sync-state-restart";

/**
 * A backup can be refused for a reason that no read shows: the account service remembers
 * an entry that the list lacks, or only a recovery package of protocol 1 is stored. The
 * upload keeps it here for the way on (`sync-state-restart.ts`). In memory only: after a
 * restart of the app the next upload meets it again.
 */

let last: { key: string; obstacle: RestartObstacle } | null = null;

/** The answer holds for one device id on one device state. */
function keyOf({ deviceID, wipeEpoch }: Pick<SyncStateContext, "deviceID" | "wipeEpoch">): string {
  return `${wipeEpoch}:${deviceID}`;
}

export function keepObstacle(
  context: Pick<SyncStateContext, "deviceID" | "wipeEpoch">,
  obstacle: RestartObstacle | null,
): void {
  last = obstacle && { key: keyOf(context), obstacle };
}

export function readObstacle(
  context: Pick<SyncStateContext, "deviceID" | "wipeEpoch">,
): RestartObstacle | null {
  return last?.key === keyOf(context) ? last.obstacle : null;
}
