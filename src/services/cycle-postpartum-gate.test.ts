import { createPostpartumRecord } from "../models/postpartum";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import { readLatestBirthDate, resolveLatestBirthDate } from "./cycle-postpartum-gate";

describe("resolveLatestBirthDate", () => {
  it("takes the latest of birth-ended pregnancies and every postpartum start", () => {
    expect(
      resolveLatestBirthDate(
        [endedPregnancy("birth", "2025-01-10"), endedPregnancy("birth", "2026-02-01")],
        [endedPostpartum("2025-01-10"), createPostpartumRecord({ startedAt: "2026-03-05" })],
      ),
    ).toBe("2026-03-05");
  });

  it("ignores loss and other endings, and an active pregnancy", () => {
    expect(
      resolveLatestBirthDate(
        [
          endedPregnancy("loss", "2026-03-01"),
          endedPregnancy("other", "2026-03-02"),
          { status: "active", endedAt: null, endReason: null },
        ],
        [],
      ),
    ).toBeNull();
  });
});

describe("readLatestBirthDate", () => {
  it("reads both lists when the caller read neither", async () => {
    const storage = createLocalAppStorageMock({
      listPregnancyRecords: jest.fn().mockResolvedValue([endedPregnancy("birth", "2026-03-01")]),
      listPostpartumRecords: jest.fn().mockResolvedValue([endedPostpartum("2026-02-01")]),
    });

    await expect(readLatestBirthDate(storage, null)).resolves.toBe("2026-03-01");
  });

  it("reuses the lists the caller already read", async () => {
    const storage = createLocalAppStorageMock();

    await expect(
      readLatestBirthDate(storage, {
        pregnancies: [],
        postpartumRecords: [endedPostpartum("2026-02-01")],
      }),
    ).resolves.toBe("2026-02-01");
    expect(storage.listPregnancyRecords).not.toHaveBeenCalled();
    expect(storage.listPostpartumRecords).not.toHaveBeenCalled();
  });
});
