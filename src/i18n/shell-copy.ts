import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

const shellCopyEn = {
  tabs: {
    dashboard: "Today",
    calendar: "Calendar",
    stats: "Insights",
    settings: "Settings",
  },
  loading: {
    appShellTitle: "Loading your local setup…",
    appShellDescription: "Preparing your local-first app shell.",
    dashboardTitle: "Loading dashboard",
    dashboardDescription: "Preparing your local cycle context.",
    calendarTitle: "Loading calendar",
    calendarDescription: "Preparing your local month view.",
    statsTitle: "Loading insights",
    statsDescription: "Preparing your local history summary.",
    settingsTitle: "Loading settings",
    settingsDescription: "Preparing your local cycle settings.",
    backupSyncTitle: "Loading backup & sync",
    backupSyncDescription: "Preparing your protected backup controls.",
  },
} as const;

type ShellCopy = WidenLiteral<typeof shellCopyEn>;

const shellCopyDe: ShellCopy = {
  tabs: {
    dashboard: "Heute",
    calendar: "Kalender",
    stats: "Einblicke",
    settings: "Einstellungen",
  },
  loading: {
    appShellTitle: "Ihre lokale Einrichtung wird geladen…",
    appShellDescription: "Die lokale App-Umgebung wird vorbereitet.",
    dashboardTitle: "Dashboard wird geladen",
    dashboardDescription: "Ihr lokaler Zykluskontext wird vorbereitet.",
    calendarTitle: "Kalender wird geladen",
    calendarDescription: "Ihre lokale Monatsansicht wird vorbereitet.",
    statsTitle: "Einblicke werden geladen",
    statsDescription: "Ihre lokale Verlaufsübersicht wird vorbereitet.",
    settingsTitle: "Einstellungen werden geladen",
    settingsDescription: "Ihre lokalen Zykluseinstellungen werden vorbereitet.",
    backupSyncTitle: "Backup & Sync wird geladen",
    backupSyncDescription: "Ihre geschützten Backup-Steuerungen werden vorbereitet.",
  },
};

const shellCopyFr: ShellCopy = {
  tabs: {
    dashboard: "Aujourd'hui",
    calendar: "Calendrier",
    stats: "Analyses",
    settings: "Réglages",
  },
  loading: {
    appShellTitle: "Chargement de votre configuration locale…",
    appShellDescription: "Préparation de l'environnement local de l'app.",
    dashboardTitle: "Chargement du tableau de bord",
    dashboardDescription: "Préparation de votre contexte local de cycle.",
    calendarTitle: "Chargement du calendrier",
    calendarDescription: "Préparation de votre vue mensuelle locale.",
    statsTitle: "Chargement des analyses",
    statsDescription: "Préparation du résumé de votre historique local.",
    settingsTitle: "Chargement des réglages",
    settingsDescription: "Préparation de vos réglages locaux du cycle.",
    backupSyncTitle: "Chargement de la sauvegarde et du sync",
    backupSyncDescription: "Préparation des contrôles de sauvegarde protégée.",
  },
};

