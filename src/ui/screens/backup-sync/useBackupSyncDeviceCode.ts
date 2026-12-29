import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import {
  offersBackupSyncDeviceCode,
  readBackupSyncDeviceCode,
} from "../../../services/backup-sync-screen-service";
import { resolveBackupSyncErrorPresentation } from "../../../services/backup-sync-view-service";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

export type OwnDeviceCodeView =
  | { status: "reading" }
  | { status: "shown"; code: string; isCurrentList: boolean }
  | { status: "failed"; message: string };

/**
 * Own-code concern: the code by which another device keeps this one. It is read once
 * for each time the screen shows it, held in this state alone, and gone when the
 * screen closes.
 */
export function useBackupSyncDeviceCode(core: BackupSyncSessionCore) {
  const { language, state, storage, syncSecretStore, viewData } = core;
  const copy = getJoinAccountCopy(language).ownCode;
  const [view, setView] = useState<OwnDeviceCodeView | null>(null);
  // The reading that the screen waits for. Closing the screen leaves none.
  const readingRef = useRef<object | null>(null);

  const close = useCallback(() => {
    readingRef.current = null;
    setView(null);
  }, []);
  useEffect(
    () => () => {
      readingRef.current = null;
    },
    [],
  );
  useFocusEffect(useCallback(() => close, [close]));

  async function show() {
    if (!state || view?.status === "reading") {
      return;
    }
    const reading = {};
    const isWanted = () => readingRef.current === reading;
    readingRef.current = reading;
    setView({ status: "reading" });
    const result = await readBackupSyncDeviceCode(
      storage,
      syncSecretStore,
      state,
      isWanted,
    ).catch(() => ({ ok: false as const, errorCode: "generic" as const }));
    if (!isWanted()) {
      return;
    }
    setView(
      result.ok
        ? { status: "shown", code: result.code, isCurrentList: result.isCurrentList }
        : { status: "failed", message: describeRefusal(result) },
    );
  }

  function describeRefusal(refusal: {
    errorCode: string;
    retryAfterSeconds?: number;
    deviceName?: string;
  }): string {
    switch (refusal.errorCode) {
      case "device_not_listed":
        return copy.notListed;
      case "device_change_waiting":
        return copy.changeWaiting;
      case "generic":
        return copy.failed;
      default:
        return (
          resolveBackupSyncErrorPresentation(
            refusal.errorCode,
            "sync",
            viewData.account,
            refusal.retryAfterSeconds,
            state?.managedPremiumAccess.planStatus,
            refusal.deviceName,
          ).syncMessage || copy.failed
        );
    }
  }

  return {
    copy,
    isOffered: state !== null && offersBackupSyncDeviceCode(state),
    view,
    show,
    close,
  };
}
