import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  snapshotNeedsNewerApp,
} from "../sync/sync-snapshot-service";
import {
  discardSession,
  resumeOrCreateSession,
  startNextSession,
  stopContraction,
} from "./contraction-timer-service";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import { previewImportBackupEnvelope, restoreFromJSONBackup } from "./import-service";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 27, 9, minutes));

async function timeContraction(
  storage: ReturnType<typeof createVolatileWebAppStorage>,
  minute: number,
) {
  const current = await resumeOrCreateSession(storage, at(minute));
  const stopped = await stopContraction(storage, current, at(minute).toISOString(), at(minute + 1));
  if (!stopped.ok) {
    throw new Error("not stored");
  }
  return stopped.session;
}

async function finishedPhone() {
  const storage = createVolatileWebAppStorage();
  const finished = await timeContraction(storage, 0);
  const next = await startNextSession(storage, at(10));
  if (!next.ok) {
    throw new Error("not stored");
  }
  return { storage, finished, next: next.session };
}

describe("a finished contraction session", () => {
  it("is not resumed, and the next one starts when the timer is opened", async () => {
    const { storage, next } = await finishedPhone();
    expect(await resumeOrCreateSession(storage, at(40))).toEqual({
      ...next,
      startedAt: at(40).toISOString(),
    });
  });

  it("is not resumed after the session that followed it was discarded", async () => {
    const { storage, finished } = await finishedPhone();
    const following = await timeContraction(storage, 20);
    expect(await discardSession(storage, following, at(25))).toMatchObject({ ok: true });

    const reopened = await resumeOrCreateSession(storage, at(30));
    expect(reopened.contractions).toEqual([]);
    expect(await storage.listContractionSessions()).toContainEqual(finished);
  });

  it("is followed by an empty session only while it could be resumed", async () => {
    const { storage, finished } = await finishedPhone();
    await resumeOrCreateSession(storage, at(130));
    expect(await storage.listContractionSessions()).toHaveLength(2);
    await resumeOrCreateSession(storage, at(131));
    expect(await storage.listContractionSessions()).toEqual([finished]);
  });

  it("opens the timer when the expired empty session cannot be deleted", async () => {
    const { storage } = await finishedPhone();
    jest.spyOn(storage, "deleteContractionSession").mockRejectedValue(new Error("busy"));
    expect((await resumeOrCreateSession(storage, at(200))).contractions).toEqual([]);
  });

  it("goes into a backup file without the empty one", async () => {
    const { storage, finished } = await finishedPhone();
    const { state } = await loadLocalExportState(storage, at(12));
    const file = await buildLocalExportArtifact(storage, state, "json", at(12));
    if (!file.ok) {
      throw new Error("not exported");
    }
    expect(JSON.parse(String(file.artifact.content)).contractionSessions).toEqual([finished]);
  });

  it("is the only one restored from a file that holds the empty one", async () => {
    const { storage, finished, next } = await finishedPhone();
    const { state } = await loadLocalExportState(storage, at(12));
    const file = await buildLocalExportArtifact(storage, state, "json", at(12));
    if (!file.ok) {
      throw new Error("not exported");
    }
    const content = JSON.stringify({
      ...JSON.parse(String(file.artifact.content)),
      contractionSessions: [finished, next],
    });
    const other = createVolatileWebAppStorage();
    const counts = { contractionSessionsAdded: 1, contractionSessionsSkipped: 1 };
    expect(await previewImportBackupEnvelope(other, JSON.parse(content))).toMatchObject(counts);
    expect(await restoreFromJSONBackup(other, content)).toMatchObject({ ok: true, outcome: counts });
    expect(await other.listContractionSessions()).toHaveLength(1);
  });

  it("goes into the sync snapshot of today's version", async () => {
    const { storage } = await finishedPhone();
    const snapshot = decodeSyncSnapshot(
      encodeSyncSnapshot(await buildSyncSnapshot(storage, at(12))),
    );
    expect(snapshot.schemaVersion).toBe(5);
    expect(snapshotNeedsNewerApp(snapshot)).toBe(false);
    expect(snapshot.contractionSessions).toHaveLength(2);
  });
});
