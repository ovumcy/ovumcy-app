// The provisioning URI comes from the sync server. It is handed to the OS only
// when it is a plain `otpauth://totp/` link whose `secret` is exactly the
// enrollment secret the screen already shows, so a hostile server cannot make
// the app open an arbitrary URL or hand an authenticator a different secret.
const OTPAUTH_TOTP_PATTERN = /^otpauth:\/\/totp\/[^?#\s]+\?[^#\s]+$/i;
const BASE32_SECRET_PATTERN = /^[A-Z2-7]+$/;

function normalizeSecret(value: string): string {
  return value.replace(/[\s=-]/g, "").toUpperCase();
}

export function resolveAuthenticatorHandoffURI(enrollment: {
  secretBase32: string;
  provisioningURI: string;
}): string | null {
  const uri = enrollment.provisioningURI;
  if (!OTPAUTH_TOTP_PATTERN.test(uri) || /[\u0000-\u001f\u007f]/.test(uri)) {
    return null;
  }
  const expected = normalizeSecret(enrollment.secretBase32);
  if (!BASE32_SECRET_PATTERN.test(expected)) {
    return null;
  }

  const query = uri.slice(uri.indexOf("?") + 1);
  const secrets: string[] = [];
  for (const pair of query.split("&")) {
    const separator = pair.indexOf("=");
    const name = separator === -1 ? pair : pair.slice(0, separator);
    if (name.toLowerCase() !== "secret") {
      continue;
    }
    let value: string;
    try {
      value = decodeURIComponent(separator === -1 ? "" : pair.slice(separator + 1));
    } catch {
      return null;
    }
    secrets.push(value);
  }

  const given = (secrets[0] ?? "").replace(/=+$/, "").toUpperCase();
  if (secrets.length !== 1 || given !== expected) {
    return null;
  }
  return uri;
}
