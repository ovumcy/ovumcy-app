import {
  BUILTIN_ENTRY_PICKER_ORDER,
  BUILTIN_SYMPTOM_DEFINITIONS,
  DEFAULT_CUSTOM_SYMPTOM_COLOR,
  DEFAULT_CUSTOM_SYMPTOM_ICON,
  HIDDEN_BUILTIN_ENTRY_PICKER_SYMPTOM_IDS,
  MAX_CUSTOM_SYMPTOM_NAME_LENGTH,
  MAX_CUSTOM_SYMPTOM_ICON_LENGTH,
  MAX_SYMPTOM_ID_LENGTH,
  getBuiltinSymptomDefinition,
  type SymptomID,
  type SymptomRecord,
} from "../models/symptom";
import { isBuiltinSymptomReservedLabel } from "../i18n/symptom-copy";

export type SymptomDraftValues = {
  label: string;
  icon: string;
  color?: string;
};

export type SymptomValidationErrorCode =
  | "label_required"
  | "label_too_long"
  | "label_invalid_characters"
  | "icon_too_long"
  | "icon_invalid_characters"
  | "invalid_color"
  | "duplicate_label"
  | "catalog_full"
  | "builtin_edit_forbidden"
  | "not_found";

const HEX_SYMPTOM_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

let customSymptomCounter = 0;

export function createDefaultSymptomDraft(): SymptomDraftValues {
  return {
    label: "",
    icon: DEFAULT_CUSTOM_SYMPTOM_ICON,
  };
}

// A new symptom counts once it has a name; an icon alone cannot be stored.
export function isCreateSymptomDraftUnsaved(draft: SymptomDraftValues): boolean {
  return draft.label.trim() !== "";
}

// The symptoms whose typed name or picked icon differs from the stored one.
export function listUnsavedSymptomRows(
  records: readonly SymptomRecord[],
  drafts: Readonly<Record<string, SymptomDraftValues>>,
): SymptomID[] {
  return records
    .filter(({ icon, id, label }) => {
      const draft = drafts[id];
      return draft !== undefined && (draft.label !== label || draft.icon !== icon);
    })
    .map(({ id }) => id);
}

export function normalizeSymptomLabelKey(raw: string): string {
  return normalizeSymptomSpacing(raw).toLocaleLowerCase("en");
}

