import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";
import { ruPlural } from "./ru-plural";

const exportPDFCopyEn = {
  documentTitle: "Ovumcy report for doctor",
  generatedAtLabel: "Generated",
  summaryTitle: "Summary",
  summaryLoggedDaysLabel: "Logged days",
  summaryCompletedCyclesLabel: "Completed cycles",
  summaryAverageCycleLengthLabel: "Average cycle length",
  summaryAveragePeriodLengthLabel: "Avg. logged period length",
  summaryLoggedPeriodLengthFootnote: "Values reflect logged days only, not full period duration.",
  summaryCyclesLimitNote: (shown: number, total: number) =>
    `Completed cycles in this report: the last ${shown} of ${total} in the chosen range.`,
  summaryAverageMoodLabel: "Average mood",
  summaryRangeLabel: "Range",
  calendarTitle: "Color calendar (last 6 months)",
  calendarEmpty: "No recorded days yet.",
  legendPeriod: "Period",
  legendLoggedDay: "Logged day",
  legendFertileWindow: "Fertile window (estimate)",
  legendOvulation: "Probable ovulation",
  legendTentativeOvulation: "Predicted ovulation",
  cyclesEmpty: "Not enough completed cycles to build a doctor-focused report yet.",
  cycleTitle: (
    index: number,
    startDate: string,
    endDate: string,
    cycleLength: number,
    periodLength: number,
  ) =>
    `Cycle ${index}: ${startDate} - ${endDate} (len ${cycleLength}, period ${periodLength})`,
  cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
    `Cycle ${index}: ${startDate} - ${endDate} (continued)`,
  cycleFactorsPrefix: "Cycle factors",
  yes: "Yes",
  no: "No",
  tableColumns: {
    date: "Date",
    cycleDay: "Cycle day",
    period: "Period",
    flow: "Flow",
    mood: "Mood",
    sex: "Sex",
    bbt: "BBT",
    cervical: "Cervical mucus",
    lh: "LH test",
    symptoms: "Symptoms",
    notes: "Notes",
  },
  weekdays: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  advancedFertilityTitle: "Advanced fertility signals (current cycle)",
  advancedFertilityEmpty: "No advanced fertility signals from recent cycles.",
  advancedFertilityUnitCelsius: "°C",
  advancedFertilityUnitFahrenheit: "°F",
  advancedFertilityThermalShiftTitle: "BBT thermal shift",
  advancedFertilityThermalShiftConfirmedValue: "Confirmed",
  advancedFertilityThermalShiftBuildingValue: "Building",
  advancedFertilityThermalShiftDescription: (
    rise: string,
    unit: string,
    sampleCount: number,
  ) => `+${rise} ${unit} sustained over ${sampleCount} readings.`,
  advancedFertilityOvulationTitle: "Estimated ovulation (signal-based)",
  advancedFertilityOvulationConfirmedValue: "Signals aligned",
  advancedFertilityOvulationBuildingValue: "Signals building",
  advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
    gapDays === 0
      ? `Peak-type mucus and thermal rise both logged on ${mucusDate}.`
      : `Peak-type mucus on ${mucusDate}; thermal rise ${gapDays} d later.`,
  advancedFertilityLHPeakTitle: "LH peak signal",
  advancedFertilityLHPeakAlignedValue: "Peak + thermal rise",
  advancedFertilityLHPeakLoggedValue: "Peak logged",
  advancedFertilityLHPeakDescription: (date: string) =>
    `Peak LH test logged on ${date}.`,
  extendedReportsTitle: "Cycle comparison",
  extendedReportsEmpty: "Not enough completed cycles to compare yet.",
  extendedReportsRow: (
    startDate: string,
    cycleLength: number,
    periodLength: number,
    comparison: "longer" | "shorter" | "variable",
  ) =>
    `${startDate} - cycle ${cycleLength} d, period ${periodLength} d (${
      comparison === "longer"
        ? "longer than usual"
        : comparison === "shorter"
          ? "shorter than usual"
          : "within variable pattern"
    })`,
  pregnancyTestsTitle: "Pregnancy tests",
  pregnancyTestNegativeLabel: "Negative",
  pregnancyTestPositiveLabel: "Positive",
  pregnancyTestsLimitNote: (shown: number, total: number) =>
    `Showing the last ${shown} of ${total} tests in the chosen range.`,
  pregnancyPausedNote: (date: string) =>
    `Cycle predictions are paused in the app because of the positive test recorded on ${date}.`,
  shortLutealWarningTitle: "Short luteal phase",
  fertileWindowAssumptionFootnote: "Fertile windows assume a 14-day luteal phase where a personalised estimate is unavailable.",
  observedOvulationUncertaintyFootnote: "The probable-ovulation marker is estimated from logged BBT and cervical-mucus signals; it is accurate only to about ±1–2 days, not an exact date.",
  shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
    `Observed luteal phase averages ${averageDays.toFixed(1)} d across ${observationCount} recent cycles. Typical is 11–14 d. This is an estimate from logged signals, not a diagnosis; you may wish to discuss it with a clinician.`,
} as const;

type ExportPDFCopy = WidenLiteral<typeof exportPDFCopyEn>;

