import * as DocumentPicker from "expo-document-picker";
import { File, FileMode } from "expo-file-system";
import { Platform } from "react-native";

import type {
  ImportFilePickerClient,
  ImportFilePickResult,
} from "./import-file-picker";
import { MAX_IMPORT_FILE_BYTES } from "./import-limits";

const READ_CHUNK_BYTES = 1024 * 1024;

// Reads at most MAX_IMPORT_FILE_BYTES + 1 bytes, so an oversized file is
// refused after a bounded read whatever size its provider reports; null =
// over the cap.
async function readCappedText(file: File): Promise<string | null> {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const chunk = await handle.readBytes(
        Math.min(READ_CHUNK_BYTES, MAX_IMPORT_FILE_BYTES + 1 - total),
      );
      if (chunk.length === 0) {
        break;
      }
      total += chunk.length;
      if (total > MAX_IMPORT_FILE_BYTES) {
        return null;
      }
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return new TextDecoder().decode(bytes);
  } finally {
    handle.close();
  }
}

export function createPlatformImportFilePickerClient(
  platformOS: string = Platform.OS,
): ImportFilePickerClient {
  // Android reads the picked content:// URI in place: a cache copy would
  // first copy a file of any size to disk before the cap could refuse it. iOS
  // hands over a security-scoped copy either way, so it keeps the cache copy.
  const copyToCache = platformOS !== "android";
  return {
    async pick(): Promise<ImportFilePickResult> {
      let result: DocumentPicker.DocumentPickerResult;
      try {
        result = await DocumentPicker.getDocumentAsync({
          // Restrict to JSON documents; content is still shape-validated by
          // parseImportEnvelope, so the mime filter is UX, not a trust boundary.
          type: ["application/json", "text/json"],
          copyToCacheDirectory: copyToCache,
          multiple: false,
        });
      } catch {
        return { status: "failed", errorCode: "pick_unavailable" };
      }

      if (result.canceled) {
        return { status: "cancelled" };
      }

      const asset = result.assets[0];
      if (!asset) {
        return { status: "failed", errorCode: "read_failed" };
      }

      // A cache copy is a transient sensitive artifact (health data) and must
      // not outlive this attempt — delete it whether the read succeeds or
      // fails; a process kill in between is covered by the boot sweep in
      // export-artifact-cleanup. Without a copy the URI is the owner's own
      // file and is never deleted.
      let picked: File | null = null;
      try {
        // Provider metadata can understate the size, so it only ever tightens
        // the check; the capped read is the bound.
        if (typeof asset.size === "number" && asset.size > MAX_IMPORT_FILE_BYTES) {
          return { status: "failed", errorCode: "too_large" };
        }
        picked = new File(asset.uri);
        const content = await readCappedText(picked);
        if (content === null) {
          return { status: "failed", errorCode: "too_large" };
        }
        return { status: "picked", content };
      } catch {
        return { status: "failed", errorCode: "read_failed" };
      } finally {
        if (copyToCache) {
          try {
            const cacheCopy = picked ?? new File(asset.uri);
            if (cacheCopy.exists) {
              cacheCopy.delete();
            }
          } catch {
            // Best-effort: the boot sweep removes leftover picker copies.
          }
        }
      }
    },
  };
}
