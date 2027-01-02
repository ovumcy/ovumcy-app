import { act, renderHook } from "@testing-library/react-native";

import * as managedSession from "../../../sync/managed-session-refresh-service";
import * as sessionService from "../../../sync/sync-account-session-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../../sync/sync-contract";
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
const RESET_ONLY = { pendingReset: PENDING, pendingDeletion: null };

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
      expect(result.current).toEqual(RESET_ONLY);

      await act(async () => refocus());
      expect(result.current).toBeNull();
    },
  );

  it("reports a waiting deletion, and drops it once another phone cancelled it", async () => {
    const preferences = createDefaultSyncPreferencesRecord();
    jest
      .spyOn(sessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValueOnce({
        twoFactorEnabled: true,
        accountLogin: null,
        pendingAccountDeletion: PENDING,
      })
      .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null });
    const { result } = await renderHook(() =>
      useBackupSyncPendingReset(store, preferences),
    );
    await act(async () => {});
    expect(result.current).toEqual({
      pendingReset: null,
      pendingDeletion: PENDING,
    });

    await act(async () => refocus());
    expect(result.current).toBeNull();
  });

  it("keeps a known warning when the next answer cannot be read, and drops it on sign-out", async () => {
    const preferences = createDefaultSyncPreferencesRecord();
    jest
      .spyOn(sessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValueOnce({
        twoFactorEnabled: true,
        accountLogin: null,
        pendingPasswordReset: PENDING,
      })
      .mockResolvedValue(null);
    const { result, rerender } = await renderHook(
      ({ saved }: { saved: SyncPreferencesRecord | null }) =>
        useBackupSyncPendingReset(store, saved),
      { initialProps: { saved: preferences as SyncPreferencesRecord | null } },
    );
    await act(async () => {});
    await act(async () => refocus());
    expect(result.current).toEqual(RESET_ONLY);

    await rerender({ saved: null });
    await act(async () => {});
    expect(result.current).toBeNull();
  });

  it("drops the earlier account's warning when the next account cannot be read", async () => {
    const preferences = createDefaultSyncPreferencesRecord();
    jest
      .spyOn(sessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValueOnce({
        twoFactorEnabled: true,
        accountLogin: null,
        pendingAccountDeletion: PENDING,
      })
      .mockResolvedValue(null);
    const { result } = await renderHook(() =>
      useBackupSyncPendingReset(store, preferences),
    );
    await act(async () => {});
    expect(result.current?.pendingDeletion).toEqual(PENDING);

    const count = jest
      .spyOn(managedSession, "readManagedEstablishCount")
      .mockReturnValue(7777);
    await act(async () => refocus());
    expect(result.current).toBeNull();
    count.mockRestore();
  });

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