const exportPDFCopyDe: ExportPDFCopy = {
  documentTitle: "Ovumcy-Bericht für Ärzt:innen",
  generatedAtLabel: "Erstellt",
  summaryTitle: "Zusammenfassung",
  summaryLoggedDaysLabel: "Erfasste Tage",
  summaryCompletedCyclesLabel: "Abgeschlossene Zyklen",
  summaryAverageCycleLengthLabel: "Durchschnittliche Zykluslänge",
  summaryAveragePeriodLengthLabel: "Ø erfasste Periodendauer",
  summaryLoggedPeriodLengthFootnote: "Werte basieren nur auf erfassten Tagen, nicht auf der vollständigen Periodendauer.",
  summaryCyclesLimitNote: (shown: number, total: number) =>
    `Abgeschlossene Zyklen in diesem Bericht: die letzten ${shown} von ${total} im gewählten Zeitraum.`,
  summaryAverageMoodLabel: "Durchschnittliche Stimmung",
  summaryRangeLabel: "Zeitraum",
  calendarTitle: "Farbkalender (letzte 6 Monate)",
  calendarEmpty: "Noch keine erfassten Tage.",
  legendPeriod: "Periode",
  legendLoggedDay: "Erfasster Tag",
  legendFertileWindow: "Fruchtbare Tage (Schätzung)",
  legendOvulation: "Wahrscheinlicher Eisprung",
  legendTentativeOvulation: "Vermuteter Eisprung",
  cyclesEmpty:
    "Es gibt noch nicht genug abgeschlossene Zyklen für einen arztfreundlichen Bericht.",
  cycleTitle: (
    index: number,
    startDate: string,
    endDate: string,
    cycleLength: number,
    periodLength: number,
  ) =>
    `Zyklus ${index}: ${startDate} - ${endDate} (Länge ${cycleLength}, Periode ${periodLength})`,
  cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
    `Zyklus ${index}: ${startDate} - ${endDate} (Fortsetzung)`,
  cycleFactorsPrefix: "Zyklusfaktoren",
  yes: "Ja",
  no: "Nein",
  tableColumns: {
    date: "Datum",
    cycleDay: "Zyklustag",
    period: "Periode",
    flow: "Stärke",
    mood: "Stimmung",
    sex: "Sex",
    bbt: "BBT",
    cervical: "Zervixschleim",
    lh: "LH-Test",
    symptoms: "Symptome",
    notes: "Notizen",
  },
  weekdays: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
  advancedFertilityTitle: "Erweiterte Fruchtbarkeitssignale (aktueller Zyklus)",
  advancedFertilityEmpty:
    "Keine erweiterten Fruchtbarkeitssignale aus den letzten Zyklen.",
  advancedFertilityUnitCelsius: "°C",
  advancedFertilityUnitFahrenheit: "°F",
  advancedFertilityThermalShiftTitle: "BBT-Temperaturanstieg",
  advancedFertilityThermalShiftConfirmedValue: "Bestätigt",
  advancedFertilityThermalShiftBuildingValue: "Aufbauend",
  advancedFertilityThermalShiftDescription: (
    rise: string,
    unit: string,
    sampleCount: number,
  ) => `+${rise} ${unit} anhaltend über ${sampleCount} Messungen.`,
  advancedFertilityOvulationTitle: "Geschätzter Eisprung (signalbasiert)",
  advancedFertilityOvulationConfirmedValue: "Signale aufeinander abgestimmt",
  advancedFertilityOvulationBuildingValue: "Signale aufbauend",
  advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
    gapDays === 0
      ? `Schleim vom Höhepunkt-Typ und Temperaturanstieg am ${mucusDate} erfasst.`
      : `Schleim vom Höhepunkt-Typ am ${mucusDate}; Temperaturanstieg ${gapDays} T. später.`,
  advancedFertilityLHPeakTitle: "LH-Peak-Signal",
  advancedFertilityLHPeakAlignedValue: "Peak + Temperaturanstieg",
  advancedFertilityLHPeakLoggedValue: "Peak erfasst",
  advancedFertilityLHPeakDescription: (date: string) =>
    `Peak-LH-Test am ${date} erfasst.`,
  extendedReportsTitle: "Zyklusvergleich",
  extendedReportsEmpty: "Noch nicht genug abgeschlossene Zyklen zum Vergleich.",
  extendedReportsRow: (
    startDate: string,
    cycleLength: number,
    periodLength: number,
    comparison: "longer" | "shorter" | "variable",
  ) =>
    `${startDate} - Zyklus ${cycleLength} T., Periode ${periodLength} T. (${
      comparison === "longer"
        ? "länger als üblich"
        : comparison === "shorter"
          ? "kürzer als üblich"
          : "innerhalb eines variablen Musters"
    })`,
  pregnancyTestsTitle: "Schwangerschaftstests",
  pregnancyTestNegativeLabel: "Negativ",
  pregnancyTestPositiveLabel: "Positiv",
  pregnancyTestsLimitNote: (shown: number, total: number) =>
    `Gezeigt werden die letzten ${shown} von ${total} Tests im gewählten Zeitraum.`,
  pregnancyPausedNote: (date: string) =>
    `Die Zyklusprognosen sind in der App pausiert, weil am ${date} ein positiver Test erfasst wurde.`,
  shortLutealWarningTitle: "Kurze Lutealphase",
  fertileWindowAssumptionFootnote: "Fruchtbarkeitsfenster setzen eine 14-tägige Lutealphase voraus, wenn keine personalisierte Schätzung verfügbar ist.",
  observedOvulationUncertaintyFootnote: "Der Marker für den wahrscheinlichen Eisprung wird aus erfassten BBT- und Zervixschleim-Signalen geschätzt; er ist nur auf etwa ±1–2 Tage genau, kein exaktes Datum.",
  shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
    `Beobachtete Lutealphase durchschnittlich ${averageDays.toFixed(1)} T. in ${observationCount} aktuellen Zyklen. Typisch sind 11–14 T. Dies ist eine Schätzung aus erfassten Signalen, keine Diagnose; Sie können dies gerne mit einer Ärztin oder einem Arzt besprechen.`,
};

