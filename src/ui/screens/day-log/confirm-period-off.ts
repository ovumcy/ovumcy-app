import type { DayLogRecord } from "../../../models/day-log";
import {
  readPeriodOffQuestion,
  type PeriodOffQuestion,
} from "../../../services/day-log-editor-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";

type ConfirmPeriodOffOptions = {
  cancelLabel: string;
  confirmPrompt: (
    message: string,
    acceptLabel: string,
    cancelLabel: string,
  ) => Promise<boolean>;
  date: DayLogRecord["date"];
  flushPendingDraft: () => Promise<boolean>;
  locale: string;
  now: Date;
  storage: LocalAppStorage;
};

// Whether the period mark of a day may be taken off. The draft is stored first:
// the days filled by a tick made a moment ago exist only in storage. When that
// fails, the autosave shows its own error. "failed": what goes with the mark
// could not be read.
export async function confirmPeriodOff({
  cancelLabel,
  confirmPrompt,
  date,
  flushPendingDraft,
  locale,
  now,
  storage,
}: ConfirmPeriodOffOptions): Promise<"confirmed" | "kept" | "failed"> {
  if (!(await flushPendingDraft())) {
    return "kept";
  }
  let question: PeriodOffQuestion | null;
  try {
    question = await readPeriodOffQuestion(storage, date, now, locale);
  } catch {
    return "failed";
  }
  if (!question) {
    return "confirmed";
  }
  return (await confirmPrompt(question.message, question.acceptLabel, cancelLabel))
    ? "confirmed"
    : "kept";
}
