import { Feather } from "@expo/vector-icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { DayLogRecord } from "../../models/day-log";
import type { ProfileRecord } from "../../models/profile";
import type { DayLogEditorViewData } from "../../services/day-log-editor-service";
import { formatBBTTime, parseTypedBBTTime } from "../../services/bbt-measurement-details";
import {
  isDayNotesLimitReached,
  normalizeDayBBT,
  normalizeDayBpDiastolic,
  normalizeDayBpSystolic,
  normalizeDayWeightKg,
} from "../../services/day-log-policy";
import { resolveDayMucusPair } from "../../services/day-mucus-policy";
import {
  formatTemperatureValue,
  roundTemperature,
  unitToCelsius,
} from "../../services/temperature-policy";
import { AppButton } from "./AppButton";
import { AppTextInput } from "./AppTextInput";
import { healthTextInputProps } from "./private-input-props";
import { BinaryToggleCard } from "./BinaryToggleCard";
import { ChoiceGroup } from "./ChoiceGroup";
import { FeatureCard } from "./FeatureCard";
import { MoodFaceScale } from "./MoodFaceScale";
import { MultiSelectChipGroup } from "./MultiSelectChipGroup";
import { speakOnNative } from "./speak";
import { StatusBanner } from "./StatusBanner";
import { formatTypedClockTime } from "../../services/typed-clock-time";
import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type DayLogEditorCardProps = {
  // Precomputed by shared services (day-log-editor-service.resolveBleedingSafetyHint):
  // a non-diagnostic ACOG-guidance hint shown under the flow field for prolonged
  // or sustained very heavy bleeding. null hides the element entirely.
  bleedingSafetyHint?: string | null;
  cancelLabel?: string;
  entryExists: boolean;
  headerAccessory?: ReactNode;
  isSaving: boolean;
  variant?: "dashboard" | "calendar";
  record: DayLogRecord;
  statusMessage: string;
  statusTone?: "error" | "info" | "success" | undefined;
  viewData: DayLogEditorViewData;
  onCancel?: () => void;
  onDelete?: () => void | Promise<void>;
  onPatch: (updates: Partial<DayLogRecord>) => void;
  onSave: () => void | Promise<void>;
  showsSaveAction?: boolean;
};

// Runs `onChange` in the render that brings a new value ("adjust state during
// render"). A typed field keeps its own text, and its own patch comes back as
// the value that text already stands for; any other value was stored by another
// screen, and the field takes it over.
function useValueChange<T>(value: T, onChange: () => void) {
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    onChange();
  }
}

function parseBbtText(text: string, unit: ProfileRecord["temperatureUnit"]): number {
  return text === "" ? 0 : roundTemperature(unitToCelsius(Number(text), unit));
}

type BbtReading = Pick<DayLogRecord, "bbt"> &
  Partial<Pick<DayLogRecord, "bbtExcluded" | "bbtSite" | "bbtTime" | "newThermometer">>;

function pickBbtReading(record: DayLogRecord): BbtReading {
  const { bbt, bbtExcluded, bbtSite, bbtTime, newThermometer } = record;
  return {
    bbt,
    ...(bbtExcluded !== undefined ? { bbtExcluded } : {}),
    ...(bbtSite !== undefined ? { bbtSite } : {}),
    ...(bbtTime !== undefined ? { bbtTime } : {}),
    ...(newThermometer !== undefined ? { newThermometer } : {}),
  };
}

function hasBbtMeasurementDetails(reading: BbtReading): boolean {
  return (
    Boolean(reading.bbtTime) ||
    (reading.bbtSite ?? "none") !== "none" ||
    reading.newThermometer === true
  );
}

type MetricKey = "weightKg" | "bpSystolic" | "bpDiastolic";

function isTextOf(text: string, value: number | undefined): boolean {
  return text === "" ? value === undefined : Number(text) === value;
}

