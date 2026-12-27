import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import { createDefaultProfileRecord } from "../../models/profile";
import { createDefaultSymptomRecords } from "../../models/symptom";
import {
  buildDayLogEditorViewData,
} from "../../services/day-log-editor-service";
import { buildNextDayLogRecordPatch } from "../../services/day-log-edit-service";
import { DayLogEditorCard } from "./DayLogEditorCard";

// A value outside the storable range shows a message and is never patched:
// the editor autosaves per keystroke, so patching it would erase the stored
// reading (and, for BBT, its site, new-thermometer and exclusion details).
function RangeHarness({
  initial,
  onRecord,
  temperatureUnit = "c",
  trackBBTDetails = true,
}: {
  initial: Partial<DayLogRecord>;
  onRecord: (record: DayLogRecord) => void;
  temperatureUnit?: "c" | "f";
  trackBBTDetails?: boolean;
}) {
  const viewData = buildDayLogEditorViewData(
    { ...createDefaultProfileRecord(), trackBBT: true, trackBBTDetails, temperatureUnit },
    "2026-05-31",
    createDefaultSymptomRecords(),
    [],
    "en",
    { showPregnancyMetrics: true },
  );
  const [record, setRecord] = useState({ ...createEmptyDayLogRecord("2026-05-31"), ...initial });
  onRecord(record);
  return (
    <DayLogEditorCard
      entryExists
      isSaving={false}
      record={record}
      statusMessage=""
      viewData={viewData}
      onPatch={(updates) => setRecord((current) => buildNextDayLogRecordPatch(current, updates))}
      onSave={jest.fn()}
    />
  );
}

const bbtInput = () => screen.getByTestId("day-log-bbt-input");

const storedReading: Partial<DayLogRecord> = {
  bbt: 36.5,
  bbtTime: "07:15",
  bbtSite: "oral",
  newThermometer: true,
  bbtExcluded: true,
};

describe("DayLogEditorCard out-of-range input", () => {
  it("keeps the details when a reading is retyped through an out-of-range prefix", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await fireEvent.changeText(bbtInput(), "3");
    expect(latest).toMatchObject(storedReading);
    expect(screen.getByTestId("day-log-bbt-range-error")).toBeTruthy();
    expect(screen.getByTestId("day-log-bbt-time-input").props.value).toBe("07:15");

    await fireEvent.changeText(bbtInput(), "36.7");
    expect(screen.queryByTestId("day-log-bbt-range-error")).toBeNull();
    expect(latest).toMatchObject({ ...storedReading, bbt: 36.7 });
  });

  it.each([["45.5"], ["20"], ["0"]])("keeps the stored BBT for %s and says so", async (typed) => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await fireEvent.changeText(bbtInput(), typed);

    expect(latest).toMatchObject(storedReading);
    expect(screen.getByText(/between 34\.0 and 43\.0 °C/)).toBeTruthy();
    await fireEvent(bbtInput(), "blur");
    expect(bbtInput().props.value).toBe("36.50");
    expect(screen.queryByTestId("day-log-bbt-range-error")).toBeNull();
  });

  it("checks a Fahrenheit input against the Celsius range", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(
      <RangeHarness initial={{ bbt: 36.5 }} onRecord={(r) => (latest = r)} temperatureUnit="f" />,
    );

    await fireEvent.changeText(bbtInput(), "90");
    expect(latest.bbt).toBe(36.5);
    expect(screen.getByText(/between 93\.2 and 109\.4 °F/)).toBeTruthy();
    await fireEvent.changeText(bbtInput(), "98.6");
    expect(latest.bbt).toBe(37);
  });

  it("drops a pending range message when the day changes", async () => {
    const viewData = buildDayLogEditorViewData(
      { ...createDefaultProfileRecord(), trackBBT: true },
      "2026-05-31",
      createDefaultSymptomRecords(),
    );
    const card = (date: string) => (
      <DayLogEditorCard
        entryExists
        isSaving={false}
        record={{ ...createEmptyDayLogRecord(date), bbt: 36.5 }}
        statusMessage=""
        viewData={viewData}
        onPatch={jest.fn()}
        onSave={jest.fn()}
      />
    );
    const { rerender } = await render(card("2026-05-31"));

    await fireEvent.changeText(bbtInput(), "45");
    expect(screen.getByTestId("day-log-bbt-range-error")).toBeTruthy();

    await rerender(card("2026-06-01"));
    expect(screen.queryByTestId("day-log-bbt-range-error")).toBeNull();
    expect(bbtInput().props.value).toBe("36.50");
  });

  it("still clears the reading and its details when the field is emptied", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await fireEvent.changeText(bbtInput(), "");
    expect(latest.bbt).toBe(0);
    expect(latest).not.toHaveProperty("bbtSite");
  });

  it.each([
    ["day-log-weight-input", "29.9", "weightKg", 65, "day-log-weight-range-error"],
    ["day-log-weight-input", "250.5", "weightKg", 65, "day-log-weight-range-error"],
    ["day-log-bp-systolic-input", "59", "bpSystolic", 118, "day-log-bp-range-error"],
    ["day-log-bp-systolic-input", "251", "bpSystolic", 118, "day-log-bp-range-error"],
    ["day-log-bp-diastolic-input", "39", "bpDiastolic", 76, "day-log-bp-range-error"],
    ["day-log-bp-diastolic-input", "151", "bpDiastolic", 76, "day-log-bp-range-error"],
  ] as const)(
    "keeps the stored metric when %s gets %s",
    async (inputID, typed, key, stored, errorID) => {
      let latest = createEmptyDayLogRecord("2026-05-31");
      await render(
        <RangeHarness
          initial={{ weightKg: 65, bpSystolic: 118, bpDiastolic: 76 }}
          onRecord={(r) => (latest = r)}
        />,
      );

      await fireEvent.changeText(screen.getByTestId(inputID), typed);

      expect(latest[key]).toBe(stored);
      expect(screen.getByTestId(errorID)).toBeTruthy();
      await fireEvent(screen.getByTestId(inputID), "blur");
      expect(screen.queryByTestId(errorID)).toBeNull();
    },
  );

  it("accepts the range boundaries and clears an emptied metric", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={{ weightKg: 65 }} onRecord={(r) => (latest = r)} />);
    const weight = () => screen.getByTestId("day-log-weight-input");

    await fireEvent.changeText(weight(), "30");
    expect(latest.weightKg).toBe(30);
    await fireEvent.changeText(weight(), "250");
    expect(latest.weightKg).toBe(250);
    await fireEvent.changeText(weight(), "");
    expect(latest).not.toHaveProperty("weightKg");
  });
});

