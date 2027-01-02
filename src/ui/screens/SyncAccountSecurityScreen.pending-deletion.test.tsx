import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { selectAccountSecurityCopy } from "../../i18n/account-security-copy";
import {
  selectPendingResetCopy,
  selectWaitingCopy,
  waitingWarning,
} from "../../i18n/pending-reset-copy";
import { createSyncSecretsRecord } from "../../security/sync-crypto";
import * as managedSession from "../../sync/managed-session-refresh-service";
import * as recoveryService from "../../sync/sync-account-recovery-service";
import * as sessionService from "../../sync/sync-account-session-service";
import * as totpService from "../../sync/sync-totp-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { openConfirmation } from "../confirm/open-confirmation";
import { SyncAccountSecurityScreen } from "./SyncAccountSecurityScreen";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(effect, [effect]);
  },
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
}));

const mockConfirm = jest.mocked(openConfirmation);
const copy = selectPendingResetCopy("en");
const deletionCopy = selectWaitingCopy(copy, "en", "deletion");
const bothCopy = selectWaitingCopy(copy, "en", "both");
const DELETION = { effectiveAt: "2099-01-05T10:00:00Z" };
const OTHER_DELETION = { effectiveAt: "2099-03-09T10:00:00Z" };
const RESET = { effectiveAt: "2099-01-04T10:00:00Z" };

const preferences: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  setupStatus: "connected",
};

type Status = Awaited<
  ReturnType<typeof sessionService.describeSyncAccountTwoFactor>
>;

const status = (waiting: "deletion" | "both" | "nothing"): Status => ({
  twoFactorEnabled: true,
  accountLogin: null,
  ...(waiting === "nothing" ? {} : { pendingAccountDeletion: DELETION }),
  ...(waiting === "both" ? { pendingPasswordReset: RESET } : {}),
});

const signedIn = () => ({
  ...createSyncSecretsRecord("Pixel 7", new Date("2027-01-02T00:00:00Z")).record,
  managedAuthSessionToken: "session-1",
});

async function open(
  waiting: "deletion" | "both",
  store = createSyncSecretStoreMock(signedIn()),
  readSyncPreferencesRecord = jest.fn().mockResolvedValue(preferences),
) {
  const read = jest
    .spyOn(sessionService, "describeSyncAccountTwoFactor")
    .mockResolvedValue(status(waiting));
  await render(
    <AppPreferencesTestProvider>
      <SyncAccountSecurityScreen
        storage={createLocalAppStorageMock({ readSyncPreferencesRecord })}
        syncSecretStore={store}
      />
    </AppPreferencesTestProvider>,
  );
  await act(async () => {});
  return read;
}

function cancelAnswers(
  answer: Awaited<ReturnType<typeof recoveryService.cancelPendingPasswordReset>>,
) {
  return jest
    .spyOn(recoveryService, "cancelPendingPasswordReset")
    .mockResolvedValue(answer);
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};
const cancel = async () => {
  await fireEvent.changeText(
    screen.getByTestId("pending-reset-password"),
    "current password",
  );
  await press("pending-reset-cancel");
};

