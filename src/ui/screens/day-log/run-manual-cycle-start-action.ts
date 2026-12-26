import type { DayLogRecord } from "../../../models/day-log";
import {
  applyManualCycleStart,
  buildManualCycleStartViewData,
  loadManualCycleStartPregnancyContext,
  readManualCycleStartSource,
  type ManualCycleStartViewData,
  type ReplacedCycleStart,
} from "../../../services/manual-cycle-start-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";

type ConfirmManualCycleStartPrompt = (
  message: string,
  acceptLabel: string,
  cancelLabel: string,
) => Promise<boolean>;

type RunManualCycleStartActionOptions = {
  cancelLabel: string;
  confirmPrompt: ConfirmManualCycleStartPrompt;
  date: DayLogRecord["date"];
  locale?: string;
  manualCycleStart: ManualCycleStartViewData;
  now: Date;
  storage: LocalAppStorage;
};

type ManualCycleStartActionResult =
  | { ok: true; record: DayLogRecord }
  | { errorMessage: string; ok: false };

export async function runManualCycleStartAction({
  cancelLabel,
  confirmPrompt,
  date,
  locale = "en",
  manualCycleStart,
  now,
  storage,
}: RunManualCycleStartActionOptions): Promise<ManualCycleStartActionResult | null> {
  // The screen's view data is built without the pregnancy records (a screen
  // load never reads the pregnancy tables), so the prompts are rebuilt here
  // with them, and apply checks the same input.
  const { pregnancyEndDates, pregnancySpans } =
    await loadManualCycleStartPregnancyContext(storage, now);

  for (;;) {
    // The day, the rows and the profile are read again too: the screen's copies
    // can be older than what is stored.
    let prompts = manualCycleStart.prompts;
    let markUncertain = false;
    let replaces: readonly ReplacedCycleStart[] = [];
    try {
      const { profile, record, records } = await readManualCycleStartSource(storage, date);
      prompts =
        buildManualCycleStartViewData(profile, records, record, now, locale, {
          pregnancyEndDates,
          pregnancySpans,
        })?.prompts ?? prompts;
    } catch {
      // The mark below reads the same rows and reports the failure.
    }

    for (const prompt of prompts) {
      const confirmed = await confirmPrompt(
        prompt.message,
        prompt.acceptLabel,
        cancelLabel,
      );
      if (!confirmed) {
        return null;
      }

      if (prompt.kind === "replace_existing") {
        replaces = prompt.replaces;
      } else {
        markUncertain = true;
      }
    }

    const result = await applyManualCycleStart(storage, date, now, locale, {
      markUncertain,
      pregnancyEndDates,
      pregnancySpans,
      replaces,
    });
    // The days changed while the question was open: ask what they ask now.
    if (result.ok || !result.needsAnswer) {
      return result;
    }
  }
}
