import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import {
  keepUnsavedSyncDraft,
  resolveBackupSyncErrorMessage,
} from "../../../services/backup-sync-view-service";
import {
  buildJoinChoiceView,
  buildJoinConfirmation,
  cacheCodeReader,
} from "../../../services/join-account-view-service";
import type { LoadedSettingsState } from "../../../services/settings-view-service";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import type { StateJoinOptions } from "../../../sync/sync-client-service";
import type { AskToJoin, JoinedAccount, JoinQuestion } from "../../../sync/sync-state-join-run";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

const NOTHING_TYPED: string[] = [];

type JoinAnswer = Awaited<ReturnType<AskToJoin>>;

/** The stored state could not be read after a confirmed join. */
export type UnreadableJoin = {
  ok: false;
  errorCode: "device_state_unavailable";
  isConfirmed: true;
  retryAfterSeconds?: undefined;
  deviceName?: undefined;
  state?: undefined;
};

export type BackupSyncJoin = ReturnType<typeof useBackupSyncJoin>;

/**
 * Join concern: the question before a recovery phrase adds this device to an account
 * under protocol v2, and what the screen shows after it. The answer is yes only after
 * the confirm and the device check. Every other way out of the question answers null,
 * and with null nothing is replaced and nobody is left out. The typed codes live here,
 * in memory, until the run ends.
 */
