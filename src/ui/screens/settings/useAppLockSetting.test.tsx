import { act, renderHook } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import type { AppLockChangeOutcome } from "../../../security/app-lock";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import {
  AppPreferencesContextProvider,
  createAppPreferencesContextValue,
} from "../../providers/AppPreferencesProvider";
import { useAppLockSetting } from "./useAppLockSetting";

type ChangeMock = jest.Mock<Promise<AppLockChangeOutcome>, [boolean, string]>;

async function setup({
  appLockEnabled = false,
  outcome = { allowed: true } as AppLockChangeOutcome,
  platformOS = "android" as "android" | "web",
} = {}) {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...(await storage.readProfileRecord()),
    appLockEnabled,
    lastPeriodStart: "2026-05-01",
  });
  const setAppLockEnabled = jest.fn();
  const onSaved = jest.fn();
  const requestChange: ChangeMock = jest.fn().mockResolvedValue(outcome);
  const value = {
    ...createAppPreferencesContextValue({ appLockEnabled, languageOverride: "en" }),
    setAppLockEnabled,
  };
  const wrapper = ({ children }: PropsWithChildren) => (
    <AppPreferencesContextProvider value={value}>{children}</AppPreferencesContextProvider>
  );
  const hook = await renderHook(
    () => useAppLockSetting({ onSaved, platformOS, requestChange, storage }),
    { wrapper },
  );
  return { hook, onSaved, requestChange, setAppLockEnabled, storage };
}

async function toggle(hook: Awaited<ReturnType<typeof setup>>["hook"], value: boolean) {
  await act(async () => {
    hook.result.current?.onChange(value);
  });
}

describe("useAppLockSetting", () => {
  it("turns the lock on after the device check and saves it at once", async () => {
    const { hook, onSaved, requestChange, setAppLockEnabled, storage } = await setup();
    expect(hook.result.current).toEqual(
      expect.objectContaining({ enabled: false, label: "App lock", stateText: "Ovumcy opens without a lock." }),
    );

    await toggle(hook, true);

    expect(requestChange).toHaveBeenCalledWith(true, "Turn on app lock");
    const profile = await storage.readProfileRecord();
    expect(profile.appLockEnabled).toBe(true);
    expect(profile.lastPeriodStart).toBe("2026-05-01");
    expect(setAppLockEnabled).toHaveBeenCalledWith(true);
    expect(onSaved).toHaveBeenCalledWith(true);
  });

  it("ignores a change to the value already set, and a second change while one is open", async () => {
    const { hook, requestChange } = await setup();

    await toggle(hook, false);
    expect(requestChange).not.toHaveBeenCalled();

    await act(async () => {
      hook.result.current?.onChange(true);
      hook.result.current?.onChange(true);
    });
    expect(requestChange).toHaveBeenCalledTimes(1);
  });

  it("asks the device before turning the lock off", async () => {
    const { hook, requestChange, storage } = await setup({ appLockEnabled: true });
    expect(hook.result.current?.stateText).toBe(
      "Ovumcy locks when it opens or goes to the background.",
    );

    await toggle(hook, false);

    expect(requestChange).toHaveBeenCalledWith(false, "Turn off app lock");
    expect((await storage.readProfileRecord()).appLockEnabled).toBe(false);
  });

  it.each([
    ["unavailable", "Set up a passcode or biometrics on this phone to use app lock."],
    ["lockout", "Biometrics are temporarily locked. Try again to enter your phone's passcode."],
    ["failed", "App lock was not changed: the phone could not confirm it's you."],
  ] as const)("changes nothing when the check answers %s", async (reason, message) => {
    const { hook, onSaved, setAppLockEnabled, storage } = await setup({
      outcome: { allowed: false, reason },
    });

    await toggle(hook, true);

    expect(hook.result.current?.errorMessage).toBe(message);
    expect((await storage.readProfileRecord()).appLockEnabled).toBe(false);
    expect(setAppLockEnabled).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("changes nothing and says nothing when the prompt is cancelled", async () => {
    const { hook, setAppLockEnabled, storage } = await setup({
      outcome: { allowed: false, reason: "cancelled" },
    });

    await toggle(hook, true);

    expect(hook.result.current?.errorMessage).toBe("");
    expect((await storage.readProfileRecord()).appLockEnabled).toBe(false);
    expect(setAppLockEnabled).not.toHaveBeenCalled();
  });

  it("keeps the old value when the save fails", async () => {
    const { hook, setAppLockEnabled, storage } = await setup();
    jest.spyOn(storage, "updateProfileRecord").mockRejectedValueOnce(new Error("disk"));

    await toggle(hook, true);

    expect(hook.result.current?.errorMessage).toBe("App lock could not be saved. Try again.");
    expect(setAppLockEnabled).not.toHaveBeenCalled();
  });

  it("offers no lock on web", async () => {
    const { hook } = await setup({ platformOS: "web" });
    expect(hook.result.current).toBeNull();
  });
});
