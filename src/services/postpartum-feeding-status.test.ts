import type { PostpartumRecord } from "../models/postpartum";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { loadPregnancyModuleOwned } from "./pregnancy-entitlement-service";
import {
  applyFeedingStatusChange,
  buildPostpartumDashboardViewData,
  setPostpartumFeedingStatus,
  updatePostpartumBirthDetails,
} from "./postpartum-mode-service";

jest.mock("./pregnancy-entitlement-service", () => ({
  loadPregnancyModuleOwned: jest.fn(),
}));

const NOW = new Date(2026, 6, 10, 12, 0, 0); // 2026-07-10 local.

function activePostpartum(
  overrides: Partial<PostpartumRecord> = {},
): PostpartumRecord {
  return {
    id: "postpartum_1",
    status: "active",
    startedAt: "2026-06-01",
    modeOfDelivery: null,
    endedAt: null,
    endReason: null,
    ...overrides,
  };
}

describe("applyFeedingStatusChange", () => {
  it("appends a change dated today", () => {
    expect(
      applyFeedingStatusChange(
        [{ since: "2026-06-01", status: "exclusive" }],
        "partial",
        "2026-07-10",
        "2026-06-01",
      ),
    ).toEqual([
      { since: "2026-06-01", status: "exclusive" },
      { since: "2026-07-10", status: "partial" },
    ]);
  });

  it("replaces a same-day change and drops it when it returns to the previous status", () => {
    const entries = [
      { since: "2026-06-01", status: "exclusive" as const },
      { since: "2026-07-10", status: "partial" as const },
    ];
    expect(
      applyFeedingStatusChange(entries, "none", "2026-07-10", "2026-06-01"),
    ).toEqual([
      { since: "2026-06-01", status: "exclusive" },
      { since: "2026-07-10", status: "none" },
    ]);
    expect(
      applyFeedingStatusChange(
        entries,
        "exclusive",
        "2026-07-10",
        "2026-06-01",
      ),
    ).toEqual([{ since: "2026-06-01", status: "exclusive" }]);
  });

  it("is a no-op for the current status and never dates a change before the birth", () => {
    expect(
      applyFeedingStatusChange(
        [{ since: "2026-06-01", status: "exclusive" }],
        "exclusive",
        "2026-07-10",
        "2026-06-01",
      ),
    ).toEqual([{ since: "2026-06-01", status: "exclusive" }]);
    expect(
      applyFeedingStatusChange([], "partial", "2026-05-30", "2026-06-01"),
    ).toEqual([{ since: "2026-06-01", status: "partial" }]);
  });
});

describe("setPostpartumFeedingStatus", () => {
  it("writes the change onto the active record without an ownership check", async () => {
    const writePostpartumRecord = jest.fn().mockResolvedValue(undefined);
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(activePostpartum()),
      writePostpartumRecord,
    });

    const result = await setPostpartumFeedingStatus(storage, "exclusive", NOW);

    expect(result.ok).toBe(true);
    expect(writePostpartumRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "postpartum_1",
        feedingStatus: [{ since: "2026-07-10", status: "exclusive" }],
      }),
    );
    expect(loadPregnancyModuleOwned).not.toHaveBeenCalled();
  });

  it("reports no_active_postpartum and save_failed without throwing", async () => {
    const none = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(null),
    });
    expect(await setPostpartumFeedingStatus(none, "none", NOW)).toEqual({
      ok: false,
      errorCode: "no_active_postpartum",
    });

    const failing = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(activePostpartum()),
      writePostpartumRecord: jest.fn().mockRejectedValue(new Error("disk")),
    });
    expect(await setPostpartumFeedingStatus(failing, "none", NOW)).toEqual({
      ok: false,
      errorCode: "save_failed",
    });
  });
});

describe("updatePostpartumBirthDetails keeps the feeding status", () => {
  it("moves the status in force on the new birth date onto that date", async () => {
    const writePostpartumRecord = jest.fn().mockResolvedValue(undefined);
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(
        activePostpartum({
          feedingStatus: [
            { since: "2026-06-01", status: "exclusive" },
            { since: "2026-06-03", status: "partial" },
            { since: "2026-06-20", status: "none" },
          ],
        }),
      ),
      listPregnancyRecords: jest.fn().mockResolvedValue([]),
      writePostpartumRecord,
    });

    const result = await updatePostpartumBirthDetails(
      storage,
      { startedAt: "2026-06-05", modeOfDelivery: null },
      NOW,
    );

    expect(result.ok).toBe(true);
    expect(writePostpartumRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        startedAt: "2026-06-05",
        feedingStatus: [
          { since: "2026-06-05", status: "partial" },
          { since: "2026-06-20", status: "none" },
        ],
      }),
    );
  });
});

describe("LAM card feeding variants", () => {
  function lamCard(record: PostpartumRecord, today: string, cycle = false) {
    return buildPostpartumDashboardViewData(record, today, "en", [], cycle)
      ?.lamCard;
  }

  it("shows the general card with no note when no status was noted", () => {
    const card = lamCard(activePostpartum(), "2026-07-10");
    expect(card?.note).toBeNull();
    expect(card?.variant).toBe("general");
  });

  it("says the conditions still hold for exclusive feeding under six months", () => {
    const card = lamCard(
      activePostpartum({
        feedingStatus: [{ since: "2026-06-01", status: "exclusive" }],
      }),
      "2026-07-10",
    );
    expect(card?.variant).toBe("conditions_hold");
    expect(card?.note).toContain("still hold");
    expect(card?.note).toContain("before the first period");
  });

  it.each(["partial", "none"] as const)(
    "says the conditions no longer hold for %s feeding",
    (status) => {
      const card = lamCard(
        activePostpartum({ feedingStatus: [{ since: "2026-06-01", status }] }),
        "2026-07-10",
      );
      expect(card?.variant).toBe("conditions_changed");
      expect(card?.note).toContain("may already be returning");
      expect(card?.note).toContain("care team");
    },
  );

  it("says the conditions no longer hold once the baby reaches six months", () => {
    const record = activePostpartum({
      startedAt: "2026-01-10",
      feedingStatus: [{ since: "2026-01-10", status: "exclusive" }],
    });
    expect(lamCard(record, "2026-07-09")?.variant).toBe("conditions_hold");
    expect(lamCard(record, "2026-07-10")?.variant).toBe("conditions_changed");
  });

  it("is still superseded by the cycle-return offer whatever the status", () => {
    expect(
      lamCard(
        activePostpartum({
          feedingStatus: [{ since: "2026-06-01", status: "exclusive" }],
        }),
        "2026-07-10",
        true,
      ),
    ).toBeNull();
  });

  it("never presents LAM as protection in any locale or variant", () => {
    const records = [
      activePostpartum(),
      activePostpartum({
        feedingStatus: [{ since: "2026-06-01", status: "exclusive" }],
      }),
      activePostpartum({
        feedingStatus: [{ since: "2026-06-01", status: "none" }],
      }),
    ];
    for (const language of ["en", "ru", "de", "es", "fr", "it", "da", "ms"]) {
      for (const record of records) {
        const card = buildPostpartumDashboardViewData(
          record,
          "2026-07-10",
          language,
        )?.lamCard;
        const text = `${card?.title ?? ""} ${card?.body ?? ""} ${card?.note ?? ""}`;
        expect(text).not.toMatch(
          /\b(protected|you are safe|geschützt|защищен)/i,
        );
      }
    }
  });
});
