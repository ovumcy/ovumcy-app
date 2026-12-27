import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

// Kick-counter screen copy. Tone rules mirror pregnancy-copy.ts: education
// only, neutral, no exclamation marks, no thresholds phrased as verdicts. The
// count-to-10 education line is a benchmark description, never a diagnosis --
// it must read identically regardless of how a session actually finishes. en +
// ru are primary; de/fr/es/it/da/ms are best-effort translations pending a
// native-speaker review before public launch (mirrors pregnancy-copy.ts).

const kickCounterCopyEn = {
  notAccessible: {
    title: "Kick counter",
    body: "The kick counter becomes available once you have an active pregnancy tracked from around week 28.",
  },
  counter: {
    title: "Kick counter",
    subtitle: "Tap the circle each time you feel a movement.",
    educationLine:
      "Some people count until they reach 10 movements within 2 hours; this is one method, not a threshold. If you notice fewer movements than usual, contact your midwife or doctor straight away — don't wait until tomorrow.",
    elapsedLabel: (minutes: number) => `${minutes} min elapsed`,
    startHint: "Tap the circle to start counting movements.",
    finishCta: "Finish session",
    discardCta: "Discard",
    discardConfirm: {
      title: "Discard this session?",
      body: "This count has not been saved yet. Discarding it will not add anything to your history.",
      confirm: "Discard",
      cancel: "Keep counting",
    },
    savedStatus: "Session saved locally.",
    savedAtLimitStatus:
      "Session saved as 180 minutes, the longest a session can be. The count is kept.",
    saveFailedStatus: "Unable to save this session. Please try again.",
  },
  history: {
    title: "Recent sessions",
    emptyLabel: "No kick-count sessions yet.",
    deleteLabel: "Delete",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "Delete this session?",
      body: "This removes the session from your local history.",
      confirm: "Delete",
      cancel: "Cancel",
    },
    deleteFailedStatus: "Unable to delete this session. Please try again.",
  },
  reminder: {
    label: "Daily reminder",
    hint: "Get a daily local reminder while kick counting is relevant to your pregnancy.",
  },
} as const;

type KickCounterCopy = WidenLiteral<typeof kickCounterCopyEn>;

const kickCounterCopyRu: KickCounterCopy = {
  notAccessible: {
    title: "Счётчик шевелений",
    body: "Счётчик шевелений становится доступен, когда у Вас отслеживается активная беременность примерно с 28-й недели.",
  },
  counter: {
    title: "Счётчик шевелений",
    subtitle: "Нажимайте на круг каждый раз, когда чувствуете шевеление.",
    educationLine:
      "Некоторые считают шевеления, пока не наберётся 10 за 2 часа; это один из методов, а не пороговое значение. Если Вы заметили, что шевелений меньше, чем обычно, сразу свяжитесь с акушеркой или врачом — не ждите до завтра.",
    elapsedLabel: (minutes: number) => `Прошло ${minutes} мин`,
    startHint: "Нажмите на круг, чтобы начать подсчёт шевелений.",
    finishCta: "Завершить сессию",
    discardCta: "Отменить",
    discardConfirm: {
      title: "Отменить эту сессию?",
      body: "Этот подсчёт ещё не сохранён. При отмене он не попадёт в историю.",
      confirm: "Отменить",
      cancel: "Продолжить подсчёт",
    },
    savedStatus: "Сессия сохранена локально.",
    savedAtLimitStatus:
      "Сессия сохранена как 180 минут: дольше она быть не может. Число шевелений сохранено.",
    saveFailedStatus: "Не удалось сохранить сессию. Попробуйте ещё раз.",
  },
  history: {
    title: "Недавние сессии",
    emptyLabel: "Пока нет сессий подсчёта шевелений.",
    deleteLabel: "Удалить",
    durationValue: (minutes: number) => `${minutes} мин`,
    deleteConfirm: {
      title: "Удалить эту сессию?",
      body: "Сессия будет удалена из локальной истории.",
      confirm: "Удалить",
      cancel: "Отмена",
    },
    deleteFailedStatus: "Не удалось удалить сессию. Попробуйте ещё раз.",
  },
  reminder: {
    label: "Ежедневное напоминание",
    hint: "Получайте ежедневное локальное напоминание, пока подсчёт шевелений актуален для Вашей беременности.",
  },
};

