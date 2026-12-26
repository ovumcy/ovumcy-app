import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { createSyncSecretsRecord } from "../../security/sync-crypto";
import { readSyncWipeEpoch } from "../../sync/sync-wipe-epoch";
import { writeNewManagedSession } from "../../sync/managed-session-refresh-service";
import * as recoveryService from "../../sync/sync-account-recovery-service";
import * as sessionService from "../../sync/sync-account-session-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "../../sync/sync-contract";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { SyncAccountSecurityScreen } from "./SyncAccountSecurityScreen";

// The navigator reads the insets contexts, which the shared stub leaves out.
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("react-native-safe-area-context/jest/mock").default,
);

const FIRST = "aaaa-aaaa-aaaa-aaaa";
const SECOND = "bbbb-bbbb-bbbb-bbbb";
const BANNER = "account-security-session-changed-banner";

// The router copies the module at its first render, so this is set once, before
// any, and on the object it copies.
const linkListeners = new Set<(event: { url: string }) => void>();
Object.assign(jest.requireMock<object>("expo-linking"), {
  addEventListener: (_type: string, listener: (event: { url: string }) => void) => {
    linkListeners.add(listener);
    return { remove: () => linkListeners.delete(listener) };
  },
});

function secretsOf(login: string): SyncSecretsRecord {
  const { record } = createSyncSecretsRecord("Pixel 7", new Date("2026-05-17T08:00:00.000Z"));
  return { ...record, managedAuthSessionToken: `session-of-${login}` };
}

function preferencesOf(login: string): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    setupStatus: "connected",
    accountId: `id-of-${login}`,
  };
}

// The real navigator over one stored session and a server that answers for
// that session's account.
async function openSecurityScreen() {
  let preferences = preferencesOf(FIRST);
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => preferences),
  });
  const syncSecretStore = createSyncSecretStoreMock(secretsOf(FIRST));
  jest
    .spyOn(sessionService, "describeSyncAccountTwoFactor")
    .mockImplementation(async (store) => ({
      twoFactorEnabled: false,
      accountLogin: String((await store.readSyncSecrets())?.managedAuthSessionToken).replace(
        "session-of-",
        "",
      ),
    }));

  const Security = () => (
    <SyncAccountSecurityScreen storage={storage} syncSecretStore={syncSecretStore} />
  );
  await renderRouter(
    {
      _layout: () => (
        <AppPreferencesTestProvider languageOverride="en">
          <Stack screenOptions={{ headerShown: false }} />
        </AppPreferencesTestProvider>
      ),
      "backup-sync": () => <Text>backup and sync</Text>,
      "sync-account-security": Security,
    },
    { initialUrl: "/backup-sync" },
  );
  await act(async () => {
    router.push("/sync-account-security");
  });
  expect(screen.getByText(FIRST)).toBeTruthy();

  return {
    openInviteLink: async () => {
      await act(async () => {
        linkListeners.forEach((listener) => {
          listener({ url: "yourscheme:///backup-sync?invite_token=token" });
        });
      });
      // The router handles a link in its own time.
      expect(await screen.findByText("backup and sync")).toBeTruthy();
    },
    signInAs: (login: string) =>
      act(async () => {
        await writeNewManagedSession(syncSecretStore, secretsOf(login), readSyncWipeEpoch());
        preferences = preferencesOf(login);
      }),
    goBack: () =>
      act(async () => {
        router.back();
      }),
  };
}

async function regenerateWith(password: string) {
  await fireEvent.changeText(
    screen.getByTestId("account-security-regenerate-password"),
    password,
  );
  await fireEvent.press(screen.getByTestId("account-security-regenerate-submit"));
}

describe("SyncAccountSecurityScreen under a new sign-in", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("shows the account signed in from an invite link opened on top of it", async () => {
    const device = await openSecurityScreen();

    await device.openInviteLink();
    expect(router.canGoBack()).toBe(true);
    await device.signInAs(SECOND);
    await device.goBack();

    expect(screen.getByText(SECOND)).toBeTruthy();
    expect(screen.queryByText(FIRST)).toBeNull();
    expect(screen.queryByTestId(BANNER)).toBeNull();
  });

  it("keeps a half-typed form when it comes back to the same session", async () => {
    const device = await openSecurityScreen();
    await fireEvent.changeText(
      screen.getByTestId("account-security-regenerate-password"),
      "typed",
    );

    await device.openInviteLink();
    await device.goBack();

    expect(screen.getByText(FIRST)).toBeTruthy();
    expect(screen.getByTestId("account-security-regenerate-password").props.value).toBe("typed");
  });

  it("sends nothing under a session stored while it is open, then works for that account", async () => {
    const regenerate = jest
      .spyOn(recoveryService, "regenerateSyncAccountRecoveryCode")
      .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });
    const device = await openSecurityScreen();

    await device.signInAs(SECOND);
    await regenerateWith("password of the first");

    expect(regenerate).not.toHaveBeenCalled();
    expect(screen.getByText(SECOND)).toBeTruthy();
    expect(screen.getByTestId(BANNER)).toBeTruthy();
    expect(screen.getByTestId("account-security-regenerate-password").props.value).toBe("");

    await regenerateWith("password of the second");

    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(BANNER)).toBeNull();
  });
});
