import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { EXPORT_CACHE_SUBDIRECTORY } from "./export-cache-directory";
import type {
  ExportDeliveryClient,
  ExportDeliveryResult,
} from "./export-delivery";
import type { ExportArtifact } from "./export-service";

export function createPlatformExportDeliveryClient(): ExportDeliveryClient {
  return {
    async deliver(artifact: ExportArtifact): Promise<ExportDeliveryResult> {
      let available: boolean;
      try {
        available = await Sharing.isAvailableAsync();
      } catch {
        available = false;
      }
      if (!available) {
        return {
          ok: false,
          errorCode: "delivery_unavailable",
        };
      }

      let file: File | null = null;

      try {
        file = new File(
          Paths.cache,
          EXPORT_CACHE_SUBDIRECTORY,
          artifact.filename,
        );
        if (file.exists) {
          file.delete();
        }
        file.create({
          intermediates: true,
          overwrite: true,
        });
        await file.write(artifact.content);

        await Sharing.shareAsync(file.uri, {
          mimeType: artifact.mimeType,
          dialogTitle: "Export Ovumcy data",
        });

        return { ok: true };
      } catch {
        return {
          ok: false,
          errorCode: "delivery_failed",
        };
      } finally {
        if (file?.exists) {
          try {
            file.delete();
          } catch {
            // Best-effort cleanup for privacy-sensitive temp export files.
          }
        }
      }
    },
  };
}