async function typeInto(testID: string, texts: readonly string[]) {
  for (const text of texts) {
    await fireEvent.changeText(screen.getByTestId(testID), text);
  }
}

// Typed one character at a time, a slip passes through an in-range beginning.
describe("DayLogEditorCard text refused after an in-range beginning", () => {
  it.each([
    ["typed over", ["3", "36", "365"]],
    ["typed after an emptied field", ["", "3", "36", "365"]],
    ["left half-typed after an emptied field", ["", "3"]],
  ])("brings the stored reading and its details back when %s", async (_case, texts) => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-input", texts);
    await fireEvent(bbtInput(), "blur");

    expect(latest).toMatchObject(storedReading);
    expect(bbtInput().props.value).toBe("36.50");
  });

  it("brings nothing back when a refused text is erased on a day without a reading", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={{}} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-input", ["3", ""]);
    await fireEvent(bbtInput(), "blur");

    expect(latest.bbt).toBe(0);
    expect(bbtInput().props.value).toBe("");
  });

  it("leaves a day without a reading empty", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={{}} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-input", ["3", "36", "365"]);

    expect(latest.bbt).toBe(0);
  });

  it("starts the next edit from the reading the last one left", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-input", ["36.9"]);
    await fireEvent(bbtInput(), "blur");
    await typeInto("day-log-bbt-input", ["36", "365"]);

    expect(latest.bbt).toBe(36.9);
  });

  it.each([
    ["day-log-weight-input", ["2", "25", "250", "250.5"], "weightKg", 65],
    ["day-log-weight-input", ["", "3", "30", "300"], "weightKg", 65],
    ["day-log-bp-systolic-input", ["7", "70", "700"], "bpSystolic", 118],
    ["day-log-bp-diastolic-input", ["4", "40", "400"], "bpDiastolic", 76],
  ] as const)("brings the stored metric back: %s after %j", async (inputID, texts, key, stored) => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(
      <RangeHarness
        initial={{ weightKg: 65, bpSystolic: 118, bpDiastolic: 76 }}
        onRecord={(r) => (latest = r)}
      />,
    );

    await typeInto(inputID, texts);
    expect(latest[key]).toBe(stored);
    await fireEvent(screen.getByTestId(inputID), "blur");
    expect(screen.getByTestId(inputID).props.value).toBe(String(stored));

    await typeInto(inputID, ["80"]);
    await fireEvent(screen.getByTestId(inputID), "blur");
    await typeInto(inputID, ["999"]);
    expect(latest[key]).toBe(80);
  });
});

