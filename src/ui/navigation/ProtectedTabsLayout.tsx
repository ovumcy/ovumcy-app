import type { BottomTabBarButtonProps } from "expo-router/tabs";
import { Feather } from "@expo/vector-icons";
import { Redirect, Tabs } from "expo-router";
import { useEffect, useState } from "react";
import {
  AppState,
  type ColorValue,
  type OpaqueColorValue,
  Platform,
  Text,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getShellCopy } from "../../i18n/shell-copy";
import {
  appStorage,
  type EntryHref,
  resolveInitialEntryHref,
} from "../../services/app-bootstrap-service";
import { refreshManagedPartnerSharedProjectionsOnAppActive } from "../../services/managed-partner-share-refresh-service";
import type { PartnerShareSecretStore } from "../../security/partner-share-secret-store";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import {
  resolveTabBarContentHeight,
  TAB_BAR_LABEL_LINE_HEIGHT,
} from "../layout/tab-bar-metrics";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { fontScale } from "../theme/tokens";
import { GuardedTabBarButton } from "./GuardedTabBarButton";
import { TabLeaveGuardProvider } from "./TabLeaveGuardContext";

// Below this width "Einstellungen" (70px at 11px bold) no longer fits its tab.
const NARROW_WEB_TAB_BAR_WIDTH = 375;

// The tab bar hands icons a React Native ColorValue, which also admits null and
// numbers; Feather accepts only a string or a platform (opaque) colour.
function featherColor(color: ColorValue): string | OpaqueColorValue | undefined {
  return color === null || typeof color === "number" ? undefined : color;
}

type ProtectedTabsLayoutProps = {
  managedPartnerShareRefresh?:
    | typeof refreshManagedPartnerSharedProjectionsOnAppActive
    | undefined;
  now?: Date | undefined;
  partnerShareSecretStore?: PartnerShareSecretStore | undefined;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore | undefined;
};

