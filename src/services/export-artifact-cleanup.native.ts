import { Directory, Paths } from "expo-file-system";

import { EXPORT_CACHE_SUBDIRECTORY } from "./export-cache-directory";

const ARTIFACT_PREFIXES = ["ovumcy-export-", "ovumcy-private-export-"];

// Earlier versions had expo-document-picker copy a picked file into this cache
// subdirectory. The import picker is this app's only document-picker consumer,
// so the whole directory is safe to drop.
const IMPORT_PICKER_CACHE_DIRECTORY = "DocumentPicker";

// iOS puts its own copy of a picked file into `tmp/<bundle id>-Inbox`. The
// JSON-import flow (import-file-picker.native) deletes it in try/finally, but a
// process kill mid-import leaves the copy — a health-data backup — behind, and
// earlier versions never deleted it.
const PICKER_INBOX_SUFFIX = "-Inbox";

// expo-file-system names no temporary directory; on iOS it lies beside
// Library/Caches in the app's own container. Null elsewhere.
function readAppTemporaryDirectoryURI(): string | null {
  const container = /^(file:\/\/.+\/)Library\/Caches\/?$/.exec(Paths.cache.uri)?.[1];
  return container ? `${container}tmp/` : null;
}

// iOS writes the same path with and without the /private prefix.
const withoutPrivate = (uri: string) => uri.replace(/^file:\/\/\/private\//, "file:///");

export function isInAppTemporaryDirectory(uri: string): boolean {
  const directory = readAppTemporaryDirectoryURI();
  return (
    directory !== null && withoutPrivate(uri).startsWith(withoutPrivate(directory))
  );
}

type DeletableEntry = {
  name: string;
  delete: () => void;
};

function isDeletableFile(entry: unknown): entry is DeletableEntry {
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof (entry as { name?: unknown }).name === "string" &&
    typeof (entry as { delete?: unknown }).delete === "function"
  );
}

/**
 * Sweep stale Ovumcy export and import artifacts from `Paths.cache`. The
 * export delivery and import picker layers clean up their own files via
 * `try/finally`, but a killed JS process bypasses that. Run this on app
 * boot to drop any leftovers with our known prefixes, plus the document
 * picker's cache and iOS inbox directories used by the JSON-import flow. Best-effort —
 * failures are swallowed. The narrow prefix list keeps us from touching
 * cache entries owned by other libraries.
 */
export async function cleanupStaleExportArtifacts(): Promise<void> {
  sweepPickerInbox();
  try {
    const cacheDir = new Directory(Paths.cache);
    if (!cacheDir.exists) {
      return;
    }
    const entries = cacheDir.list();
    for (const entry of entries) {
      if (!isDeletableFile(entry)) {
        continue;
      }
      const matchesPrefix = ARTIFACT_PREFIXES.some((prefix) =>
        entry.name.startsWith(prefix),
      );
      if (!matchesPrefix) {
        continue;
      }
      try {
        entry.delete();
      } catch {
        // best-effort: a concurrent share may still hold the file open.
      }
    }

    // The export writer's own subdirectory (every artifact written since the
    // FileProviders were narrowed to it) and the picker's copies. Entries in
    // the cache root with the prefixes above are leftovers of older builds.
    for (const subdirectory of [
      EXPORT_CACHE_SUBDIRECTORY,
      IMPORT_PICKER_CACHE_DIRECTORY,
    ]) {
      const directory = new Directory(Paths.cache, subdirectory);
      if (!directory.exists) {
        continue;
      }
      try {
        // Recursive: Directory.delete() also removes contained files.
        directory.delete();
      } catch {
        // best-effort: an in-flight share or pick may still hold a file open.
      }
    }
  } catch {
    // Cache dir unavailable, listing failure — nothing actionable here.
  }
}

function sweepPickerInbox(): void {
  try {
    const uri = readAppTemporaryDirectoryURI();
    if (uri === null) {
      return;
    }
    const directory = new Directory(uri);
    if (!directory.exists) {
      return;
    }
    for (const entry of directory.list()) {
      if (isDeletableFile(entry) && entry.name.endsWith(PICKER_INBOX_SUFFIX)) {
        entry.delete();
      }
    }
  } catch {
    // Best-effort: the next launch sweeps again.
  }
}
