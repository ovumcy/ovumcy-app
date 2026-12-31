import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import {
  needsCurrentRecoveryPhrase,
  needsPhraseToJoin,
  resolveBackupSyncErrorMessage,
} from "../services/backup-sync-view-service";
import { buildSettingsViewData } from "../services/settings-view-service";
import { getCurrentPhraseCopy } from "./current-phrase-copy";
import { getSyncStateRunCopy } from "./sync-state-run-copy";

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("backup under protocol v2, in %s", (language) => {
  const { account } = buildSettingsViewData(new Date(2026, 11, 29), language);
  const { errors, otherPhonePrompt, earlierPhrasePrompt, ...phraseTexts } =
    getSyncStateRunCopy(language);

  it("names every refusal in words of its own", () => {
    const shown = Object.keys(errors).map((code) => resolveBackupSyncErrorMessage(code, account));
    expect(shown).toEqual(Object.values(errors));
    expect(new Set([...shown, account.errors.saveFailed]).size).toBe(shown.length + 1);
  });

  it("asks another question where records of another device can be lost", () => {
    expect(otherPhonePrompt).toMatch(/\?$/);
    expect(otherPhonePrompt).not.toBe(account.uploadOverBackupPrompt);
  });

  it("asks a question of its own where an earlier phrase opens the backup", () => {
    expect(earlierPhrasePrompt).toMatch(/\?$/);
    expect(phraseTexts.earlierPhraseAccept).not.toBe(account.uploadOverBackupAccept);
  });

  it("checks the phrase of this device, not the latest one of the account", () => {
    const { wrongPhrase, superseded, failed } = getCurrentPhraseCopy(language).errors;
    const texts = [...Object.values(phraseTexts), wrongPhrase, superseded, failed];
    expect(new Set(texts).size).toBe(texts.length);
  });
});

it("offers the phrase field for the first backup and for a device to add", () => {
  const { errors } = getSyncStateRunCopy("en");
  const joinCodes = [
    "device_not_joined",
    "device_removed",
    "device_list_refused",
    "join_unfinished",
    "join_unfinished_diary_taken",
    "join_backup_not_taken",
    "join_backup_not_taken_diary_taken",
  ];
  expect(Object.keys(errors).filter(needsPhraseToJoin)).toEqual(joinCodes);
  expect(Object.keys(errors).filter(needsCurrentRecoveryPhrase)).toEqual([
    "recovery_phrase_needed",
    ...joinCodes,
  ]);
});
