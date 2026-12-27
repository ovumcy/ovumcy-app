import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { createEmptyDayLogRecord } from "../../../models/day-log";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { SettingsScreen } from "../SettingsScreen";

const mockUseEffect = React.useEffect;
const mockFocusEffects = new Set<() => void | (() => void)>();
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(() => {
      mockFocusEffects.add(effect);
      const cleanup = effect();
      return () => {
        mockFocusEffects.delete(effect);
        cleanup?.();
      };
    }, [effect]);
  },
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: jest.fn(), getParent: () => undefined }),
  usePreventRemove: jest.fn(),
}));
jest.mock("../../../security/sensitive-action-auth", () => ({
  isLocalAuthenticationInFlight: () => false,
  requestSensitiveActionChallenge: () => Promise.resolve({ ok: true }),
  subscribeLocalAuthenticationSettled: () => () => undefined,
}));

const returnToSettings = () =>
  act(async () => {
    for (const effect of [...mockFocusEffects]) effect();
  });

function storageWithDays() {
  return createSettingsStorageMock({
    listDayLogRecordsInRange: jest
      .fn()
      .mockResolvedValue([{ ...createEmptyDayLogRecord("2026-03-10"), mood: 3 }]),
    readDayLogSummary: jest.fn().mockResolvedValue({
      totalEntries: 2,
      hasData: true,
      dateFrom: "2026-02-01",
      dateTo: "2026-03-10",
    }),
  });
}

async function exportedRange(deliver: jest.Mock) {
  await fireEvent.press(screen.getByTestId("settings-export-json-button"));
  await waitFor(() => expect(deliver).toHaveBeenCalled());
  const artifact = deliver.mock.calls[0]?.[0] as { content: string };
  return (JSON.parse(artifact.content) as { range: unknown }).range;
}

describe("Settings export range", () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "queueMicrotask", "nextTick"] });
    jest.setSystemTime(new Date(2026, 2, 17, 12));
  });
  afterEach(() => {
    mockFocusEffects.clear();
    jest.useRealTimers();
  });

  it("is kept when the person leaves Settings and comes back", async () => {
    const deliver = jest.fn().mockResolvedValue({ ok: true });
    await render(
      <SettingsScreen
        exportDeliveryClient={{ deliver }}
        section="data"
        storage={storageWithDays()}
      />,
    );
    await screen.findByTestId("settings-export-section");
    await fireEvent.press(screen.getByTestId("settings-export-preset-30"));

    await returnToSettings();

    expect(await exportedRange(deliver)).toEqual({
      fromDate: "2026-02-16",
      toDate: "2026-03-17",
    });
    // The sheet reports no cancel, so the text cannot promise a saved file.
    expect(await screen.findByText(/JSON backup is ready\. Check that the file was saved/)).toBeTruthy();
  });

  it("is not taken back by a reload that started before it was chosen", async () => {
    const deliver = jest.fn().mockResolvedValue({ ok: true });
    const storage = storageWithDays();
    await render(
      <SettingsScreen exportDeliveryClient={{ deliver }} section="data" storage={storage} />,
    );
    await screen.findByTestId("settings-export-section");
    let finishReload: () => void = () => undefined;
    jest.mocked(storage.listSymptomRecords).mockReturnValueOnce(
      new Promise((resolve) => {
        finishReload = () => resolve([]);
      }),
    );
    await returnToSettings();
    await fireEvent.press(screen.getByTestId("settings-export-preset-30"));
    await act(async () => finishReload());

    expect(await exportedRange(deliver)).toEqual({
      fromDate: "2026-02-16",
      toDate: "2026-03-17",
    });
  });

  it("ends today in Settings opened two days ago", async () => {
    const deliver = jest.fn().mockResolvedValue({ ok: true });
    await render(
      <SettingsScreen
        exportDeliveryClient={{ deliver }}
        section="data"
        storage={storageWithDays()}
      />,
    );
    await screen.findByTestId("settings-export-section");
    await fireEvent.press(screen.getByTestId("settings-export-preset-30"));
    jest.setSystemTime(new Date(2026, 2, 19, 12));

    await returnToSettings();

    expect(await exportedRange(deliver)).toEqual({
      fromDate: "2026-02-18",
      toDate: "2026-03-19",
    });
  });
});
