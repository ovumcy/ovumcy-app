export type ConfirmationOutcome = "accept" | "reject" | "dismiss";

export type ConfirmationRequest = {
  acceptLabel: string;
  // Null for a notice: it has one button and asks nothing.
  cancelLabel: string | null;
  neutralLabel?: string | null;
  message: string;
  resolve: (outcome: ConfirmationOutcome) => void;
};

type ConfirmationListener = (request: ConfirmationRequest) => void;

let listener: ConfirmationListener | null = null;
let isPending = false;
let isNoticeOpen = false;
// The next dialog has its button in the same place, so a double tap must not reach it.
export const NEXT_DIALOG_PAUSE_MS = 500;
let waiting: (() => void)[] = [];

export function registerConfirmationListener(next: ConfirmationListener): () => void {
  listener = next;
  return () => {
    if (listener === next) {
      listener = null;
    }
  };
}

export function requestConfirmationOutcome(
  message: string,
  acceptLabel: string,
  cancelLabel: string,
  neutralLabel?: string | null,
): Promise<ConfirmationOutcome> {
  return new Promise<ConfirmationOutcome>((resolve) => {
    if (!listener) {
      resolve("dismiss");
      return;
    }
    if (isPending && isNoticeOpen) {
      // Nobody has been asked anything yet, so the question comes right after.
      waiting.unshift(() => {
        void requestConfirmationOutcome(message, acceptLabel, cancelLabel, neutralLabel).then(
          resolve,
        );
      });
      return;
    }
    if (isPending) {
      // A confirmation is already on screen. Resolve this concurrent request
      // deterministically instead of leaving its promise pending forever (a
      // dangling promise would hang whatever awaits it — e.g. a save/exit
      // guard). "dismiss" is the safe, non-destructive keep-editing outcome per
      // the security constitution, so a racing second caller can never coerce a
      // destructive answer, and the visible dialog is left untouched.
      resolve("dismiss");
      return;
    }
    show(listener, {
      message,
      acceptLabel,
      cancelLabel,
      neutralLabel: neutralLabel ?? null,
      resolve,
    });
  });
}

function show(to: ConfirmationListener, request: ConfirmationRequest) {
  isPending = true;
  isNoticeOpen = request.cancelLabel === null;
  to({
    ...request,
    resolve: (outcome) => {
      isPending = false;
      request.resolve(outcome);
      // A second question of whoever asked comes first.
      setTimeout(showNext, NEXT_DIALOG_PAUSE_MS);
    },
  });
}

function showNext() {
  if (!isPending) waiting.shift()?.();
}

/**
 * Tells what came of something whose screen is closed. Behind a question that is open it
 * waits for the answer, so it is not lost.
 */
export function requestNotice(message: string, closeLabel: string): Promise<void> {
  return new Promise((resolve) => {
    waiting.push(() => {
      if (!listener) {
        resolve();
        return;
      }
      show(listener, {
        message,
        acceptLabel: closeLabel,
        cancelLabel: null,
        resolve: () => resolve(),
      });
    });
    showNext();
  });
}

export function requestConfirmation(
  message: string,
  acceptLabel: string,
  cancelLabel: string,
): Promise<boolean> {
  return requestConfirmationOutcome(message, acceptLabel, cancelLabel).then(
    (outcome) => outcome === "accept",
  );
}

export function __resetConfirmationListenerForTesting(): void {
  if (__DEV__) {
    listener = null;
    isPending = false;
    waiting = [];
  }
}