const kickCounterCopyDe: KickCounterCopy = {
  notAccessible: {
    title: "Tritt-Zähler",
    body: "Der Tritt-Zähler steht zur Verfügung, sobald eine aktive Schwangerschaft ab etwa Woche 28 erfasst ist.",
  },
  counter: {
    title: "Tritt-Zähler",
    subtitle: "Tippen Sie auf den Kreis, jedes Mal, wenn Sie eine Bewegung spüren.",
    educationLine:
      "Manche zählen, bis 10 Bewegungen innerhalb von 2 Stunden erreicht sind; das ist eine Methode, kein Schwellenwert. Wenn Sie weniger Bewegungen als gewöhnlich bemerken, wenden Sie sich sofort an Ihre Hebamme oder Ihren Arzt — warten Sie nicht bis morgen.",
    elapsedLabel: (minutes: number) => `${minutes} Min. vergangen`,
    startHint: "Tippen Sie auf den Kreis, um mit dem Zählen zu beginnen.",
    finishCta: "Sitzung beenden",
    discardCta: "Verwerfen",
    discardConfirm: {
      title: "Diese Sitzung verwerfen?",
      body: "Diese Zählung wurde noch nicht gespeichert. Beim Verwerfen wird nichts zu Ihrem Verlauf hinzugefügt.",
      confirm: "Verwerfen",
      cancel: "Weiterzählen",
    },
    savedStatus: "Sitzung lokal gespeichert.",
    savedAtLimitStatus:
      "Sitzung mit 180 Minuten gespeichert, länger kann eine Sitzung nicht sein. Die Zählung bleibt erhalten.",
    saveFailedStatus: "Diese Sitzung konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.",
  },
  history: {
    title: "Letzte Sitzungen",
    emptyLabel: "Noch keine Tritt-Zähl-Sitzungen.",
    deleteLabel: "Löschen",
    durationValue: (minutes: number) => `${minutes} Min.`,
    deleteConfirm: {
      title: "Diese Sitzung löschen?",
      body: "Die Sitzung wird aus Ihrem lokalen Verlauf entfernt.",
      confirm: "Löschen",
      cancel: "Abbrechen",
    },
    deleteFailedStatus: "Diese Sitzung konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.",
  },
  reminder: {
    label: "Tägliche Erinnerung",
    hint: "Erhalten Sie eine tägliche lokale Erinnerung, solange das Zählen der Bewegungen für Ihre Schwangerschaft relevant ist.",
  },
};

const kickCounterCopyFr: KickCounterCopy = {
  notAccessible: {
    title: "Compteur de mouvements",
    body: "Le compteur de mouvements est disponible dès qu'une grossesse active est suivie, à partir d'environ la semaine 28.",
  },
  counter: {
    title: "Compteur de mouvements",
    subtitle: "Appuyez sur le cercle chaque fois que vous sentez un mouvement.",
    educationLine:
      "Certaines personnes comptent jusqu'à 10 mouvements en 2 heures ; c'est une méthode parmi d'autres, pas un seuil. Si vous remarquez moins de mouvements que d'habitude, contactez immédiatement votre sage-femme ou votre médecin — n'attendez pas le lendemain.",
    elapsedLabel: (minutes: number) => `${minutes} min ${minutes <= 1 ? "écoulée" : "écoulées"}`,
    startHint: "Appuyez sur le cercle pour commencer à compter les mouvements.",
    finishCta: "Terminer la séance",
    discardCta: "Abandonner",
    discardConfirm: {
      title: "Abandonner cette séance ?",
      body: "Ce comptage n'a pas encore été enregistré. L'abandonner ne l'ajoutera pas à votre historique.",
      confirm: "Abandonner",
      cancel: "Continuer à compter",
    },
    savedStatus: "Séance enregistrée localement.",
    savedAtLimitStatus:
      "Séance enregistrée avec 180 minutes, la durée maximale d'une séance. Le nombre compté est conservé.",
    saveFailedStatus: "Impossible d'enregistrer cette séance. Réessayez.",
  },
  history: {
    title: "Séances récentes",
    emptyLabel: "Aucune séance de comptage de mouvements pour l'instant.",
    deleteLabel: "Supprimer",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "Supprimer cette séance ?",
      body: "La séance sera retirée de votre historique local.",
      confirm: "Supprimer",
      cancel: "Annuler",
    },
    deleteFailedStatus: "Impossible de supprimer cette séance. Réessayez.",
  },
  reminder: {
    label: "Rappel quotidien",
    hint: "Recevez un rappel local quotidien tant que le comptage des mouvements est pertinent pour votre grossesse.",
  },
};

