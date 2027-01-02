import type { SyncAPIClient } from "../sync/sync-api-client";
import { createAppDevice } from "./app-device";
import { createSyncStateServer } from "./sync-state-server";

/**
 * The double of the server with what the whole app asks for beside the signed state: one
 * account, its sign-ins and its device rows. A test makes it dishonest by setting `state`
 * to an earlier one, or by standing between it and one device.
 */

const BASE_URL = "https://sync.example.test";

export function createAccountServer() {
  const server = createSyncStateServer();
  const attached = new Map<string, string>();
  let sessions = 0;
  const signIn = async () => {
    sessions += 1;
    return {
      ok: true,
      auth: {
        accountID: "account",
        sessionToken: `session ${sessions}`,
        sessionExpiresAt: "2027-01-01T00:00:00.000Z",
      },
    };
  };
  const rowOf = (deviceID: string) => ({
    deviceID,
    deviceLabel: "device",
    createdAt: "2026-03-01T00:00:00.000Z",
    lastSeenAt: "2026-03-01T00:00:00.000Z",
  });
  const account = {
    register: signIn,
    login: signIn,
    getCapabilities: async () => ({
      ok: true,
      capabilities: {
        mode: "self_hosted",
        syncEnabled: true,
        recoverySupported: true,
        protocolVersions: [1, 2],
        maxBlobBytes: 1 << 20,
        maxDevices: 5,
      },
    }),
    getSession: async () => ({
      ok: true,
      session: { login: "account", twoFactorEnabled: false },
    }),
    getRecoveryKey: async () => ({ ok: false, errorCode: "recovery_package_not_found" }),
    attachDevice: async (session: string, { deviceID }: { deviceID: string }) => {
      attached.set(deviceID, session);
      return { ok: true, device: rowOf(deviceID) };
    },
    listDevices: async () => ({ ok: true, devices: [...attached.keys()].map(rowOf) }),
    removeDevice: async (_: string, { deviceID }: { deviceID: string }) => {
      attached.delete(deviceID);
      return { ok: true };
    },
  };
  // A call that is missing here has to fail by its name, not as "no answer".
  const client = new Proxy({ ...server.api, ...account } as unknown as SyncAPIClient, {
    get(target, name) {
      const call = target[name as keyof SyncAPIClient];
      if (!call) {
        throw new Error(`the double has no ${String(name)}`);
      }
      return call;
    },
  });
  return {
    server,
    client,
    createDevice: (label: string) =>
      createAppDevice(BASE_URL, label, { createClient: () => client }),
  };
}