export function DayLogEditorCard({
  bleedingSafetyHint = null,
  cancelLabel,
  entryExists,
  headerAccessory,
  isSaving,
  variant = "dashboard",
  record,
  statusMessage,
  statusTone = "success",
  viewData,
  onCancel,
  onDelete,
  onPatch,
  onSave,
  showsSaveAction = true,
}: DayLogEditorCardProps) {
  const styles = useThemedStyles(createStyles);
  const showsCalendarOrder = variant === "calendar";
  const [showsAllSymptoms, setShowsAllSymptoms] = useState(false);
  const headerDescription = [viewData.subtitle, viewData.dateLabel]
    .filter((value) => value.trim().length > 0)
    .join(" ");
  const collapsedSymptomsState = useMemo(
    () =>
      buildCollapsedSymptomOptions(
        viewData.options.symptoms,
        record.symptomIDs,
      ),
    [record.symptomIDs, viewData.options.symptoms],
  );
  const symptomOptions = showsAllSymptoms
    ? viewData.options.symptoms
    : collapsedSymptomsState.options;

  useEffect(() => {
    if (collapsedSymptomsState.hiddenCount === 0 && showsAllSymptoms) {
      setShowsAllSymptoms(false);
    }
  }, [collapsedSymptomsState.hiddenCount, showsAllSymptoms]);

  const temperatureUnit = viewData.temperatureUnit;
  const [bbtKey, setBbtKey] = useState(`${record.date}:${temperatureUnit}`);
  const [bbtText, setBbtText] = useState(() =>
    formatTemperatureValue(record.bbt, temperatureUnit),
  );
  // The reading held when typing in the field began, for a refused text to bring
  // back; null between edits. `emptied`: its details went with the reading.
  const [bbtBefore, setBbtBefore] = useState<{
    emptied: boolean;
    reading: BbtReading;
  } | null>(null);
  const nextBbtKey = `${record.date}:${temperatureUnit}`;
  if (nextBbtKey !== bbtKey) {
    // Reset the editable text when the day or the unit changes, without
    // reformatting live keystrokes within the same day (React's "adjust state
    // during render" pattern — no effect needed).
    setBbtKey(nextBbtKey);
    setBbtBefore(null);
    setBbtText(formatTemperatureValue(record.bbt, temperatureUnit));
  }

  const [bbtRangeError, setBbtRangeError] = useState(false);
  if (bbtRangeError && nextBbtKey !== bbtKey) {
    setBbtRangeError(false);
  }
  useValueChange(record.bbt, () => {
    if (parseBbtText(bbtText, temperatureUnit) === record.bbt) {
      return;
    }
    if (!bbtRangeError) {
      setBbtText(formatTemperatureValue(record.bbt, temperatureUnit));
    }
    if (record.bbt !== bbtBefore?.reading.bbt) {
      setBbtBefore(null);
    }
  });

  // An out-of-range (or half-typed) value is shown as an error and never
  // patched: autosave runs per keystroke, and a patch of such a value would
  // make sanitize store no reading, erasing the saved one and its details.
  // Its beginning may have been in range ("36" of "365") and stored, so the
  // reading held before the edit is put back. Only an emptied field clears it.
  function handleBbtChange(value: string) {
    const sanitized = sanitizeBbtInput(value);
    setBbtText(sanitized);
    const { emptied, reading } = bbtBefore ?? {
      emptied: false,
      reading: pickBbtReading(record),
    };
    if (sanitized === "") {
      setBbtRangeError(false);
      if (record.bbt > 0) {
        // Details switched since the edit began are the ones to bring back.
        setBbtBefore({
          emptied: true,
          reading: { ...pickBbtReading(record), bbt: reading.bbt },
        });
      }
      onPatch({ bbt: 0 });
      return;
    }
    const celsius = parseBbtText(sanitized, temperatureUnit);
    if (normalizeDayBBT(celsius) > 0) {
      setBbtRangeError(false);
      setBbtBefore({ emptied, reading });
      // A reading left out of the checks stays out when it is retyped.
      onPatch(
        record.bbt <= 0 && reading.bbtExcluded === true
          ? { bbt: celsius, bbtExcluded: true }
          : { bbt: celsius },
      );
      return;
    }
    setBbtRangeError(true);
    const restores = record.bbt > 0 && record.bbt !== reading.bbt;
    setBbtBefore({ emptied: emptied && !restores, reading });
    if (restores) {
      onPatch(emptied && reading.bbt > 0 ? reading : { bbt: reading.bbt });
    }
  }

  function handleBbtBlur() {
    const restored =
      bbtRangeError && record.bbt <= 0 && bbtBefore && bbtBefore.reading.bbt > 0
        ? bbtBefore.reading
        : null;
    if (restored) {
      onPatch(restored);
    }
    setBbtText(formatTemperatureValue((restored ?? record).bbt, temperatureUnit));
    setBbtRangeError(false);
    setBbtBefore(null);
  }

  // Keyed to the reading's presence too: clearing the reading clears the
  // stored time, so retyping one must not show the old text.
  const nextBbtTimeKey = `${record.date}:${record.bbt > 0}`;
  const [bbtTimeKey, setBbtTimeKey] = useState(nextBbtTimeKey);
  const [bbtTimeText, setBbtTimeText] = useState(record.bbtTime ?? "");
  if (nextBbtTimeKey !== bbtTimeKey) {
    setBbtTimeKey(nextBbtTimeKey);
    setBbtTimeText(record.bbtTime ?? "");
  }
  useValueChange(record.bbtTime, () => {
    const minutes = parseTypedBBTTime(bbtTimeText);
    const typed = minutes === null ? undefined : formatBBTTime(minutes);
    if (typed !== record.bbtTime) {
      setBbtTimeText(record.bbtTime ?? "");
    }
  });

  // A partial time leaves the stored one alone; only an emptied field clears it.
  function handleBbtTimeChange(value: string) {
    const text = formatTypedClockTime(value);
    setBbtTimeText(text);
    const minutes = parseTypedBBTTime(text);
    if (minutes !== null) {
      onPatch({ bbtTime: formatBBTTime(minutes) });
    } else if (text === "") {
      onPatch({ bbtTime: "" });
    }
  }

  // Pregnancy metrics (weightKg/bpSystolic/bpDiastolic) are genuinely
  // optional -- unlike bbt's 0-sentinel, "no reading" is represented by the
  // key being absent from the record (see models/day-log.ts). Passing the
  // numeric 0 here (never `undefined`, which exactOptionalPropertyTypes
  // would reject for an optional `number` prop) is TS-legal and reaches the
  // same "absent" outcome: normalizeDayWeightKg/normalizeDayBpSystolic/
  // normalizeDayBpDiastolic reject 0 as below their minimum and
  // sanitizeDayLogRecord then omits the key entirely -- mirroring how an
  // emptied BBT field resolves to 0="not entered".
  const [metricsKey, setMetricsKey] = useState(record.date);
  const [weightText, setWeightText] = useState(() =>
    formatOptionalDecimal(record.weightKg),
  );
  const [systolicText, setSystolicText] = useState(() =>
    formatOptionalInteger(record.bpSystolic),
  );
  const [diastolicText, setDiastolicText] = useState(() =>
    formatOptionalInteger(record.bpDiastolic),
  );
  const [weightRangeError, setWeightRangeError] = useState(false);
  const [systolicRangeError, setSystolicRangeError] = useState(false);
  const [diastolicRangeError, setDiastolicRangeError] = useState(false);
  // The value each metric held when typing in its field began, 0 for none.
  const [metricsBefore, setMetricsBefore] = useState<
    Partial<Record<MetricKey, number | undefined>>
  >({});
  const endMetricEdit = (key: MetricKey) =>
    setMetricsBefore((current) => ({ ...current, [key]: undefined }));
  if (record.date !== metricsKey) {
    setMetricsKey(record.date);
    setMetricsBefore({});
    setWeightText(formatOptionalDecimal(record.weightKg));
    setSystolicText(formatOptionalInteger(record.bpSystolic));
    setDiastolicText(formatOptionalInteger(record.bpDiastolic));
    setWeightRangeError(false);
    setSystolicRangeError(false);
    setDiastolicRangeError(false);
  }
  // A value the field did not store came from another screen: a refused text
  // must not put the older one back over it.
  const endMetricEditUnlessRestored = (key: MetricKey) => {
    if ((record[key] ?? 0) !== metricsBefore[key]) {
      endMetricEdit(key);
    }
  };
  useValueChange(record.weightKg, () => {
    if (isTextOf(weightText, record.weightKg)) {
      return;
    }
    if (!weightRangeError) {
      setWeightText(formatOptionalDecimal(record.weightKg));
    }
    endMetricEditUnlessRestored("weightKg");
  });
  useValueChange(record.bpSystolic, () => {
    if (isTextOf(systolicText, record.bpSystolic)) {
      return;
    }
    if (!systolicRangeError) {
      setSystolicText(formatOptionalInteger(record.bpSystolic));
    }
    endMetricEditUnlessRestored("bpSystolic");
  });
  useValueChange(record.bpDiastolic, () => {
    if (isTextOf(diastolicText, record.bpDiastolic)) {
      return;
    }
    if (!diastolicRangeError) {
      setDiastolicText(formatOptionalInteger(record.bpDiastolic));
    }
    endMetricEditUnlessRestored("bpDiastolic");
  });

  // Same contract as the BBT field: empty clears (0 maps to an absent key), an
  // out-of-range value shows an error and leaves the value held before the edit.
  function applyMetricInput(
    sanitized: string,
    isInRange: (parsed: number) => boolean,
    setError: (hasError: boolean) => void,
    patchKey: MetricKey,
  ) {
    const before = metricsBefore[patchKey] ?? record[patchKey] ?? 0;
    setMetricsBefore((current) => ({ ...current, [patchKey]: before }));
    if (sanitized === "") {
      setError(false);
      onPatch({ [patchKey]: 0 });
      return;
    }
    const parsed = Number(sanitized);
    if (!Number.isFinite(parsed) || !isInRange(parsed)) {
      setError(true);
      if ((record[patchKey] ?? 0) !== before) {
        onPatch({ [patchKey]: before });
      }
      return;
    }
    setError(false);
    onPatch({ [patchKey]: parsed });
  }

  function handleWeightChange(value: string) {
    const sanitized = sanitizeWeightInput(value);
    setWeightText(sanitized);
    applyMetricInput(
      sanitized,
      (parsed) => normalizeDayWeightKg(parsed) !== undefined,
      setWeightRangeError,
      "weightKg",
    );
  }

  function handleSystolicChange(value: string) {
    const sanitized = sanitizeBpInput(value);
    setSystolicText(sanitized);
    applyMetricInput(
      sanitized,
      (parsed) => normalizeDayBpSystolic(parsed) !== undefined,
      setSystolicRangeError,
      "bpSystolic",
    );
  }

  function handleDiastolicChange(value: string) {
    const sanitized = sanitizeBpInput(value);
    setDiastolicText(sanitized);
    applyMetricInput(
      sanitized,
      (parsed) => normalizeDayBpDiastolic(parsed) !== undefined,
      setDiastolicRangeError,
      "bpDiastolic",
    );
  }

  // The dashboard reads mood before symptoms; the calendar keeps symptoms first.
  const moodSection = (
    <View
      style={styles.section}
    >
      <MoodFaceScale
        groupLabel={viewData.labels.mood}
        onClearSelection={() => onPatch({ mood: 0 })}
        onSelect={(value) => onPatch({ mood: value })}
        options={viewData.options.mood}
        selectedValue={record.mood}
        testIDPrefix="day-log-mood"
      />
    </View>
  );

  const hidesBbtDetails =
    !viewData.visibility.showBBTDetails && hasBbtMeasurementDetails(record);

  // These four sections render in both layouts; only their order differs
  // (calendar puts BBT first, dashboard puts it last). Define each once.
  const bbtSection = viewData.visibility.showBBT ? (
    <View
      style={styles.section}
    >
      <Text style={styles.sectionLabel}>{viewData.labels.bbt}</Text>
      <Text style={styles.sectionHint}>{viewData.labels.bbtHint}</Text>
      <AppTextInput
        accessibilityLabel={viewData.labels.bbt}
        inputMode="decimal"
        maxLength={6}
        onBlur={handleBbtBlur}
        onChangeText={handleBbtChange}
        placeholder="0.00"
        style={styles.input}
        testID="day-log-bbt-input"
        value={bbtText}
      />
      {bbtRangeError ? (
        <StatusBanner
          message={viewData.labels.bbtRangeError}
          testID="day-log-bbt-range-error"
          tone="error"
        />
      ) : null}
      {hidesBbtDetails ? (
        <Text style={styles.sectionHint} testID="day-log-bbt-details-hidden">
          {viewData.labels.bbtDetailsHidden}
        </Text>
      ) : null}
      {/* The owner's exclusion is kept only beside a reading (sanitize drops
          it otherwise), so the toggle waits for one; clearing the reading
          clears it. */}
      <BinaryToggleCard
        compact
        disabled={record.bbt <= 0}
        label={viewData.labels.bbtExcluded}
        onValueChange={(value) => onPatch({ bbtExcluded: value })}
        testID="day-log-bbt-excluded-toggle"
        value={record.bbt > 0 && record.bbtExcluded === true}
      />
      {viewData.visibility.showBBTDetails && record.bbt > 0 ? (
        // Kept only beside a reading like the exclusion, so they appear once
        // one is typed. Hiding them (the setting off) keeps what is stored.
        <View style={styles.bbtDetails} testID="day-log-bbt-details">
          <Text style={styles.sectionHint}>{viewData.labels.bbtTime}</Text>
          <AppTextInput
            accessibilityHint={viewData.labels.bbtTimeHint}
            accessibilityLabel={viewData.labels.bbtTime}
            autoCapitalize="none"
            autoCorrect={false}
            inputMode="numeric"
            maxLength={5}
            onBlur={() => setBbtTimeText(record.bbtTime ?? "")}
            onChangeText={handleBbtTimeChange}
            placeholder="07:00"
            style={styles.input}
            testID="day-log-bbt-time-input"
            value={bbtTimeText}
          />
          <Text style={styles.sectionHint}>{viewData.labels.bbtSite}</Text>
          <ChoiceGroup
            compact
            groupLabel={viewData.labels.bbtSite}
            onSelect={(value) => onPatch({ bbtSite: value })}
            options={viewData.options.bbtSite}
            selectedValue={record.bbtSite ?? "none"}
            testIDPrefix="day-log-bbt-site"
          />
          <BinaryToggleCard
            compact
            label={viewData.labels.newThermometer}
            onValueChange={(value) => onPatch({ newThermometer: value })}
            testID="day-log-new-thermometer-toggle"
            value={record.newThermometer === true}
          />
        </View>
      ) : null}
    </View>
  ) : null;

  const [mucusSensation, mucusAppearance] = resolveDayMucusPair(record);
  const cervicalMucusSection = viewData.visibility.showCervicalMucus ? (
    <View
      style={styles.section}
    >
      <Text style={styles.sectionLabel}>{viewData.labels.cervicalMucus}</Text>
      <Text style={styles.sectionHint}>
        {viewData.labels.cervicalMucusExplainer}
      </Text>
      <Text style={styles.sectionHint}>{viewData.labels.mucusSensation}</Text>
      <ChoiceGroup
        compact
        groupLabel={viewData.labels.mucusSensation}
        onSelect={(value) => onPatch({ mucusSensation: value })}
        options={viewData.options.mucusSensation}
        selectedValue={mucusSensation}
        testIDPrefix="day-log-mucus-sensation"
      />
      <Text style={styles.sectionHint}>{viewData.labels.mucusAppearance}</Text>
      <ChoiceGroup
        compact
        groupLabel={viewData.labels.mucusAppearance}
        onSelect={(value) => onPatch({ mucusAppearance: value })}
        options={viewData.options.mucusAppearance}
        selectedValue={mucusAppearance}
        testIDPrefix="day-log-mucus-appearance"
      />
    </View>
  ) : null;

  const lhTestSection = viewData.visibility.showLHTest ? (
    <View
      style={styles.section}
    >
      <Text style={styles.sectionLabel}>{viewData.labels.lhTest}</Text>
      <Text style={styles.sectionHint}>{viewData.labels.lhTestHint}</Text>
      <ChoiceGroup
        compact
        groupLabel={viewData.labels.lhTest}
        onSelect={(value) => onPatch({ lhTest: value })}
        options={viewData.options.lhTest}
        selectedValue={record.lhTest}
        testIDPrefix="day-log-lh"
      />
    </View>
  ) : null;

  const pregnancyTestSection = (
    <View
      style={styles.section}
    >
      <Text style={styles.sectionLabel}>
        {viewData.labels.pregnancyTest}
      </Text>
      <Text style={styles.sectionHint}>
        {viewData.labels.pregnancyTestHint}
      </Text>
      <ChoiceGroup
        compact
        groupLabel={viewData.labels.pregnancyTest}
        onSelect={(value) => onPatch({ pregnancyTest: value })}
        options={viewData.options.pregnancyTest}
        selectedValue={record.pregnancyTest}
        testIDPrefix="day-log-pregnancy"
      />
    </View>
  );

  return (
    <FeatureCard
      title={viewData.title}
      description={headerDescription}
      headerAccessory={headerAccessory}
      titleSize={showsCalendarOrder ? "default" : "large"}
    >
      <View
        style={styles.periodRow}
      >
        <BinaryToggleCard
          label={viewData.labels.periodDay}
          leading={<Feather name="droplet" size={22} style={styles.periodIcon} />}
          onValueChange={(value) => onPatch({ isPeriod: value })}
          testID="day-log-period-toggle"
          value={record.isPeriod}
          variant="row"
        />
      </View>

      {record.isPeriod ? (
        <View
          style={styles.section}
        >
          <Text style={styles.sectionLabel}>{viewData.labels.flow}</Text>
          <ChoiceGroup
            compact
            groupLabel={viewData.labels.flow}
            onSelect={(value) => onPatch({ flow: value })}
            options={viewData.options.flow}
            selectedValue={record.flow}
            testIDPrefix="day-log-flow"
          />
          {bleedingSafetyHint ? (
            <Text style={styles.bleedingSafetyHint} testID="day-log-bleeding-safety-hint">
              {bleedingSafetyHint}
            </Text>
          ) : null}
        </View>
      ) : null}

      {showsCalendarOrder ? null : moodSection}

      <View
        style={styles.section}
      >
        <Text style={[styles.sectionLabel, styles.diaryHeading]}>{viewData.labels.symptoms}</Text>
        <MultiSelectChipGroup
          compact
          variant="tile"
          groupLabel={viewData.labels.symptoms}
          onToggle={(value) => {
            const next = record.symptomIDs.includes(value)
              ? record.symptomIDs.filter((current) => current !== value)
              : [...record.symptomIDs, value];
            onPatch({ symptomIDs: next });
          }}
          options={symptomOptions}
          selectedValues={record.symptomIDs}
          testIDPrefix="day-log-symptom"
        />
        {collapsedSymptomsState.hiddenCount > 0 ? (
          <Pressable
            accessibilityLabel={
              showsAllSymptoms
                ? viewData.labels.showFewerSymptoms
                : `${viewData.labels.showMoreSymptoms} (${collapsedSymptomsState.hiddenCount})`
            }
            accessibilityRole="button"
            accessibilityState={{ expanded: showsAllSymptoms }}
            onPress={() => setShowsAllSymptoms((current) => !current)}
            style={styles.moreSymptomsButton}
            testID="day-log-more-symptoms-button"
          >
            <Feather
              name={showsAllSymptoms ? "minus" : "plus"}
              size={20}
              style={styles.moreSymptomsIcon}
            />
            <Text style={styles.moreSymptomsText}>
              {showsAllSymptoms
                ? viewData.labels.showFewerSymptoms
                : viewData.labels.showMoreSymptoms}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {showsCalendarOrder ? moodSection : null}

      {viewData.visibility.showCycleFactors ? (
        <View
          style={styles.section}
        >
          <Text style={styles.sectionLabel}>{viewData.labels.cycleFactors}</Text>
          <Text style={styles.sectionHint}>{viewData.labels.cycleFactorsHint}</Text>
          <MultiSelectChipGroup
            compact
            groupLabel={viewData.labels.cycleFactors}
            onToggle={(value) => {
              const next = record.cycleFactorKeys.includes(value)
                ? record.cycleFactorKeys.filter((current) => current !== value)
                : [...record.cycleFactorKeys, value];
              onPatch({ cycleFactorKeys: next });
            }}
            options={viewData.options.cycleFactors}
            selectedValues={record.cycleFactorKeys}
            testIDPrefix="day-log-factor"
          />
        </View>
      ) : null}

      {viewData.visibility.showSexActivity ? (
        <View
          style={styles.section}
        >
          <Text style={styles.sectionLabel}>{viewData.labels.intimacy}</Text>
          <ChoiceGroup
            compact
            groupLabel={viewData.labels.intimacy}
            onSelect={(value) => onPatch({ sexActivity: value })}
            options={viewData.options.sexActivity}
            selectedValue={record.sexActivity}
            testIDPrefix="day-log-sex"
          />
        </View>
      ) : null}

      {showsCalendarOrder ? (
        <>
          {bbtSection}
          {cervicalMucusSection}
          {lhTestSection}
          {pregnancyTestSection}
        </>
      ) : (
        <>
          {cervicalMucusSection}
          {lhTestSection}
          {pregnancyTestSection}
          {bbtSection}
        </>
      )}

      {viewData.visibility.showPregnancyMetrics ? (
        <View
          style={styles.section}
        >
          <View style={styles.metricGroup}>
            <Text style={styles.sectionLabel}>{viewData.labels.weight}</Text>
            <Text style={styles.sectionHint}>{viewData.labels.weightHint}</Text>
            <View style={styles.metricInputRow}>
              <AppTextInput
                accessibilityLabel={`${viewData.labels.weight}, ${viewData.labels.weightUnit}`}
                inputMode="decimal"
                maxLength={6}
                onBlur={() => {
                  setWeightText(formatOptionalDecimal(record.weightKg));
                  setWeightRangeError(false);
                  endMetricEdit("weightKg");
                }}
                onChangeText={handleWeightChange}
                placeholder="0.00"
                style={[styles.input, styles.metricInput]}
                testID="day-log-weight-input"
                value={weightText}
              />
              <Text style={styles.metricUnit}>{viewData.labels.weightUnit}</Text>
            </View>
            {weightRangeError ? (
              <StatusBanner
                message={viewData.labels.weightRangeError}
                testID="day-log-weight-range-error"
                tone="error"
              />
            ) : null}
          </View>

          <View style={styles.metricGroup}>
            <Text style={styles.sectionLabel}>{viewData.labels.bloodPressure}</Text>
            <Text style={styles.sectionHint}>{viewData.labels.bloodPressureHint}</Text>
            <View style={styles.metricInputRow}>
              <AppTextInput
                accessibilityLabel={`${viewData.labels.bloodPressure}: ${viewData.labels.bloodPressureSystolicPlaceholder}, ${viewData.labels.bloodPressureUnit}`}
                inputMode="numeric"
                keyboardType="number-pad"
                maxLength={3}
                onBlur={() => {
                  setSystolicText(formatOptionalInteger(record.bpSystolic));
                  setSystolicRangeError(false);
                  endMetricEdit("bpSystolic");
                }}
                onChangeText={handleSystolicChange}
                placeholder={viewData.labels.bloodPressureSystolicPlaceholder}
                style={[styles.input, styles.metricInput]}
                testID="day-log-bp-systolic-input"
                value={systolicText}
              />
              <Text style={styles.metricSeparator}>/</Text>
              <AppTextInput
                accessibilityLabel={`${viewData.labels.bloodPressure}: ${viewData.labels.bloodPressureDiastolicPlaceholder}, ${viewData.labels.bloodPressureUnit}`}
                inputMode="numeric"
                keyboardType="number-pad"
                maxLength={3}
                onBlur={() => {
                  setDiastolicText(formatOptionalInteger(record.bpDiastolic));
                  setDiastolicRangeError(false);
                  endMetricEdit("bpDiastolic");
                }}
                onChangeText={handleDiastolicChange}
                placeholder={viewData.labels.bloodPressureDiastolicPlaceholder}
                style={[styles.input, styles.metricInput]}
                testID="day-log-bp-diastolic-input"
                value={diastolicText}
              />
              <Text style={styles.metricUnit}>{viewData.labels.bloodPressureUnit}</Text>
            </View>
            {systolicRangeError || diastolicRangeError ? (
              <StatusBanner
                message={viewData.labels.bloodPressureRangeError}
                testID="day-log-bp-range-error"
                tone="error"
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {viewData.visibility.showNotes ? (
        <View
          style={styles.section}
        >
          <View style={styles.notesSection}>
            <Text style={styles.sectionLabel}>{viewData.labels.notes}</Text>
            <AppTextInput
              accessibilityLabel={viewData.labels.notes}
              {...healthTextInputProps}
              multiline
              onChangeText={(value) => {
                if (isDayNotesLimitReached(value)) {
                  speakOnNative(viewData.labels.notesLimitReached);
                }
                onPatch({ notes: value });
              }}
              placeholder={viewData.labels.notesPlaceholder}
              style={[styles.input, styles.notesInput]}
              testID="day-log-notes-input"
              value={record.notes}
            />
            {isDayNotesLimitReached(record.notes) ? (
              <Text
                role="status"
                style={styles.sectionHint}
                testID="day-log-notes-limit"
              >
                {viewData.labels.notesLimitReached}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {showsSaveAction || onCancel ? (
        <View style={styles.actions}>
          {showsSaveAction ? (
            <AppButton
              disabled={isSaving}
              label={entryExists ? viewData.actions.updateLabel : viewData.actions.saveLabel}
              onPress={onSave}
              testID="day-log-save-button"
            />
          ) : null}
          {onCancel ? (
            <AppButton
              disabled={isSaving}
              label={cancelLabel ?? ""}
              onPress={onCancel}
              testID="day-log-cancel-button"
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}

      {statusMessage ? (
        <StatusBanner message={statusMessage} tone={statusTone} testID="day-log-status-banner" />
      ) : null}

      {onDelete && entryExists ? (
        <View style={styles.dangerSection}>
          <View style={styles.dangerButtonWrap}>
            <AppButton
              disabled={isSaving}
              label={viewData.actions.deleteLabel}
              onPress={onDelete}
              testID="day-log-delete-button"
              variant="danger_secondary"
            />
          </View>
          <Text style={styles.deleteHint}>{viewData.labels.deleteHint}</Text>
        </View>
      ) : null}
    </FeatureCard>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    section: {
      gap: spacing.sm,
    },
    sectionLabel: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "600",
    },
    // Web stage 06 tails 2: the Mood and Symptoms headings are 17px.
    diaryHeading: {
      fontSize: 17,
    },
    periodRow: {
      borderBottomColor: colors.lineSoft,
      borderBottomWidth: 1,
      paddingBottom: 4,
    },
    periodIcon: {
      color: colors.ribbonMenstrual,
    },
    sectionHint: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    bbtDetails: {
      gap: spacing.xs,
    },
    bleedingSafetyHint: {
      backgroundColor: colors.accentSoft,
      borderRadius: 12,
      color: colors.text,
      fontSize: 13,
      lineHeight: 19,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    input: {
      backgroundColor: colors.surfaceTint,
      borderColor: colors.lineSoft,
      borderRadius: 18,
      borderWidth: 1,
      color: colors.text,
      fontSize: 15,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    notesInput: {
      minHeight: 112,
      textAlignVertical: "top",
    },
    metricGroup: {
      gap: spacing.xs,
    },
    metricInputRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
    },
    metricInput: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 64,
    },
    metricUnit: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: "600",
    },
    metricSeparator: {
      color: colors.textMuted,
      fontSize: 15,
      fontWeight: "700",
    },
    actions: {
      gap: spacing.sm,
    },
    moreSymptomsButton: {
      alignItems: "center",
      alignSelf: "flex-start",
      flexDirection: "row",
      gap: spacing.xs,
      minHeight: 44,
    },
    moreSymptomsIcon: {
      color: colors.accentText,
    },
    moreSymptomsText: {
      color: colors.accentText,
      fontSize: 17,
      fontWeight: "600",
    },
    notesSection: {
      gap: spacing.sm,
    },
    deleteHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
    },
    dangerSection: {
      alignItems: "flex-start",
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      gap: spacing.xs,
      paddingTop: spacing.sm,
    },
    dangerButtonWrap: {
      alignSelf: "flex-start",
    },
  });

function sanitizeBbtInput(raw: string): string {
  // Monkey-proofing: keep only digits and a single decimal separator, shaped
  // like a temperature (max 3 integer + 2 fractional digits). Anything else the
  // user types (letters, extra dots, overlong values) is dropped before state.
  const cleaned = raw.replace(",", ".").replace(/[^\d.]/g, "");
  const dotIndex = cleaned.indexOf(".");
  if (dotIndex === -1) {
    return cleaned.slice(0, 3);
  }
  const intPart = cleaned.slice(0, dotIndex).slice(0, 3);
  const fracPart = cleaned.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${fracPart}`;
}

// Same shape as sanitizeBbtInput (max 3 integer + 2 fractional digits), which
// happens to fit the 30-250 kg weight range too -- kept as its own function
// since it sanitizes a different domain field, not a refactor of the BBT path.
function sanitizeWeightInput(raw: string): string {
  const cleaned = raw.replace(",", ".").replace(/[^\d.]/g, "");
  const dotIndex = cleaned.indexOf(".");
  if (dotIndex === -1) {
    return cleaned.slice(0, 3);
  }
  const intPart = cleaned.slice(0, dotIndex).slice(0, 3);
  const fracPart = cleaned.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${fracPart}`;
}

// Blood pressure is stored as a whole mmHg number (normalizeDayBpSystolic /
// normalizeDayBpDiastolic round to the nearest integer) -- digits only, up to
// 3 of them.
function sanitizeBpInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 3);
}

// weightKg/bpSystolic/bpDiastolic are genuinely optional (absent, never a
// 0-sentinel) -- these render an absent or non-positive value as an empty
// field rather than "0", matching normalizeDayWeightKg/
// normalizeDayBpSystolic/normalizeDayBpDiastolic's own absent-below-minimum
// treatment of 0.
function formatOptionalDecimal(value: number | undefined): string {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? String(value)
    : "";
}

function formatOptionalInteger(value: number | undefined): string {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? String(Math.round(value))
    : "";
}

function buildCollapsedSymptomOptions(
  options: DayLogEditorViewData["options"]["symptoms"],
  selectedIDs: DayLogRecord["symptomIDs"],
) {
  const MAX_VISIBLE_SYMPTOMS = 6;
  const selected = new Set(selectedIDs);
  const collapsed = options.slice(0, MAX_VISIBLE_SYMPTOMS);
  const remaining: DayLogEditorViewData["options"]["symptoms"][number][] = [];
  const visibleValues = new Set(collapsed.map((option) => option.value));

  for (const option of options.slice(MAX_VISIBLE_SYMPTOMS)) {
    if (selected.has(option.value) && !visibleValues.has(option.value)) {
      remaining.push(option);
      visibleValues.add(option.value);
    }
  }

  return {
    hiddenCount: Math.max(options.length - visibleValues.size, 0),
    options: [...collapsed, ...remaining],
  };
}
