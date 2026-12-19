import { Platform } from "react-native";

// jest-expo defaults Platform.OS to ios, and the endpoint policy refuses
// plaintext http to a LAN host on iOS and Android alike. A suite that saves a
// self-hosted endpoint such as http://192.168.1.20:8080 runs as web, where that
// classification is observable; the native refusals are pinned in
// sync-endpoint-policy.test.ts with an explicit platform. Call once at the top
// level of the suite file.
export function runAsWebPlatform(): void {
  const originalPlatformOS = Platform.OS;
  beforeAll(() => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
  });
  afterAll(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOS,
    });
  });
}
