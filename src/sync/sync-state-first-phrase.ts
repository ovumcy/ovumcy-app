import {
  createRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import { countConfirmedPhraseDrops, dropConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import { confirmRecoveryPhrase } from "./sync-state-phrase";
import type { PhraseQuestions } from "./sync-state-phrase-run";
import { requireCurrent, settlePendingEntry } from "./sync-state-read";
import { refusalOf, refuse, type StateRunFailure } from "./sync-state-refusal";
import { oneAtATime, openRun, type Run, type StateRunInput, withOwnKeys } from "./sync-state-run";
import { writeSyncSecretsUnlessWiped } from "./sync-wipe-epoch";

export type FirstPhraseResult =
  | { ok: true }
  | { ok: false; errorCode: "first_phrase_declined" }
  | StateRunFailure;

/**
 * Another phrase for a device whose account has no backup yet, for a person who does not
 * have the one it was made with: the first backup names the phrase and would ask for it.
 *
 * The new one is shown before it is stored, so that an app which ends meanwhile leaves
 * nothing that the person has not seen. The key and the device id stay as they are.
 */
export function runStateFirstPhrase(
  input: StateRunInput & Pick<PhraseQuestions, "showNewPhrase">,
): Promise<FirstPhraseResult> {
  return oneAtATime(async (): Promise<FirstPhraseResult> => {
    const { secretStore, showNewPhrase } = input;
    const run = await openRun(input, "devices", () => true);
    const { context } = run;
    await requireNothingStored(run);

    const recoveryPhrase = createRecoveryPhrase();
    if ((await showNewPhrase(recoveryPhrase)) !== true) {
      return { ok: false, errorCode: "first_phrase_declined" };
    }
    // The answer can have taken long: another device can have made the first backup.
    await requireNothingStored(run);
    await requireCurrent(context);
    const secrets = await secretStore.readSyncSecrets();
    await requireCurrent(context);
    if (secrets === null) {
      throw refuse("sync_not_prepared");
    }
    const wrappedKey = wrapMasterKeyWithRecoveryPhrase(recoveryPhrase, secrets.masterKeyHex);
    const next = { ...secrets, wrappedKey };
    if (!(await writeSyncSecretsUnlessWiped(secretStore, next, context.wipeEpoch))) {
      throw refuse("sync_not_prepared");
    }
    dropConfirmedPhraseKeys();
    const drops = countConfirmedPhraseDrops();
    // Without them the first backup asks for the phrase, which the person has now.
    await confirmRecoveryPhrase(secretStore, recoveryPhrase, drops).catch(() => undefined);
    return { ok: true };
  });
}

/** The phrase is free only while no list names one, here or on the server. */
async function requireNothingStored(run: Run): Promise<void> {
  const { context, connection } = run;
  const state = await withOwnKeys(run, () => settlePendingEntry(context));
  if (state.status === "ready") {
    throw refuse("sync_state_changed");
  }
  if (state.status !== "no_list" || state.leftBehind !== null) {
    throw refusalOf(state);
  }
  if (state.own?.anchor.trust.pending) {
    // The first backup was sent and can still arrive, under the phrase confirmed for it.
    throw refuse("other_recovery_phrase_valid");
  }
  if (connection.managedPhraseFingerprintHex) {
    // The cloud knows this account's phrase already, and takes no first backup under another.
    throw refuse("recovery_phrase_needed");
  }
}
