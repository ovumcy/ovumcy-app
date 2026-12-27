import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { resolveInitialEntryHref } from "./app-bootstrap-service";

function storageMock(hasCompletedOnboarding: boolean) {
  return createLocalAppStorageMock({
    readBootstrapState: jest.fn().mockResolvedValue({
      hasCompletedOnboarding,
      profileVersion: 2,
      incompleteOnboardingStep: hasCompletedOnboarding ? null : 1,
    }),
    readSyncPreferencesRecord: jest.fn().mockResolvedValue({
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
      setupStatus: "connected",
      guestSessionExpiresAt: "2026-04-12T00:00:00.000Z",
    }),
  });
}

function secretStoreMock(managedAuthSessionToken: string | null) {
  return createSyncSecretStoreMock({ managedAuthSessionToken } as never);
}

describe("resolveInitialEntryHref", () => {
  it("opens the shared view for a partner with a session and no diary", async () => {
    await expect(
      resolveInitialEntryHref(storageMock(false), secretStoreMock("guest-session-1")),
    ).resolves.toBe("/backup-sync");
  });

  it("opens the setup when the session has ended or never was", async () => {
    await expect(
      resolveInitialEntryHref(storageMock(false), secretStoreMock(null)),
    ).resolves.toBe("/onboarding");
    await expect(
      resolveInitialEntryHref(storageMock(false), createSyncSecretStoreMock()),
    ).resolves.toBe("/onboarding");
  });

  it("opens the setup on a phone whose own secret store holds nothing", async () => {
    await expect(resolveInitialEntryHref(storageMock(false))).resolves.toBe(
      "/onboarding",
    );
  });

  it("opens the setup when the session cannot be read", async () => {
    const broken = {
      ...createSyncSecretStoreMock(),
      readSyncSecrets: jest.fn().mockRejectedValue(new Error("keystore")),
    };
    await expect(resolveInitialEntryHref(storageMock(false), broken)).resolves.toBe(
      "/onboarding",
    );
  });

  it("opens the diary of a person who has one, session or not", async () => {
    await expect(
      resolveInitialEntryHref(storageMock(true), secretStoreMock("session-1")),
    ).resolves.toBe("/(tabs)/dashboard");
  });
});
