import { getExistingBackupCopy } from "./existing-backup-copy";
import { getSettingsCopy } from "./settings-copy";

it.each(["en", "ru", "es", "de", "fr", "it", "da", "ms"] as const)(
  "names the choice as the screen shows it, in %s",
  (language) => {
    const label = getSettingsCopy(language).account.recoverAccessLabel;
    const copy = getExistingBackupCopy(language);
    expect(copy.restoreInsteadHint).toContain(label);
    expect(copy.otherPhraseError).toContain(label);
  },
);
