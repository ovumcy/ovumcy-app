import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import {
  normalizeRecoveryPhrase,
  unwrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { countConfirmedPhraseDrops, holdConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import type { SyncSecretsRecord } from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * Takes a phrase the person has written down or entered, for the first backup
 * under protocol v2. `wrong_phrase`: it is not the one this device's sync key was
 * made with, so it would lead to a list that the phrase on paper does not open.
 * `dropsAtStart`: a sign-out or another phrase that came since keeps nothing.
 */
export async function confirmRecoveryPhrase(
  secretStore: Pick<SyncSecretStore, "readSyncSecrets">,
  recoveryPhrase: string,
  dropsAtStart = countConfirmedPhraseDrops(),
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
  return holdConfirmedPhraseKeys(secrets, wipeEpoch, deriveRecoveryKeys(phrase), dropsAtStart)
    ? "confirmed"
    : "not_prepared";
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
