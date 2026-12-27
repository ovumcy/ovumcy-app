import { Feather } from "@expo/vector-icons";
import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Dimensions, Platform, Text, View } from "react-native";

import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { TAB_BAR_BASE_CONTENT_HEIGHT } from "../layout/tab-bar-metrics";
import { ProtectedTabsLayout } from "./ProtectedTabsLayout";

const mockReact = React;
const mockText = Text;
const mockView = View;

jest.mock("expo-router", () => {
  function Redirect({ href }: { href: string }) {
    return mockReact.createElement(
      mockText,
      { testID: "protected-tabs-redirect" },
      href,
    );
  }

  function Tabs({
    children,
    screenOptions,
  }: {
    children?: React.ReactNode;
    screenOptions?: {
      tabBarStyle?: { height?: number; flexShrink?: number };
      tabBarItemStyle?: { paddingHorizontal?: number };
      tabBarLabel?: (props: {
        children: string;
        color: string;
        focused: boolean;
        position: string;
      }) => React.ReactNode;
    };
  }) {
    return mockReact.createElement(
      mockView,
      {
        testID: "protected-tabs",
        // Surfaces the tab-bar geometry the layout computed so the font-scale
        // behaviour is assertable without a real navigator.
        accessibilityValue: { now: screenOptions?.tabBarStyle?.height ?? 0 },
        accessibilityHint: String(screenOptions?.tabBarStyle?.flexShrink),
        accessibilityLabel: String(
          screenOptions?.tabBarItemStyle?.paddingHorizontal,
        ),
      },
      screenOptions?.tabBarLabel?.({
        children: "Sample label",
        color: "#000",
        focused: false,
        position: "below-icon",
      }),
      children,
    );
  }

  Tabs.Screen = function MockTabsScreen({
    name,
    options,
  }: {
    name: string;
    options?: {
      title?: string;
      tabBarAccessibilityLabel?: string;
      tabBarIcon?: (props: { color: string; focused: boolean; size: number }) => React.ReactNode;
    };
  }) {
    return mockReact.createElement(
      mockView,
      null,
      mockReact.createElement(
        mockText,
        {
          testID: `protected-tab-${name}`,
          accessibilityLabel: options?.tabBarAccessibilityLabel,
        },
        options?.title ?? name,
      ),
      mockReact.createElement(
        mockView,
        { testID: `protected-tab-icon-${name}` },
        options?.tabBarIcon?.({ color: "#000", focused: false, size: 24 }),
      ),
    );
  };

  return {
    Redirect,
    Tabs,
    usePathname: () => "/dashboard",
  };
});

function createStorageMock(hasCompletedOnboarding: boolean) {
  return createLocalAppStorageMock({
    readBootstrapState: jest.fn().mockResolvedValue({
      hasCompletedOnboarding,
      profileVersion: 2,
      incompleteOnboardingStep: hasCompletedOnboarding ? null : 1,
    }),
  });
}

