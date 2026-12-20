import {
  buildShareablePartnerInviteURL,
  isPartnerInviteSecretHex,
  parsePartnerInviteLink,
  parsePartnerInviteSecretFromFragment,
  removePartnerInviteSecretFromFragment,
} from "./partner-invite-link";

const SECRET = "ab".repeat(32);

describe("buildShareablePartnerInviteURL", () => {
  it("appends the secret as the fragment of the server's URL", () => {
    expect(
      buildShareablePartnerInviteURL(
        "https://invite.ovumcy.cloud/backup-sync?invite_token=tok",
        SECRET,
      ),
    ).toBe(
      `https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    );
  });

  it("replaces any fragment the server put on its URL", () => {
    expect(
      buildShareablePartnerInviteURL(
        "https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=server-chosen",
        SECRET,
      ),
    ).toBe(
      `https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    );
  });

  it.each([
    "ovumcy://backup-sync?invite_token=tok",
    "ovumcy://backup-sync?invite_token=tok#k=server-chosen",
  ])("refuses the custom scheme for the outbound link: %s", (serverURL) => {
    expect(() => buildShareablePartnerInviteURL(serverURL, SECRET)).toThrow(
      "invalid_partner_invite",
    );
  });

  it.each([
    "https://evil.example/backup-sync?invite_token=tok",
    "https://invite.ovumcy.cloud.evil.example/backup-sync?invite_token=tok",
    "https://invite.ovumcy.cloud/other?invite_token=tok",
    "http://invite.ovumcy.cloud/backup-sync?invite_token=tok",
    "https://invite.ovumcy.cloud/backup-sync",
    "javascript:alert(1)//?invite_token=tok",
  ])("refuses a server URL outside the pinned link bases: %s", (serverURL) => {
    expect(() => buildShareablePartnerInviteURL(serverURL, SECRET)).toThrow(
      "invalid_partner_invite",
    );
  });

  it("refuses a malformed secret", () => {
    expect(() =>
      buildShareablePartnerInviteURL(
        "https://invite.ovumcy.cloud/backup-sync?invite_token=tok",
        "abc",
      ),
    ).toThrow("invalid_partner_invite");
  });
});

describe("parsePartnerInviteSecretFromFragment", () => {
  it.each([
    [`k=${SECRET}`, SECRET],
    [`#k=${SECRET}`, SECRET],
    [`a=1&k=${SECRET}`, SECRET],
    ["", ""],
    [undefined, ""],
    ["k=", ""],
    [`k=${SECRET.toUpperCase()}`, ""],
    [`k=${SECRET}0`, ""],
    [`k=${SECRET}&k=${SECRET}`, ""],
  ])("parses %p as %p", (fragment, expected) => {
    expect(parsePartnerInviteSecretFromFragment(fragment)).toBe(expected);
  });
});

describe("removePartnerInviteSecretFromFragment", () => {
  it("drops only the secret parameter", () => {
    expect(removePartnerInviteSecretFromFragment(`#a=1&k=${SECRET}&b=2`)).toBe(
      "a=1&b=2",
    );
    expect(removePartnerInviteSecretFromFragment(`#k=${SECRET}`)).toBe("");
  });
});

describe("parsePartnerInviteLink", () => {
  it("reads token and secret from a custom-scheme link", () => {
    expect(
      parsePartnerInviteLink(
        `ovumcy://backup-sync?invite_token=tok%2Bx&kept=1#k=${SECRET}`,
      ),
    ).toEqual({ inviteToken: "tok+x", inviteSecretHex: SECRET });
  });

  it("does not read a token that only appears in the fragment", () => {
    expect(
      parsePartnerInviteLink(
        `ovumcy://backup-sync#invite_token=tok&k=${SECRET}`,
      ).inviteToken,
    ).toBe("");
  });

  it("keeps a token whose percent-encoding is malformed as written", () => {
    expect(
      parsePartnerInviteLink("ovumcy://backup-sync?invite_token=tok%E0%A4%A")
        .inviteToken,
    ).toBe("tok%E0%A4%A");
  });

  it.each([
    `ovumcy://backup-sync?invite_token=tok#k=${SECRET}`,
    `ovumcy://backup-sync/?invite_token=tok#k=${SECRET}`,
    `ovumcy:///backup-sync?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud/backup-sync/?invite_token=tok#k=${SECRET}`,
  ])("reads the invite from the invite route: %s", (link) => {
    expect(parsePartnerInviteLink(link)).toEqual({
      inviteToken: "tok",
      inviteSecretHex: SECRET,
    });
  });

  it.each([
    `ovumcy://settings?invite_token=tok#k=${SECRET}`,
    `ovumcy://backup-sync/other?invite_token=tok#k=${SECRET}`,
    `ovumcy://other/backup-sync?invite_token=tok#k=${SECRET}`,
    `ovumcy://?invite_token=tok#k=${SECRET}`,
    `ovumcy://backup-syncx?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud/other?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud/i/abc123?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud/x/backup-sync?invite_token=tok#k=${SECRET}`,
    `backup-sync?invite_token=tok#k=${SECRET}`,
    `?invite_token=tok#k=${SECRET}`,
  ])("ignores the token and the secret on any other route: %s", (link) => {
    expect(parsePartnerInviteLink(link)).toEqual({
      inviteToken: "",
      inviteSecretHex: "",
    });
  });

  it.each([
    `https://evil.example/backup-sync?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud.evil.example/backup-sync?invite_token=tok#k=${SECRET}`,
    `https://evil.example/invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud@evil.example/backup-sync?invite_token=tok#k=${SECRET}`,
    `https://invite.ovumcy.cloud:8443/backup-sync?invite_token=tok#k=${SECRET}`,
    `https:///backup-sync?invite_token=tok#k=${SECRET}`,
    `https://?invite_token=tok#k=${SECRET}`,
    `https://managed.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    `http://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    `HTTP://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${SECRET}`,
    `http://evil.example/backup-sync?invite_token=tok#k=${SECRET}`,
    `evil://backup-sync?invite_token=tok#k=${SECRET}`,
    `exp://backup-sync?invite_token=tok#k=${SECRET}`,
    `ovumcy-evil://backup-sync?invite_token=tok#k=${SECRET}`,
    `javascript://backup-sync?invite_token=tok#k=${SECRET}`,
  ])(
    "ignores an invite on an unpinned host, over http or on a foreign scheme: %s",
    (link) => {
      expect(parsePartnerInviteLink(link)).toEqual({
        inviteToken: "",
        inviteSecretHex: "",
      });
    },
  );

  it("reads an invite from the pinned https host in any letter case", () => {
    expect(
      parsePartnerInviteLink(
        `HTTPS://Invite.Ovumcy.Cloud/backup-sync?invite_token=tok#k=${SECRET}`,
      ),
    ).toEqual({ inviteToken: "tok", inviteSecretHex: SECRET });
  });

  it("returns empty values for a missing link", () => {
    expect(parsePartnerInviteLink(null)).toEqual({
      inviteToken: "",
      inviteSecretHex: "",
    });
  });
});

describe("isPartnerInviteSecretHex", () => {
  it("accepts only 64 lowercase hex characters", () => {
    expect(isPartnerInviteSecretHex(SECRET)).toBe(true);
    expect(isPartnerInviteSecretHex(SECRET.slice(2))).toBe(false);
    expect(isPartnerInviteSecretHex(SECRET.toUpperCase())).toBe(false);
  });
});