const exportPDFCopyFr: ExportPDFCopy = {
  documentTitle: "Rapport Ovumcy pour le médecin",
  generatedAtLabel: "Généré",
  summaryTitle: "Résumé",
  summaryLoggedDaysLabel: "Jours enregistrés",
  summaryCompletedCyclesLabel: "Cycles terminés",
  summaryAverageCycleLengthLabel: "Durée moyenne du cycle",
  summaryAveragePeriodLengthLabel: "Durée moy. des règles (jours saisis)",
  summaryLoggedPeriodLengthFootnote: "Les valeurs reflètent uniquement les jours saisis, pas la durée totale des règles.",
  summaryCyclesLimitNote: (shown: number, total: number) =>
    `Cycles terminés dans ce rapport : les ${shown} derniers sur ${total} de la période choisie.`,
  summaryAverageMoodLabel: "Humeur moyenne",
  summaryRangeLabel: "Plage",
  calendarTitle: "Calendrier en couleurs (6 derniers mois)",
  calendarEmpty: "Aucun jour enregistré pour le moment.",
  legendPeriod: "Règles",
  legendLoggedDay: "Jour enregistré",
  legendFertileWindow: "Fenêtre fertile (estimation)",
  legendOvulation: "Ovulation probable",
  legendTentativeOvulation: "Ovulation prévue",
  cyclesEmpty:
    "Il n'y a pas encore assez de cycles terminés pour créer un rapport orienté médecin.",
  cycleTitle: (
    index: number,
    startDate: string,
    endDate: string,
    cycleLength: number,
    periodLength: number,
  ) =>
    `Cycle ${index} : ${startDate} - ${endDate} (durée ${cycleLength}, règles ${periodLength})`,
  cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
    `Cycle ${index} : ${startDate} - ${endDate} (suite)`,
  cycleFactorsPrefix: "Facteurs du cycle",
  yes: "Oui",
  no: "Non",
  tableColumns: {
    date: "Date",
    cycleDay: "Jour du cycle",
    period: "Règles",
    flow: "Flux",
    mood: "Humeur",
    sex: "Sexe",
    bbt: "TB",
    cervical: "Glaire cervicale",
    lh: "Test LH",
    symptoms: "Symptômes",
    notes: "Notes",
  },
  weekdays: ["Di", "Lu", "Ma", "Me", "Je", "Ve", "Sa"],
  advancedFertilityTitle: "Signaux de fertilité avancés (cycle en cours)",
  advancedFertilityEmpty:
    "Aucun signal de fertilité avancé sur les cycles récents.",
  advancedFertilityUnitCelsius: "°C",
  advancedFertilityUnitFahrenheit: "°F",
  advancedFertilityThermalShiftTitle: "Hausse thermique TB",
  advancedFertilityThermalShiftConfirmedValue: "Confirmée",
  advancedFertilityThermalShiftBuildingValue: "En construction",
  advancedFertilityThermalShiftDescription: (
    rise: string,
    unit: string,
    sampleCount: number,
  ) => `+${rise} ${unit} maintenue sur ${sampleCount} ${sampleCount <= 1 ? "mesure" : "mesures"}.`,
  advancedFertilityOvulationTitle: "Ovulation estimée (basée sur les signaux)",
  advancedFertilityOvulationConfirmedValue: "Signaux alignés",
  advancedFertilityOvulationBuildingValue: "Signaux en cours",
  advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
    gapDays === 0
      ? `Glaire de type pic et hausse thermique le ${mucusDate}.`
      : `Glaire de type pic le ${mucusDate} ; hausse thermique ${gapDays} j plus tard.`,
  advancedFertilityLHPeakTitle: "Signal pic LH",
  advancedFertilityLHPeakAlignedValue: "Pic + hausse thermique",
  advancedFertilityLHPeakLoggedValue: "Pic enregistré",
  advancedFertilityLHPeakDescription: (date: string) =>
    `Test LH pic enregistré le ${date}.`,
  extendedReportsTitle: "Comparaison des cycles",
  extendedReportsEmpty: "Pas encore assez de cycles complets à comparer.",
  extendedReportsRow: (
    startDate: string,
    cycleLength: number,
    periodLength: number,
    comparison: "longer" | "shorter" | "variable",
  ) =>
    `${startDate} - cycle ${cycleLength} j, règles ${periodLength} j (${
      comparison === "longer"
        ? "plus long que d'habitude"
        : comparison === "shorter"
          ? "plus court que d'habitude"
          : "dans un schéma variable"
    })`,
  pregnancyTestsTitle: "Tests de grossesse",
  pregnancyTestNegativeLabel: "Négatif",
  pregnancyTestPositiveLabel: "Positif",
  pregnancyTestsLimitNote: (shown: number, total: number) =>
    `Les ${shown} derniers tests sur ${total} de la période choisie sont affichés.`,
  pregnancyPausedNote: (date: string) =>
    `Les prévisions de cycle sont suspendues dans l'application en raison du test positif enregistré le ${date}.`,
  shortLutealWarningTitle: "Phase lutéale courte",
  fertileWindowAssumptionFootnote: "Les fenêtres fertiles supposent une phase lutéale de 14 jours lorsqu'aucune estimation personnalisée n'est disponible.",
  observedOvulationUncertaintyFootnote: "Le repère d'ovulation probable est estimé à partir des signaux de TB et de glaire cervicale enregistrés ; il n'est précis qu'à environ ±1–2 jours, ce n'est pas une date exacte.",
  shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
    `Phase lutéale observée en moyenne ${averageDays.toFixed(1)} j sur ${observationCount} ${observationCount <= 1 ? "cycle récent" : "cycles récents"}. Typiquement 11 à 14 j. Il s'agit d'une estimation fondée sur les signaux saisis, non d'un diagnostic ; vous pouvez en discuter avec un professionnel de santé.`,
};

