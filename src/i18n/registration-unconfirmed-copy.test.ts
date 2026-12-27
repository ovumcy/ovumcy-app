import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { resolveBackupSyncErrorMessage } from "../services/backup-sync-view-service";
import { buildSettingsViewData } from "../services/settings-view-service";
import { selectAccountSecurityCopy } from "./account-security-copy";

describe("a sign-up whose answer was lost", () => {
  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "names the way to a new recovery code by its labels in %s",
    (language) => {
      const { account } = buildSettingsViewData(new Date(2026, 2, 20), language);
      const message = resolveBackupSyncErrorMessage("registration_unconfirmed", account);

      expect(message).toContain(account.advancedSectionLabel);
      expect(message).toContain(selectAccountSecurityCopy(language).title);
      expect(message).not.toBe(account.errors.networkFailed);
    },
  );

  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "names the missing Account ID, and no sign-in, for Ovumcy Cloud in %s",
    (language) => {
      const { account } = buildSettingsViewData(new Date(2026, 2, 20), language);
      const message = resolveBackupSyncErrorMessage("managed_registration_unconfirmed", account);

      expect(message.toLowerCase()).toContain(
        selectAccountSecurityCopy(language).accountId.title.toLowerCase(),
      );
      expect(message).not.toContain(selectAccountSecurityCopy(language).title);
    },
  );
});