export function sortSymptomRecords(records: readonly SymptomRecord[]): SymptomRecord[] {
  const builtinOrder = new Map(
    BUILTIN_SYMPTOM_DEFINITIONS.map((definition, index) => [definition.id, index]),
  );

  return [...records].sort((left, right) => {
    if (left.isDefault !== right.isDefault) {
      return left.isDefault ? -1 : 1;
    }

    if (left.isDefault && right.isDefault) {
      return (builtinOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (builtinOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER);
    }

    const leftLabel = normalizeSymptomLabelKey(left.label);
    const rightLabel = normalizeSymptomLabelKey(right.label);
    if (leftLabel === rightLabel) {
      return left.sortOrder - right.sortOrder;
    }

    return leftLabel.localeCompare(rightLabel, "en");
  });
}

export function splitCustomSymptoms(records: readonly SymptomRecord[]) {
  const active: SymptomRecord[] = [];
  const archived: SymptomRecord[] = [];

  for (const record of sortSymptomRecords(records)) {
    if (record.isDefault) {
      continue;
    }

    if (record.isArchived) {
      archived.push(record);
      continue;
    }

    active.push(record);
  }

  return {
    active,
    archived,
  };
}

export function buildEntryPickerSymptoms(
  records: readonly SymptomRecord[],
  selectedIDs: readonly SymptomID[],
): SymptomRecord[] {
  const selected = new Set(selectedIDs);
  const builtinVisible: SymptomRecord[] = [];
  const activeCustom: SymptomRecord[] = [];
  const archivedCustom: SymptomRecord[] = [];
  const builtinOrder = new Map(
    BUILTIN_ENTRY_PICKER_ORDER.map((id, index) => [id, index]),
  );

  for (const record of sortSymptomRecords(records)) {
    const isSelected = selected.has(record.id);
    if (record.isDefault && HIDDEN_BUILTIN_ENTRY_PICKER_SYMPTOM_IDS.has(record.id) && !isSelected) {
      continue;
    }
    if (record.isArchived && !isSelected) {
      continue;
    }

    if (record.isDefault) {
      builtinVisible.push(record);
      continue;
    }

    if (record.isArchived) {
      archivedCustom.push(record);
      continue;
    }

    activeCustom.push(record);
  }

  builtinVisible.sort(
    (left, right) =>
      (builtinOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (builtinOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  );

  return [...builtinVisible, ...activeCustom, ...archivedCustom];
}

export function normalizeDayLogSymptomIDs(values: readonly string[]): SymptomID[] {
  const selected = new Set<SymptomID>();
  const normalized: SymptomID[] = [];

  for (const rawValue of values) {
    const value = rawValue.trim();
    if (!value || selected.has(value)) {
      continue;
    }

    selected.add(value);
    normalized.push(value);
  }

  return normalized;
}

// A symptom from a sync snapshot, or one an earlier restore stored. Null for one that cannot stand in the catalog:
// no record, no usable id, or a custom one with no name. Any other damaged field
// takes its default, an over-long name is cut, and a key this build does not
// know stays, so the next upload does not lose it.
export function sanitizeRestoredSymptomRecord(value: unknown): SymptomRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  if (id === "" || id.length > MAX_SYMPTOM_ID_LENGTH) {
    return null;
  }

  const builtin = getBuiltinSymptomDefinition(id);
  const label =
    typeof record.label === "string" && record.label.trim() !== ""
      ? [...record.label].slice(0, MAX_CUSTOM_SYMPTOM_NAME_LENGTH).join("")
      : builtin?.label;
  if (label === undefined) {
    return null;
  }

  return {
    ...record,
    id,
    slug: typeof record.slug === "string" ? record.slug : id,
    label,
    icon:
      typeof record.icon === "string" &&
      [...record.icon].length <= MAX_CUSTOM_SYMPTOM_ICON_LENGTH
        ? record.icon
        : (builtin?.icon ?? DEFAULT_CUSTOM_SYMPTOM_ICON),
    color:
      typeof record.color === "string" && HEX_SYMPTOM_COLOR_PATTERN.test(record.color)
        ? record.color
        : (builtin?.color ?? DEFAULT_CUSTOM_SYMPTOM_COLOR),
    isArchived: record.isArchived === true,
    sortOrder:
      typeof record.sortOrder === "number" && Number.isFinite(record.sortOrder)
        ? record.sortOrder
        : BUILTIN_SYMPTOM_DEFINITIONS.length,
    isDefault: builtin !== null || record.isDefault === true,
  };
}

export function filterKnownSymptomIDs(
  records: readonly SymptomRecord[],
  values: readonly string[],
): SymptomID[] {
  const known = new Set(records.map((record) => record.id));
  return normalizeDayLogSymptomIDs(values).filter((value) => known.has(value));
}

export function createCustomSymptomRecord(
  records: readonly SymptomRecord[],
  draft: SymptomDraftValues,
): { ok: true; record: SymptomRecord } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const labelResult = normalizeSymptomLabelInput(draft.label);
  if (!labelResult.ok) {
    return labelResult;
  }

  if (!isSymptomLabelAvailable(records, labelResult.value)) {
    return {
      ok: false,
      errorCode: "duplicate_label",
    };
  }

  const iconResult = normalizeSymptomIconInput(draft.icon);
  if (!iconResult.ok) {
    return iconResult;
  }

  const colorResult = resolveSymptomColorInput(
    draft.color ?? "",
    DEFAULT_CUSTOM_SYMPTOM_COLOR,
  );
  if (!colorResult.ok) {
    return colorResult;
  }

  const sortOrder = records.reduce(
    (maximum, record) => Math.max(maximum, record.sortOrder),
    -1,
  ) + 1;

  return {
    ok: true,
    record: {
      id: createCustomSymptomID(),
      slug: createCustomSymptomSlug(labelResult.value),
      label: labelResult.value,
      icon: iconResult.value,
      color: colorResult.value,
      isArchived: false,
      sortOrder,
      isDefault: false,
    },
  };
}

export function updateCustomSymptomRecord(
  records: readonly SymptomRecord[],
  recordID: SymptomID,
  draft: SymptomDraftValues,
): { ok: true; record: SymptomRecord } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const currentRecord = records.find((record) => record.id === recordID);
  if (!currentRecord) {
    return {
      ok: false,
      errorCode: "not_found",
    };
  }
  if (currentRecord.isDefault) {
    return {
      ok: false,
      errorCode: "builtin_edit_forbidden",
    };
  }

  const labelResult = normalizeSymptomLabelInput(draft.label);
  if (!labelResult.ok) {
    return labelResult;
  }

  if (!isSymptomLabelAvailable(records, labelResult.value, recordID)) {
    return {
      ok: false,
      errorCode: "duplicate_label",
    };
  }

  const iconResult = normalizeSymptomIconInput(draft.icon);
  if (!iconResult.ok) {
    return iconResult;
  }

  const colorResult = resolveSymptomColorInput(draft.color ?? "", currentRecord.color);
  if (!colorResult.ok) {
    return colorResult;
  }

  return {
    ok: true,
    record: {
      ...currentRecord,
      label: labelResult.value,
      icon: iconResult.value,
      color: colorResult.value,
    },
  };
}