const shellCopyCatalog: Record<InterfaceLanguage, ShellCopy> = {
  en: shellCopyEn,
  ru: {
    tabs: {
      dashboard: "Сегодня",
      calendar: "Календарь",
      stats: "Аналитика",
      settings: "Настройки",
    },
    loading: {
      appShellTitle: "Загружаем локальную настройку…",
      appShellDescription: "Подготавливаем приложение на этом устройстве.",
      dashboardTitle: "Загружаем панель",
      dashboardDescription: "Подготавливаем данные цикла на этом устройстве.",
      calendarTitle: "Загружаем календарь",
      calendarDescription: "Подготавливаем локальный вид месяца.",
      statsTitle: "Загружаем аналитику",
      statsDescription: "Подготавливаем сводку по локальной истории.",
      settingsTitle: "Загружаем настройки",
      settingsDescription: "Подготавливаем локальные настройки цикла.",
      backupSyncTitle: "Загружаем резервную копию и синхронизацию",
      backupSyncDescription: "Подготавливаем экран резервной копии и синхронизации.",
    },
  },
  es: {
    tabs: {
      dashboard: "Hoy",
      calendar: "Calendario",
      stats: "Análisis",
      settings: "Ajustes",
    },
    loading: {
      appShellTitle: "Cargando tu configuración local…",
      appShellDescription: "Preparando el entorno local de la app.",
      dashboardTitle: "Cargando panel",
      dashboardDescription: "Preparando tu contexto local del ciclo.",
      calendarTitle: "Cargando calendario",
      calendarDescription: "Preparando tu vista mensual local.",
      statsTitle: "Cargando análisis",
      statsDescription: "Preparando el resumen de tu historial local.",
      settingsTitle: "Cargando ajustes",
      settingsDescription: "Preparando tus ajustes locales del ciclo.",
      backupSyncTitle: "Cargando copia y sync",
      backupSyncDescription: "Preparando los controles de tu copia protegida.",
    },
  },
  de: shellCopyDe,
  fr: shellCopyFr,
  it: {
    tabs: {
      dashboard: "Oggi",
      calendar: "Calendario",
      stats: "Statistiche",
      settings: "Impostazioni",
    },
    loading: {
      appShellTitle: "Caricamento della tua configurazione locale…",
      appShellDescription: "Preparazione dell'ambiente locale dell'app.",
      dashboardTitle: "Caricamento del cruscotto",
      dashboardDescription: "Preparazione del tuo contesto locale del ciclo.",
      calendarTitle: "Caricamento del calendario",
      calendarDescription: "Preparazione della tua vista mensile locale.",
      statsTitle: "Caricamento delle statistiche",
      statsDescription: "Preparazione del riepilogo della tua cronologia locale.",
      settingsTitle: "Caricamento delle impostazioni",
      settingsDescription: "Preparazione delle tue impostazioni locali del ciclo.",
      backupSyncTitle: "Caricamento di backup e sync",
      backupSyncDescription: "Preparazione dei controlli del tuo backup protetto.",
    },
  },
  da: {
    tabs: {
      dashboard: "I dag",
      calendar: "Kalender",
      stats: "Indsigt",
      settings: "Indstillinger",
    },
    loading: {
      appShellTitle: "Indlæser din lokale opsætning…",
      appShellDescription: "Gør appens lokale grundlag klar.",
      dashboardTitle: "Indlæser oversigten",
      dashboardDescription: "Gør din lokale cykluskontekst klar.",
      calendarTitle: "Indlæser kalenderen",
      calendarDescription: "Gør din lokale månedsvisning klar.",
      statsTitle: "Indlæser indsigt",
      statsDescription: "Gør oversigten over din lokale historik klar.",
      settingsTitle: "Indlæser indstillinger",
      settingsDescription: "Gør dine lokale cyklusindstillinger klar.",
      backupSyncTitle: "Indlæser backup og synkronisering",
      backupSyncDescription: "Gør dine beskyttede backupindstillinger klar.",
    },
  },
  ms: {
    tabs: {
      dashboard: "Hari ini",
      calendar: "Kalendar",
      stats: "Statistik",
      settings: "Tetapan",
    },
    loading: {
      appShellTitle: "Memuatkan persediaan setempat anda…",
      appShellDescription: "Menyediakan persekitaran aplikasi setempat anda.",
      dashboardTitle: "Memuatkan papan pemuka",
      dashboardDescription: "Menyediakan konteks kitaran setempat anda.",
      calendarTitle: "Memuatkan kalendar",
      calendarDescription: "Menyediakan paparan bulan setempat anda.",
      statsTitle: "Memuatkan statistik",
      statsDescription: "Menyediakan ringkasan sejarah setempat anda.",
      settingsTitle: "Memuatkan tetapan",
      settingsDescription: "Menyediakan tetapan kitaran setempat anda.",
      backupSyncTitle: "Memuatkan sandaran & segerak",
      backupSyncDescription: "Menyediakan kawalan sandaran anda yang dilindungi.",
    },
  },
};

export function getShellCopy(language: string | null | undefined) {
  return shellCopyCatalog[resolveCopyLanguage(language)];
}
