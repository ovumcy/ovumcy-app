import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import * as cloudPurchaseHandoffService from "../../../services/cloud-purchase-handoff-service";
import type { CloudPurchaseHandoffStatus } from "../../../services/cloud-purchase-handoff-service";
import * as settingsStateService from "../../../services/settings-state-service";
import { createLoadedSettingsStateFixture } from "../../../test/create-backup-sync-session-core-mock";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import { useBackupSyncSessionCore } from "./useBackupSyncSessionCore";

// "mock"-prefixed names are required inside hoisted jest.mock factories.
const mockUseEffect = useEffect;
// Stable identities: a fresh router/params/navigation object per render would
// change the focus callback's deps every render and re-run the load forever.
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockSearchParams = {};
const mockNavigation = { dispatch: jest.fn() };

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(effect, [effect]);
  },
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => mockRouter,
}));

jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => mockNavigation,
}));

const FIXED_NOW = new Date("2026-03-20T08:00:00.000Z");

function arrange() {
  let finishHandoff: (status: CloudPurchaseHandoffStatus) => void = () => {};
  const handoffSpy = jest
    .spyOn(cloudPurchaseHandoffService, "handOffCloudPurchases")
    .mockReturnValue(
      new Promise((resolve) => {
        finishHandoff = resolve;
      }),
    );
  const loaded = createLoadedSettingsStateFixture();
  const reloaded = createLoadedSettingsStateFixture({ hasSyncSession: true });
  const loadSpy = jest
    .spyOn(settingsStateService, "loadSettingsScreenState")
    .mockResolvedValueOnce(loaded)
    .mockResolvedValueOnce(reloaded);
  const storage = createSettingsStorageMock();
  const syncSecretStore = createSyncSecretStoreMock();
  return {
    finishHandoff: (status: CloudPurchaseHandoffStatus) => finishHandoff(status),
    handoffSpy,
    loadSpy,
    loaded,
    reloaded,
    storage,
    syncSecretStore,
  };
}

describe("useBackupSyncSessionCore plan-step handoff", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders the plan step without waiting on the store, then reloads once the handoff lands", async () => {
    const setup = arrange();
    const { result, unmount } = await renderHook(() =>
      useBackupSyncSessionCore({
        storage: setup.storage,
        syncSecretStore: setup.syncSecretStore,
        now: FIXED_NOW,
      }),
    );

    // The store walk is still pending, yet the screen has loaded.
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(setup.handoffSpy).toHaveBeenCalledWith({
      storage: setup.storage,
      secretStore: setup.syncSecretStore,
    });
    expect(setup.loadSpy).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe(setup.loaded);

    await act(async () => {
      setup.finishHandoff("handed_over");
    });

    await waitFor(() => expect(result.current.state).toEqual(setup.reloaded));
    expect(setup.loadSpy).toHaveBeenCalledTimes(2);
    await unmount();
  });

  it.each(["none_owed", "retry_later", "refused", "bound_to_other_account", "skipped"] as const)(
    "keeps the loaded state when the handoff answers %s",
    async (status) => {
      const setup = arrange();
      const { result, unmount } = await renderHook(() =>
        useBackupSyncSessionCore({
          storage: setup.storage,
          syncSecretStore: setup.syncSecretStore,
          now: FIXED_NOW,
        }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await act(async () => {
        setup.finishHandoff(status);
      });

      expect(setup.loadSpy).toHaveBeenCalledTimes(1);
      expect(result.current.state).toBe(setup.loaded);
      await unmount();
    },
  );

  it("reloads nothing when the screen is gone before the handoff lands", async () => {
    const setup = arrange();
    const { result, unmount } = await renderHook(() =>
      useBackupSyncSessionCore({
        storage: setup.storage,
        syncSecretStore: setup.syncSecretStore,
        now: FIXED_NOW,
      }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await unmount();
    await act(async () => {
      setup.finishHandoff("handed_over");
    });

    expect(setup.loadSpy).toHaveBeenCalledTimes(1);
  });

  it("drops a reload that lands after the screen is gone", async () => {
    const setup = arrange();
    let finishReload: (state: typeof setup.reloaded) => void = () => {};
    setup.loadSpy.mockReset();
    setup.loadSpy.mockResolvedValueOnce(setup.loaded).mockReturnValueOnce(
      new Promise((resolve) => {
        finishReload = resolve;
      }),
    );
    const { result, unmount } = await renderHook(() =>
      useBackupSyncSessionCore({
        storage: setup.storage,
        syncSecretStore: setup.syncSecretStore,
        now: FIXED_NOW,
      }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      setup.finishHandoff("handed_over");
    });
    await waitFor(() => expect(setup.loadSpy).toHaveBeenCalledTimes(2));
    const shown = result.current.state;
    await unmount();
    const consoleError = jest.spyOn(console, "error");
    await act(async () => {
      finishReload(setup.reloaded);
    });

    expect(shown).toBe(setup.loaded);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("keeps the loaded state when the reload after a handoff fails", async () => {
    const setup = arrange();
    setup.loadSpy.mockReset();
    setup.loadSpy
      .mockResolvedValueOnce(setup.loaded)
      .mockRejectedValueOnce(new Error("storage unavailable"));
    const { result, unmount } = await renderHook(() =>
      useBackupSyncSessionCore({
        storage: setup.storage,
        syncSecretStore: setup.syncSecretStore,
        now: FIXED_NOW,
      }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      setup.finishHandoff("handed_over");
    });

    await waitFor(() => expect(setup.loadSpy).toHaveBeenCalledTimes(2));
    expect(result.current.state).toBe(setup.loaded);
    await unmount();
  });
});
