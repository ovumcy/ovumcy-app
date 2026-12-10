import type { InterfaceLanguage } from "../models/profile";
import { resolveCopyLanguage } from "./runtime";

type UnreadableEntriesCopy = {
  removed: string;
  pregnancyRemoved: string;
  postpartumRemoved: string;
};

const unreadableEntriesCopyCatalog: Record<InterfaceLanguage, UnreadableEntriesCopy> = {
  en: {
    removed: "Some entries on this device could not be read and were removed.",
    pregnancyRemoved:
      "A pregnancy record was among them. If you are pregnant, start pregnancy tracking again: until then, cycle predictions are shown.",
    postpartumRemoved: "A postpartum record was among them.",
  },
  de: {
    removed:
      "Einige Einträge auf diesem Gerät konnten nicht gelesen werden und wurden entfernt.",
    pregnancyRemoved:
      "Darunter war ein Schwangerschaftseintrag. Wenn Sie schwanger sind, starten Sie die Schwangerschaftsverfolgung erneut: Bis dahin werden Zyklusprognosen angezeigt.",
    postpartumRemoved: "Darunter war ein Wochenbett-Eintrag.",
  },
  fr: {
    removed:
      "Certaines entrées de cet appareil n'ont pas pu être lues et ont été supprimées.",
    pregnancyRemoved:
      "Un suivi de grossesse en faisait partie. Si vous êtes enceinte, relancez le suivi de grossesse : d'ici là, les prévisions de cycle sont affichées.",
    postpartumRemoved: "Un suivi post-partum en faisait partie.",
  },
  ru: {
    removed:
      "Некоторые записи на этом устройстве не удалось прочитать, и они были удалены.",
    pregnancyRemoved:
      "Среди них была запись о беременности. Если вы беременны, начните отслеживание беременности заново: до этого показываются прогнозы цикла.",
    postpartumRemoved: "Среди них была запись о послеродовом периоде.",
  },
  es: {
    removed:
      "Algunas entradas de este dispositivo no se pudieron leer y se eliminaron.",
    pregnancyRemoved:
      "Entre ellas había un registro de embarazo. Si estás embarazada, vuelve a iniciar el seguimiento del embarazo: hasta entonces se muestran las predicciones del ciclo.",
    postpartumRemoved: "Entre ellas había un registro de posparto.",
  },
  it: {
    removed:
      "Non è stato possibile leggere alcune voci su questo dispositivo, quindi sono state rimosse.",
    pregnancyRemoved:
      "Tra queste c'era un registro di gravidanza. Se sei incinta, riavvia il monitoraggio della gravidanza: fino ad allora vengono mostrate le previsioni del ciclo.",
    postpartumRemoved: "Tra queste c'era un registro del post-parto.",
  },
  da: {
    removed:
      "Nogle registreringer på denne enhed kunne ikke læses og er blevet fjernet.",
    pregnancyRemoved:
      "Blandt dem var en graviditetsregistrering. Hvis du er gravid, så start graviditetssporingen igen: indtil da vises cyklusforudsigelser.",
    postpartumRemoved: "Blandt dem var en registrering af barselsperioden.",
  },
  ms: {
    removed:
      "Sesetengah catatan pada peranti ini tidak dapat dibaca dan telah dialih keluar.",
    pregnancyRemoved:
      "Ini termasuk rekod kehamilan. Jika anda hamil, mulakan semula penjejakan kehamilan: sehingga itu, ramalan kitaran dipaparkan.",
    postpartumRemoved: "Ini termasuk rekod selepas bersalin.",
  },
};

export function getUnreadableEntriesCopy(language: string | null | undefined) {
  return unreadableEntriesCopyCatalog[resolveCopyLanguage(language)];
}