export function ProtectedTabsLayout({
  managedPartnerShareRefresh = refreshManagedPartnerSharedProjectionsOnAppActive,
  now,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: ProtectedTabsLayoutProps) {
  const { colors, language } = useAppPreferences();
  const insets = useSafeAreaInsets();
  const { fontScale: osFontScale, width: windowWidth } = useWindowDimensions();
  // RN-web ignores `adjustsFontSizeToFit`, so on a narrow web viewport the
  // longest labels ("Einstellungen", "Календарь") would ellipsize at 11px.
  const isNarrowWebTabBar =
    Platform.OS === "web" && windowWidth < NARROW_WEB_TAB_BAR_WIDTH;
  const [entryHref, setEntryHref] = useState<EntryHref | null>(null);
  const hasCompletedOnboarding = entryHref === "/(tabs)/dashboard";
  const shellCopy = getShellCopy(language);
  const bottomInset = Platform.OS === "android"
    ? Math.max(insets.bottom, 10)
    : Math.max(insets.bottom, 8);
  const tabBarBottomPadding = Math.max(bottomInset, 10);
  // React Navigation pins the tab label on iOS 13+ (large-content viewer) and
  // scales it everywhere else, so the band only has to grow where the label
  // actually grows. See `resolveTabBarContentHeight` for the cap and why.
  const tabBarHeight =
    resolveTabBarContentHeight(osFontScale, Platform.OS !== "ios") +
    tabBarBottomPadding;
  const renderTabBarButton = (routeName: string) =>
    function renderGuardedTabBarButton(props: BottomTabBarButtonProps) {
      return <GuardedTabBarButton {...props} targetRouteName={routeName} />;
    };

  useEffect(() => {
    let isMounted = true;

    void resolveInitialEntryHref(storage, syncSecretStore).then((href) => {
      if (!isMounted) {
        return;
      }

      setEntryHref(href);
    });

    return () => {
      isMounted = false;
    };
  }, [storage, syncSecretStore]);

  useEffect(() => {
    if (!hasCompletedOnboarding) {
      return;
    }

    let isMounted = true;
    let isRefreshing = false;

    const runPartnerRefresh = async () => {
      if (!isMounted || isRefreshing) {
        return;
      }

      isRefreshing = true;
      try {
        await managedPartnerShareRefresh(
          storage,
          syncSecretStore,
          partnerShareSecretStore,
          now ?? new Date(),
        );
      } catch {
        // Best-effort refresh: keep the main app usable even if the sync path fails.
      } finally {
        isRefreshing = false;
      }
    };

    void runPartnerRefresh();
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void runPartnerRefresh();
      }
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, [
    hasCompletedOnboarding,
    managedPartnerShareRefresh,
    now,
    partnerShareSecretStore,
    storage,
    syncSecretStore,
  ]);

  if (entryHref === null) {
    return null;
  }

  if (!hasCompletedOnboarding) {
    return <Redirect href={entryHref} />;
  }

  return (
    <TabLeaveGuardProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: "transparent" },
          // The active tab is marked by the accent ink alone, as in the
          // mockups; `accessibilityState.selected` carries it to screen readers.
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarHideOnKeyboard: true,
          tabBarIconStyle: {
            marginBottom: 0,
          },
          tabBarItemStyle: {
            minHeight: 44,
            paddingHorizontal: isNarrowWebTabBar ? 0 : 4,
            paddingVertical: 2,
          },
          // The band only grows to `fontScale.dense`, so the label stops
          // scaling there and shrinks to fit instead of truncating ("Calend…")
          // or spilling past the band into the gesture bar.
          tabBarLabel: ({ children, color }) => (
            <Text
              adjustsFontSizeToFit
              allowFontScaling
              maxFontSizeMultiplier={fontScale.dense}
              minimumFontScale={0.75}
              numberOfLines={1}
              style={{
                color,
                // The item's 28pt icon box plus React Navigation's 5pt item
                // padding leave less than one line; on web the single-line
                // label would shrink to ~7px and clip its lower half.
                flexShrink: 0,
                fontSize: isNarrowWebTabBar ? 10 : 11,
                fontWeight: "700",
                lineHeight: TAB_BAR_LABEL_LINE_HEIGHT,
                textAlign: "center",
              }}
            >
              {children}
            </Text>
          ),
          tabBarStyle: {
            backgroundColor: colors.headerBg,
            borderColor: colors.headerBorder,
            borderTopWidth: 1,
            height: tabBarHeight,
            // On web the bar is a flex child of a column with tall scene
            // content; without this it shrinks to ~49px and clips its labels.
            flexShrink: 0,
            paddingBottom: tabBarBottomPadding,
            paddingHorizontal: 8,
            paddingTop: 6,
            // A solid bar with a hairline, like the web tab bar: no shadow.
            elevation: 0,
            shadowOpacity: 0,
          },
        }}
      >
        <Tabs.Screen
          name="dashboard"
          options={{
            title: shellCopy.tabs.dashboard,
            tabBarAccessibilityLabel: shellCopy.tabs.dashboard,
            tabBarButton: renderTabBarButton("dashboard"),
            tabBarIcon: ({ color, size }) => (
              <Feather color={featherColor(color)} name="rotate-cw" size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="calendar"
          options={{
            title: shellCopy.tabs.calendar,
            tabBarAccessibilityLabel: shellCopy.tabs.calendar,
            tabBarButton: renderTabBarButton("calendar"),
            tabBarIcon: ({ color, size }) => (
              <Feather color={featherColor(color)} name="calendar" size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="stats"
          options={{
            title: shellCopy.tabs.stats,
            tabBarAccessibilityLabel: shellCopy.tabs.stats,
            tabBarButton: renderTabBarButton("stats"),
            tabBarIcon: ({ color, size }) => (
              <Feather color={featherColor(color)} name="bar-chart-2" size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: shellCopy.tabs.settings,
            tabBarAccessibilityLabel: shellCopy.tabs.settings,
            tabBarButton: renderTabBarButton("settings"),
            tabBarIcon: ({ color, size }) => (
              <Feather color={featherColor(color)} name="settings" size={size} />
            ),
          }}
        />
      </Tabs>
    </TabLeaveGuardProvider>
  );
}
