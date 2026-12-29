import { deriveRecoveryKeys, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import {
  normalizeRecoveryPhrase,
  unwrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { SyncSecretsRecord } from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The recovery phrase between the moment the person confirmed it and the first
 * backup under protocol v2, which names the phrase in the list of devices. Only
 * the keys derived from it are held, in process memory, never stored or logged.
 * They serve the device they were confirmed on: another identity, or a wipe,
 * makes them unreadable. After a restart the person enters the phrase again.
 */
let confirmed: { deviceID: string; wipeEpoch: number; keys: ProtocolV2Keys } | null = null;

/**
 * Takes a phrase the person has written down or entered. `wrong_phrase`: it is
 * not the one this device's sync key was made with, so it would lead to a list
 * that the phrase on paper does not open.
 */
export async function confirmRecoveryPhrase(
  secretStore: Pick<SyncSecretStore, "readSyncSecrets">,
  recoveryPhrase: string,
): Promise<"confirmed" | "wrong_phrase" | "not_prepared"> {
  const wipeEpoch = readSyncWipeEpoch();
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets || readSyncWipeEpoch() !== wipeEpoch) {
    return "not_prepared";
  }
  const phrase = normalizeRecoveryPhrase(recoveryPhrase);
  if (!opensOwnKey(secrets, phrase)) {
    return "wrong_phrase";
  }
  confirmed = {
    deviceID: secrets.device.deviceID,
    wipeEpoch,
    keys: deriveRecoveryKeys(phrase),
  };
  return "confirmed";
}

export function readConfirmedPhraseKeys(deviceID: string): ProtocolV2Keys | null {
  if (
    confirmed !== null &&
    (confirmed.deviceID !== deviceID || confirmed.wipeEpoch !== readSyncWipeEpoch())
  ) {
    confirmed = null;
  }
  return confirmed?.keys ?? null;
}

export function dropConfirmedPhraseKeys(): void {
  confirmed = null;
}

function opensOwnKey(
  { wrappedKey, masterKeyHex }: SyncSecretsRecord,
  phrase: string,
): boolean {
  try {
    return unwrapMasterKeyWithRecoveryPhrase(phrase, wrappedKey) === masterKeyHex;
  } catch {
    return false;
  }
}