const exportPDFCopyDa: ExportPDFCopy = {
  documentTitle: "Ovumcy-rapport til lægen",
  generatedAtLabel: "Oprettet",
  summaryTitle: "Oversigt",
  summaryLoggedDaysLabel: "Registrerede dage",
  summaryCompletedCyclesLabel: "Afsluttede cyklusser",
  summaryAverageCycleLengthLabel: "Gennemsnitlig cykluslængde",
  summaryAveragePeriodLengthLabel: "Gns. registreret menstruationslængde",
  summaryLoggedPeriodLengthFootnote: "Værdierne afspejler kun registrerede dage, ikke menstruationens fulde varighed.",
  summaryCyclesLimitNote: (shown: number, total: number) =>
    `Afsluttede cyklusser i denne rapport: de seneste ${shown} af ${total} i den valgte periode.`,
  summaryAverageMoodLabel: "Gennemsnitligt humør",
  summaryRangeLabel: "Periode",
  calendarTitle: "Farvekalender (seneste 6 måneder)",
  calendarEmpty: "Ingen registrerede dage endnu.",
  legendPeriod: "Menstruation",
  legendLoggedDay: "Registreret dag",
  legendFertileWindow: "Frugtbart vindue (estimat)",
  legendOvulation: "Sandsynlig ægløsning",
  legendTentativeOvulation: "Forventet ægløsning",
  cyclesEmpty:
    "Der er endnu ikke nok afsluttede cyklusser til at lave en rapport til lægen.",
  cycleTitle: (
    index: number,
    startDate: string,
    endDate: string,
    cycleLength: number,
    periodLength: number,
  ) =>
    `Cyklus ${index}: ${startDate} - ${endDate} (længde ${cycleLength}, menstruation ${periodLength})`,
  cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
    `Cyklus ${index}: ${startDate} - ${endDate} (fortsat)`,
  cycleFactorsPrefix: "Cyklusfaktorer",
  yes: "Ja",
  no: "Nej",
  tableColumns: {
    date: "Dato",
    cycleDay: "Cyklusdag",
    period: "Menstruation",
    flow: "Blødning",
    mood: "Humør",
    sex: "Sex",
    bbt: "BBT",
    cervical: "Livmoderhalsslim",
    lh: "LH-test",
    symptoms: "Symptomer",
    notes: "Noter",
  },
  weekdays: ["Sø", "Ma", "Ti", "On", "To", "Fr", "Lø"],
  advancedFertilityTitle: "Avancerede fertilitetssignaler (nuværende cyklus)",
  advancedFertilityEmpty:
    "Ingen avancerede fertilitetssignaler fra de seneste cyklusser.",
  advancedFertilityUnitCelsius: "°C",
  advancedFertilityUnitFahrenheit: "°F",
  advancedFertilityThermalShiftTitle: "BBT-temperaturstigning",
  advancedFertilityThermalShiftConfirmedValue: "Bekræftet",
  advancedFertilityThermalShiftBuildingValue: "Under opbygning",
  advancedFertilityThermalShiftDescription: (
    rise: string,
    unit: string,
    sampleCount: number,
  ) => `+${rise} ${unit} vedvarende over ${sampleCount} målinger.`,
  advancedFertilityOvulationTitle: "Estimeret ægløsning (baseret på signaler)",
  advancedFertilityOvulationConfirmedValue: "Signaler peger samme vej",
  advancedFertilityOvulationBuildingValue: "Signaler under opbygning",
  advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
    gapDays === 0
      ? `Slim af toptypen og temperaturstigning er begge registreret ${mucusDate}.`
      : `Slim af toptypen ${mucusDate}; temperaturstigning ${gapDays} d senere.`,
  advancedFertilityLHPeakTitle: "LH-peak-signal",
  advancedFertilityLHPeakAlignedValue: "Peak + temperaturstigning",
  advancedFertilityLHPeakLoggedValue: "Peak registreret",
  advancedFertilityLHPeakDescription: (date: string) =>
    `LH-test med peak registreret ${date}.`,
  extendedReportsTitle: "Cyklussammenligning",
  extendedReportsEmpty: "Der er endnu ikke nok afsluttede cyklusser at sammenligne.",
  extendedReportsRow: (
    startDate: string,
    cycleLength: number,
    periodLength: number,
    comparison: "longer" | "shorter" | "variable",
  ) =>
    `${startDate} - cyklus ${cycleLength} d, menstruation ${periodLength} d (${
      comparison === "longer"
        ? "længere end normalt"
        : comparison === "shorter"
          ? "kortere end normalt"
          : "inden for et varierende mønster"
    })`,
  pregnancyTestsTitle: "Graviditetstests",
  pregnancyTestNegativeLabel: "Negativ",
  pregnancyTestPositiveLabel: "Positiv",
  pregnancyTestsLimitNote: (shown: number, total: number) =>
    `Viser de seneste ${shown} af ${total} test i den valgte periode.`,
  pregnancyPausedNote: (date: string) =>
    `Cyklusforudsigelserne er sat på pause i appen på grund af den positive test, der blev registreret ${date}.`,
  shortLutealWarningTitle: "Kort lutealfase",
  fertileWindowAssumptionFootnote: "Frugtbare vinduer forudsætter en lutealfase på 14 dage, når et personligt estimat ikke er tilgængeligt.",
  observedOvulationUncertaintyFootnote: "Markeringen af sandsynlig ægløsning er estimeret ud fra registreret BBT og livmoderhalsslim. Den er kun nøjagtig til cirka ±1–2 dage og er ikke en præcis dato.",
  shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
    `Den observerede lutealfase er i gennemsnit ${averageDays.toFixed(1)} d over ${observationCount} seneste cyklusser. Typisk er 11–14 d. Det er et estimat ud fra registrerede signaler, ikke en diagnose; du kan med fordel tale med en læge om det.`,
};

