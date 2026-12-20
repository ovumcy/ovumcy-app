import { act, render, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus, Platform, Text } from "react-native";

import {
  allowScreenCaptureAsync,
  disableAppSwitcherProtectionAsync,
  enableAppSwitcherProtectionAsync,
  preventScreenCaptureAsync,
} from "expo-screen-capture";
import { useAppScreenProtection } from "./app-screen-protection";

jest.mock("expo-screen-capture", () => ({
  allowScreenCaptureAsync: jest.fn().mockResolvedValue(undefined),
  disableAppSwitcherProtectionAsync: jest.fn().mockResolvedValue(undefined),
  enableAppSwitcherProtectionAsync: jest.fn().mockResolvedValue(undefined),
  preventScreenCaptureAsync: jest.fn().mockResolvedValue(undefined),
}));

const preventMock = preventScreenCaptureAsync as jest.MockedFunction<
  typeof preventScreenCaptureAsync
>;

let appStateHandlers: ((state: AppStateStatus) => void)[] = [];

function ProtectedScreen({
  enabled,
  isDevelopment,
}: {
  enabled?: boolean;
  isDevelopment?: boolean;
}) {
  const ready = useAppScreenProtection(
    enabled,
    isDevelopment === undefined ? undefined : { isDevelopment },
  );
  return ready ? <Text testID="protected-content">protected</Text> : null;
}

async function emitAppState(state: AppStateStatus) {
  await act(async () => {
    for (const handler of appStateHandlers) {
      handler(state);
    }
  });
}

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
}