const kickCounterCopyEs: KickCounterCopy = {
  notAccessible: {
    title: "Contador de pataditas",
    body: "El contador de pataditas está disponible en cuanto tienes un embarazo activo registrado desde aproximadamente la semana 28.",
  },
  counter: {
    title: "Contador de pataditas",
    subtitle: "Toca el círculo cada vez que sientas un movimiento.",
    educationLine:
      "Algunas personas cuentan hasta llegar a 10 movimientos en 2 horas; es un método, no un umbral. Si notas menos movimientos de lo habitual, contacta de inmediato a tu matrona o médico — no esperes al día siguiente.",
    elapsedLabel: (minutes: number) => `${minutes} min transcurridos`,
    startHint: "Toca el círculo para empezar a contar movimientos.",
    finishCta: "Finalizar sesión",
    discardCta: "Descartar",
    discardConfirm: {
      title: "¿Descartar esta sesión?",
      body: "Este conteo aún no se ha guardado. Descartarlo no añadirá nada a tu historial.",
      confirm: "Descartar",
      cancel: "Seguir contando",
    },
    savedStatus: "Sesión guardada localmente.",
    savedAtLimitStatus:
      "Sesión guardada con 180 minutos, lo máximo que puede durar. El recuento se conserva.",
    saveFailedStatus: "No se pudo guardar esta sesión. Inténtalo de nuevo.",
  },
  history: {
    title: "Sesiones recientes",
    emptyLabel: "Todavía no hay sesiones de conteo de pataditas.",
    deleteLabel: "Eliminar",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "¿Eliminar esta sesión?",
      body: "La sesión se eliminará de tu historial local.",
      confirm: "Eliminar",
      cancel: "Cancelar",
    },
    deleteFailedStatus: "No se pudo eliminar esta sesión. Inténtalo de nuevo.",
  },
  reminder: {
    label: "Recordatorio diario",
    hint: "Recibe un recordatorio local diario mientras el conteo de pataditas sea relevante para tu embarazo.",
  },
};

const kickCounterCopyIt: KickCounterCopy = {
  notAccessible: {
    title: "Contatore dei calci",
    body: "Il contatore dei calci è disponibile non appena hai una gravidanza attiva tracciata da circa la settimana 28.",
  },
  counter: {
    title: "Contatore dei calci",
    subtitle: "Tocca il cerchio ogni volta che senti un movimento.",
    educationLine:
      "Alcune persone contano fino a 10 movimenti in 2 ore; è un metodo, non una soglia. Se noti meno movimenti del solito, contatta subito la tua ostetrica o il tuo medico — non aspettare il giorno dopo.",
    elapsedLabel: (minutes: number) => `${minutes} min trascorsi`,
    startHint: "Tocca il cerchio per iniziare a contare i movimenti.",
    finishCta: "Termina sessione",
    discardCta: "Scarta",
    discardConfirm: {
      title: "Scartare questa sessione?",
      body: "Questo conteggio non è stato ancora salvato. Scartandolo non verrà aggiunto nulla alla tua cronologia.",
      confirm: "Scarta",
      cancel: "Continua a contare",
    },
    savedStatus: "Sessione salvata localmente.",
    savedAtLimitStatus:
      "Sessione salvata con 180 minuti, la durata massima di una sessione. Il conteggio è conservato.",
    saveFailedStatus: "Impossibile salvare questa sessione. Riprova.",
  },
  history: {
    title: "Sessioni recenti",
    emptyLabel: "Ancora nessuna sessione di conteggio dei calci.",
    deleteLabel: "Elimina",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "Eliminare questa sessione?",
      body: "La sessione verrà rimossa dalla cronologia locale.",
      confirm: "Elimina",
      cancel: "Annulla",
    },
    deleteFailedStatus: "Impossibile eliminare questa sessione. Riprova.",
  },
  reminder: {
    label: "Promemoria giornaliero",
    hint: "Ricevi un promemoria locale giornaliero finché il conteggio dei calci è rilevante per la tua gravidanza.",
  },
};

