import type { SymptomID } from "../../../models/symptom";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import {
  archiveSettingsSymptom,
  createSettingsSymptom,
  restoreSettingsSymptom,
  updateSettingsSymptom,
} from "../../../services/settings-screen-service";
import type {
  LoadedSettingsState,
  SettingsViewData,
} from "../../../services/settings-view-service";
import {
  createDefaultSymptomDraft,
  isCreateSymptomDraftUnsaved,
  listUnsavedSymptomRows,
  type SymptomDraftValues,
} from "../../../services/symptom-policy";
import { removeRowSymptomDraft } from "./settings-screen-updaters";
import { resolveSettingsSymptomErrorMessage } from "./settings-screen-messages";

type SymptomActionContext = {
  createSymptomDraft: SymptomDraftValues;
  resetSymptomMessages: () => void;
  setCreateSymptomDraft: (
    updater: (current: SymptomDraftValues) => SymptomDraftValues,
  ) => void;
  setCreateSymptomErrorMessage: (value: string) => void;
  setCreateSymptomStatusMessage: (value: string) => void;
  setRowSymptomDrafts: (
    updater: (current: Record<string, SymptomDraftValues>) => Record<string, SymptomDraftValues>,
  ) => void;
  setRowSymptomErrorMessages: (value: Record<string, string>) => void;
  setRowSymptomStatusMessages: (value: Record<string, string>) => void;
  setState: (
    update: (current: LoadedSettingsState | null) => LoadedSettingsState | null,
  ) => void;
  storage: LocalAppStorage;
  viewData: SettingsViewData;
};

// Each action resolves to the state it stored, or null when it stored nothing.
type SymptomActionResult = Promise<LoadedSettingsState | null>;

// Puts the record the action changed into the live list and leaves the rest.
function showStoredSymptoms(
  setState: SymptomActionContext["setState"],
  before: LoadedSettingsState,
  after: LoadedSettingsState,
) {
  const changed = after.symptomRecords.filter(
    (record) => !before.symptomRecords.includes(record),
  );
  setState((current) =>
    current
      ? {
          ...current,
          symptomRecords: changed.reduce(
            (records, record) =>
              records.some(({ id }) => id === record.id)
                ? records.map((existing) => (existing.id === record.id ? record : existing))
                : [...records, record],
            current.symptomRecords,
          ),
        }
      : current,
  );
}

// Stores every typed symptom name, for the "save" answer on leaving. Stops at
// the first one that cannot be stored; its error stays on the screen.
export async function runSaveSymptomDraftsAction(
  context: SymptomActionContext,
  readyState: LoadedSettingsState,
  rowSymptomDrafts: Record<string, SymptomDraftValues>,
): Promise<boolean> {
  let state: LoadedSettingsState | null = readyState;
  for (const symptomID of listUnsavedSymptomRows(readyState.symptomRecords, rowSymptomDrafts)) {
    state = await runUpdateSymptomAction(context, state, rowSymptomDrafts, symptomID);
    if (!state) {
      return false;
    }
  }
  if (isCreateSymptomDraftUnsaved(context.createSymptomDraft)) {
    state = await runCreateSymptomAction(context, state);
  }
  return state !== null;
}

export async function runCreateSymptomAction(
  context: SymptomActionContext,
  readyState: LoadedSettingsState,
): SymptomActionResult {
  const {
    createSymptomDraft,
    resetSymptomMessages,
    setCreateSymptomDraft,
    setCreateSymptomErrorMessage,
    setCreateSymptomStatusMessage,
    setState,
    storage,
    viewData,
  } = context;

  resetSymptomMessages();

  const result = await createSettingsSymptom(storage, readyState, createSymptomDraft);
  if (!result.ok) {
    setCreateSymptomErrorMessage(
      resolveSettingsSymptomErrorMessage(result.errorCode, viewData),
    );
    return null;
  }

  showStoredSymptoms(setState, readyState, result.state);
  // A name typed while this one was stored is the next draft.
  setCreateSymptomDraft((current) =>
    current === createSymptomDraft ? createDefaultSymptomDraft() : current,
  );
  setCreateSymptomStatusMessage(viewData.symptoms.status.created);
  return result.state;
}

export async function runUpdateSymptomAction(
  context: SymptomActionContext,
  readyState: LoadedSettingsState,
  rowSymptomDrafts: Record<string, SymptomDraftValues>,
  symptomID: SymptomID,
): SymptomActionResult {
  const {
    resetSymptomMessages,
    setRowSymptomDrafts,
    setRowSymptomErrorMessages,
    setRowSymptomStatusMessages,
    setState,
    storage,
    viewData,
  } = context;

  resetSymptomMessages();
  const currentRecord = readyState.symptomRecords.find((record) => record.id === symptomID);
  if (!currentRecord) {
    setRowSymptomErrorMessages({
      [symptomID]: viewData.symptoms.errors.notFound,
    });
    return null;
  }

  const payload: SymptomDraftValues = rowSymptomDrafts[symptomID] ?? {
    label: currentRecord.label,
    icon: currentRecord.icon,
  };

  const result = await updateSettingsSymptom(storage, readyState, symptomID, payload);
  if (!result.ok) {
    setRowSymptomErrorMessages({
      [symptomID]: resolveSettingsSymptomErrorMessage(result.errorCode, viewData),
    });
    return null;
  }

  showStoredSymptoms(setState, readyState, result.state);
  setRowSymptomDrafts((current) =>
    current[symptomID] === rowSymptomDrafts[symptomID]
      ? removeRowSymptomDraft(current, symptomID)
      : current,
  );
  setRowSymptomStatusMessages({
    [symptomID]: viewData.symptoms.status.updated,
  });
  return result.state;
}

export async function runArchiveSymptomAction(
  context: SymptomActionContext,
  readyState: LoadedSettingsState,
  symptomID: SymptomID,
) {
  const {
    resetSymptomMessages,
    setRowSymptomErrorMessages,
    setRowSymptomStatusMessages,
    setState,
    storage,
    viewData,
  } = context;

  resetSymptomMessages();
  const result = await archiveSettingsSymptom(storage, readyState, symptomID);
  if (!result.ok) {
    setRowSymptomErrorMessages({
      [symptomID]: resolveSettingsSymptomErrorMessage(result.errorCode, viewData),
    });
    return;
  }

  showStoredSymptoms(setState, readyState, result.state);
  setRowSymptomStatusMessages({
    [symptomID]: viewData.symptoms.status.archived,
  });
}

export async function runRestoreSymptomAction(
  context: SymptomActionContext,
  readyState: LoadedSettingsState,
  symptomID: SymptomID,
) {
  const {
    resetSymptomMessages,
    setRowSymptomErrorMessages,
    setRowSymptomStatusMessages,
    setState,
    storage,
    viewData,
  } = context;

  resetSymptomMessages();
  const result = await restoreSettingsSymptom(storage, readyState, symptomID);
  if (!result.ok) {
    setRowSymptomErrorMessages({
      [symptomID]: resolveSettingsSymptomErrorMessage(result.errorCode, viewData),
    });
    return;
  }

  showStoredSymptoms(setState, readyState, result.state);
  setRowSymptomStatusMessages({
    [symptomID]: viewData.symptoms.status.restored,
  });
}
