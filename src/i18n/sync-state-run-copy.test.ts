import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import {
  needsCurrentRecoveryPhrase,
  resolveBackupSyncErrorMessage,
} from "../services/backup-sync-view-service";
import { buildSettingsViewData } from "../services/settings-view-service";
import { getSyncStateRunCopy } from "./sync-state-run-copy";

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("backup under protocol v2, in %s", (language) => {
  const { account } = buildSettingsViewData(new Date(2026, 11, 29), language);
  const { errors, otherPhonePrompt, phraseAccepted } = getSyncStateRunCopy(language);

  it("names every refusal in words of its own", () => {
    const shown = Object.keys(errors).map((code) => resolveBackupSyncErrorMessage(code, account));
    expect(shown).toEqual(Object.values(errors));
    expect(new Set([...shown, account.errors.saveFailed]).size).toBe(shown.length + 1);
  });

  it("asks another question where records of another device can be lost", () => {
    expect(otherPhonePrompt).toMatch(/\?$/);
    expect(otherPhonePrompt).not.toBe(account.uploadOverBackupPrompt);
    expect(phraseAccepted).not.toBe("");
  });
});

it("offers the phrase field for the first backup only", () => {
  const { errors } = getSyncStateRunCopy("en");
  expect(Object.keys(errors).filter(needsCurrentRecoveryPhrase)).toEqual([
    "recovery_phrase_needed",
  ]);
});
