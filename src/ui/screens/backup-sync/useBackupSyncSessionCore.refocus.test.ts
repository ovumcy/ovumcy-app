import { useEffect, useState } from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import { createDefaultSyncPreferencesRecord } from "../../../sync/sync-contract";
import { useBackupSyncSessionCore } from "./useBackupSyncSessionCore";

const mockUseEffect = useEffect;
const mockUseState = useState;
const mockFocusListeners = new Set<() => void>();
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockSearchParams = {};

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const [visit, setVisit] = mockUseState(0);
    mockUseEffect(() => {
      const focus = () => setVisit((count) => count + 1);
      mockFocusListeners.add(focus);
      return () => {
        mockFocusListeners.delete(focus);
      };
    }, []);
    mockUseEffect(effect, [effect, visit]);
  },
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => mockRouter,
}));

jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: jest.fn() }),
}));

const STORED = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "self_hosted" as const,
  endpointInput: "https://sync.example.com",
};

async function openScreen(now?: Date) {
  let stored = STORED;
  const storage = createSettingsStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => stored),
  });
  const syncSecretStore = createSyncSecretStoreMock();
  const { result } = await renderHook(() =>
    useBackupSyncSessionCore({ storage, syncSecretStore, now }),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return {
    result,
    storage,
    storeElsewhere: (endpointInput: string) => {
      stored = { ...stored, endpointInput };
    },
    refocus: async () => {
      await act(async () => mockFocusListeners.forEach((focus) => focus()));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
    },
  };
}

type Screen = Awaited<ReturnType<typeof openScreen>>;

async function typeDraft({ result }: Screen) {
  await act(async () => {
    result.current.setRecoveryPhraseInputValue("one two three");
    result.current.setState((current) =>
      current
        ? {
            ...current,
            syncPreferences: { ...current.syncPreferences, endpointInput: "https://typed" },
          }
        : current,
    );
  });
}

describe("coming back to Backup & sync", () => {
  beforeEach(() => {
    clearManagedPartnerInviteToken();
    mockFocusListeners.clear();
  });

  it("keeps a typed phrase and server address", async () => {
    const view = await openScreen(new Date(2026, 2, 20, 9));
    await typeDraft(view);

    await view.refocus();

    expect(view.result.current.recoveryPhraseInputValue).toBe("one two three");
    expect(view.result.current.state?.syncPreferences.endpointInput).toBe("https://typed");
    expect(view.result.current.isSyncDirty).toBe(true);
  });

  it("shows the stored connection when it was replaced meanwhile", async () => {
    const view = await openScreen(new Date(2026, 2, 20, 9));
    await typeDraft(view);
    view.storeElsewhere("https://other.example.com");

    await view.refocus();

    expect(view.result.current.recoveryPhraseInputValue).toBe("");
    expect(view.result.current.state?.syncPreferences.endpointInput).toBe(
      "https://other.example.com",
    );
  });

  it("moves to the new day without loading again over a recovery code on screen", async () => {
    jest.useFakeTimers({ now: new Date(2026, 2, 20, 23, 59) });
    try {
      const view = await openScreen();
      const loads = jest.mocked(view.storage.readSyncPreferencesRecord).mock.calls.length;
      await act(async () => view.result.current.setGeneratedRecoveryCode("CODE-1"));

      await act(async () => {
        await jest.advanceTimersByTimeAsync(2 * 60_000);
      });

      expect(view.result.current.effectiveNow.getDate()).toBe(21);
      expect(view.result.current.generatedRecoveryCode).toBe("CODE-1");
      expect(jest.mocked(view.storage.readSyncPreferencesRecord).mock.calls).toHaveLength(loads);
    } finally {
      jest.useRealTimers();
    }
  });
});
