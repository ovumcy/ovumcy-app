import {
  createPartnerShareSecretStore,
  type PartnerShareOwnerPushState,
} from "../security/partner-share-secret-store";
import {
  isPartnerPushDue,
  markPartnerEntryRemoval,
  mergePartnerPushTriggers,
} from "./managed-partner-push-policy";

const CHECKED_AT = "2026-12-19T08:00:00.000Z";
const LONG_AFTER = Date.parse(CHECKED_AT) + 30 * 24 * 60 * 60 * 1000;
const state: PartnerShareOwnerPushState = {
  contentHex: "aa",
  checkedAtISO: CHECKED_AT,
  sharedDays: 3,
  predictionsHeld: false,
};

describe("partner push policy", () => {
  it.each([
    ["the first content of a share", undefined, {}, {}, true],
    ["unchanged content outside an opening", state, {}, {}, false],
    ["unchanged content at a deletion", state, {}, { entryRemoved: true }, false],
    ["an ordinary change outside an opening", state, { contentHex: "bb" }, {}, false],
    ["an ordinary change at an opening", state, { contentHex: "bb" }, { appOpened: true }, true],
    ["fewer shared days", state, { contentHex: "bb", sharedDays: 2 }, {}, true],
    ["predictions held", state, { contentHex: "bb", predictionsHeld: true }, {}, true],
    ["a kept deletion", { ...state, pushNow: true as const }, { contentHex: "bb" }, {}, true],
    ["a refused change", { ...state, refused: true as const }, { contentHex: "bb" }, {}, false],
    [
      "refused content at a deletion that changed nothing",
      { ...state, refused: true as const },
      {},
      { entryRemoved: true },
      false,
    ],
  ])("decides on %s", (_label, stored, content, trigger, due) => {
    expect(isPartnerPushDue(stored, { ...state, ...content }, trigger, LONG_AFTER)).toBe(due);
  });

  it("keeps what either of two merged triggers said", () => {
    expect(mergePartnerPushTriggers({ entryRemoved: true }, {})).toEqual({
      appOpened: false,
      entryRemoved: true,
    });
    expect(mergePartnerPushTriggers({ appOpened: true }, { entryRemoved: true })).toEqual({
      appOpened: true,
      entryRemoved: true,
    });
    expect(mergePartnerPushTriggers({}, { appOpened: true })).toEqual({
      appOpened: true,
      entryRemoved: false,
    });
  });

  it("keeps an unsent deletion of a share that still differs", async () => {
    let item: string | null = null;
    const store = createPartnerShareSecretStore({
      deleteItem: async () => undefined,
      getItem: async () => item,
      setItem: async (_key, value) => {
        item = value;
      },
    });
    await store.mutatePartnerShareSecrets((record) => {
      record.ownerPushStateByGrantID = {
        same: { ...state, pushNow: true },
        differs: { ...state, pushNow: true },
        ordinary: { ...state },
      };
    });

    await markPartnerEntryRemoval(
      store,
      new Map([
        ["same", false],
        ["differs", true],
        ["ordinary", true],
        ["never-sent", true],
      ]),
      false,
      store.readPartnerShareClearEpoch(),
    );

    expect((await store.readPartnerShareSecrets()).ownerPushStateByGrantID).toEqual({
      same: state,
      differs: { ...state, pushNow: true },
      ordinary: state,
    });
  });
});
