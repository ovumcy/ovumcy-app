/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories
   must lazily require() their targets; jest hoists jest.mock above imports. */

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@react-native-community/datetimepicker", () => {
  const React = require("react");
  const { View } = require("react-native");

  function MockDateTimePicker(
    props: Record<string, unknown> & { testID?: string },
  ) {
    return React.createElement(View, {
      ...props,
      testID: props.testID || "mock-date-picker",
    });
  }
  return Object.assign(MockDateTimePicker, {
    DateTimePickerAndroid: { dismiss: jest.fn().mockResolvedValue(false) },
  });
});

jest.mock("@react-native-community/slider", () => {
  const React = require("react");
  const { View } = require("react-native");

  return function MockSlider(props: Record<string, unknown>) {
    return React.createElement(View, props);
  };
});

jest.mock("expo-notifications", () => ({
  AndroidImportance: {
    DEFAULT: "DEFAULT",
  },
  AndroidNotificationVisibility: {
    PRIVATE: 2,
  },
  SchedulableTriggerInputTypes: {
    DAILY: "daily",
    DATE: "date",
  },
  IosAuthorizationStatus: {
    PROVISIONAL: 3,
  },
  getPermissionsAsync: jest.fn(async () => ({
    granted: true,
    ios: { status: 3 },
  })),
  requestPermissionsAsync: jest.fn(async () => ({
    granted: true,
    ios: { status: 3 },
  })),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  dismissNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => "notification-1"),
  setNotificationChannelAsync: jest.fn(async () => undefined),
}));

// No store in Jest: every call rejects, so module ownership resolves to
// "not owned" unless a test injects its own source or store client.
jest.mock("expo-iap", () => {
  const unavailable = () =>
    jest.fn(async () => {
      throw new Error("expo-iap is not available in Jest");
    });

  return {
    fetchProducts: unavailable(),
    finishTransaction: unavailable(),
    getAvailablePurchases: unavailable(),
    initConnection: unavailable(),
    requestPurchase: unavailable(),
  };
});

// The native fetch module has no Node implementation; tests stub
// globalThis.fetch, so expo/fetch resolves to it at call time.
jest.mock("expo/fetch", () => ({
  fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
}));

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");

  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const frame = { x: 0, y: 0, width: 390, height: 844 };

  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
    SafeAreaConsumer: ({
      children,
    }: {
      children: (value: typeof insets) => React.ReactNode;
    }) => children(insets),
    SafeAreaView: ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => React.createElement(View, props, children),
    initialWindowMetrics: {
      frame,
      insets,
    },
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => frame,
  };
});
