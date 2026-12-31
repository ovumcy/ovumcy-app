import type { ListedDevice } from "../security/protocol-v2-device-names";
import {
  buildRecoveryKeyId,
  deriveRecoveryKeys,
  type ProtocolV2Keys,
} from "../security/protocol-v2-keys";
import type { BuiltEntry } from "../security/protocol-v2-registry-builder";
import { hasRecoveryKeys } from "../security/protocol-v2-registry-trust";
import { createRecoveryPhrase, isValidRecoveryPhrase } from "../security/sync-crypto";
import { loadDeviceRegistry, resumePendingEntry } from "./device-registry-state";
import type { SyncRecoveryKeyStepUp } from "./sync-api-client";
import { type PhraseNews, readPhraseNews } from "./sync-state-phrase-news";
import { requireCurrent } from "./sync-state-read";
import { refuse, StateRunError, type StateRunFailure } from "./sync-state-refusal";
import { isPhraseOf, type PhraseStep } from "./sync-state-remove";
import type { RestartWay } from "./sync-state-restart";
import type { Run } from "./sync-state-run";

/**
 * The steps that a new recovery phrase adds to a change of the list
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5): it is made and
 * shown, the person confirms that they have it, and then says who they are. Only after
 * that anything is sent. The phrase and the credentials live in this object for one run
 * and are stored nowhere.
 */

export type PhraseQuestions = {
  /**
   * Shows the phrase. Only `true` says that the person has kept it. It is not in force
   * yet, and the earlier one has to be kept until the run says so.
   */
  showNewPhrase: (recoveryPhrase: string) => Promise<boolean>;
  /** Null for anything but an answer: nothing is sent then. */
  askForCredentials: (question: CredentialQuestion) => Promise<ChangeCredentials | null>;
};

export type CredentialQuestion = {
  /**
   * This finishes a change that was begun earlier, and the phrase shown for it has to be
   * typed with the credentials: nothing here holds it. Whoever does not have it any more
   * can give the change up with the next upload.
   */
  needsNewPhrase: boolean;
  /** The devices that the earlier change still takes out. */
  removes: readonly ListedDevice[];
  /** A no leaves a change open that can still arrive: both phrases are kept then. */
  leavesUnfinished: boolean;
  /** The earlier change is a first backup: only the phrase confirmed for that is kept. */
  isFirstBackup?: boolean;
  /** What is sent after it, where the backup is brought back or started over. */
  way?: RestartWay;
  /** Why it is asked again. Nothing was changed. */
  problem: CredentialProblem | null;
};

export type CredentialProblem =
  | "invalid_current_password"
  | "totp_invalid_code"
  | "totp_replayed"
  /** The permission of the managed service was too old. */
  | "permission_expired"
  /** Not the phrase that the earlier change sets. */
  | "phrase_wrong";

export type ChangeCredentials = SyncRecoveryKeyStepUp & { recoveryPhrase?: string };

/** What every run that can change the phrase says about it at its end. */
export type PhraseReport = {
  /** The phrase that this run has shown. Null when it has shown none. */
  newPhrase:
    | null
    /** It opens the backup, and the earlier one nothing that is written from now on. */
    | "in_force"
    /** It opens nothing. `phraseNews.canStillArrive` says whether that can change. */
    | "not_in_force"
    /** No answer yet: keep both. `phraseNews` says later how it ended. */
    | "unknown";
  phraseNews: PhraseNews | null;
};

export type PhraseSteps = {
  /**
   * To be called after every read. What was typed for an earlier change goes with it,
   * whether that one is in the list now or lost its place: a further change needs a
   * phrase and credentials of its own.
   */
  follow: (waiting: BuiltEntry | null) => void;
  /** For the entry that goes out next; null until `prepare` has asked for everything. */
  readStep: () => PhraseStep | null;
  /** Asks the next question. False when the person says no: the run ends then. */
  prepare: (waiting: BuiltEntry | null, removes: readonly ListedDevice[]) => Promise<boolean>;
  /** Whether the server refused the credentials: `prepare` then asks for them again. */
  isRefused: (errorCode: string) => boolean;
  report: () => Promise<PhraseReport>;
};