const exportPDFCopyMs: ExportPDFCopy = {
  documentTitle: "Laporan Ovumcy untuk doktor",
  generatedAtLabel: "Dijana",
  summaryTitle: "Ringkasan",
  summaryLoggedDaysLabel: "Hari direkodkan",
  summaryCompletedCyclesLabel: "Kitaran selesai",
  summaryAverageCycleLengthLabel: "Purata panjang kitaran",
  summaryAveragePeriodLengthLabel: "Purata tempoh haid direkodkan",
  summaryLoggedPeriodLengthFootnote: "Nilai hanya mencerminkan hari yang direkodkan, bukan tempoh haid sepenuhnya.",
  summaryCyclesLimitNote: (shown: number, total: number) =>
    `Kitaran lengkap dalam laporan ini: ${shown} terakhir daripada ${total} dalam julat yang dipilih.`,
  summaryAverageMoodLabel: "Purata mood",
  summaryRangeLabel: "Julat",
  calendarTitle: "Kalendar berwarna (6 bulan terakhir)",
  calendarEmpty: "Belum ada hari direkodkan.",
  legendPeriod: "Haid",
  legendLoggedDay: "Hari direkodkan",
  legendFertileWindow: "Tempoh subur (anggaran)",
  legendOvulation: "Ovulasi berkemungkinan",
  legendTentativeOvulation: "Ovulasi dijangka",
  cyclesEmpty: "Belum cukup kitaran selesai untuk membina laporan yang tertumpu pada doktor.",
  cycleTitle: (
    index: number,
    startDate: string,
    endDate: string,
    cycleLength: number,
    periodLength: number,
  ) =>
    `Kitaran ${index}: ${startDate} - ${endDate} (panjang ${cycleLength}, haid ${periodLength})`,
  cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
    `Kitaran ${index}: ${startDate} - ${endDate} (sambungan)`,
  cycleFactorsPrefix: "Faktor kitaran",
  yes: "Ya",
  no: "Tidak",
  tableColumns: {
    date: "Tarikh",
    cycleDay: "Hari kitaran",
    period: "Haid",
    flow: "Aliran",
    mood: "Mood",
    sex: "Seks",
    bbt: "BBT",
    cervical: "Lendir serviks",
    lh: "Ujian LH",
    symptoms: "Simptom",
    notes: "Nota",
  },
  weekdays: ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"],
  advancedFertilityTitle: "Isyarat kesuburan lanjutan (kitaran semasa)",
  advancedFertilityEmpty: "Tiada isyarat kesuburan lanjutan daripada kitaran terkini.",
  advancedFertilityUnitCelsius: "°C",
  advancedFertilityUnitFahrenheit: "°F",
  advancedFertilityThermalShiftTitle: "Peralihan terma BBT",
  advancedFertilityThermalShiftConfirmedValue: "Disahkan",
  advancedFertilityThermalShiftBuildingValue: "Sedang terbentuk",
  advancedFertilityThermalShiftDescription: (
    rise: string,
    unit: string,
    sampleCount: number,
  ) => `+${rise} ${unit} berterusan sepanjang ${sampleCount} bacaan.`,
  advancedFertilityOvulationTitle: "Anggaran ovulasi (berdasarkan isyarat)",
  advancedFertilityOvulationConfirmedValue: "Isyarat sejajar",
  advancedFertilityOvulationBuildingValue: "Isyarat sedang terbentuk",
  advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
    gapDays === 0
      ? `Lendir jenis puncak dan kenaikan terma kedua-duanya direkodkan pada ${mucusDate}.`
      : `Lendir jenis puncak pada ${mucusDate}; kenaikan terma ${gapDays} h kemudian.`,
  advancedFertilityLHPeakTitle: "Isyarat puncak LH",
  advancedFertilityLHPeakAlignedValue: "Puncak + kenaikan terma",
  advancedFertilityLHPeakLoggedValue: "Puncak direkodkan",
  advancedFertilityLHPeakDescription: (date: string) =>
    `Ujian LH puncak direkodkan pada ${date}.`,
  extendedReportsTitle: "Perbandingan kitaran",
  extendedReportsEmpty: "Belum cukup kitaran selesai untuk dibandingkan.",
  extendedReportsRow: (
    startDate: string,
    cycleLength: number,
    periodLength: number,
    comparison: "longer" | "shorter" | "variable",
  ) =>
    `${startDate} - kitaran ${cycleLength} h, haid ${periodLength} h (${
      comparison === "longer"
        ? "lebih panjang daripada biasa"
        : comparison === "shorter"
          ? "lebih pendek daripada biasa"
          : "dalam corak berubah-ubah"
    })`,
  pregnancyTestsTitle: "Ujian kehamilan",
  pregnancyTestNegativeLabel: "Negatif",
  pregnancyTestPositiveLabel: "Positif",
  pregnancyTestsLimitNote: (shown: number, total: number) =>
    `Menunjukkan ${shown} ujian terakhir daripada ${total} dalam julat yang dipilih.`,
  pregnancyPausedNote: (date: string) =>
    `Ramalan kitaran dijeda dalam aplikasi kerana ujian positif yang direkodkan pada ${date}.`,
  shortLutealWarningTitle: "Fasa luteal pendek",
  fertileWindowAssumptionFootnote: "Tempoh subur mengandaikan fasa luteal 14 hari apabila anggaran peribadi tidak tersedia.",
  observedOvulationUncertaintyFootnote: "Penanda ovulasi berkemungkinan dianggarkan daripada isyarat BBT dan lendir serviks yang direkodkan; ia tepat hanya dalam lingkungan ±1–2 hari, bukan tarikh yang tepat.",
  shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
    `Fasa luteal yang diperhatikan purata ${averageDays.toFixed(1)} h merentasi ${observationCount} kitaran terkini. Lazimnya 11–14 h. Ini ialah anggaran daripada isyarat yang direkodkan, bukan diagnosis; anda mungkin ingin membincangkannya dengan doktor.`,
};

