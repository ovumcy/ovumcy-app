import { act, renderHook } from "@testing-library/react-native";

import * as sessionService from "../../../sync/sync-account-session-service";
import { createDefaultSyncPreferencesRecord } from "../../../sync/sync-contract";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import { useBackupSyncPendingReset } from "./useBackupSyncPendingReset";

let refocus: () => void = () => {};

jest.mock("expo-router", () => {
  const { useEffect, useState } = jest.requireActual<typeof import("react")>("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focus, setFocus] = useState(0);
      refocus = () => setFocus((value) => value + 1);
      useEffect(effect, [effect, focus]);
    },
  };
});

const store = createSyncSecretStoreMock();
const PENDING = { effectiveAt: "2027-01-05T10:00:00Z" };

describe("useBackupSyncPendingReset", () => {
  it.each(["managed", "self_hosted"] as const)(
    "reports the held reset and clears it on the next focus (%s)",
    async (mode) => {
      const preferences = { ...createDefaultSyncPreferencesRecord(), mode };
      jest
        .spyOn(sessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({
          twoFactorEnabled: true,
          accountLogin: null,
          pendingPasswordReset: PENDING,
        })
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null });
      const { result } = await renderHook(() =>
        useBackupSyncPendingReset(store, preferences),
      );
      await act(async () => {});
      expect(result.current).toEqual(PENDING);

      await act(async () => refocus());
      expect(result.current).toBeNull();
    },
  );

  it("shows no warning when the answer cannot be read", async () => {
    const preferences = createDefaultSyncPreferencesRecord();
    jest
      .spyOn(sessionService, "describeSyncAccountTwoFactor")
      .mockRejectedValue(new Error("offline"));
    const { result } = await renderHook(() =>
      useBackupSyncPendingReset(store, preferences),
    );
    await act(async () => {});
    expect(result.current).toBeNull();
  });
});
