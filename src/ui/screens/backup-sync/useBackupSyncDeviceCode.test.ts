import { act, renderHook } from "@testing-library/react-native";

import * as screenService from "../../../services/backup-sync-screen-service";
import { createBackupSyncSessionCoreMock } from "../../../test/create-backup-sync-session-core-mock";
import { useBackupSyncDeviceCode } from "./useBackupSyncDeviceCode";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));

// What the screen shows of a code or a refusal is in BackupSyncScreen.join.test.tsx.
const mockRead = jest.spyOn(screenService, "readBackupSyncDeviceCode");

beforeEach(() => {
  mockRead.mockReset();
});

it("offers and reads nothing before the stored state is there", async () => {
  const core = createBackupSyncSessionCoreMock({ state: null });
  const { result } = await renderHook(() => useBackupSyncDeviceCode(core));
  expect(result.current.isOffered).toBe(false);
  await act(() => result.current.show());
  expect(result.current.view).toBeNull();
  expect(mockRead).not.toHaveBeenCalled();
});

it("reads one code at a time, so that nobody copies half of each", async () => {
  mockRead.mockReturnValue(new Promise(() => {}));
  const core = createBackupSyncSessionCoreMock();
  const { result } = await renderHook(() => useBackupSyncDeviceCode(core));
  await act(async () => {
    void result.current.show();
  });
  await act(() => result.current.show());
  expect(result.current.view).toEqual({ status: "reading" });
  expect(mockRead).toHaveBeenCalledTimes(1);
});
