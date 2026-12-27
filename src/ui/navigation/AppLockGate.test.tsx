import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { AppState, type AppStateStatus, Keyboard, Platform, Text } from "react-native";

import type { AppUnlockOutcome } from "../../security/app-lock";
import {
  AppPreferencesContextProvider,
  createAppPreferencesContextValue,
} from "../providers/AppPreferencesProvider";
import { AppLockedContext, LockAwareModal } from "./app-lock-context";
import { AppLockGate } from "./AppLockGate";
import { LockAwareDateTimePicker } from "./LockAwareDateTimePicker";

const mockPromptState = { inFlight: false, settled: [] as ((ok: boolean) => void)[] };

jest.mock("../../security/sensitive-action-auth", () => ({
  isLocalAuthenticationInFlight: () => mockPromptState.inFlight,
  subscribeLocalAuthenticationSettled: (listener: (ok: boolean) => void) => {
    mockPromptState.settled.push(listener);
    return () => {
      mockPromptState.settled = mockPromptState.settled.filter((item) => item !== listener);
    };
  },
}));

let appStateHandlers: ((state: AppStateStatus) => void)[] = [];

beforeEach(() => {
  appStateHandlers = [];
  mockPromptState.inFlight = false;
  mockPromptState.settled = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    appStateHandlers.push(handler as (state: AppStateStatus) => void);
    return {
      remove: () => {
        appStateHandlers = appStateHandlers.filter((item) => item !== handler);
      },
    } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function emitAppState(state: AppStateStatus) {
  await act(async () => {
    for (const handler of [...appStateHandlers]) {
      handler(state);
    }
  });
}

type GateOptions = {
  appLockEnabled?: boolean;
  hasCredential?: boolean;
  isReady?: boolean;
  languageOverride?: "en" | "ru";
  platformOS?: "ios" | "android" | "web";
  unlock?: jest.Mock<Promise<AppUnlockOutcome>, [string]>;
};

async function renderGate({
  appLockEnabled = true,
  hasCredential = true,
  isReady = true,
  languageOverride = "en",
  platformOS = "android",
  unlock = jest.fn<Promise<AppUnlockOutcome>, [string]>().mockResolvedValue({ unlocked: true }),
}: GateOptions = {}) {
  const deviceHasCredential = jest.fn().mockResolvedValue(hasCredential);
  const tree = (enabled: boolean, ready = isReady) => (
    <AppPreferencesContextProvider
      value={createAppPreferencesContextValue({
        appLockEnabled: enabled,
        isReady: ready,
        languageOverride,
      })}
    >
      <AppLockGate
        deviceHasCredential={deviceHasCredential}
        platformOS={platformOS}
        requestAppUnlock={unlock}
      >
        <Text testID="app-content">Day 12 of the cycle</Text>
      </AppLockGate>
    </AppPreferencesContextProvider>
  );
  const view = await render(tree(appLockEnabled));
  return {
    ...view,
    deviceHasCredential,
    rerenderWith: async (enabled: boolean, ready = isReady) => {
      await view.rerender(tree(enabled, ready));
    },
    unlock,
  };
}

async function pressUnlock() {
  await act(async () => {
    await fireEvent.press(screen.getByTestId("app-lock-unlock-button"));
  });
}

function contentIsHidden() {
  const container = screen.getByTestId("app-lock-content", { includeHiddenElements: true });
  return (
    container.props.accessibilityElementsHidden === true &&
    container.props.importantForAccessibility === "no-hide-descendants"
  );
}

describe("AppLockGate", () => {
  it("renders the app without a lock screen when app lock is off", async () => {
    await renderGate({ appLockEnabled: false });

    expect(screen.getByTestId("app-content")).toBeTruthy();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    await emitAppState("background");
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
  });

  it("dismisses the keyboard when the app locks", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    await renderGate();
    await pressUnlock();
    expect(dismiss).not.toHaveBeenCalled();

    await emitAppState("background");
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("takes an open date picker off the lock screen, also when Android refused it in the background", async () => {
    const os = Platform.OS;
    Platform.OS = "android";
    const dismiss = jest.spyOn(DateTimePickerAndroid, "dismiss").mockResolvedValue(true);
    try {
      const tree = (locked: boolean) => (
        <AppLockedContext.Provider value={locked}>
          <LockAwareDateTimePicker mode="date" testID="picker" value={new Date(2026, 2, 17)} />
        </AppLockedContext.Provider>
      );
      const view = await render(tree(false));
      expect(screen.queryByTestId("picker")).not.toBeNull();

      await view.rerender(tree(true));
      expect(screen.queryByTestId("picker")).toBeNull();
      dismiss.mockClear();
      await emitAppState("background");
      expect(dismiss).not.toHaveBeenCalled();
      dismiss.mockRejectedValueOnce(new Error("no activity"));
      await emitAppState("active");
      expect(dismiss).toHaveBeenCalledWith("date");
    } finally {
      Platform.OS = os;
    }
  });

  it("renders nothing until the stored setting has been read", async () => {
    const { rerenderWith } = await renderGate({ isReady: false });

    expect(screen.queryByTestId("app-content")).toBeNull();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();

    await rerenderWith(true, true);
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    expect(screen.queryByTestId("app-content")).toBeNull();
  });

  it("does not mount the app under the lock screen on launch", async () => {
    const { unlock } = await renderGate();

    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Ovumcy is locked" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unlock" })).toBeTruthy();
    expect(screen.getByLabelText("Ovumcy")).toBeTruthy();
    expect(screen.queryByText("Day 12 of the cycle")).toBeNull();
    expect(unlock).not.toHaveBeenCalled();

    await pressUnlock();

    expect(unlock).toHaveBeenCalledWith("Unlock Ovumcy");
    expect(screen.getByTestId("app-content")).toBeTruthy();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    expect(contentIsHidden()).toBe(false);
  });

  it("keeps the screen with a retry when the prompt is cancelled or fails", async () => {
    const unlock = jest
      .fn<Promise<AppUnlockOutcome>, [string]>()
      .mockResolvedValueOnce({ unlocked: false, reason: "cancelled" })
      .mockResolvedValueOnce({ unlocked: false, reason: "failed" })
      .mockRejectedValueOnce(new Error("native"))
      .mockResolvedValueOnce({ unlocked: true });
    await renderGate({ unlock });

    await pressUnlock();
    expect(screen.getByText("Unlock was cancelled. Tap Unlock to try again.")).toBeTruthy();
    expect(screen.queryByTestId("app-content")).toBeNull();

    await pressUnlock();
    expect(
      screen.getByText("The phone could not confirm it's you. Tap Unlock to try again."),
    ).toBeTruthy();

    await pressUnlock();
    expect(screen.queryByTestId("app-content")).toBeNull();

    await pressUnlock();
    expect(unlock).toHaveBeenCalledTimes(4);
    expect(screen.getByTestId("app-content")).toBeTruthy();
  });

  it("stays locked on a biometric lockout and points to the passcode", async () => {
    const unlock = jest
      .fn<Promise<AppUnlockOutcome>, [string]>()
      .mockResolvedValue({ unlocked: false, reason: "lockout" });
    await renderGate({ unlock });

    await pressUnlock();
    await pressUnlock();

    expect(
      screen.getByText(
        "Biometrics are temporarily locked. Tap Unlock to enter your phone's passcode.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("app-content")).toBeNull();
    expect(unlock).toHaveBeenCalledTimes(2);
  });

  it("ignores a second tap while the prompt is open", async () => {
    let finish: (outcome: AppUnlockOutcome) => void = () => {};
    const unlock = jest.fn<Promise<AppUnlockOutcome>, [string]>().mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await renderGate({ unlock });

    await pressUnlock();
    await pressUnlock();
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Waiting for the phone…" })).toBeTruthy();

    await act(async () => {
      finish({ unlocked: true });
    });
    expect(screen.getByTestId("app-content")).toBeTruthy();
  });

  it("opens as without the lock on a device with no passcode or biometrics", async () => {
    const { unlock } = await renderGate({ hasCredential: false });

    await act(async () => {});

    expect(screen.getByTestId("app-content")).toBeTruthy();
    expect(unlock).not.toHaveBeenCalled();
  });

  it("covers the mounted app and hides it from screen readers when it goes to the background", async () => {
    await renderGate();
    await pressUnlock();

    await emitAppState("background");

    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    // Still mounted (drafts survive), but out of the accessibility tree.
    expect(screen.queryByTestId("app-content")).toBeNull();
    expect(screen.getByTestId("app-content", { includeHiddenElements: true })).toBeTruthy();
    expect(contentIsHidden()).toBe(true);

    await emitAppState("active");
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();

    await pressUnlock();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    expect(contentIsHidden()).toBe(false);
  });

  it("locks on iOS as soon as the app turns inactive, before the switcher snapshot", async () => {
    await renderGate({ platformOS: "ios" });
    await pressUnlock();

    await emitAppState("inactive");

    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
  });

  it("does not lock on Android's inactive state", async () => {
    await renderGate({ platformOS: "android" });
    await pressUnlock();

    await emitAppState("inactive");

    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
  });

  it("does not lock for a system prompt, but locks when the app went to the background during a prompt that then failed", async () => {
    await renderGate();
    await pressUnlock();

    mockPromptState.inFlight = true;
    await emitAppState("inactive");
    await emitAppState("background");
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();

    mockPromptState.inFlight = false;
    await act(async () => {
      for (const listener of mockPromptState.settled) {
        listener(true);
      }
    });
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();

    mockPromptState.inFlight = true;
    await emitAppState("background");
    mockPromptState.inFlight = false;
    await act(async () => {
      for (const listener of mockPromptState.settled) {
        listener(false);
      }
    });
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
  });

  it("covers the app on iOS while a prompt is open and the app is inactive, without locking", async () => {
    await renderGate({ platformOS: "ios" });
    await pressUnlock();

    mockPromptState.inFlight = true;
    await emitAppState("inactive");
    expect(screen.getByTestId("app-lock-cover")).toBeTruthy();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    expect(contentIsHidden()).toBe(true);

    mockPromptState.inFlight = false;
    await act(async () => {
      for (const listener of mockPromptState.settled) {
        listener(true);
      }
    });
    await emitAppState("active");
    expect(screen.queryByTestId("app-lock-cover")).toBeNull();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    expect(contentIsHidden()).toBe(false);
  });

  it("keeps the cover until the lock lands when the user left during a prompt on iOS", async () => {
    await renderGate({ platformOS: "ios" });
    await pressUnlock();

    mockPromptState.inFlight = true;
    await emitAppState("inactive");
    await emitAppState("background");
    expect(screen.getByTestId("app-lock-cover")).toBeTruthy();

    mockPromptState.inFlight = false;
    await act(async () => {
      for (const listener of mockPromptState.settled) {
        listener(false);
      }
    });
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    expect(screen.queryByTestId("app-lock-cover")).toBeNull();
  });

  it("opens one prompt for two taps that land before the screen updates", async () => {
    const { unlock } = await renderGate({
      unlock: jest.fn<Promise<AppUnlockOutcome>, [string]>().mockResolvedValue({
        reason: "cancelled",
        unlocked: false,
      }),
    });
    const button = screen.getByTestId("app-lock-unlock-button");

    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });

    expect(unlock).toHaveBeenCalledTimes(1);
  });

  it("renders the app with the real device hooks when the lock is off", async () => {
    await render(
      <AppPreferencesContextProvider
        value={createAppPreferencesContextValue({ appLockEnabled: false, isReady: true })}
      >
        <AppLockGate>
          <Text testID="app-content">Day 12 of the cycle</Text>
        </AppLockGate>
      </AppPreferencesContextProvider>,
    );

    expect(screen.getByTestId("app-content")).toBeTruthy();
  });

  it("takes a lock turned on in Settings from the next background, and drops it when turned off", async () => {
    const { rerenderWith } = await renderGate({ appLockEnabled: false });

    await rerenderWith(true);
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();

    await emitAppState("background");
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();

    await rerenderWith(false);
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
    expect(contentIsHidden()).toBe(false);
  });

  it("never locks on web", async () => {
    await renderGate({ platformOS: "web" });

    expect(screen.getByTestId("app-content")).toBeTruthy();
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
  });

  it("speaks Russian", async () => {
    const unlock = jest
      .fn<Promise<AppUnlockOutcome>, [string]>()
      .mockResolvedValue({ unlocked: false, reason: "lockout" });
    await renderGate({ languageOverride: "ru", unlock });

    expect(screen.getByRole("header", { name: "Ovumcy заблокирован" })).toBeTruthy();
    await pressUnlock();
    expect(unlock).toHaveBeenCalledWith("Разблокировать Ovumcy");
    expect(screen.getByRole("button", { name: "Разблокировать" })).toBeTruthy();
    expect(
      screen.getByText(
        "Биометрия временно заблокирована. Нажмите «Разблокировать», чтобы ввести код телефона.",
      ),
    ).toBeTruthy();
  });
  it("hides the app's own modals while locked and brings them back on unlock", async () => {
    await render(
      <AppPreferencesContextProvider
        value={createAppPreferencesContextValue({ appLockEnabled: true, languageOverride: "en" })}
      >
        <AppLockGate
          deviceHasCredential={jest.fn().mockResolvedValue(true)}
          platformOS="ios"
          requestAppUnlock={jest.fn().mockResolvedValue({ unlocked: true })}
        >
          <LockAwareModal visible>
            <Text testID="dialog-content">Delete this day?</Text>
          </LockAwareModal>
        </AppLockGate>
      </AppPreferencesContextProvider>,
    );
    await pressUnlock();
    expect(screen.getByTestId("dialog-content")).toBeTruthy();

    await emitAppState("inactive");

    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    expect(screen.queryByTestId("dialog-content", { includeHiddenElements: true })).toBeNull();

    await pressUnlock();
    expect(screen.getByTestId("dialog-content")).toBeTruthy();
  });
});