describe("useAppScreenProtection", () => {
  // The first render in a cold worker loads the renderer; keep that out of
  // the per-test timeout.
  beforeAll(async () => {
    const view = await render(<Text>warm-up</Text>);
    await view.unmount();
  }, 120_000);

  beforeEach(() => {
    jest.clearAllMocks();
    preventMock.mockResolvedValue(undefined);
    appStateHandlers = [];
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        appStateHandlers.push(handler as (state: AppStateStatus) => void);
        return {
          remove: () => {
            appStateHandlers = appStateHandlers.filter(
              (item) => item !== handler,
            );
          },
        } as unknown as ReturnType<typeof AppState.addEventListener>;
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("skips privacy protection in development", async () => {
    const view = await render(<ProtectedScreen isDevelopment />);

    expect(preventScreenCaptureAsync).not.toHaveBeenCalled();
    expect(enableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await view.unmount();

    expect(allowScreenCaptureAsync).not.toHaveBeenCalled();
    expect(disableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
  });

  it("skips privacy protection when the user turns it off", async () => {
    const view = await render(
      <ProtectedScreen enabled={false} isDevelopment={false} />,
    );

    expect(preventScreenCaptureAsync).not.toHaveBeenCalled();
    expect(enableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await view.unmount();

    expect(allowScreenCaptureAsync).not.toHaveBeenCalled();
    expect(disableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
  });

  it("enables privacy protection while the production app shell is mounted", async () => {
    const view = await render(<ProtectedScreen isDevelopment={false} />);

    expect(preventScreenCaptureAsync).toHaveBeenCalledWith(
      "ovumcy.app-screen-protection",
    );

    if (Platform.OS === "ios") {
      expect(enableAppSwitcherProtectionAsync).toHaveBeenCalledWith(0.7);
    }

    await view.unmount();

    expect(allowScreenCaptureAsync).toHaveBeenCalledWith(
      "ovumcy.app-screen-protection",
    );

    if (Platform.OS === "ios") {
      expect(disableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);
    }
  });

  it("cleans up privacy protection when the user turns it off", async () => {
    const view = await render(<ProtectedScreen isDevelopment={false} />);

    expect(preventScreenCaptureAsync).toHaveBeenCalledWith(
      "ovumcy.app-screen-protection",
    );

    await view.rerender(
      <ProtectedScreen enabled={false} isDevelopment={false} />,
    );

    expect(allowScreenCaptureAsync).toHaveBeenCalledWith(
      "ovumcy.app-screen-protection",
    );

    if (Platform.OS === "ios") {
      expect(disableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);
    }
  });

  it("draws nothing until the protection request settles", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    await render(<ProtectedScreen isDevelopment={false} />);

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("protected-content")).toBeNull();

    await act(async () => {
      pending.resolve();
    });

    expect(screen.getByTestId("protected-content")).toBeTruthy();
  });

  it("opens the gate when protection is turned off before the first request settles", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    const view = await render(<ProtectedScreen isDevelopment={false} />);
    expect(screen.queryByTestId("protected-content")).toBeNull();

    await view.rerender(
      <ProtectedScreen enabled={false} isDevelopment={false} />,
    );

    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await act(async () => {
      pending.resolve();
    });
    await view.rerender(<ProtectedScreen enabled isDevelopment={false} />);

    expect(screen.getByTestId("protected-content")).toBeTruthy();
  });

  it("retries on foreground after the bounded wait when the first call hung", async () => {
    jest.useFakeTimers();
    try {
      preventMock.mockReturnValueOnce(new Promise<void>(() => undefined));

      const view = await render(<ProtectedScreen isDevelopment={false} />);
      await act(async () => {
        jest.advanceTimersByTime(1500);
      });
      await emitAppState("active");

      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);

      await view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps a retry that started before the bounded wait in flight when the wait ends", async () => {
    jest.useFakeTimers();
    try {
      preventMock
        .mockRejectedValueOnce(new Error("denied"))
        .mockReturnValueOnce(new Promise<void>(() => undefined));

      const view = await render(<ProtectedScreen isDevelopment={false} />);
      await emitAppState("active");
      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);

      await act(async () => {
        jest.advanceTimersByTime(1500);
      });
      await emitAppState("active");

      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);

      await view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps one retry at a time when the hung first call settles late", async () => {
    jest.useFakeTimers();
    try {
      let rejectFirst: (error: Error) => void = () => undefined;
      preventMock
        .mockReturnValueOnce(
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          }),
        )
        .mockReturnValueOnce(new Promise<void>(() => undefined));

      const view = await render(<ProtectedScreen isDevelopment={false} />);
      await act(async () => {
        jest.advanceTimersByTime(1500);
      });
      await emitAppState("active");
      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);

      await act(async () => {
        rejectFirst(new Error("late"));
      });
      await emitAppState("active");

      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);

      await view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("opens the gate after a bounded wait when the request never settles", async () => {
    jest.useFakeTimers();
    try {
      preventMock.mockReturnValueOnce(new Promise<void>(() => undefined));

      const view = await render(<ProtectedScreen isDevelopment={false} />);
      expect(screen.queryByTestId("protected-content")).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(1499);
      });
      expect(screen.queryByTestId("protected-content")).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(screen.getByTestId("protected-content")).toBeTruthy();

      await view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("does not start a second request on foreground while one is in flight", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    await render(<ProtectedScreen isDevelopment={false} />);
    await emitAppState("active");

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve();
    });
  });

  it("renders after a rejected request and retries it on the next foreground", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    await render(<ProtectedScreen isDevelopment={false} />);
    expect(screen.queryByTestId("protected-content")).toBeNull();

    await act(async () => {
      pending.reject(new Error("activity not ready"));
    });

    expect(screen.getByTestId("protected-content")).toBeTruthy();
    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);

    await emitAppState("background");
    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);

    await emitAppState("active");
    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);
    expect(preventScreenCaptureAsync).toHaveBeenLastCalledWith(
      "ovumcy.app-screen-protection",
    );

    // Applied now: a later foreground asks for nothing more.
    await emitAppState("active");
    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(2);
  });

  it("keeps retrying on each foreground while the request keeps failing", async () => {
    preventMock.mockRejectedValue(new Error("unavailable"));

    await render(<ProtectedScreen isDevelopment={false} />);
    await act(async () => undefined);
    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await emitAppState("active");
    await emitAppState("active");

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(3);
  });

  it("asks for nothing on foreground once protection is applied", async () => {
    await render(<ProtectedScreen isDevelopment={false} />);
    await act(async () => undefined);

    await emitAppState("active");

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
  });

  it("stops retrying once the shell unmounts", async () => {
    preventMock.mockRejectedValue(new Error("unavailable"));

    const view = await render(<ProtectedScreen isDevelopment={false} />);
    await act(async () => undefined);
    await view.unmount();

    expect(appStateHandlers).toHaveLength(0);
    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
  });

  it("falls back to the build mode when no options are given", async () => {
    // The test build is a development build, so protection stays off.
    await render(<ProtectedScreen />);

    expect(preventScreenCaptureAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId("protected-content")).toBeTruthy();
  });

  it("skips the app switcher blur outside iOS", async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    try {
      const view = await render(<ProtectedScreen isDevelopment={false} />);
      await act(async () => undefined);

      expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
      expect(enableAppSwitcherProtectionAsync).not.toHaveBeenCalled();

      await view.unmount();

      expect(allowScreenCaptureAsync).toHaveBeenCalledTimes(1);
      expect(disableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, "OS", {
        configurable: true,
        value: original,
      });
    }
  });

  it("ignores a request that settles after the shell unmounted", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    const view = await render(<ProtectedScreen isDevelopment={false} />);
    await view.unmount();

    await act(async () => {
      pending.reject(new Error("late"));
    });

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("protected-content")).toBeNull();
  });

  it("never hides a tree already on screen when protection is turned on later", async () => {
    const pending = deferred();
    preventMock.mockReturnValueOnce(pending.promise);

    const view = await render(
      <ProtectedScreen enabled={false} isDevelopment={false} />,
    );
    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await view.rerender(<ProtectedScreen isDevelopment={false} />);

    expect(preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("protected-content")).toBeTruthy();

    await act(async () => {
      pending.resolve();
    });
  });
});
