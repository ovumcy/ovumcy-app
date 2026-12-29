import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import type { SyncSecretsRecord } from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The keys of the recovery phrase between the moment the person confirmed it and
 * the first backup under protocol v2, which names the phrase in the list of
 * devices. In process memory only, never stored or logged; a wipe, the end of the
 * session and a replaced phrase or key drop them.
 * They serve the device and the recovery package they were confirmed on: another
 * identity, another phrase for the same key, or a wipe makes them unreadable.
 * After a restart the person enters the phrase again.
 *
 * Apart from `sync-state-phrase.ts`, because a wipe must not load the v2
 * cryptography.
 */
let confirmed: { place: string; keys: ProtocolV2Keys } | null = null;

type PhraseHolder = Pick<SyncSecretsRecord, "device" | "wrappedKey">;

function placeOf({ device, wrappedKey }: PhraseHolder, wipeEpoch: number): string {
  return `${device.deviceID}|${wrappedKey.wrappedMasterKeyHex}|${wipeEpoch}`;
}

export function holdConfirmedPhraseKeys(
  holder: PhraseHolder,
  wipeEpoch: number,
  keys: ProtocolV2Keys,
): void {
  confirmed = { place: placeOf(holder, wipeEpoch), keys };
}

export function readConfirmedPhraseKeys(holder: PhraseHolder): ProtocolV2Keys | null {
  // Kept when it does not fit: a run that was replaced must not drop the keys
  // confirmed for the identity that replaced it.
  return confirmed?.place === placeOf(holder, readSyncWipeEpoch()) ? confirmed.keys : null;
}

export function dropConfirmedPhraseKeys(): void {
  confirmed = null;
}
