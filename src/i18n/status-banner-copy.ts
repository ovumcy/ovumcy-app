import type { InterfaceLanguage } from "../models/profile";
import { resolveCopyLanguage } from "./runtime";

type StatusBannerCopy = {
  dismissAction: string;
  tones: {
    success: string;
    error: string;
    info: string;
  };
};

const statusBannerCopyCatalog: Record<InterfaceLanguage, StatusBannerCopy> = {
  en: {
    dismissAction: "Dismiss",
    tones: {
      success: "Done",
      error: "Error",
      info: "Info",
    },
  },
  de: {
    dismissAction: "Schließen",
    tones: {
      success: "Fertig",
      error: "Fehler",
      info: "Hinweis",
    },
  },
  fr: {
    dismissAction: "Fermer",
    tones: {
      success: "Terminé",
      error: "Erreur",
      info: "Info",
    },
  },
  ru: {
    dismissAction: "Закрыть",
    tones: {
      success: "Готово",
      error: "Ошибка",
      info: "Информация",
    },
  },
  es: {
    dismissAction: "Cerrar",
    tones: {
      success: "Listo",
      error: "Error",
      info: "Info",
    },
  },
  it: {
    dismissAction: "Chiudi",
    tones: {
      success: "Fatto",
      error: "Errore",
      info: "Info",
    },
  },
  da: {
    dismissAction: "Luk",
    tones: {
      success: "Færdig",
      error: "Fejl",
      info: "Info",
    },
  },
  ms: {
    dismissAction: "Tutup",
    tones: {
      success: "Selesai",
      error: "Ralat",
      info: "Maklumat",
    },
  },
};

export function getStatusBannerCopy(language: string | null | undefined) {
  return statusBannerCopyCatalog[resolveCopyLanguage(language)];
}
