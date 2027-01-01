import { getSettingsCopy } from "../i18n/settings-copy";
import { createSyncSecretsRecord } from "../security/sync-crypto";
import {
  resolveBackupSyncErrorMessage,
} from "../services/backup-sync-view-service";
import type { SettingsViewData } from "../services/settings-view-service";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  changeSyncAccountPassword,
  resetSyncAccountPassword,
} from "./sync-account-recovery-service";
import type { SyncAPIClient } from "./sync-api-client";
import { connectSyncAccount } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";

const NOW = new Date("2026-03-20T08:05:00.000Z");

const SHORT = "abcdefghijk";
const LONG = "a".repeat(1025);
const UNREADABLE = "abcdefghijkl\ud83c";
const COMMON = "winniethepooh";
const PRODUCT = "my ovumcy lantern";

const SENTENCES = {
  password_too_short:
    "Password must be at least 12 characters, not counting spaces at the start or end.",
  password_too_long: "This password is too long. Use a shorter one.",
  password_unreadable_text:
    "This password contains a character that cannot be stored. Type it again.",
  password_too_common:
    "This password is too common and easy to guess. Choose another.",
  password_has_product_name:
    "The password must not contain the name Ovumcy. Choose another.",
  password_has_sign_in_name:
    "The password must not contain your login or Account ID. Choose another.",
  new_password_must_differ: "New password must be different from the current one.",
};

function preferencesFor(mode: "self_hosted" | "managed"): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
  };
}

function secretStore() {
  return createSyncSecretStoreMock(createSyncSecretsRecord("Pixel 7", NOW).record);
}

function shownSentence(errorCode: string) {
  const errors = getSettingsCopy("en").account.errors;
  return resolveBackupSyncErrorMessage(errorCode, {
    errors,
  } as unknown as SettingsViewData["account"]);
}

const refused = { ok: false as const, errorCode: "registration_failed" as const };

async function connect(
  mode: "self_hosted" | "managed",
  kind: "register" | "login",
  login: string,
  password: string,
) {
  const register = jest.fn().mockResolvedValue(refused);
  const signIn = jest
    .fn()
    .mockResolvedValue({ ok: false, errorCode: "invalid_credentials" });
  const client = { register, login: signIn };
  const result = await connectSyncAccount(
    createLocalAppStorageMock(),
    secretStore(),
    preferencesFor(mode),
    { login, password },
    kind,
    NOW,
    () => client as unknown as SyncAPIClient,
    () => client as unknown as ManagedCloudAPIClient,
  );
  return { result, register, signIn };
}

function change(mode: "self_hosted" | "managed", newPassword: string) {
  const factory = jest.fn();
  return {
    factory,
    result: changeSyncAccountPassword(
      secretStore(),
      preferencesFor(mode),
      { currentPassword: "seven quiet lanterns", newPassword },
      factory,
      factory,
    ),
  };
}

function reset(mode: "self_hosted" | "managed", login: string, newPassword: string) {
  const factory = jest.fn();
  return {
    factory,
    result: resetSyncAccountPassword(
      createLocalAppStorageMock(),
      secretStore(),
      preferencesFor(mode),
      { login, resetToken: "reset-token", newPassword },
      factory,
      factory,
    ),
  };
}

describe.each(["self_hosted", "managed"] as const)(
  "a new password is checked (%s)",
  (mode) => {
    it.each([
      [SHORT, "password_too_short"],
      [LONG, "password_too_long"],
      [UNREADABLE, "password_unreadable_text"],
      [COMMON, "password_too_common"],
      [PRODUCT, "password_has_product_name"],
    ] as const)("at every place that sets one: %#", async (password, code) => {
      const registration = await connect(mode, "register", "marianne", password);
      expect(registration.result).toEqual({ ok: false, errorCode: code });
      expect(registration.register).not.toHaveBeenCalled();

      for (const attempt of [
        change(mode, password),
        reset(mode, "marianne", password),
      ]) {
        await expect(attempt.result).resolves.toEqual({ ok: false, errorCode: code });
        expect(attempt.factory).not.toHaveBeenCalled();
      }

      expect(shownSentence(code)).toBe(SENTENCES[code]);
    });

    it("refuses the present password at a change", async () => {
      const attempt = change(mode, "seven quiet lanterns");

      await expect(attempt.result).resolves.toEqual({
        ok: false,
        errorCode: "new_password_must_differ",
      });
      expect(attempt.factory).not.toHaveBeenCalled();
      expect(shownSentence("new_password_must_differ")).toBe(
        SENTENCES.new_password_must_differ,
      );
    });

    it.each([
      ["73 bytes", "a".repeat(73)],
      ["1,024 bytes", "a".repeat(1024)],
    ])("lets a registration with %s through", async (_, password) => {
      const { register } = await connect(mode, "register", "marianne", password);

      expect(register).toHaveBeenCalledWith(expect.objectContaining({ password }));
    });

    it.each(["short", COMMON, "a".repeat(100)])(
      "sends a sign-in with %s as typed",
      async (password) => {
        const { signIn } = await connect(
          mode,
          "login",
          "a3f9-0c12-77be-4d01",
          password,
        );

        expect(signIn).toHaveBeenCalledWith(expect.objectContaining({ password }));
      },
    );
  },
);

describe("the sign-in name inside a new password", () => {
  const code = "password_has_sign_in_name" as const;

  it("is refused at a self-hosted registration and reset", async () => {
    const password = "the Marianne lantern";

    const registration = await connect("self_hosted", "register", " marianne ", password);
    expect(registration.result).toEqual({ ok: false, errorCode: code });
    expect(registration.register).not.toHaveBeenCalled();
    await expect(
      reset("self_hosted", "marianne", password).result,
    ).resolves.toEqual({ ok: false, errorCode: code });
    expect(shownSentence(code)).toBe(SENTENCES[code]);
  });

  it.each([
    ["without hyphens", "my a3f90c1277be4d01 lantern"],
    // The Account ID below is typed with long dashes, as a note app writes it.
    ["as typed", "my a3f9–0c12–77be–4d01 lantern"],
  ])("is refused at a cloud reset %s", async (_, password) => {
    const attempt = reset("managed", "A3F9–0C12–77BE–4D01", password);

    await expect(attempt.result).resolves.toEqual({ ok: false, errorCode: code });
    expect(attempt.factory).not.toHaveBeenCalled();
  });
});
