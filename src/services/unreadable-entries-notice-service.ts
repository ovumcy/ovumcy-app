import { getUnreadableEntriesCopy } from "../i18n/unreadable-entries-copy";
import type {
  LocalAppStorage,
  UnreadableEntriesNotice,
} from "../storage/local/storage-contract";

export function buildUnreadableEntriesNoticeMessage(
  notice: UnreadableEntriesNotice,
  language: string,
): string {
  const copy = getUnreadableEntriesCopy(language);
  return [
    copy.removed,
    notice.pregnancy ? copy.pregnancyRemoved : null,
    notice.postpartum ? copy.postpartumRemoved : null,
  ]
    .filter((line): line is string => line !== null)
    .join(" ");
}

// A failed read shows nothing now; the mark stays for the next attempt.
export async function loadUnreadableEntriesNoticeMessage(
  storage: LocalAppStorage,
  language: string,
): Promise<string | null> {
  try {
    const notice = await storage.readUnreadableEntriesNotice();
    return notice ? buildUnreadableEntriesNoticeMessage(notice, language) : null;
  } catch {
    return null;
  }
}

// Called once the message is on screen; a failed clear shows it once more.
export async function acknowledgeUnreadableEntriesNotice(
  storage: LocalAppStorage,
): Promise<void> {
  try {
    await storage.clearUnreadableEntriesNotice();
  } catch {
    // Shown again at the next load.
  }
}