const kickCounterCopyDa: KickCounterCopy = {
  notAccessible: {
    title: "Sparketæller",
    body: "Sparketælleren er tilgængelig, når du har en aktiv graviditet registreret fra omkring uge 28.",
  },
  counter: {
    title: "Sparketæller",
    subtitle: "Tryk på cirklen hver gang, du mærker en bevægelse.",
    educationLine:
      "Nogle tæller, til de har mærket 10 bevægelser inden for 2 timer; det er én metode, ikke en grænse. Hvis du mærker færre bevægelser end sædvanligt, så kontakt straks din jordemoder eller din læge – vent ikke til i morgen.",
    elapsedLabel: (minutes: number) => `${minutes} min er gået`,
    startHint: "Tryk på cirklen for at begynde at tælle bevægelser.",
    finishCta: "Afslut session",
    discardCta: "Kassér",
    discardConfirm: {
      title: "Vil du kassere denne session?",
      body: "Denne optælling er ikke gemt endnu. Hvis du kasserer den, bliver der ikke føjet noget til din historik.",
      confirm: "Kassér",
      cancel: "Fortsæt med at tælle",
    },
    savedStatus: "Sessionen er gemt lokalt.",
    savedAtLimitStatus:
      "Sessionen er gemt som 180 minutter, det længste en session kan vare. Antallet er bevaret.",
    saveFailedStatus: "Sessionen kunne ikke gemmes. Prøv igen.",
  },
  history: {
    title: "Seneste sessioner",
    emptyLabel: "Der er endnu ingen sessioner med sparketælling.",
    deleteLabel: "Slet",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "Vil du slette denne session?",
      body: "Det fjerner sessionen fra din lokale historik.",
      confirm: "Slet",
      cancel: "Annullér",
    },
    deleteFailedStatus: "Sessionen kunne ikke slettes. Prøv igen.",
  },
  reminder: {
    label: "Daglig påmindelse",
    hint: "Få en daglig lokal påmindelse, så længe sparketælling er relevant for din graviditet.",
  },
};
const kickCounterCopyMs: KickCounterCopy = {
  notAccessible: {
    title: "Pembilang tendangan",
    body: "Pembilang tendangan tersedia apabila anda mempunyai kehamilan aktif yang dijejaki dari sekitar minggu ke-28.",
  },
  counter: {
    title: "Pembilang tendangan",
    subtitle: "Ketik bulatan setiap kali anda merasai pergerakan.",
    educationLine:
      "Sesetengah orang mengira sehingga mencapai 10 pergerakan dalam masa 2 jam; ini satu kaedah, bukan ambang. Jika anda perasan pergerakan lebih sedikit daripada biasa, hubungi bidan atau doktor anda dengan segera — jangan tunggu hingga esok.",
    elapsedLabel: (minutes: number) => `${minutes} min berlalu`,
    startHint: "Ketik bulatan untuk mula mengira pergerakan.",
    finishCta: "Tamatkan sesi",
    discardCta: "Buang",
    discardConfirm: {
      title: "Buang sesi ini?",
      body: "Kiraan ini belum disimpan. Membuangnya tidak akan menambah apa-apa pada sejarah anda.",
      confirm: "Buang",
      cancel: "Teruskan mengira",
    },
    savedStatus: "Sesi disimpan secara setempat.",
    savedAtLimitStatus:
      "Sesi disimpan sebagai 180 minit, tempoh paling lama bagi satu sesi. Kiraan dikekalkan.",
    saveFailedStatus: "Tidak dapat menyimpan sesi ini. Cuba lagi.",
  },
  history: {
    title: "Sesi terkini",
    emptyLabel: "Belum ada sesi kiraan tendangan.",
    deleteLabel: "Padam",
    durationValue: (minutes: number) => `${minutes} min`,
    deleteConfirm: {
      title: "Padam sesi ini?",
      body: "Ini membuang sesi daripada sejarah setempat anda.",
      confirm: "Padam",
      cancel: "Batal",
    },
    deleteFailedStatus: "Tidak dapat memadam sesi ini. Cuba lagi.",
  },
  reminder: {
    label: "Peringatan harian",
    hint: "Dapatkan peringatan setempat setiap hari selagi pengiraan tendangan relevan dengan kehamilan anda.",
  },
};


const kickCounterCopyCatalog: Record<InterfaceLanguage, KickCounterCopy> = {
  en: kickCounterCopyEn,
  ru: kickCounterCopyRu,
  es: kickCounterCopyEs,
  de: kickCounterCopyDe,
  fr: kickCounterCopyFr,
  it: kickCounterCopyIt,
  da: kickCounterCopyDa,
  ms: kickCounterCopyMs,
};

export type { KickCounterCopy };

export function getKickCounterCopy(language: string | null | undefined) {
  return kickCounterCopyCatalog[resolveCopyLanguage(language)];
}
