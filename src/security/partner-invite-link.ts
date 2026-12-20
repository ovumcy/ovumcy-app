// The invite secret travels only in the link fragment, which no HTTP request
// carries, so neither the managed cloud nor the invite host receives it.
// Dependency-free on purpose: the web scrub imports this before app boot.
const INVITE_SECRET_FRAGMENT_PARAM = "k";
const INVITE_SECRET_HEX_PATTERN = /^[0-9a-f]{64}$/;

export function isPartnerInviteSecretHex(value: string): boolean {
  return INVITE_SECRET_HEX_PATTERN.test(value);
}

// The only base that may carry the secret outward: the verified app-link host
// in app.json. A custom scheme has no domain verification, so any installed app
// can claim it and read the fragment; the server mints the invite URL, so a
// server-chosen host would also let the page it serves read the fragment.
// Inbound parsing (`parsePartnerInviteLink`) also accepts the app's own custom
// scheme, which is how the OS hands a tapped `ovumcy://` link to the app.
const PARTNER_INVITE_LINK_BASES = ["https://invite.ovumcy.cloud/backup-sync"];

/**
 * Builds the link the owner shares. Refuses a server URL outside the pinned
 * link base (including the custom scheme), and drops any fragment the server put on it: the fragment is
 * client-controlled and carries only the secret.
 */
export function buildShareablePartnerInviteURL(
  serverInviteURL: string,
  inviteSecretHex: string,
): string {
  if (!isPartnerInviteSecretHex(inviteSecretHex)) {
    throw new Error("invalid_partner_invite");
  }
  const hashIndex = serverInviteURL.indexOf("#");
  const base =
    hashIndex === -1 ? serverInviteURL : serverInviteURL.slice(0, hashIndex);
  const queryIndex = base.indexOf("?");
  if (
    queryIndex === -1 ||
    !PARTNER_INVITE_LINK_BASES.includes(base.slice(0, queryIndex))
  ) {
    throw new Error("invalid_partner_invite");
  }
  return `${base}#${INVITE_SECRET_FRAGMENT_PARAM}=${inviteSecretHex}`;
}

/**
 * Reads the invite secret from a fragment (with or without the leading `#`).
 * Returns "" unless exactly one well-formed `k` is present.
 */
export function parsePartnerInviteSecretFromFragment(
  fragment: string | null | undefined,
): string {
  const raw = (fragment ?? "").replace(/^#/, "");
  const values = raw
    .split("&")
    .filter((part) => part.startsWith(`${INVITE_SECRET_FRAGMENT_PARAM}=`))
    .map((part) => part.slice(INVITE_SECRET_FRAGMENT_PARAM.length + 1));
  const value = values.length === 1 ? (values[0] as string) : "";
  return isPartnerInviteSecretHex(value) ? value : "";
}

export function fragmentCarriesPartnerInviteSecret(fragment: string): boolean {
  return fragment
    .replace(/^#/, "")
    .split("&")
    .some((part) => part.startsWith(`${INVITE_SECRET_FRAGMENT_PARAM}=`));
}

/**
 * Strips the `k` parameter from a fragment, keeping any other parameters.
 * Returns the fragment without the leading `#` ("" when nothing remains).
 */
export function removePartnerInviteSecretFromFragment(fragment: string): string {
  return fragment
    .replace(/^#/, "")
    .split("&")
    .filter(
      (part) =>
        part.length > 0 && !part.startsWith(`${INVITE_SECRET_FRAGMENT_PARAM}=`),
    )
    .join("&");
}

/**
 * Reads the invite token and secret from a raw link. Parsed by hand rather
 * than with `URL`, because custom-scheme links (`ovumcy://…`) are not
 * reliably parsed by the React Native URL implementation.
 */
export function parsePartnerInviteLink(link: string | null | undefined): {
  inviteToken: string;
  inviteSecretHex: string;
} {
  const raw = link ?? "";
  const hashIndex = raw.indexOf("#");
  const beforeHash = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : raw.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf("?");
  const query = queryIndex === -1 ? "" : beforeHash.slice(queryIndex + 1);

  // SF-0028: only the documented invite route carries an invite; the same
  // parameters on any other route are ignored, secret included.
  if (!isInviteRoute(queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex))) {
    return { inviteToken: "", inviteSecretHex: "" };
  }

  let inviteToken = "";
  for (const part of query.split("&")) {
    if (part.startsWith("invite_token=")) {
      inviteToken = safeDecode(part.slice("invite_token=".length)).trim();
      break;
    }
  }

  return {
    inviteToken,
    inviteSecretHex: parsePartnerInviteSecretFromFragment(fragment),
  };
}

const INVITE_ROUTE_SEGMENT = "backup-sync";
// Must match `expo.scheme` in app.json; http and every other scheme are refused.
const APP_LINK_SCHEME = "ovumcy";

// Hosts an https link may carry an invite from: exactly the pinned link
// base's host. That host serves a static fallback page, not the web build (see
// docs/deep-link-hosting/hosting-notes.md); the web scrub reads the invite from
// the address bar of whichever origin serves the web build, not through this parser.
const PARTNER_INVITE_LINK_HOSTS = PARTNER_INVITE_LINK_BASES.map((base) =>
  (/^https:\/\/([^/?#]+)/.exec(base)?.[1] ?? "").toLowerCase(),
);

// `ovumcy://backup-sync` carries the route as its host; the https link carries
// it as the path after the pinned host. Both reduce to the single segment below.
function isInviteRoute(linkWithoutQuery: string): boolean {
  const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(linkWithoutQuery);
  if (!schemeMatch) {
    return false;
  }
  const scheme = (schemeMatch[1] as string).toLowerCase();
  const rest = linkWithoutQuery.slice(schemeMatch[0].length);
  const segments = rest.split("/").filter((segment) => segment.length > 0);
  if (scheme === "https") {
    const host = rest.startsWith("/") ? "" : (segments.shift() ?? "");
    if (!PARTNER_INVITE_LINK_HOSTS.includes(host.toLowerCase())) {
      return false;
    }
  } else if (scheme !== APP_LINK_SCHEME) {
    return false;
  }
  return segments.length === 1 && segments[0] === INVITE_ROUTE_SEGMENT;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}