describe.each([
  ["deletion", deletionCopy, null],
  ["both", bothCopy, RESET],
] as const)("account security with %s waiting", (waiting, text, reset) => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockConfirm.mockReset().mockResolvedValue(true);
  });

  const warning = () => waitingWarning(copy, reset, DELETION, "en");

  it("says what waits, asks, cancels it all with one cancel and says so", async () => {
    const sent = cancelAnswers({
      ok: true,
      recoveryCode: null,
      preferences,
      signedOut: true,
    });
    await open(waiting);
    expect(screen.getByText(text.warningTitle)).toBeTruthy();
    expect(screen.getByText(warning())).toBeTruthy();

    await cancel();

    expect(mockConfirm).toHaveBeenCalledWith(
      text.confirmMessage,
      text.cancelLabel,
      text.keepLabel,
    );
    expect(sent).toHaveBeenCalledTimes(1);
    expect(screen.getByText(text.cancelledSignedOutMessage)).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
  });

  it("says it no longer waits when it was cancelled elsewhere", async () => {
    cancelAnswers({ ok: false, errorCode: "no_pending_password_reset" });
    await open(waiting);
    await cancel();
    expect(screen.getByText(text.nothingPendingMessage)).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
  });

  it("keeps the warning after a refused password", async () => {
    cancelAnswers({ ok: false, errorCode: "invalid_current_password" });
    await open(waiting);
    await cancel();
    expect(screen.getByText(warning())).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-look-again")).toBeNull();
  });

  it("keeps the warning when the cancel could not be sent", async () => {
    cancelAnswers({ ok: false, errorCode: "generic" });
    await open(waiting);
    await cancel();
    expect(screen.getByText(warning())).toBeTruthy();
    expect(screen.getByTestId("pending-reset-cancel")).toBeEnabled();
  });

  it.each([
    ["nothing waits", status("nothing"), false],
    ["it still waits", status(waiting), true],
  ])("after a lost answer, looks again and finds %s", async (_name, found, waits) => {
    cancelAnswers({ ok: false, errorCode: "response_lost" });
    const read = await open(waiting);
    await cancel();
    expect(screen.getByText(text.responseLostMessage)).toBeTruthy();

    read.mockResolvedValue(found);
    await press("pending-reset-look-again");

    expect(screen.queryByText(text.responseLostMessage)).toBeNull();
    expect(screen.queryByTestId("pending-reset-warning-banner") !== null).toBe(waits);
    expect(screen.queryByText(text.nothingPendingMessage) !== null).toBe(!waits);
  });

  it.each([
    ["a cancel", { ok: true, recoveryCode: null, preferences, signedOut: false }],
    ["nothing to cancel", { ok: false, errorCode: "no_pending_password_reset" }],
    ["a refusal", { ok: false, errorCode: "invalid_current_password" }],
  ] as const)(
    "keeps the next account's warning when the answer, %s, is the earlier one's",
    async (_name, answer) => {
      const read = await open(waiting);
      jest
        .spyOn(recoveryService, "cancelPendingPasswordReset")
        .mockImplementation(async () => {
          jest
            .spyOn(managedSession, "readManagedEstablishCount")
            .mockReturnValue(7777);
          read.mockResolvedValue({
            twoFactorEnabled: true,
            accountLogin: null,
            pendingAccountDeletion: OTHER_DELETION,
          });
          return answer;
        });
      await cancel();

      expect(
        screen.getByText(waitingWarning(copy, null, OTHER_DELETION, "en")),
      ).toBeTruthy();
      expect(screen.queryByTestId("pending-reset-outcome-banner")).toBeNull();
      expect(screen.queryByTestId("pending-reset-error-banner")).toBeNull();
    },
  );

  it.each(["connected", "local_ready"] as const)(
    "asks to sign in, and keeps the warning, when the second look finds the session over (%s)",
    async (setupStatus) => {
      cancelAnswers({ ok: false, errorCode: "response_lost" });
      const store = createSyncSecretStoreMock(signedIn());
      const readPreferences = jest.fn().mockResolvedValue(preferences);
      const read = await open(waiting, store, readPreferences);
      await cancel();

      readPreferences.mockResolvedValue({ ...preferences, setupStatus });
      read.mockImplementation(async () => {
        await store.writeSyncSecrets({ ...signedIn(), managedAuthSessionToken: null });
        return null;
      });
      await press("pending-reset-look-again");

      expect(
        screen.getByText(selectAccountSecurityCopy("en").errors.unauthorized),
      ).toBeTruthy();
      expect(screen.queryByText(text.responseLostMessage)).toBeNull();
      expect(screen.queryByText(text.nothingPendingMessage)).toBeNull();
      expect(screen.getByText(warning())).toBeTruthy();
    },
  );

  it.each(["before", "during"])(
    "claims nothing when another account signs in %s the second look",
    async (when) => {
      cancelAnswers({ ok: false, errorCode: "response_lost" });
      const read = await open(waiting);
      await cancel();

      const signIn = () =>
        jest.spyOn(managedSession, "readManagedEstablishCount").mockReturnValue(7777);
      if (when === "before") signIn();
      read.mockImplementation(async () => {
        signIn();
        return status("nothing");
      });
      await press("pending-reset-look-again");

      expect(screen.queryByText(text.nothingPendingMessage)).toBeNull();
      expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
    },
  );

  it.each([
    ["no answer came", false],
    ["the stored session cannot be read", true],
  ])("keeps not knowing when the second look fails too: %s", async (_name, isLocked) => {
    cancelAnswers({ ok: false, errorCode: "response_lost" });
    const store = createSyncSecretStoreMock(signedIn());
    const read = await open(waiting, store);
    await cancel();

    read.mockResolvedValue(null);
    if (isLocked) {
      jest.spyOn(store, "readSyncSecrets").mockRejectedValue(new Error("locked"));
    }
    await press("pending-reset-look-again");

    expect(screen.getByText(text.responseLostMessage)).toBeTruthy();
    expect(screen.getByText(warning())).toBeTruthy();
  });

  it("asks to sign in, and claims no cancel, when the session is gone", async () => {
    cancelAnswers({ ok: false, errorCode: "unauthorized" });
    await open(waiting);
    await cancel();
    expect(
      screen.getByText(selectAccountSecurityCopy("en").errors.unauthorized),
    ).toBeTruthy();
    expect(screen.queryByText(text.cancelledSignedOutMessage)).toBeNull();
    expect(screen.queryByText(text.nothingPendingMessage)).toBeNull();
  });

  it("drops the warning when another change on this phone ends it", async () => {
    jest.spyOn(totpService, "disableTOTP").mockResolvedValue({ ok: true });
    await open(waiting);
    await press("account-security-totp-tab-disable");
    await press("account-security-totp-disable-submit");
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
    expect(screen.getByText(text.voidedOldCodeMessage)).toBeTruthy();
  });

  it.each([
    ["a deletion", OTHER_DELETION],
    ["nothing", null],
  ])(
    "after a change to the earlier account, shows only that %s waits on the next one",
    async (_name, pendingAccountDeletion) => {
      const read = await open(waiting);
      jest.spyOn(totpService, "disableTOTP").mockImplementation(async () => {
        jest
          .spyOn(managedSession, "readManagedEstablishCount")
          .mockReturnValue(7777);
        read.mockResolvedValue({
          ...status("nothing")!,
          ...(pendingAccountDeletion ? { pendingAccountDeletion } : {}),
        });
        return { ok: true };
      });
      await press("account-security-totp-tab-disable");
      await press("account-security-totp-disable-submit");

      const nextWarning = waitingWarning(copy, null, OTHER_DELETION, "en");
      expect(screen.queryByText(nextWarning) !== null).toBe(
        pendingAccountDeletion !== null,
      );
      expect(screen.queryByText(warning())).toBeNull();
      expect(screen.queryByTestId("pending-reset-outcome-banner")).toBeNull();
    },
  );
});
