import { useCallback, useEffect, useState } from "react";

import { readBackupSyncPhraseNews } from "../../../services/backup-sync-screen-service";
import {
  NO_PHRASE_REPORT,
  withReadNews,
} from "../../../services/phrase-change-view-service";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import type { PhraseNews } from "../../../sync/sync-state-phrase-news";
import type { PhraseReport } from "../../../sync/sync-state-phrase-run";

/**
 * What is known about the recovery phrase of the signed-in account: the end of the last
 * run, and the news that the person has not said they read. It is read from the device
 * when the screen opens, so that a change whose end nobody saw is told then. Kept for
 * each account: a late answer never speaks about another one.
 */
export function usePhraseReport(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  account: string | null,
) {
  const [reports, setReports] = useState<Readonly<Record<string, PhraseReport>>>({});

  const update = useCallback(
    (change: (report: PhraseReport) => PhraseReport) => {
      if (account !== null) {
        setReports((current) => ({
          ...current,
          [account]: change(current[account] ?? NO_PHRASE_REPORT),
        }));
      }
    },
    [account],
  );
  /** Undefined where a run did not look: what is said stays then. */
  const noteNews = useCallback(
    (news: PhraseNews | null | undefined) => {
      if (news !== undefined) {
        update((report) => withReadNews(report, news));
      }
    },
    [update],
  );

  useEffect(() => {
    if (account === null) {
      return;
    }
    let isWanted = true;
    void readBackupSyncPhraseNews(storage, secretStore)
      .catch(() => null)
      .then((news) => {
        if (isWanted && news !== null) {
          noteNews(news);
        }
      });
    return () => {
      isWanted = false;
    };
  }, [account, noteNews, secretStore, storage]);

  const report = (account !== null && reports[account]) || NO_PHRASE_REPORT;
  return {
    report,
    noteNews,
    noteReport: (next: PhraseReport) => update(() => next),
    /** Takes away what is on the screen, and never what a run has noted since. */
    clear: () => update((current) => (current === report ? NO_PHRASE_REPORT : current)),
  };
}
