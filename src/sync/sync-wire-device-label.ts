import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";

/**
 * What `POST /sync/devices` gets as the name of this device. Under protocol v2 the
 * name goes out only encrypted, in the list of devices, so the field carries the same
 * word for everyone. It is not left out: servers before ovumcy-sync-community#377
 * refuse that, and take 2 to 64 bytes.
 */
export function wireDeviceLabel(deviceLabel: string): string {
  return PROTOCOL_V2_ENABLED ? "device" : deviceLabel;
}