describe("DayLogEditorCard retyped reading", () => {
  it("keeps a reading out of the checks when it is erased and typed again", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-input", ["", "36.7"]);

    expect(latest).toMatchObject({ bbt: 36.7, bbtExcluded: true });
    expect(latest).not.toHaveProperty("bbtTime");
  });

  it("says that a reading has details hidden in Settings", async () => {
    await render(
      <RangeHarness initial={storedReading} onRecord={jest.fn()} trackBBTDetails={false} />,
    );
    expect(screen.getByTestId("day-log-bbt-details-hidden")).toBeTruthy();

    await typeInto("day-log-bbt-input", [""]);
    expect(screen.queryByTestId("day-log-bbt-details-hidden")).toBeNull();
  });

  it.each([
    ["shown", storedReading, true],
    ["absent", { bbt: 36.5, bbtExcluded: true }, false],
  ] as const)("has no such line when the details are %s", async (_case, initial, trackBBTDetails) => {
    await render(
      <RangeHarness initial={initial} onRecord={jest.fn()} trackBBTDetails={trackBBTDetails} />,
    );
    expect(screen.queryByTestId("day-log-bbt-details-hidden")).toBeNull();
  });
});

describe("DayLogEditorCard measurement time", () => {
  const time = () => screen.getByTestId("day-log-bbt-time-input");

  it("puts the colon into a time typed on a digits-only keypad", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={{ bbt: 36.5 }} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-time-input", ["0", "06", "064", "06:45"]);

    expect(time().props.inputMode).toBe("numeric");
    expect(time().props.value).toBe("06:45");
    expect(latest.bbtTime).toBe("06:45");
  });

  it("keeps the stored time under a partial text and clears it with the field", async () => {
    let latest = createEmptyDayLogRecord("2026-05-31");
    await render(<RangeHarness initial={storedReading} onRecord={(r) => (latest = r)} />);

    await typeInto("day-log-bbt-time-input", ["07:1"]);
    expect(latest.bbtTime).toBe("07:15");
    await fireEvent(time(), "blur");
    expect(time().props.value).toBe("07:15");

    await typeInto("day-log-bbt-time-input", [""]);
    expect(latest).not.toHaveProperty("bbtTime");
  });
});

// A field shows what is stored once another screen has changed it; text that
// already means the stored value stays as it was typed.
describe("DayLogEditorCard value stored elsewhere", () => {
  const viewData = buildDayLogEditorViewData(
    { ...createDefaultProfileRecord(), trackBBT: true, trackBBTDetails: true },
    "2026-05-31",
    createDefaultSymptomRecords(),
    [],
    "en",
    { showPregnancyMetrics: true },
  );
  const card = (fields: Partial<DayLogRecord>) => (
    <DayLogEditorCard
      entryExists
      isSaving={false}
      record={{ ...createEmptyDayLogRecord("2026-05-31"), ...fields }}
      statusMessage=""
      viewData={viewData}
      onPatch={jest.fn()}
      onSave={jest.fn()}
    />
  );

  it.each([
    ["day-log-weight-input", { weightKg: 65 }, "66", { weightKg: 70.5 }, "70.5"],
    ["day-log-weight-input", { weightKg: 65 }, "66.0", { weightKg: 66 }, "66.0"],
    ["day-log-weight-input", { weightKg: 65 }, "66", {}, ""],
    ["day-log-bp-systolic-input", { bpSystolic: 118 }, "119", { bpSystolic: 125 }, "125"],
    ["day-log-bp-systolic-input", { bpSystolic: 118 }, "119", { bpSystolic: 119 }, "119"],
    ["day-log-bp-diastolic-input", { bpDiastolic: 76 }, "77", { bpDiastolic: 80 }, "80"],
    ["day-log-bp-diastolic-input", { bpDiastolic: 76 }, "77", { bpDiastolic: 77 }, "77"],
    ["day-log-bbt-input", { bbt: 36.5 }, "36.7", { bbt: 36.9 }, "36.90"],
    ["day-log-bbt-time-input", { bbt: 36.5, bbtTime: "07:15" }, "8:", { bbt: 36.5, bbtTime: "06:30" }, "06:30"],
  ] as const)("%s: %j typed over as %s, stored as %j", async (inputID, shown, typed, stored, text) => {
    const { rerender } = await render(card(shown));
    await fireEvent.changeText(screen.getByTestId(inputID), typed);
    expect(screen.getByTestId(inputID).props.value).toBe(typed);

    await rerender(card(stored));

    expect(screen.getByTestId(inputID).props.value).toBe(text);
  });
});
