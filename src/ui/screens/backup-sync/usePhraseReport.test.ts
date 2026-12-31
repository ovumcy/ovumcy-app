import { act, renderHook } from "@testing-library/react-native";

import * as screenService from "../../../services/backup-sync-screen-service";
import { NO_PHRASE_REPORT } from "../../../services/phrase-change-view-service";
import type { PhraseReport } from "../../../sync/sync-state-phrase-run";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import { usePhraseReport } from "./usePhraseReport";

const UNUSED: PhraseReport = { newPhrase: "not_in_force", phraseNews: null };
const UNDECIDED: PhraseReport = { newPhrase: "unknown", phraseNews: { status: "undecided" } };

it("reads and notes nothing without an account", async () => {
  const read = jest.spyOn(screenService, "readBackupSyncPhraseNews").mockResolvedValue(null);
  read.mockClear();
  const storage = createSettingsStorageMock();
  const secretStore = createSyncSecretStoreMock();
  const { result } = await renderHook(() => usePhraseReport(storage, secretStore, null));
  await act(async () => result.current.noteReport(UNDECIDED));
  expect(result.current.report).toBe(NO_PHRASE_REPORT);
  expect(read).not.toHaveBeenCalled();
});

it("takes away only what was on the screen, not what a run has noted since", async () => {
  jest.spyOn(screenService, "readBackupSyncPhraseNews").mockResolvedValue(null);
  const storage = createSettingsStorageMock();
  const secretStore = createSyncSecretStoreMock();
  const { result } = await renderHook(() => usePhraseReport(storage, secretStore, "account-a"));
  await act(async () => result.current.noteReport(UNUSED));
  const atTheStartOfTheRun = result.current;
  await act(async () => {
    atTheStartOfTheRun.noteReport(UNDECIDED);
    atTheStartOfTheRun.clear();
  });
  expect(result.current.report).toEqual(UNDECIDED);
  await act(async () => result.current.clear());
  expect(result.current.report).toBe(NO_PHRASE_REPORT);
});