export function archiveCustomSymptomRecord(
  records: readonly SymptomRecord[],
  recordID: SymptomID,
): { ok: true; record: SymptomRecord } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const currentRecord = records.find((record) => record.id === recordID);
  if (!currentRecord) {
    return {
      ok: false,
      errorCode: "not_found",
    };
  }
  if (currentRecord.isDefault) {
    return {
      ok: false,
      errorCode: "builtin_edit_forbidden",
    };
  }
  if (currentRecord.isArchived) {
    return {
      ok: true,
      record: currentRecord,
    };
  }

  return {
    ok: true,
    record: {
      ...currentRecord,
      isArchived: true,
    },
  };
}

export function restoreCustomSymptomRecord(
  records: readonly SymptomRecord[],
  recordID: SymptomID,
): { ok: true; record: SymptomRecord } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const currentRecord = records.find((record) => record.id === recordID);
  if (!currentRecord) {
    return {
      ok: false,
      errorCode: "not_found",
    };
  }
  if (currentRecord.isDefault) {
    return {
      ok: false,
      errorCode: "builtin_edit_forbidden",
    };
  }
  if (!currentRecord.isArchived) {
    return {
      ok: true,
      record: currentRecord,
    };
  }
  if (!isSymptomLabelAvailable(records, currentRecord.label, currentRecord.id)) {
    return {
      ok: false,
      errorCode: "duplicate_label",
    };
  }

  return {
    ok: true,
    record: {
      ...currentRecord,
      isArchived: false,
    },
  };
}

export function normalizeSymptomLabelInput(
  raw: string,
): { ok: true; value: string } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const label = normalizeSymptomSpacing(raw);

  if (label === "") {
    return {
      ok: false,
      errorCode: "label_required",
    };
  }

  if ([...label].length > MAX_CUSTOM_SYMPTOM_NAME_LENGTH) {
    return {
      ok: false,
      errorCode: "label_too_long",
    };
  }

  if (containsInvalidPlainTextLabelRune(label)) {
    return {
      ok: false,
      errorCode: "label_invalid_characters",
    };
  }

  return {
    ok: true,
    value: label,
  };
}

export function normalizeSymptomIconInput(
  raw: string,
): { ok: true; value: string } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const icon = raw.trim();
  if (icon === "") {
    return { ok: true, value: DEFAULT_CUSTOM_SYMPTOM_ICON };
  }

  if ([...icon].length > MAX_CUSTOM_SYMPTOM_ICON_LENGTH) {
    return { ok: false, errorCode: "icon_too_long" };
  }

  if (containsInvalidPlainTextLabelRune(icon)) {
    return { ok: false, errorCode: "icon_invalid_characters" };
  }

  return { ok: true, value: icon };
}

export function resolveSymptomColorInput(
  raw: string,
  fallback: string,
): { ok: true; value: string } | { ok: false; errorCode: SymptomValidationErrorCode } {
  const normalized = raw.trim().toUpperCase();
  const candidate =
    normalized === ""
      ? (fallback.trim().toUpperCase() || DEFAULT_CUSTOM_SYMPTOM_COLOR)
      : normalized;

  if (!HEX_SYMPTOM_COLOR_PATTERN.test(candidate)) {
    return {
      ok: false,
      errorCode: "invalid_color",
    };
  }

  return {
    ok: true,
    value: candidate,
  };
}

function containsInvalidPlainTextLabelRune(value: string): boolean {
  for (const rune of value) {
    if (rune < " " || rune === "<" || rune === ">") {
      return true;
    }
  }

  return false;
}

function normalizeSymptomSpacing(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function isSymptomLabelAvailable(
  records: readonly SymptomRecord[],
  label: string,
  excludeID?: SymptomID,
): boolean {
  const targetKey = normalizeSymptomLabelKey(label);

  if (isBuiltinSymptomReservedLabel(label)) {
    return false;
  }

  for (const record of records) {
    if (excludeID && record.id === excludeID) {
      continue;
    }
    if (normalizeSymptomLabelKey(record.label) === targetKey) {
      return false;
    }
  }

  return true;
}

function createCustomSymptomSlug(label: string): string {
  const base = normalizeSymptomLabelKey(label)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (base !== "") {
    return base;
  }

  return "custom-symptom";
}

function createCustomSymptomID(): SymptomID {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `custom_${globalThis.crypto.randomUUID()}`;
  }

  customSymptomCounter += 1;
  return `custom_${Date.now().toString(36)}_${customSymptomCounter.toString(36)}`;
}
