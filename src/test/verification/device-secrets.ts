import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

import { deriveRecoveryKeys } from "../../security/protocol-v2-keys";
import type { AppDevice } from "../app-device";
import type { Canary, CanaryHit, CanaryScanner } from "./canary";
import type { CapturedExchange } from "./traffic-harness";

/**
 * The phrases and keys of devices under protocol v2, as canaries. A change of the list
 * replaces some of them, so a test calls `keep` after each.
 */
export function createSecretCollector() {
  const secrets = new Map<string, Canary>();
  const add = (label: string, value: string | Uint8Array) =>
    secrets.set(`${label} ${typeof value === "string" ? value : bytesToHex(value)}`, { label, value });
  return {
    async keep(devices: readonly AppDevice[]): Promise<void> {
      for (const device of devices) {
        for (const phrase of device.shown) {
          const { signingSeed, kemSeed } = deriveRecoveryKeys(phrase);
          add("phrase", phrase);
          add("signing key of the phrase", signingSeed);
          add("sealing key of the phrase", kemSeed);
        }
        const held = await device.deviceKeyStore.readDeviceKeySeeds();
        if (held.status === "present") {
          add("signing key of a device", held.seeds.signingSeed);
          add("sealing key of a device", held.seeds.kemSeed);
          if (held.trust.epochKey) {
            add("key of the backup", held.trust.epochKey.key);
          }
        }
        const earlier = await device.secretStore.readSyncSecrets();
        if (earlier?.masterKeyHex) {
          add("key of protocol 1", hexToBytes(earlier.masterKeyHex));
        }
      }
    },
    read: (): Canary[] => [...secrets.values()],
  };
}

/** Every address, header, request and answer. */
export function scanExchanges(
  scanner: CanaryScanner,
  exchanges: readonly CapturedExchange[],
): CanaryHit[] {
  return exchanges.flatMap((exchange) => {
    const source = `${exchange.method} ${exchange.path}`;
    return [
      ...scanner.scan(`${source} url`, exchange.url),
      ...scanner.scan(`${source} headers`, JSON.stringify(exchange.headers)),
      ...scanner.scan(`${source} request`, exchange.body),
      ...scanner.scan(`${source} response`, exchange.responseBody),
    ];
  });
}
