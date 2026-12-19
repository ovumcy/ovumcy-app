import type { InterfaceLanguage } from "../models/profile";

// Copy for the device-auth step in front of data export, partner-access revoke
// and sync device removal.
export type DeviceAuthGateCopy = {
  exportPrompt: string;
  partnerRevokePrompt: string;
  deviceRemovalPrompt: string;
  unavailable: string;
  failed: string;
};

const STRINGS: Record<InterfaceLanguage, DeviceAuthGateCopy> = {
  en: {
    exportPrompt: "Confirm it's you to export your data",
    partnerRevokePrompt: "Confirm it's you to revoke partner access",
    deviceRemovalPrompt: "Confirm it's you to remove a sync device",
    unavailable:
      "Set up a device passcode or biometrics on this device to continue.",
    failed: "Unable to confirm device security right now. Please try again.",
  },
  de: {
    exportPrompt: "Bestätigen Sie, dass Sie es sind, um Ihre Daten zu exportieren",
    partnerRevokePrompt:
      "Bestätigen Sie, dass Sie es sind, um den Partnerzugriff zu widerrufen",
    deviceRemovalPrompt:
      "Bestätigen Sie, dass Sie es sind, um ein Synchronisierungsgerät zu entfernen",
    unavailable:
      "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, um fortzufahren.",
    failed:
      "Der Geräteschutz konnte gerade nicht bestätigt werden. Bitte versuchen Sie es erneut.",
  },
  fr: {
    exportPrompt: "Confirmez votre identité pour exporter vos données",
    partnerRevokePrompt: "Confirmez votre identité pour révoquer l’accès du partenaire",
    deviceRemovalPrompt:
      "Confirmez votre identité pour retirer un appareil de synchronisation",
    unavailable:
      "Configurez un code ou la biométrie sur cet appareil pour continuer.",
    failed:
      "Impossible de confirmer la sécurité de l’appareil pour le moment. Réessayez.",
  },
  ru: {
    exportPrompt: "Подтвердите, что это Вы, чтобы экспортировать данные",
    partnerRevokePrompt: "Подтвердите, что это Вы, чтобы отозвать доступ партнёра",
    deviceRemovalPrompt:
      "Подтвердите, что это Вы, чтобы удалить устройство синхронизации",
    unavailable:
      "Чтобы продолжить, настройте блокировку экрана или биометрию на устройстве.",
    failed:
      "Сейчас не удалось подтвердить защиту устройства. Попробуйте ещё раз.",
  },
  es: {
    exportPrompt: "Confirma que eres tú para exportar tus datos",
    partnerRevokePrompt: "Confirma que eres tú para revocar el acceso de tu pareja",
    deviceRemovalPrompt:
      "Confirma que eres tú para quitar un dispositivo de sincronización",
    unavailable:
      "Configura un código o biometría en este dispositivo para continuar.",
    failed:
      "No se pudo confirmar la seguridad del dispositivo ahora mismo. Inténtalo de nuevo.",
  },
  it: {
    exportPrompt: "Conferma la tua identità per esportare i tuoi dati",
    partnerRevokePrompt:
      "Conferma la tua identità per revocare l’accesso del partner",
    deviceRemovalPrompt:
      "Conferma la tua identità per rimuovere un dispositivo di sincronizzazione",
    unavailable:
      "Imposta un codice o la biometria su questo dispositivo per continuare.",
    failed:
      "Impossibile confermare la sicurezza del dispositivo in questo momento. Riprova.",
  },
  da: {
    exportPrompt: "Bekræft, at det er dig, for at eksportere dine data",
    partnerRevokePrompt:
      "Bekræft, at det er dig, for at tilbagekalde partnerens adgang",
    deviceRemovalPrompt:
      "Bekræft, at det er dig, for at fjerne en synkroniseringsenhed",
    unavailable:
      "Opsæt en adgangskode til enheden eller biometri for at fortsætte.",
    failed: "Enhedens sikkerhed kan ikke bekræftes lige nu. Prøv igen.",
  },
  ms: {
    exportPrompt: "Sahkan ini anda untuk mengeksport data anda",
    partnerRevokePrompt: "Sahkan ini anda untuk membatalkan akses pasangan",
    deviceRemovalPrompt:
      "Sahkan ini anda untuk mengalih keluar peranti penyegerakan",
    unavailable:
      "Sediakan kod laluan peranti atau biometrik untuk meneruskan.",
    failed:
      "Tidak dapat mengesahkan keselamatan peranti buat masa ini. Cuba lagi.",
  },
};

export function selectDeviceAuthGateCopy(
  language: InterfaceLanguage,
): DeviceAuthGateCopy {
  return STRINGS[language] ?? STRINGS.en;
}
