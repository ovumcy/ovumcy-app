import {
  holdAccountChangeRecoveryPhrase,
  readPendingAccountChangeRecoveryPhrase,
} from "../sync/account-change-recovery-phrase";
import * as confirmedPhraseKeys from "../sync/confirmed-phrase-keys";
import * as guestAcceptRetryKey from "../sync/guest-accept-retry-key";
import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { createSyncSecretsRecord } from "./sync-crypto";
import { clearWipeScopeSecrets } from "./wipe-scope-secrets";

describe("clearWipeScopeSecrets", () => {
  it("drops an unrevealed account-change recovery phrase from memory", async () => {
    const fresh = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:05:00.000Z"));
    const secrets = { ...fresh.record, recoveryPhraseUnrevealed: true as const };
    const secretStore = createSyncSecretStoreMock(secrets);
    holdAccountChangeRecoveryPhrase(fresh.recoveryPhrase, secrets.masterKeyHex);

    await clearWipeScopeSecrets(
      { clearSyncSecrets: jest.fn().mockResolvedValue(undefined) },
      {
        certPinStore: { clearAll: jest.fn().mockResolvedValue(undefined) },
        deviceKeyStore: { clearDeviceKeys: jest.fn().mockResolvedValue(undefined) },
        entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
        partnerShareSecretStore: {
          clearPartnerShareSecrets: jest.fn().mockResolvedValue(undefined),
        },
      },
    );

    // The record is left in place on purpose: only the in-memory copy is tested.
    await expect(readPendingAccountChangeRecoveryPhrase(secretStore)).resolves.toBeNull();
  });

  it("forgets the keys of a confirmed recovery phrase", async () => {
    const spy = jest.spyOn(confirmedPhraseKeys, "dropConfirmedPhraseKeys");
    const done = jest.fn().mockResolvedValue(undefined);

    await clearWipeScopeSecrets(
      { clearSyncSecrets: done },
      {
        certPinStore: { clearAll: done },
        deviceKeyStore: { clearDeviceKeys: done },
        entitlementTokenStore: { clearEntitlementToken: done },
        partnerShareSecretStore: { clearPartnerShareSecrets: done },
      },
    );

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("forgets the kept guest-accept retry key", async () => {
    const spy = jest.spyOn(guestAcceptRetryKey, "clearGuestAcceptRetryKey");

    await clearWipeScopeSecrets(
      { clearSyncSecrets: jest.fn().mockResolvedValue(undefined) },
      {
        certPinStore: { clearAll: jest.fn().mockResolvedValue(undefined) },
        deviceKeyStore: { clearDeviceKeys: jest.fn().mockResolvedValue(undefined) },
        entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
        partnerShareSecretStore: {
          clearPartnerShareSecrets: jest.fn().mockResolvedValue(undefined),
        },
      },
    );

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("advances the sync wipe epoch before the clears and again after them", async () => {
    const start = readSyncWipeEpoch();
    let duringClear: number | null = null;

    await clearWipeScopeSecrets(
      {
        clearSyncSecrets: jest.fn().mockImplementation(async () => {
          duringClear = readSyncWipeEpoch();
        }),
      },
      {
        certPinStore: { clearAll: jest.fn().mockResolvedValue(undefined) },
        deviceKeyStore: { clearDeviceKeys: jest.fn().mockResolvedValue(undefined) },
        entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
        partnerShareSecretStore: {
          clearPartnerShareSecrets: jest.fn().mockResolvedValue(undefined),
        },
      },
    );

    expect(duringClear).not.toBeNull();
    expect(duringClear).not.toBe(start);
    expect(readSyncWipeEpoch()).not.toBe(duringClear);
  });

  it("advances the sync wipe epoch after the clears even when one throws", async () => {
    let duringClear: number | null = null;

    await expect(
      clearWipeScopeSecrets(
        {
          clearSyncSecrets: jest.fn().mockImplementation(async () => {
            duringClear = readSyncWipeEpoch();
            throw new Error("secure store unavailable");
          }),
        },
        {
          certPinStore: { clearAll: jest.fn().mockResolvedValue(undefined) },
          deviceKeyStore: { clearDeviceKeys: jest.fn().mockResolvedValue(undefined) },
          entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
          partnerShareSecretStore: {
            clearPartnerShareSecrets: jest.fn().mockResolvedValue(undefined),
          },
        },
      ),
    ).rejects.toThrow("secure store unavailable");

    expect(readSyncWipeEpoch()).not.toBe(duringClear);
  });
});
