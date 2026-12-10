import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  acknowledgeUnreadableEntriesNotice,
  buildUnreadableEntriesNoticeMessage,
  loadUnreadableEntriesNoticeMessage,
} from "./unreadable-entries-notice-service";

describe("unreadable-entries-notice-service", () => {
  it("names a removed pregnancy record and a removed postpartum record apart from other entries", () => {
    expect(
      buildUnreadableEntriesNoticeMessage(
        { entries: true, pregnancy: false, postpartum: false },
        "en",
      ),
    ).toBe("Some entries on this device could not be read and were removed.");
    expect(
      buildUnreadableEntriesNoticeMessage(
        { entries: false, pregnancy: true, postpartum: true },
        "en",
      ),
    ).toBe(
      "Some entries on this device could not be read and were removed. A pregnancy record was among them. If you are pregnant, start pregnancy tracking again: until then, cycle predictions are shown. A postpartum record was among them.",
    );
  });

  it("shows nothing when the mark cannot be read, and keeps it", async () => {
    const storage = createLocalAppStorageMock({
      readUnreadableEntriesNotice: jest.fn().mockRejectedValue(new Error("busy")),
    });

    await expect(loadUnreadableEntriesNoticeMessage(storage, "en")).resolves.toBeNull();
    expect(storage.clearUnreadableEntriesNotice).not.toHaveBeenCalled();
  });

  it("absorbs a failed clear, so the notice is shown again later", async () => {
    const storage = createLocalAppStorageMock({
      clearUnreadableEntriesNotice: jest.fn().mockRejectedValue(new Error("busy")),
    });

    await expect(acknowledgeUnreadableEntriesNotice(storage)).resolves.toBeUndefined();
  });
});
