import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";

const NEUTRAL_LABEL = "device";

/**
 * What `POST /sync/devices` gets as the name of this device. Under protocol v2 the
 * name goes out only encrypted, in the list of devices, so the field carries the same
 * word for everyone. It is not left out: servers before ovumcy-sync-community#377
 * refuse that, and take 2 to 64 bytes.
 */
export function wireDeviceLabel(deviceLabel: string): string {
  return PROTOCOL_V2_ENABLED ? NEUTRAL_LABEL : deviceLabel;
}

/**
 * The name to show for a sign-in: empty for that word, which nobody typed. Such rows
 * differ only by when they were last seen. A mix-up removes a sign-in, which can be made
 * again: it takes no device off the signed list and changes no key.
 */
export function shownDeviceLabel(wireLabel: string): string {
  const label = wireLabel.trim();
  return PROTOCOL_V2_ENABLED && label === NEUTRAL_LABEL ? "" : label;
}
