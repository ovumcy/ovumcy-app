/**
 * Loads the parts of protocol v2 that bring its cryptography, so that an app with
 * the switch off never evaluates them. Apart from its callers for the tests, whose
 * runner has no dynamic import.
 */
export const loadStateRun = () => import("./sync-state-run");
export const loadStatePhrase = () => import("./sync-state-phrase");