export function useBackupSyncJoin(core: BackupSyncSessionCore) {
  const {
    language,
    reloadPartnerAccess,
    setAccountChangeRecoveryPhrase,
    setAccountStatusMessage,
    setErrorState,
    setGeneratedRecoveryPhrase,
    setState,
    state,
    viewData,
  } = core;
  const copy = getJoinAccountCopy(language);

  const [question, setQuestion] = useState<JoinQuestion | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [typedCodes, setTypedCodes] = useState(NOTHING_TYPED);
  const [notice, setNotice] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const isConfirmingRef = useRef(false);
  const [joinedAccount, setJoinedAccount] = useState<JoinedAccount | null>(null);

  const openQuestionRef = useRef<{ answer: (answer: JoinAnswer) => void } | null>(null);
  const isMountedRef = useRef(true);
  const isFocusedRef = useRef(true);

  const answer = useCallback((given: JoinAnswer) => {
    const open = openQuestionRef.current;
    openQuestionRef.current = null;
    open?.answer(given);
  }, []);
  const decline = useCallback(() => {
    if (openQuestionRef.current) {
      answer(null);
      setQuestion(null);
    }
  }, [answer]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      answer(null);
    };
  }, [answer]);
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        decline();
      };
    }, [decline]),
  );

  // It is about the account that was signed in.
  if (joinedAccount && state?.hasSyncSession !== true) {
    setJoinedAccount(null);
  }

  const isScreenOpen = useCallback(() => isMountedRef.current, []);

  const askToJoin: AskToJoin = (asked) => {
    if (!isMountedRef.current || !isFocusedRef.current) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      openQuestionRef.current = { answer: resolve };
      setNotice("");
      setIsWorking(false);
      setQuestion({ ...asked, readCode: cacheCodeReader(asked.readCode) });
    });
  };

  /** Runs a phrase with the question at hand, and closes the question with the run. */
  async function run<T>(
    start: (options: StateJoinOptions) => Promise<T>,
  ): Promise<T | UnreadableJoin> {
    let isConfirmed = false;
    setJoinedAccount(null);
    try {
      return await start({
        askToJoin: async (asked) => {
          const given = await askToJoin(asked);
          isConfirmed ||= given !== null;
          return given;
        },
        isScreenOpen,
      });
    } catch (error) {
      // After the yes nobody can say any more that nothing was changed.
      if (!isConfirmed) {
        throw error;
      }
      return { ok: false, errorCode: "device_state_unavailable", isConfirmed: true };
    } finally {
      answer(null);
      setQuestion(null);
      setIsWorking(false);
      setTypedCodes(NOTHING_TYPED);
      setNotice("");
    }
  }

  const choice = question && buildJoinChoiceView(question, typedCodes, copy);

  function handleChangeCode(index: number, text: string) {
    setTypedCodes((current) => {
      const next = [...current];
      next[index] = text;
      return next;
    });
  }

  async function handleContinue() {
    const open = openQuestionRef.current;
    if (!open || !question || !choice?.canContinue || isConfirmingRef.current) {
      return;
    }
    isConfirmingRef.current = true;
    setIsConfirming(true);
    setNotice("");
    try {
      const { message, accept } = buildJoinConfirmation(question, choice, copy);
      if (!(await openConfirmation(message, accept, viewData.common.cancelAction))) {
        return;
      }
      if (openQuestionRef.current !== open) {
        return;
      }
      const challenge = await requestSensitiveActionChallenge(
        copy.confirm.deviceAuthPrompt,
        PHRASE_KEY_CHALLENGE,
      );
      // The question can have been closed behind the check.
      if (openQuestionRef.current !== open) {
        return;
      }
      if (!challenge.ok) {
        if (challenge.reason !== "cancelled") {
          setNotice(
            resolveBackupSyncErrorMessage(
              challenge.reason === "unavailable" ? "deviceAuthUnavailable" : "deviceAuthFailed",
              viewData.account,
            ),
          );
        }
        return;
      }
      setIsWorking(true);
      answer({ keepCodes: choice.keepCodes });
    } catch {
      setNotice(copy.confirm.failed);
    } finally {
      isConfirmingRef.current = false;
      setIsConfirming(false);
    }
  }

  // The stored state was read again after the join: the diary, and with it the profile,
  // can be another one. A phrase or card on the screen belongs to the replaced key.
  function showState(joined: LoadedSettingsState) {
    setGeneratedRecoveryPhrase("");
    setAccountChangeRecoveryPhrase("none");
    setState((current) => keepUnsavedSyncDraft(current, joined));
  }

  async function showJoined(joined: LoadedSettingsState, account: JoinedAccount) {
    setErrorState(null);
    showState(joined);
    if (hasMoreToSay(account)) {
      setJoinedAccount(account);
    } else {
      setAccountStatusMessage(copy.joined.status);
    }
    await reloadPartnerAccess(joined);
  }

  /** A run that stopped with the device signed in all the same. */
  async function showUnfinished(
    joined: LoadedSettingsState,
    failure: {
      errorCode: string;
      retryAfterSeconds?: number | undefined;
      deviceName?: string | undefined;
    },
  ) {
    showState(joined);
    setErrorState({
      code: failure.errorCode,
      // Under this one the screen offers the phrase again, which takes a session.
      scope: joined.hasSyncSession ? "sync" : "account",
      retryAfterSeconds: failure.retryAfterSeconds,
      deviceName: failure.deviceName,
    });
    await reloadPartnerAccess(joined);
  }

  /** After a restore or an upload the diary here is the account's newest backup. */
  function settleOtherBackup() {
    settle(() => ({ hasOtherBackup: false }));
  }

  /** These devices have left the list since. */
  function settleStillListed(goneIDs: readonly string[]) {
    settle(({ stillListed }) => ({
      stillListed: stillListed.filter(({ deviceID }) => !goneIDs.includes(deviceID)),
    }));
  }

  function settle(change: (account: JoinedAccount) => Partial<JoinedAccount>) {
    setJoinedAccount((current) => {
      const settled = current && { ...current, ...change(current) };
      return settled && hasMoreToSay(settled) ? settled : null;
    });
  }

  return {
    settleStillListed,
    copy,
    question,
    choice,
    notice,
    isConfirming,
    isWorking,
    joinedAccount,
    run,
    isScreenOpen,
    showJoined,
    showUnfinished,
    settleOtherBackup,
    dismissJoinedAccount: () => setJoinedAccount(null),
    handleChangeCode,
    handleContinue,
    handleCancel: decline,
  };
}

function hasMoreToSay({ stillListed, entriesLeftOut, hasOtherBackup }: JoinedAccount): boolean {
  return stillListed.length > 0 || entriesLeftOut > 0 || hasOtherBackup;
}