describe("ProtectedTabsLayout", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("redirects to onboarding while local setup is incomplete", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(false)} />);

    await waitFor(() =>
      expect(screen.getByTestId("protected-tabs-redirect")).toHaveTextContent(
        "/onboarding",
      ),
    );
  });

  it("redirects a partner without a diary to the shared view, not the setup", async () => {
    await render(
      <ProtectedTabsLayout
        storage={createStorageMock(false)}
        syncSecretStore={createSyncSecretStoreMock({
          managedAuthSessionToken: "guest-session-1",
        } as never)}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("protected-tabs-redirect")).toHaveTextContent(
        "/backup-sync",
      ),
    );
  });

  it("renders protected tabs once onboarding is completed", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    await waitFor(() => expect(screen.getByTestId("protected-tabs")).toBeTruthy());
    expect(screen.getByTestId("protected-tab-dashboard")).toBeTruthy();
    expect(screen.getByTestId("protected-tab-calendar")).toBeTruthy();
    expect(screen.getByTestId("protected-tab-stats")).toBeTruthy();
    expect(screen.getByTestId("protected-tab-settings")).toBeTruthy();
  });

  it("marks the Today tab with the cycle icon", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    const icon = await screen.findByTestId("protected-tab-icon-dashboard");
    const glyph = String.fromCodePoint(Number(Feather.glyphMap["rotate-cw"]));

    expect(within(icon).getByText(glyph)).toBeTruthy();
  });

  it("keeps the tab bar from shrinking below its band on web", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    const tabs = await screen.findByTestId("protected-tabs");

    expect(tabs.props.accessibilityHint).toBe("0");
  });

  it("caps the tab label's font scale at the band's ceiling and shrinks instead of truncating", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    const label = await screen.findByText("Sample label");

    expect(label.props.maxFontSizeMultiplier).toBe(1.3);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
    expect(label.props.numberOfLines).toBe(1);
  });

  it("keeps the tab label from shrinking below its line height on web", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    const label = await screen.findByText("Sample label");

    expect(label).toHaveStyle({ flexShrink: 0, lineHeight: 13 });
  });

  it.each([
    [320, 10, 0],
    [375, 11, 4],
  ])(
    "fits the tab labels on a %ipx web viewport without ellipsis",
    async (width, fontSize, itemPadding) => {
      const originalOS = Platform.OS;
      Object.defineProperty(Platform, "OS", { value: "web", writable: true });
      jest.spyOn(Dimensions, "get").mockReturnValue({
        fontScale: 1,
        height: 700,
        scale: 1,
        width,
      });

      try {
        await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

        const label = await screen.findByText("Sample label");
        const tabs = screen.getByTestId("protected-tabs");

        expect(label).toHaveStyle({ fontSize });
        expect(tabs.props.accessibilityLabel).toBe(String(itemPadding));
      } finally {
        Object.defineProperty(Platform, "OS", {
          value: originalOS,
          writable: true,
        });
      }
    },
  );

  it("keeps the native tab label at 11px on a narrow phone, where it shrinks to fit itself", async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", writable: true });
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 1,
      height: 700,
      scale: 2,
      width: 320,
    });

    try {
      await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

      expect(await screen.findByText("Sample label")).toHaveStyle({ fontSize: 11 });
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        writable: true,
      });
    }
  });

  it("labels each tab with its title for screen readers (no leading separator)", async () => {
    await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

    await waitFor(() => expect(screen.getByTestId("protected-tabs")).toBeTruthy());

    for (const name of ["dashboard", "calendar", "stats", "settings"]) {
      const tab = screen.getByTestId(`protected-tab-${name}`);
      expect(tab.props.accessibilityLabel).toBeTruthy();
      expect(tab.props.accessibilityLabel).toBe(tab.props.children);
    }
  });

  it("grows the tab band when the OS font scale enlarges the tab labels", async () => {
    // Android (and web) scale the tab label with the system font size; the band
    // is a constant 56pt otherwise, so the label would clip against the icon.
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", writable: true });
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 2,
      height: 844,
      scale: 3,
      width: 390,
    });

    try {
      await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

      await waitFor(() =>
        expect(screen.getByTestId("protected-tabs")).toBeTruthy(),
      );

      const height = screen.getByTestId("protected-tabs").props
        .accessibilityValue.now as number;
      expect(height).toBeGreaterThan(TAB_BAR_BASE_CONTENT_HEIGHT);
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        writable: true,
      });
    }
  });

  it("keeps the tab band at its base height on iOS, where the label does not scale", async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "ios", writable: true });
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 2,
      height: 844,
      scale: 3,
      width: 390,
    });

    try {
      await render(<ProtectedTabsLayout storage={createStorageMock(true)} />);

      await waitFor(() =>
        expect(screen.getByTestId("protected-tabs")).toBeTruthy(),
      );

      // 56pt band plus the minimum bottom padding the layout always applies.
      const height = screen.getByTestId("protected-tabs").props
        .accessibilityValue.now as number;
      expect(height).toBe(TAB_BAR_BASE_CONTENT_HEIGHT + 10);
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        writable: true,
      });
    }
  });

  it("refreshes managed partner projections on mount and app foreground", async () => {
    const refresh = jest.fn().mockResolvedValue({
      skipped: true,
      syncedCount: 0,
    });
    let appStateChangeHandler: ((state: string) => void) | null = null;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
      appStateChangeHandler = handler as (state: string) => void;
      return {
        remove: jest.fn(),
      } as ReturnType<typeof AppState.addEventListener>;
    });

    await render(
      <ProtectedTabsLayout
        storage={createStorageMock(true)}
        managedPartnerShareRefresh={refresh}
        now={new Date("2026-04-06T10:00:00.000Z")}
      />,
    );

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

    await act(() => {
      appStateChangeHandler?.("active");
    });

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });
});