const exportPDFCopyCatalog: Record<InterfaceLanguage, ExportPDFCopy> = {
  en: exportPDFCopyEn,
  ru: {
    documentTitle: "Отчёт Ovumcy для врача",
    generatedAtLabel: "Создан",
    summaryTitle: "Сводка",
    summaryLoggedDaysLabel: "Записанных дней",
    summaryCompletedCyclesLabel: "Завершённых циклов",
    summaryAverageCycleLengthLabel: "Средняя длина цикла",
    summaryAveragePeriodLengthLabel: "Ср. длит. месячных (записанные дни)",
    summaryLoggedPeriodLengthFootnote: "Значения отражают только записанные дни, а не полную длительность месячных.",
    summaryCyclesLimitNote: (shown: number, total: number) =>
      `Завершённые циклы в этом отчёте: последние ${shown} из ${total} за выбранный период.`,
    summaryAverageMoodLabel: "Среднее настроение",
    summaryRangeLabel: "Диапазон",
    calendarTitle: "Цветной календарь (последние 6 месяцев)",
    calendarEmpty: "Пока нет записанных дней.",
    legendPeriod: "Месячные",
    legendLoggedDay: "Записанный день",
    legendFertileWindow: "Фертильное окно (оценка)",
    legendOvulation: "Вероятная овуляция",
    legendTentativeOvulation: "Предполагаемая овуляция",
    cyclesEmpty:
      "Пока недостаточно завершённых циклов, чтобы собрать отчёт для врача.",
    cycleTitle: (
      index: number,
      startDate: string,
      endDate: string,
      cycleLength: number,
      periodLength: number,
    ) =>
      `Цикл ${index}: ${startDate} – ${endDate} (длина ${cycleLength}, месячные ${periodLength})`,
    cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
      `Цикл ${index}: ${startDate} – ${endDate} (продолжение)`,
    cycleFactorsPrefix: "Факторы цикла",
    yes: "Да",
    no: "Нет",
    tableColumns: {
      date: "Дата",
      cycleDay: "День цикла",
      period: "Месячн.",
      flow: "Обильность",
      mood: "Настр.",
      sex: "Секс",
      bbt: "БТТ",
      cervical: "Цервикальная слизь",
      lh: "ЛГ",
      symptoms: "Симптомы",
      notes: "Заметки",
    },
    weekdays: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
    advancedFertilityTitle: "Расширенные сигналы фертильности (текущий цикл)",
    advancedFertilityEmpty:
      "Нет расширенных сигналов фертильности по недавним циклам.",
    advancedFertilityUnitCelsius: "°C",
    advancedFertilityUnitFahrenheit: "°F",
    advancedFertilityThermalShiftTitle: "Тепловой сдвиг БТТ",
    advancedFertilityThermalShiftConfirmedValue: "Подтверждён",
    advancedFertilityThermalShiftBuildingValue: "Формируется",
    advancedFertilityThermalShiftDescription: (
      rise: string,
      unit: string,
      sampleCount: number,
    ) => `+${rise} ${unit} удерживается на ${sampleCount} ${ruPlural(sampleCount, "измерении", "измерениях", "измерениях")}.`,
    advancedFertilityOvulationTitle: "Предполагаемая овуляция (на основе сигналов)",
    advancedFertilityOvulationConfirmedValue: "Сигналы согласованы",
    advancedFertilityOvulationBuildingValue: "Сигналы собираются",
    advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
      gapDays === 0
        ? `Слизь пикового типа и тепловой подъём отмечены ${mucusDate}.`
        : `Слизь пикового типа ${mucusDate}; тепловой подъём через ${gapDays} д.`,
    advancedFertilityLHPeakTitle: "Сигнал пика ЛГ",
    advancedFertilityLHPeakAlignedValue: "Пик + тепловой подъём",
    advancedFertilityLHPeakLoggedValue: "Пик отмечен",
    advancedFertilityLHPeakDescription: (date: string) =>
      `Пиковый ЛГ-тест отмечен ${date}.`,
    extendedReportsTitle: "Сравнение циклов",
    extendedReportsEmpty: "Завершённых циклов пока недостаточно для сравнения.",
    extendedReportsRow: (
      startDate: string,
      cycleLength: number,
      periodLength: number,
      comparison: "longer" | "shorter" | "variable",
    ) =>
      `${startDate} – цикл ${cycleLength} д., месячные ${periodLength} д. (${
        comparison === "longer"
          ? "длиннее обычного"
          : comparison === "shorter"
            ? "короче обычного"
            : "в пределах вариативного паттерна"
      })`,
    pregnancyTestsTitle: "Тесты на беременность",
    pregnancyTestNegativeLabel: "Отрицательный",
    pregnancyTestPositiveLabel: "Положительный",
    pregnancyTestsLimitNote: (shown: number, total: number) =>
      `Показаны последние тесты: ${shown} из ${total} за выбранный период.`,
    pregnancyPausedNote: (date: string) =>
      `Прогнозы цикла в приложении приостановлены из-за положительного теста от ${date}.`,
    shortLutealWarningTitle: "Короткая лютеиновая фаза",
    fertileWindowAssumptionFootnote: "Фертильные окна рассчитаны с учётом лютеиновой фазы в 14 дней, если персонализированная оценка недоступна.",
    observedOvulationUncertaintyFootnote: "Отметка вероятной овуляции рассчитана по записанным сигналам БТТ и цервикальной слизи; её точность — около ±1–2 дней, это не точная дата.",
    shortLutealWarningDescription: (
      averageDays: number,
      observationCount: number,
    ) =>
      `Наблюдаемая лютеиновая фаза в среднем ${averageDays.toFixed(1)} д. ${observationCount === 1 ? "в последнем цикле" : `в ${observationCount} ${ruPlural(observationCount, "последнем цикле", "последних циклах", "последних циклах")}`}. Типично 11–14 д. Это оценка на основе записанных сигналов, а не диагноз; Вы можете обсудить это с врачом.`,
  },
  es: {
    documentTitle: "Informe de Ovumcy para el médico",
    generatedAtLabel: "Generado",
    summaryTitle: "Resumen",
    summaryLoggedDaysLabel: "Días registrados",
    summaryCompletedCyclesLabel: "Ciclos completados",
    summaryAverageCycleLengthLabel: "Duración media del ciclo",
    summaryAveragePeriodLengthLabel: "Dur. media del período (días registrados)",
    summaryLoggedPeriodLengthFootnote: "Los valores reflejan solo los días registrados, no la duración total del período.",
    summaryCyclesLimitNote: (shown: number, total: number) =>
      `Ciclos completos en este informe: los últimos ${shown} de ${total} del intervalo elegido.`,
    summaryAverageMoodLabel: "Estado de ánimo medio",
    summaryRangeLabel: "Rango",
    calendarTitle: "Calendario en color (últimos 6 meses)",
    calendarEmpty: "Todavía no hay días registrados.",
    legendPeriod: "Período",
    legendLoggedDay: "Día registrado",
    legendFertileWindow: "Ventana fértil (estimación)",
    legendOvulation: "Ovulación probable",
    legendTentativeOvulation: "Ovulación prevista",
    cyclesEmpty:
      "Todavía no hay suficientes ciclos completados para crear un informe orientado al médico.",
    cycleTitle: (
      index: number,
      startDate: string,
      endDate: string,
      cycleLength: number,
      periodLength: number,
    ) =>
      `Ciclo ${index}: ${startDate} - ${endDate} (duración ${cycleLength}, período ${periodLength})`,
    cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
      `Ciclo ${index}: ${startDate} - ${endDate} (continuación)`,
    cycleFactorsPrefix: "Factores del ciclo",
    yes: "Sí",
    no: "No",
    tableColumns: {
      date: "Fecha",
      cycleDay: "Día del ciclo",
      period: "Período",
      flow: "Flujo",
      mood: "Ánimo",
      sex: "Sexo",
      bbt: "TCB",
      cervical: "Moco cervical",
      lh: "Test LH",
      symptoms: "Síntomas",
      notes: "Notas",
    },
    weekdays: ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"],
    advancedFertilityTitle: "Señales avanzadas de fertilidad (ciclo actual)",
    advancedFertilityEmpty:
      "No hay señales avanzadas de fertilidad de ciclos recientes.",
    advancedFertilityUnitCelsius: "°C",
    advancedFertilityUnitFahrenheit: "°F",
    advancedFertilityThermalShiftTitle: "Cambio térmico de TCB",
    advancedFertilityThermalShiftConfirmedValue: "Confirmado",
    advancedFertilityThermalShiftBuildingValue: "Formándose",
    advancedFertilityThermalShiftDescription: (
      rise: string,
      unit: string,
      sampleCount: number,
    ) => `+${rise} ${unit} sostenido durante ${sampleCount} lecturas.`,
    advancedFertilityOvulationTitle: "Ovulación estimada (basada en señales)",
    advancedFertilityOvulationConfirmedValue: "Señales alineadas",
    advancedFertilityOvulationBuildingValue: "Señales formándose",
    advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
      gapDays === 0
        ? `Moco de tipo pico y subida térmica registrados el ${mucusDate}.`
        : `Moco de tipo pico el ${mucusDate}; subida térmica ${gapDays} d después.`,
    advancedFertilityLHPeakTitle: "Señal de pico de LH",
    advancedFertilityLHPeakAlignedValue: "Pico + subida térmica",
    advancedFertilityLHPeakLoggedValue: "Pico registrado",
    advancedFertilityLHPeakDescription: (date: string) =>
      `Test de LH pico registrado el ${date}.`,
    extendedReportsTitle: "Comparación de ciclos",
    extendedReportsEmpty: "Aún no hay suficientes ciclos completos para comparar.",
    extendedReportsRow: (
      startDate: string,
      cycleLength: number,
      periodLength: number,
      comparison: "longer" | "shorter" | "variable",
    ) =>
      `${startDate} - ciclo ${cycleLength} d, período ${periodLength} d (${
        comparison === "longer"
          ? "más largo de lo habitual"
          : comparison === "shorter"
            ? "más corto de lo habitual"
            : "dentro de un patrón variable"
      })`,
    fertileWindowAssumptionFootnote: "Las ventanas fértiles asumen una fase lútea de 14 días cuando no hay una estimación personalizada disponible.",
    observedOvulationUncertaintyFootnote: "El marcador de ovulación probable se estima a partir de las señales registradas de TCB y moco cervical; solo tiene una precisión de unos ±1–2 días, no es una fecha exacta.",
    pregnancyTestsTitle: "Pruebas de embarazo",
    pregnancyTestNegativeLabel: "Negativa",
    pregnancyTestPositiveLabel: "Positiva",
    pregnancyTestsLimitNote: (shown: number, total: number) =>
      `Se muestran las últimas ${shown} de ${total} pruebas del intervalo elegido.`,
    pregnancyPausedNote: (date: string) =>
      `Las predicciones del ciclo están pausadas en la aplicación por la prueba positiva registrada el ${date}.`,
    shortLutealWarningTitle: "Fase lútea corta",
    shortLutealWarningDescription: (
      averageDays: number,
      observationCount: number,
    ) =>
      `Fase lútea observada en promedio ${averageDays.toFixed(1)} d en ${observationCount} ciclos recientes. Lo típico son 11–14 d. Se trata de una estimación a partir de señales registradas, no de un diagnóstico; si lo desea, puede comentarlo con su médico.`,
  },
  it: {
    documentTitle: "Report Ovumcy per il medico",
    generatedAtLabel: "Generato",
    summaryTitle: "Riepilogo",
    summaryLoggedDaysLabel: "Giorni registrati",
    summaryCompletedCyclesLabel: "Cicli completati",
    summaryAverageCycleLengthLabel: "Lunghezza media del ciclo",
    summaryAveragePeriodLengthLabel: "Durata media delle mestruazioni (giorni registrati)",
    summaryLoggedPeriodLengthFootnote: "I valori riflettono solo i giorni registrati, non la durata totale delle mestruazioni.",
    summaryCyclesLimitNote: (shown: number, total: number) =>
      `Cicli completi in questo report: gli ultimi ${shown} su ${total} dell'intervallo scelto.`,
    summaryAverageMoodLabel: "Umore medio",
    summaryRangeLabel: "Intervallo",
    calendarTitle: "Calendario a colori (ultimi 6 mesi)",
    calendarEmpty: "Ancora nessun giorno registrato.",
    legendPeriod: "Mestruazioni",
    legendLoggedDay: "Giorno registrato",
    legendFertileWindow: "Finestra fertile (stima)",
    legendOvulation: "Ovulazione probabile",
    legendTentativeOvulation: "Ovulazione prevista",
    cyclesEmpty:
      "Non ci sono ancora abbastanza cicli completati per creare un report orientato al medico.",
    cycleTitle: (
      index: number,
      startDate: string,
      endDate: string,
      cycleLength: number,
      periodLength: number,
    ) =>
      `Ciclo ${index}: ${startDate} - ${endDate} (lung. ${cycleLength}, mestruazioni ${periodLength})`,
    cycleContinuationTitle: (index: number, startDate: string, endDate: string) =>
      `Ciclo ${index}: ${startDate} - ${endDate} (continua)`,
    cycleFactorsPrefix: "Fattori del ciclo",
    yes: "Sì",
    no: "No",
    tableColumns: {
      date: "Data",
      cycleDay: "Giorno del ciclo",
      period: "Mestr.",
      flow: "Flusso",
      mood: "Umore",
      sex: "Sesso",
      bbt: "BBT",
      cervical: "Muco cervicale",
      lh: "Test LH",
      symptoms: "Sintomi",
      notes: "Note",
    },
    weekdays: ["Do", "Lu", "Ma", "Me", "Gi", "Ve", "Sa"],
    advancedFertilityTitle: "Segnali di fertilità avanzati (ciclo corrente)",
    advancedFertilityEmpty:
      "Nessun segnale di fertilità avanzato dai cicli recenti.",
    advancedFertilityUnitCelsius: "°C",
    advancedFertilityUnitFahrenheit: "°F",
    advancedFertilityThermalShiftTitle: "Rialzo termico BBT",
    advancedFertilityThermalShiftConfirmedValue: "Confermato",
    advancedFertilityThermalShiftBuildingValue: "In formazione",
    advancedFertilityThermalShiftDescription: (
      rise: string,
      unit: string,
      sampleCount: number,
    ) => `+${rise} ${unit} sostenuto su ${sampleCount} rilevazioni.`,
    advancedFertilityOvulationTitle: "Ovulazione stimata (basata sui segnali)",
    advancedFertilityOvulationConfirmedValue: "Segnali allineati",
    advancedFertilityOvulationBuildingValue: "Segnali in formazione",
    advancedFertilityOvulationDescription: (mucusDate: string, gapDays: number) =>
      gapDays === 0
        ? `Muco di tipo picco e rialzo termico entrambi registrati il ${mucusDate}.`
        : `Muco di tipo picco il ${mucusDate}; rialzo termico ${gapDays} g dopo.`,
    advancedFertilityLHPeakTitle: "Segnale di picco LH",
    advancedFertilityLHPeakAlignedValue: "Picco + rialzo termico",
    advancedFertilityLHPeakLoggedValue: "Picco registrato",
    advancedFertilityLHPeakDescription: (date: string) =>
      `Test LH di picco registrato il ${date}.`,
    extendedReportsTitle: "Confronto dei cicli",
    extendedReportsEmpty: "Non ci sono ancora abbastanza cicli completati da confrontare.",
    extendedReportsRow: (
      startDate: string,
      cycleLength: number,
      periodLength: number,
      comparison: "longer" | "shorter" | "variable",
    ) =>
      `${startDate} - ciclo ${cycleLength} g, mestruazioni ${periodLength} g (${
        comparison === "longer"
          ? "più lungo del solito"
          : comparison === "shorter"
            ? "più corto del solito"
            : "all'interno di un pattern variabile"
      })`,
    pregnancyTestsTitle: "Test di gravidanza",
    pregnancyTestNegativeLabel: "Negativo",
    pregnancyTestPositiveLabel: "Positivo",
    pregnancyTestsLimitNote: (shown: number, total: number) =>
      `Sono mostrati gli ultimi ${shown} test su ${total} dell'intervallo scelto.`,
    pregnancyPausedNote: (date: string) =>
      `Le previsioni del ciclo sono in pausa nell'app a causa del test positivo registrato il ${date}.`,
    shortLutealWarningTitle: "Fase luteale corta",
    fertileWindowAssumptionFootnote: "Le finestre fertili presumono una fase luteale di 14 giorni quando non è disponibile una stima personalizzata.",
    observedOvulationUncertaintyFootnote: "Il marcatore dell'ovulazione probabile è stimato dai segnali registrati di BBT e muco cervicale; è preciso solo a circa ±1–2 giorni, non è una data esatta.",
    shortLutealWarningDescription: (averageDays: number, observationCount: number) =>
      `Fase luteale osservata in media ${averageDays.toFixed(1)} g su ${observationCount} cicli recenti. Il valore tipico è 11–14 g. Questa è una stima dai segnali registrati, non una diagnosi; potresti volerne parlare con un medico.`,
  },
  da: exportPDFCopyDa,
  ms: exportPDFCopyMs,
  de: exportPDFCopyDe,
  fr: exportPDFCopyFr,
};

export function getExportPDFCopy(language: string | null | undefined) {
  return exportPDFCopyCatalog[resolveCopyLanguage(language)];
}
