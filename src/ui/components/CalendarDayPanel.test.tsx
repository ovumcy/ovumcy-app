import { fireEvent, render, screen } from "@testing-library/react-native";

import { createEmptyDayLogRecord } from "../../models/day-log";
import { createDefaultProfileRecord } from "../../models/profile";
import { createDefaultSymptomRecords } from "../../models/symptom";
import type { CalendarDaySummaryViewData } from "../../services/calendar-view-service";
import { buildDayLogEditorViewData } from "../../services/day-log-editor-service";
import type { ManualCycleStartViewData } from "../../services/manual-cycle-start-service";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { CalendarDayPanel } from "./CalendarDayPanel";

const editorViewData = buildDayLogEditorViewData(
  createDefaultProfileRecord(),
  "2026-03-17",
  createDefaultSymptomRecords(),
  [],
  "en",
  {},
);

function buildSummary(
  overrides: Partial<CalendarDaySummaryViewData> = {},
): CalendarDaySummaryViewData {
  return {
    dateLabel: "Tuesday, March 17",
    kicker: "Today · Daily log",
    subtitle: "Daily log",
    advancedFertilitySummary: null,
    stateSummary: {
      hint: "This day falls within the estimated fertile window.",
      label: "What this day means",
      value: "Fertile window (estimate)",
    },
    stateTone: "fertile",
    noEntryLabel: "No entry for this day yet.",
    summaryRows: [
      { key: "period", label: "Period day", value: "No" },
      { key: "mood", label: "Mood", value: "Good", moodLevel: 4 },
      {
        key: "symptoms",
        label: "Symptoms",
        value: "Bloating",
        items: [{ key: "bloating", icon: "🎈", label: "Bloating" }],
      },
      { key: "notes", label: "Notes", value: "Slept well" },
    ],
    actions: {
      addEntryLabel: "Add entry",
      editEntryLabel: "Edit entry",
      cancelLabel: "Cancel",
    },
    futureEntryWarning: "Future date.",
    ...overrides,
  };
}

const manualCycleStart = {
  buttonLabel: "Mark new cycle start",
  isActive: false,
  isBlocked: false,
  notices: { spotting: null, future: null, suggestion: null, implantation: null },
} as unknown as ManualCycleStartViewData;

async function renderPanel(
  overrides: Partial<CalendarDaySummaryViewData>,
  props: { entryExists: boolean },
) {
  const handlers = {
    onAdd: jest.fn(),
    onEdit: jest.fn(),
    onManualCycleStart: jest.fn(),
  };
  await render(
    <AppPreferencesTestProvider>
      <CalendarDayPanel
        bleedingSafetyHint={null}
        editorViewData={editorViewData}
        entryExists={props.entryExists}
        isEditing={false}
        isSaving={false}
        manualCycleStart={manualCycleStart}
        onAdd={handlers.onAdd}
        onCancel={() => {}}
        onEdit={handlers.onEdit}
        onManualCycleStart={handlers.onManualCycleStart}
        onPatch={() => {}}
        onSave={() => {}}
        record={createEmptyDayLogRecord("2026-03-17")}
        statusMessage=""
        summaryViewData={buildSummary(overrides)}
      />
    </AppPreferencesTestProvider>,
  );
  return handlers;
}

describe("CalendarDayPanel (view mode)", () => {
  it("shows the kicker, the date heading, the state pill and one row per logged field", async () => {
    const handlers = await renderPanel({}, { entryExists: true });

    expect(screen.getByTestId("calendar-day-kicker").props.children).toBe(
      "Today · Daily log",
    );
    expect(screen.getByRole("header", { name: "Tuesday, March 17" })).toBeTruthy();
    expect(screen.getByTestId("calendar-day-state-pill").props.accessibilityLabel).toBe(
      "What this day means. Fertile window (estimate). This day falls within the estimated fertile window.",
    );
    expect(screen.getByTestId("calendar-day-row-mood").props.accessibilityLabel).toBe(
      "Mood. Good.",
    );
    expect(screen.getByText("🎈 Bloating")).toBeTruthy();
    expect(screen.getByText("Slept well")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));
    expect(handlers.onEdit).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("calendar-day-cycle-start-button"));
    expect(handlers.onManualCycleStart).toHaveBeenCalled();
  });

  it.each([
    ["period" as const],
    ["predicted" as const],
    ["neutral" as const],
  ])("paints the %s state pill", async (tone) => {
    await renderPanel({ stateTone: tone }, { entryExists: true });
    expect(screen.getByTestId("calendar-day-state-pill")).toBeTruthy();
  });

  it("offers Add entry and no pill on an empty, unmarked day", async () => {
    const handlers = await renderPanel({ stateTone: "none" }, { entryExists: false });

    expect(screen.queryByTestId("calendar-day-state-pill")).toBeNull();
    expect(screen.getByText("No entry for this day yet.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("calendar-day-add-button"));
    expect(handlers.onAdd).toHaveBeenCalled();
  });
});