export function createPhraseSteps(run: Run, questions: PhraseQuestions | undefined): PhraseSteps {
  const { context } = run;
  const { stores } = context;
  let shown: ProtocolV2Keys | null = null;
  /** The keys at hand: of the phrase shown here, or typed for an earlier change. */
  let held: ProtocolV2Keys | null = null;
  let step: PhraseStep | null = null;
  let problem: CredentialProblem | null = null;

  const showPhrase = async ({ showNewPhrase }: PhraseQuestions): Promise<boolean> => {
    const recoveryPhrase = createRecoveryPhrase();
    const keys = deriveRecoveryKeys(recoveryPhrase);
    shown = keys;
    if ((await showNewPhrase(recoveryPhrase)) !== true) {
      return false;
    }
    held = keys;
    return true;
  };

  const authorize = async (
    { askForCredentials }: PhraseQuestions,
    waiting: BuiltEntry | null,
    removes: readonly ListedDevice[],
  ): Promise<boolean> => {
    for (;;) {
      const needsNewPhrase = held === null;
      const leavesUnfinished = waiting !== null;
      const question = { needsNewPhrase, removes, leavesUnfinished, problem };
      const given = await askForCredentials(question);
      if (!given) {
        return false;
      }
      const { recoveryPhrase, ...stepUp } = given;
      if (waiting !== null && needsNewPhrase) {
        const typed = readPhraseOf(waiting, recoveryPhrase);
        if (typed === null) {
          problem = "phrase_wrong";
          continue;
        }
        held = typed;
      }
      const recovery = held!;
      // The person can have taken long, and signed in to another account meanwhile.
      await requireCurrent(context);
      const answer = await run.authorizePhraseChange({
        operation: "phrase_change",
        recoveryKeyID: buildRecoveryKeyId(recovery.kemPublicKey),
        stepUp,
      });
      if (answer.ok) {
        step = { recovery, authorization: answer.authorization };
        return true;
      }
      problem = readCredentialProblem(answer.errorCode);
      if (problem === null) {
        throw new StateRunError(answer);
      }
    }
  };

  return {
    follow: (waiting) => {
      if (waiting === null && held !== shown) {
        held = null;
        step = null;
        problem = null;
      }
    },
    readStep: () => step,
    prepare: async (waiting, removes) => {
      if (!questions) {
        throw refuse("phrase_change_waiting");
      }
      return waiting === null && held === null
        ? showPhrase(questions)
        : authorize(questions, waiting, removes);
    },
    isRefused: (errorCode) => {
      const refused = readCredentialProblem(errorCode);
      if (step === null || refused === null) {
        return false;
      }
      step = null;
      problem = refused;
      return true;
    },
    report: async () => {
      const own = await loadDeviceRegistry(stores).catch(() => null);
      if (own?.status !== "ready" || own.anchor.registry === null) {
        return { newPhrase: shown && "unknown", phraseNews: null };
      }
      const { device, pendingEntry } = own;
      const { registry, trust } = own.anchor;
      const { pending } = trust;
      const waiting =
        pending && pendingEntry && resumePendingEntry(registry, pending, pendingEntry);
      const state = { registry, trust, device };
      const phraseNews = await readPhraseNews(stores, state, waiting, { isStored: true });
      const isInForce = shown !== null && hasRecoveryKeys(registry.newest.body, shown);
      return {
        phraseNews,
        newPhrase:
          shown &&
          (isInForce
            ? "in_force"
            : phraseNews?.status === "undecided"
              ? "unknown"
              : "not_in_force"),
      };
    },
  };
}

function readPhraseOf(waiting: BuiltEntry, typed: string | undefined): ProtocolV2Keys | null {
  if (typed === undefined || !isValidRecoveryPhrase(typed)) {
    return null;
  }
  const keys = deriveRecoveryKeys(typed);
  return isPhraseOf(waiting, keys) ? keys : null;
}

/** Null for a refusal that other credentials do not change. */
export function readCredentialProblem(errorCode: string): CredentialProblem | null {
  switch (errorCode) {
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
      return errorCode;
    case "state_permission_required":
      return "permission_expired";
    default:
      return null;
  }
}

/** A run that fails says it too, where there is anything to say. */
export type PhraseRunFailure = StateRunFailure & Partial<PhraseReport>;
