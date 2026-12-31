/**
 * Loads the part of protocol v2 that brings its cryptography, so that an app with
 * the switch off never evaluates it. Apart from its callers for the tests, whose
 * runner has no dynamic import.
 */
export const loadStateRun = () => import("./sync-state-run");
export const loadStateJoinRun = () => import("./sync-state-join-run");
export const loadStatePhrase = () => import("./sync-state-phrase");
export const loadStateCodeRun = () => import("./sync-state-code-run");
export const loadStateRemoveRun = () => import("./sync-state-remove-run");
export const loadStateFirstPhrase = () => import("./sync-state-first-phrase");
export const loadStateRestartRun = () => import("./sync-state-restart-run");
