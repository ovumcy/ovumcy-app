import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { ruDayWord } from "./ru-plural";
import { resolveCopyLanguage } from "./runtime";

const dashboardCopyEn = {
  cycleDay: "Cycle day",
  nextPeriod: "Next period",
  nextPeriodUnknown: "unknown",
  nextPeriodPrompt: "Enter the start date of your last cycle",
  nextPeriodNeedsMoreCycles: "3 cycles are needed for a reliable range",
  approximateDatePrefix: "around",
  ovulation: "Ovulation",
  ovulationUnavailable: "Cannot be calculated",
  ovulationRange: (startLabel: string, endLabel: string) =>
    `${startLabel} — ${endLabel}`,
  ovulationNeedsMoreCycles:
    "3 completed cycles are needed before an ovulation range can be shown",
  fertilityAwaitingFirstCycle:
    "Fertile details wait for your first completed cycle. Until then the only thing behind them is the cycle length from setup.",
  fertilityAwaitingMoreCycles: (count: number) =>
    `Fertile details wait for ${count} completed ${count === 1 ? "cycle" : "cycles"}. Until then there is too little history behind them to show them.`,
  ovulationApproximate: "(approximate)",
  temperatureShiftConfirmed: (dateLabel: string) =>
    `Temperature shift confirmed: the rise in your readings began on ${dateLabel}.`,
  temperatureShiftReadingsAbove: (count: number) =>
    `${count} ${count === 1 ? "reading" : "readings"} above the coverline since then.`,
  temperatureShiftQualifier:
    "An after-the-fact estimate from your recorded temperatures, not a fertility status.",
  predictionsOff: "Predictions off",
  predictionsApproximateHint:
    "Irregular cycle mode keeps predictions visible, but they should be read as approximate guidance rather than exact dates.",
  predictionVariableRangesHint:
    "Your cycle length varies, so the next period is shown as a range rather than a single day.",
  factsOnlyHint:
    "Predictions are off in unpredictable cycle mode. Ovumcy shows recorded facts only.",
  pregnancyPausedHint:
    "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
  pregnancyConcludedPausedHint:
    "Cycle predictions stay paused until your next period. Log it when it starts to resume them.",
  postpartumCycleHint:
    "Your first period after birth may take weeks or months to return, often longer while breastfeeding. Log it when it starts to resume cycle predictions.",
  predictionDisclaimer:
    "These are estimates, not medical advice or a method of contraception.",
  cycleHeroDayLabel: "Day",
  cycleHeroDayCaption: "cycle day",
  forecastEyebrow: "By the forecast",
  fertileWindow: "Fertile window",
  cycleMap: "Cycle map and forecast",
  cycleHeroRegular: (days: number) => `Cycle ${days} days`,
  cycleHeroApproximate: "Approximate cycle",
  cycleHeroFactsOnly: "Predictions off",
  cycleHeroWaiting: "Add a cycle start",
  cycleHeroPaused: "Predictions paused",
  cycleHeroPostpartum: "Waiting for your first period after birth",
  lateCycle: {
    beyondRange: (days: number) =>
      `This cycle is ${days} ${days === 1 ? "day" : "days"} longer than your usual range.`,
    predictionsPaused:
      "This cycle has already run past the length your predictions are based on. Predictions return once you log a new period.",
    fertilityPaused:
      "This cycle has already run past the length your predictions are based on. The fertile window and the ovulation estimate return once you log a new period.",
    noPersonalRange:
      "Cycle day only for now — a personal range needs more completed cycles.",
  },
  cycleHeroPhaseCards: {
    period: "Period",
    follicular: "Follicular",
    ovulation: "Ovulation",
    luteal: "Luteal",
    unknown: "Unknown",
  },
  cycleRibbon: {
    summary: (day: number, length: number, phase: string) =>
      `Cycle map: today is cycle day ${day} of about ${length}. Phase: ${phase}.`,
    daySingle: (day: number) => `cycle day ${day}.`,
    daysRange: (start: number, end: number) => `cycle days ${start}–${end}.`,
    legendLabel: "Cycle map legend",
    // The ribbon key's short names; "≈" marks them as estimates.
    legend: {
      ovulation: "Ovulation",
      fertile: "Fertile window",
      startWindow: "Cycle start",
    },
    estimateMark: "≈",
    colon: ":",
    truncated: (days: number) =>
      `The ribbon shows the first ${days} days of this cycle; days beyond that are not drawn.`,
    today: "Today",
    cycleDay: "Cycle day",
    phases: {
      menstrual: "Menstrual",
      follicular: "Follicular",
      ovulation: "Ovulation (estimate)",
      luteal: "Luteal",
      withheld: "Fertile details held back",
      unknown: "Unknown",
    },
    fertile: "Fertile window (estimate)",
    predictedPeriod: "Predicted period days",
    startWindow: "Predicted start window",
    logged: "Logged entry",
  },
  cycleHeroDayRange: (startDay: number, endDay: number) =>
    startDay === endDay ? `Day ${startDay}` : `Days ${startDay}-${endDay}`,
  todayEditor: "Journal",
  entryDayYesterday: "Yesterday",
  entryDayToday: "Today",
  entryDaySwitchLabel: "Change entry date",
  darkThemeToggle: "Dark theme",
  periodDay: "Period day",
  symptoms: "Symptoms",
  mood: "Mood",
  cycleFactors: "Cycle factors",
  cycleFactorsHint:
    "Optional context tags for things that may affect cycle timing.",
  intimacy: "Intimacy",
  cervicalMucus: "Cervical mucus",
  bbt: "BBT",
  notes: "Notes",
  manualCycleStart: "Mark new cycle start",
  manualCycleStartYesterday: "Mark yesterday as a new cycle start",
  cancelAction: "Cancel",
  manualCycleStartSaved: "Cycle start updated locally.",
  saveMessageSelfCare: "Saved. Take care of yourself today 🌸",
  saveMessageFertile: "Saved. This day is likely inside your estimated fertile window.",
  saveMessageNeutral: "Saved.",
  saveMessagePregnancyPaused:
    "Saved. Cycle predictions are paused after a positive pregnancy test. If you experience bleeding, pain, or dizziness, seek medical care promptly.",
  saveMessagePregnancyConcluded:
    "Saved. Cycle predictions stay paused until your next period. If you have heavy bleeding, severe pain, or dizziness, seek medical care promptly.",
  saveMessagePregnancyActive:
    "Saved. Cycle predictions are paused while a pregnancy is tracked. If you experience bleeding, pain, or dizziness, seek medical care promptly.",
  manualCycleStartFailed: "Unable to mark a new cycle start. Please try again.",
  invalidCycleStartDate:
    "A new cycle start can be marked only for today or past days.",
  cycleStartSuggestion:
    "This may be the first day of your period. If so, mark it as a new cycle start.",
  cycleStartReplaceMessage:
    "You already marked a cycle start on %s. Replace it with %s?",
  cycleStartReplaceAllMessage:
    "You already marked more than one cycle start: %s. Replace them all with %s?",
  cycleStartUncertain: "uncertain",
  cycleStartReplaceAccept: "Replace",
  cycleStartReplaceRequired:
    "Confirm replacing the already marked cycle start.",
  cycleStartShortGapMessage:
    "⚠️ Only %s days have passed since the previous cycle. This may not be a new cycle. Previous date: %s.",
  cycleStartPregnancyEndGapMessage:
    "⚠️ Days since the pregnancy ended: %s. Bleeding this soon afterwards is usually not a new cycle. End date: %s.",
  cycleStartShortGapAccept: "Mark anyway",
  cycleStartConfirmationRequired:
    "Confirm marking a cycle start with a short gap.",
  futureCycleStartNotice: "Predictions will be recalculated when that day arrives.",
  cycleStartMarkOnTheDay:
    "This day can replace your saved cycle start only once it arrives. Mark it on the day.",
  spottingCycleStartNotice:
    "This day is logged as spotting, so it cannot start a period. To mark a cycle start, set the flow to Light or heavier.",
  implantationWarning:
    "This early bleeding may not be the start of a new cycle — timing alone cannot tell. If you are trying to conceive, consider taking a test. If it comes with pain, dizziness, or heavy flow, seek medical advice promptly.",
} as const;

type DashboardCopy = WidenLiteral<typeof dashboardCopyEn>;

const dashboardCopyDe: DashboardCopy = {
  cycleDay: "Zyklustag",
  nextPeriod: "Nächste Periode",
  nextPeriodUnknown: "unbekannt",
  nextPeriodPrompt: "Geben Sie das Startdatum Ihres letzten Zyklus ein",
  nextPeriodNeedsMoreCycles:
    "Für einen verlässlichen Bereich werden 3 Zyklen benötigt",
  approximateDatePrefix: "etwa",
  ovulation: "Eisprung",
  ovulationUnavailable: "Nicht berechenbar",
  ovulationRange: (startLabel: string, endLabel: string) =>
    `${startLabel} — ${endLabel}`,
  ovulationNeedsMoreCycles:
    "3 abgeschlossene Zyklen sind nötig, bevor ein Eisprung-Bereich angezeigt werden kann",
  fertilityAwaitingFirstCycle:
    "Die Fruchtbarkeitsdetails warten auf Ihren ersten abgeschlossenen Zyklus. Bis dahin steht dahinter nur die Zykluslänge aus der Einrichtung.",
  fertilityAwaitingMoreCycles: (count: number) =>
    `Die Fruchtbarkeitsdetails warten auf ${count} ${count === 1 ? "abgeschlossenen Zyklus" : "abgeschlossene Zyklen"}. Bis dahin steht dahinter zu wenig Verlauf, um sie anzuzeigen.`,
  ovulationApproximate: "(ungefähr)",
  temperatureShiftConfirmed: (dateLabel: string) =>
    `Temperaturanstieg bestätigt: Er begann am ${dateLabel}.`,
  temperatureShiftReadingsAbove: (count: number) =>
    `Seitdem ${count} ${count === 1 ? "Messung" : "Messungen"} über der Hilfslinie.`,
  temperatureShiftQualifier:
    "Eine nachträgliche Schätzung aus Ihren aufgezeichneten Temperaturen, kein Fruchtbarkeitsstatus.",
  predictionsOff: "Vorhersagen aus",
  predictionsApproximateHint:
    "Im Modus für unregelmäßige Zyklen bleiben Vorhersagen sichtbar, sollten aber als ungefähre Orientierung statt als exakte Daten gelesen werden.",
  predictionVariableRangesHint:
    "Ihre Zykluslänge schwankt, daher wird die nächste Periode als Zeitraum statt als einzelner Tag angezeigt.",
  factsOnlyHint:
    "Im unvorhersagbaren Zyklusmodus sind die Vorhersagen aus. Ovumcy zeigt nur erfasste Fakten an.",
  pregnancyPausedHint:
    "Nach einem positiven Schwangerschaftstest pausieren die Zyklusvorhersagen. Erfassen Sie eine neue Periode, um sie fortzusetzen.",
  pregnancyConcludedPausedHint:
    "Die Zyklusvorhersagen bleiben bis zu Ihrer nächsten Periode pausiert. Erfassen Sie sie, sobald sie beginnt, um sie fortzusetzen.",
  postpartumCycleHint:
    "Bis zur ersten Periode nach der Geburt können Wochen oder Monate vergehen, beim Stillen oft länger. Erfassen Sie sie, sobald sie beginnt, um die Zyklusvorhersagen fortzusetzen.",
  predictionDisclaimer:
    "Dies sind Schätzungen, keine medizinische Beratung und keine Verhütungsmethode.",
  cycleHeroDayLabel: "Tag",
  cycleHeroDayCaption: "Zyklustag",
  forecastEyebrow: "Laut Prognose",
  fertileWindow: "Fruchtbares Fenster",
  cycleMap: "Zykluskarte und Prognose",
  cycleHeroRegular: (days: number) => `Zyklus ${days} Tage`,
  cycleHeroApproximate: "Ungefährer Zyklus",
  cycleHeroFactsOnly: "Vorhersagen aus",
  cycleHeroWaiting: "Zyklusbeginn ergänzen",
  cycleHeroPaused: "Vorhersagen pausiert",
  cycleHeroPostpartum: "Warten auf die erste Periode nach der Geburt",
  lateCycle: {
    beyondRange: (days: number) =>
      `Dieser Zyklus ist ${days} ${days === 1 ? "Tag" : "Tage"} länger als Ihr üblicher Bereich.`,
    predictionsPaused:
      "Dieser Zyklus hat die Länge, auf der Ihre Vorhersagen beruhen, bereits überschritten. Vorhersagen kehren zurück, sobald Sie einen neuen Zyklus eintragen.",
    fertilityPaused:
      "Dieser Zyklus hat die Länge, auf der Ihre Vorhersagen beruhen, bereits überschritten. Das fruchtbare Fenster und die Eisprung-Schätzung kehren zurück, sobald Sie einen neuen Zyklus eintragen.",
    noPersonalRange:
      "Vorerst nur der Zyklustag – für einen persönlichen Bereich sind mehr abgeschlossene Zyklen nötig.",
  },
  cycleHeroPhaseCards: {
    period: "Periode",
    follicular: "Follikelphase",
    ovulation: "Eisprung",
    luteal: "Lutealphase",
    unknown: "Unbekannt",
  },
  cycleRibbon: {
    summary: (day: number, length: number, phase: string) =>
      `Zykluskarte: heute ist Zyklustag ${day} von etwa ${length}. Phase: ${phase}.`,
    daySingle: (day: number) => `Zyklustag ${day}.`,
    daysRange: (start: number, end: number) => `Zyklustage ${start}–${end}.`,
    legendLabel: "Legende der Zykluskarte",
    // The ribbon key's short names; "≈" marks them as estimates.
    legend: {
      ovulation: "Eisprung",
      fertile: "Fruchtbares Fenster",
      startWindow: "Zyklusbeginn",
    },
    estimateMark: "≈",
    colon: ":",
    truncated: (days: number) =>
      `Das Band zeigt die ersten ${days} Tage dieses Zyklus; spätere Tage werden nicht dargestellt.`,
    today: "Heute",
    cycleDay: "Zyklustag",
    phases: {
      menstrual: "Menstruell",
      follicular: "Follikulär",
      ovulation: "Eisprung (Schätzung)",
      luteal: "Luteal",
      withheld: "Fruchtbarkeitsdetails zurückgehalten",
      unknown: "Unbekannt",
    },
    fertile: "Fruchtbares Fenster (Schätzung)",
    predictedPeriod: "Vorhergesagte Periodentage",
    startWindow: "Vorhergesagtes Startfenster",
    logged: "Erfasster Eintrag",
  },
  cycleHeroDayRange: (startDay: number, endDay: number) =>
    startDay === endDay ? `T. ${startDay}` : `T. ${startDay}-${endDay}`,
  todayEditor: "Tagebuch",
  entryDayYesterday: "Gestern",
  entryDayToday: "Heute",
  entryDaySwitchLabel: "Eintragsdatum ändern",
  darkThemeToggle: "Dunkles Design",
  periodDay: "Periodentag",
  symptoms: "Symptome",
  mood: "Stimmung",
  cycleFactors: "Zyklusfaktoren",
  cycleFactorsHint:
    "Optionale Kontext-Tags für Dinge, die den Zykluszeitpunkt beeinflussen können.",
  intimacy: "Intimität",
  cervicalMucus: "Zervixschleim",
  bbt: "BBT",
  notes: "Notizen",
  manualCycleStart: "Neuen Zyklusbeginn markieren",
  manualCycleStartYesterday: "Gestern als neuen Zyklusbeginn markieren",
  cancelAction: "Abbrechen",
  manualCycleStartSaved: "Zyklusbeginn lokal aktualisiert.",
  saveMessageSelfCare: "Gespeichert. Achten Sie heute gut auf sich 🌸",
  saveMessageFertile: "Gespeichert. Dieser Tag liegt voraussichtlich in Ihrem geschätzten fruchtbaren Fenster.",
  saveMessageNeutral: "Gespeichert.",
  saveMessagePregnancyPaused:
    "Gespeichert. Nach einem positiven Schwangerschaftstest sind die Zyklusvorhersagen pausiert. Bei Blutungen, Schmerzen oder Schwindel suchen Sie umgehend ärztliche Hilfe.",
  saveMessagePregnancyConcluded:
    "Gespeichert. Die Zyklusvorhersagen bleiben bis zu Ihrer nächsten Periode pausiert. Bei starken Blutungen, starken Schmerzen oder Schwindel suchen Sie umgehend ärztliche Hilfe.",
  saveMessagePregnancyActive:
    "Gespeichert. Solange eine Schwangerschaft verfolgt wird, sind die Zyklusvorhersagen pausiert. Bei Blutungen, Schmerzen oder Schwindel suchen Sie umgehend ärztliche Hilfe.",
  manualCycleStartFailed:
    "Ein neuer Zyklusbeginn konnte nicht markiert werden. Bitte versuchen Sie es erneut.",
  invalidCycleStartDate:
    "Ein neuer Zyklusbeginn kann nur für heute oder vergangene Tage markiert werden.",
  cycleStartSuggestion:
    "Das könnte der erste Tag Ihrer Periode sein. Wenn ja, markieren Sie ihn als neuen Zyklusbeginn.",
  cycleStartReplaceMessage:
    "Sie haben bereits einen Zyklusbeginn am %s markiert. Durch %s ersetzen?",
  cycleStartReplaceAllMessage:
    "Sie haben bereits mehrere Zyklusstarts markiert: %s. Alle durch %s ersetzen?",
  cycleStartUncertain: "unsicher",
  cycleStartReplaceAccept: "Ersetzen",
  cycleStartReplaceRequired:
    "Bestätigen Sie das Ersetzen des bereits markierten Zyklusbeginns.",
  cycleStartShortGapMessage:
    "⚠️ Seit dem vorherigen Zyklus sind erst %s Tage vergangen. Das ist vielleicht kein neuer Zyklus. Vorheriges Datum: %s.",
  cycleStartPregnancyEndGapMessage:
    "⚠️ Tage seit dem Ende der Schwangerschaft: %s. Eine Blutung so kurz danach ist meist kein neuer Zyklus. Enddatum: %s.",
  cycleStartShortGapAccept: "Trotzdem markieren",
  cycleStartConfirmationRequired:
    "Bestätigen Sie das Markieren eines Zyklusbeginns mit kurzem Abstand.",
  futureCycleStartNotice:
    "Die Vorhersagen werden neu berechnet, wenn dieser Tag erreicht ist.",
  cycleStartMarkOnTheDay:
    "Dieser Tag kann Ihren gespeicherten Zyklusbeginn erst ersetzen, wenn er gekommen ist. Markieren Sie ihn an diesem Tag.",
  spottingCycleStartNotice:
    "Dieser Tag ist als Schmierblutung eingetragen und kann keine Periode beginnen. Um einen Zyklusbeginn zu markieren, wählen Sie als Blutung „Leicht“ oder stärker.",
  implantationWarning:
    "Diese frühe Blutung ist möglicherweise nicht der Beginn eines neuen Zyklus — allein am Zeitpunkt lässt sich das nicht erkennen. Wenn Sie schwanger werden möchten, ziehen Sie einen Test in Betracht. Bei Schmerzen, Schwindel oder starker Blutung suchen Sie umgehend ärztlichen Rat.",
};

const dashboardCopyFr: DashboardCopy = {
  cycleDay: "Jour du cycle",
  nextPeriod: "Prochaines règles",
  nextPeriodUnknown: "inconnu",
  nextPeriodPrompt: "Saisissez la date de début de votre dernier cycle",
  nextPeriodNeedsMoreCycles:
    "3 cycles sont nécessaires pour obtenir une plage fiable",
  approximateDatePrefix: "vers",
  ovulation: "Ovulation",
  ovulationUnavailable: "Impossible à calculer",
  ovulationRange: (startLabel: string, endLabel: string) =>
    `${startLabel} — ${endLabel}`,
  ovulationNeedsMoreCycles:
    "3 cycles terminés sont nécessaires avant d'afficher une plage d'ovulation",
  fertilityAwaitingFirstCycle:
    "Les détails de fertilité attendent votre premier cycle terminé. D'ici là, ils ne reposent que sur la durée de cycle définie à la configuration.",
  fertilityAwaitingMoreCycles: (count: number) =>
    `Les détails de fertilité attendent ${count} ${count <= 1 ? "cycle terminé" : "cycles terminés"}. D'ici là, ils reposent sur trop peu d'historique pour être affichés.`,
  ovulationApproximate: "(approximatif)",
  temperatureShiftConfirmed: (dateLabel: string) =>
    `Montée de température confirmée : elle a commencé le ${dateLabel}.`,
  temperatureShiftReadingsAbove: (count: number) =>
    `Depuis, ${count} ${count <= 1 ? "relevé" : "relevés"} au-dessus de la ligne de couverture.`,
  temperatureShiftQualifier:
    "Une estimation après coup d'après vos températures enregistrées, pas un statut de fertilité.",
  predictionsOff: "Prédictions désactivées",
  predictionsApproximateHint:
    "Le mode cycle irrégulier garde les prédictions visibles, mais elles doivent être lues comme une indication approximative et non comme des dates exactes.",
  predictionVariableRangesHint:
    "La longueur de votre cycle varie, donc vos prochaines règles sont affichées sous forme de plage plutôt qu'une date unique.",
  factsOnlyHint:
    "En mode cycle imprévisible, les prédictions sont désactivées. Ovumcy affiche seulement les faits enregistrés.",
  pregnancyPausedHint:
    "Les prédictions de cycle sont en pause après un test de grossesse positif. Enregistrez de nouvelles règles pour les reprendre.",
  pregnancyConcludedPausedHint:
    "Les prédictions de cycle restent en pause jusqu'à vos prochaines règles. Enregistrez-les dès qu'elles commencent pour les reprendre.",
  postpartumCycleHint:
    "Le retour des règles après l'accouchement peut prendre des semaines ou des mois, souvent plus pendant l'allaitement. Enregistrez-les dès qu'elles commencent pour reprendre les prédictions de cycle.",
  predictionDisclaimer:
    "Ce sont des estimations, pas un avis médical ni une méthode de contraception.",
  cycleHeroDayLabel: "Jour",
  cycleHeroDayCaption: "jour du cycle",
  forecastEyebrow: "Selon les prévisions",
  fertileWindow: "Fenêtre fertile",
  cycleMap: "Carte du cycle et prévisions",
  cycleHeroRegular: (days: number) => `Cycle de ${days} jours`,
  cycleHeroApproximate: "Cycle approximatif",
  cycleHeroFactsOnly: "Prédictions désactivées",
  cycleHeroWaiting: "Ajoutez un début de cycle",
  cycleHeroPaused: "Prédictions en pause",
  cycleHeroPostpartum: "En attente de vos premières règles après l'accouchement",
  lateCycle: {
    beyondRange: (days: number) =>
      `Ce cycle dure ${days} ${days === 1 ? "jour" : "jours"} de plus que votre plage habituelle.`,
    predictionsPaused:
      "Ce cycle a déjà dépassé la durée sur laquelle reposent vos prédictions. Les prédictions reviendront quand vous noterez un nouveau cycle.",
    fertilityPaused:
      "Ce cycle a déjà dépassé la durée sur laquelle reposent vos prédictions. La fenêtre fertile et l'estimation de l'ovulation reviendront quand vous noterez un nouveau cycle.",
    noPersonalRange:
      "Pour l'instant, seulement le jour du cycle : une plage personnelle demande plus de cycles terminés.",
  },
  cycleHeroPhaseCards: {
    period: "Règles",
    follicular: "Phase folliculaire",
    ovulation: "Ovulation",
    luteal: "Phase lutéale",
    unknown: "Inconnue",
  },
  cycleRibbon: {
    summary: (day: number, length: number, phase: string) =>
      `Carte du cycle : aujourd'hui est le jour ${day} du cycle, sur environ ${length}. Phase : ${phase}.`,
    daySingle: (day: number) => `jour du cycle ${day}.`,
    daysRange: (start: number, end: number) => `jours du cycle ${start}–${end}.`,
    legendLabel: "Légende de la carte du cycle",
    // The ribbon key's short names; "≈" marks them as estimates.
    legend: {
      ovulation: "Ovulation",
      fertile: "Fenêtre fertile",
      startWindow: "Début du cycle",
    },
    estimateMark: "≈",
    colon: " :",
    truncated: (days: number) =>
      `Le ruban montre les ${days} premiers jours de ce cycle ; les jours suivants ne sont pas représentés.`,
    today: "Aujourd'hui",
    cycleDay: "Jour du cycle",
    phases: {
      menstrual: "Menstruelle",
      follicular: "Folliculaire",
      ovulation: "Ovulation (estimation)",
      luteal: "Lutéale",
      withheld: "Détails de fertilité non affichés",
      unknown: "Inconnue",
    },
    fertile: "Fenêtre fertile (estimation)",
    predictedPeriod: "Jours de règles prédits",
    startWindow: "Fenêtre de début prédite",
    logged: "Entrée enregistrée",
  },
  cycleHeroDayRange: (startDay: number, endDay: number) =>
    startDay === endDay ? `j. ${startDay}` : `j. ${startDay}-${endDay}`,
  todayEditor: "Journal",
  entryDayYesterday: "Hier",
  entryDayToday: "Aujourd'hui",
  entryDaySwitchLabel: "Changer la date de l'entrée",
  darkThemeToggle: "Thème sombre",
  periodDay: "Jour de règles",
  symptoms: "Symptômes",
  mood: "Humeur",
  cycleFactors: "Facteurs du cycle",
  cycleFactorsHint:
    "Étiquettes de contexte facultatives pour les éléments qui peuvent influencer le rythme du cycle.",
  intimacy: "Intimité",
  cervicalMucus: "Glaire cervicale",
  bbt: "TB",
  notes: "Notes",
  manualCycleStart: "Marquer un nouveau début de cycle",
  manualCycleStartYesterday: "Marquer hier comme début d'un nouveau cycle",
  cancelAction: "Annuler",
  manualCycleStartSaved: "Début du cycle mis à jour localement.",
  saveMessageSelfCare: "Enregistré. Prenez soin de vous aujourd'hui 🌸",
  saveMessageFertile: "Enregistré. Ce jour se situe probablement dans votre fenêtre fertile estimée.",
  saveMessageNeutral: "Enregistré.",
  saveMessagePregnancyPaused:
    "Enregistré. Après un test de grossesse positif, les prédictions de cycle sont en pause. En cas de saignement, de douleur ou de vertiges, consultez rapidement un médecin.",
  saveMessagePregnancyConcluded:
    "Enregistré. Les prédictions de cycle restent en pause jusqu'à vos prochaines règles. En cas de saignement abondant, de douleur intense ou de vertiges, consultez rapidement un médecin.",
  saveMessagePregnancyActive:
    "Enregistré. Pendant le suivi d'une grossesse, les prédictions de cycle sont en pause. En cas de saignement, de douleur ou de vertiges, consultez rapidement un médecin.",
  manualCycleStartFailed:
    "Impossible de marquer un nouveau début de cycle. Réessayez.",
  invalidCycleStartDate:
    "Un nouveau début de cycle peut être marqué uniquement pour aujourd'hui ou des jours passés.",
  cycleStartSuggestion:
    "Cela peut être le premier jour de vos règles. Si c'est le cas, marquez-le comme nouveau début de cycle.",
  cycleStartReplaceMessage:
    "Vous avez déjà marqué un début de cycle le %s. Le remplacer par %s ?",
  cycleStartReplaceAllMessage:
    "Vous avez déjà marqué plusieurs débuts de cycle : %s. Les remplacer tous par %s ?",
  cycleStartUncertain: "incertain",
  cycleStartReplaceAccept: "Remplacer",
  cycleStartReplaceRequired:
    "Confirmez le remplacement du début de cycle déjà marqué.",
  cycleStartShortGapMessage:
    "⚠️ Seulement %s jours se sont écoulés depuis le cycle précédent. Ce n'est peut-être pas un nouveau cycle. Date précédente : %s.",
  cycleStartPregnancyEndGapMessage:
    "⚠️ Jours depuis la fin de la grossesse : %s. Un saignement si tôt n'est généralement pas un nouveau cycle. Date de fin : %s.",
  cycleStartShortGapAccept: "Marquer quand même",
  cycleStartConfirmationRequired:
    "Confirmez le marquage d'un début de cycle avec un intervalle court.",
  futureCycleStartNotice:
    "Les prédictions seront recalculées lorsque ce jour arrivera.",
  cycleStartMarkOnTheDay:
    "Ce jour ne pourra remplacer votre début de cycle enregistré qu'une fois arrivé. Marquez-le le jour même.",
  spottingCycleStartNotice:
    "Ce jour est noté comme spotting, il ne peut donc pas commencer des règles. Pour marquer un début de cycle, choisissez un flux « Léger » ou plus abondant.",
  implantationWarning:
    "Ce saignement précoce n'est peut-être pas le début d'un nouveau cycle — le calendrier seul ne permet pas de le savoir. Si vous essayez de concevoir, pensez à faire un test. S'il s'accompagne de douleurs, de vertiges ou d'un flux abondant, consultez rapidement un médecin.",
};

const dashboardCopyCatalog: Record<InterfaceLanguage, DashboardCopy> = {
  en: dashboardCopyEn,
  ru: {
    cycleDay: "День цикла",
    nextPeriod: "Следующие месячные",
    nextPeriodUnknown: "неизвестно",
    nextPeriodPrompt: "Введите дату начала последнего цикла",
    nextPeriodNeedsMoreCycles: "нужно 3 цикла для точного диапазона",
    approximateDatePrefix: "примерно",
    ovulation: "Овуляция",
    ovulationUnavailable: "Не вычисляется",
    ovulationRange: (startLabel: string, endLabel: string) =>
      `${startLabel} — ${endLabel}`,
    ovulationNeedsMoreCycles:
      "нужно 3 завершённых цикла, чтобы показать диапазон овуляции",
    fertilityAwaitingFirstCycle:
      "Фертильные детали ждут первого завершённого цикла. До этого за ними стоит только длина цикла из настроек.",
    // Russian plural forms (one / few / many), as web's
    // prediction.explainer.awaiting_more_cycles.
    fertilityAwaitingMoreCycles: (count: number) => {
      const lastDigit = count % 10;
      const lastTwoDigits = count % 100;
      const phrase =
        lastDigit === 1 && lastTwoDigits !== 11
          ? "завершённого цикла"
          : lastDigit >= 2 &&
              lastDigit <= 4 &&
              (lastTwoDigits < 12 || lastTwoDigits > 14)
            ? "завершённых цикла"
            : "завершённых циклов";
      return `Фертильные детали ждут ${count} ${phrase}. До этого за ними слишком мало истории, чтобы их показывать.`;
    },
    ovulationApproximate: "(приблизительно)",
    temperatureShiftConfirmed: (dateLabel: string) =>
      `Температурный подъём подтверждён: он начался ${dateLabel}.`,
    // Russian plural forms (one / few / many), as web's
    // dashboard.temperature_shift_readings_above.
    temperatureShiftReadingsAbove: (count: number) => {
      const lastDigit = count % 10;
      const lastTwoDigits = count % 100;
      const noun =
        lastDigit === 1 && lastTwoDigits !== 11
          ? "измерение"
          : lastDigit >= 2 &&
              lastDigit <= 4 &&
              (lastTwoDigits < 12 || lastTwoDigits > 14)
            ? "измерения"
            : "измерений";
      return `С тех пор ${count} ${noun} выше покровной линии.`;
    },
    temperatureShiftQualifier:
      "Это оценка задним числом по Вашим записанным температурам, а не статус фертильности.",
    predictionsOff: "Прогнозы выключены",
    predictionsApproximateHint:
      "В режиме нерегулярного цикла прогнозы остаются видимыми, но их нужно читать как приблизительный ориентир, а не как точные даты.",
    predictionVariableRangesHint:
      "Длина цикла колеблется, поэтому следующие месячные показаны диапазоном, а не одним днём.",
    factsOnlyHint:
      "В непредсказуемом режиме прогнозы выключены. Ovumcy показывает только записанные факты.",
    pregnancyPausedHint:
      "Прогнозы цикла приостановлены после положительного теста на беременность. Отметьте начало новых месячных, чтобы возобновить их.",
    pregnancyConcludedPausedHint:
      "Прогнозы цикла остаются на паузе до следующих месячных. Отметьте их начало, чтобы возобновить прогнозы.",
    postpartumCycleHint:
      "Первые месячные после родов могут прийти через недели или месяцы, при грудном вскармливании часто позже. Отметьте их начало, чтобы возобновить прогнозы цикла.",
    predictionDisclaimer:
      "Это оценки, а не медицинский совет и не метод контрацепции.",
    cycleHeroDayLabel: "День",
    cycleHeroDayCaption: "день цикла",
    forecastEyebrow: "По прогнозу",
    fertileWindow: "Фертильное окно",
    cycleMap: "Карта цикла и прогноз",
    cycleHeroRegular: (days: number) => `${days}-дневный цикл`,
    cycleHeroApproximate: "Примерный цикл",
    cycleHeroFactsOnly: "Прогнозы выключены",
    cycleHeroWaiting: "Добавьте начало цикла",
    cycleHeroPaused: "Прогнозы на паузе",
    cycleHeroPostpartum: "Ожидание первых месячных после родов",
    lateCycle: {
      beyondRange: (days: number) =>
          `Этот цикл на ${days} ${ruDayWord(days)} длиннее Вашего обычного диапазона.`,
      predictionsPaused:
        "Этот цикл уже превысил длительность, на которой основаны Ваши прогнозы. Прогнозы вернутся, когда Вы отметите начало нового цикла.",
      fertilityPaused:
        "Этот цикл уже превысил длительность, на которой основаны Ваши прогнозы. Фертильное окно и оценка овуляции вернутся, когда Вы отметите начало нового цикла.",
      noPersonalRange:
        "Пока только день цикла — для личного диапазона нужно больше завершённых циклов.",
    },
    cycleHeroPhaseCards: {
      period: "Месячные",
      follicular: "Фолликулярная",
      ovulation: "Овуляция",
      luteal: "Лютеиновая",
      unknown: "Неизвестно",
    },
    cycleRibbon: {
      summary: (day: number, length: number, phase: string) =>
        `Карта цикла: сегодня ${day}-й день цикла примерно из ${length}. Фаза: ${phase}.`,
      daySingle: (day: number) => `день цикла ${day}.`,
      daysRange: (start: number, end: number) => `дни цикла ${start}–${end}.`,
      legendLabel: "Обозначения карты цикла",
      // The ribbon key's short names; "≈" marks them as estimates.
      legend: {
        ovulation: "Овуляция",
        fertile: "Фертильное окно",
        startWindow: "Начало цикла",
      },
      estimateMark: "≈",
      colon: ":",
      truncated: (days: number) =>
        `Лента показывает первые ${days} дней этого цикла; последующие дни не отображаются.`,
      today: "Сегодня",
      cycleDay: "День цикла",
      phases: {
        menstrual: "Менструальная",
        follicular: "Фолликулярная",
        ovulation: "Овуляция (оценка)",
        luteal: "Лютеиновая",
        withheld: "Фертильные детали удержаны",
        unknown: "Неизвестно",
      },
      fertile: "Фертильное окно (оценка)",
      predictedPeriod: "Прогноз: дни месячных",
      startWindow: "Прогноз: окно начала",
      logged: "Есть запись",
    },
    cycleHeroDayRange: (startDay: number, endDay: number) =>
      startDay === endDay ? `д. ${startDay}` : `д. ${startDay}-${endDay}`,
    todayEditor: "Дневник",
    entryDayYesterday: "Вчера",
    entryDayToday: "Сегодня",
    entryDaySwitchLabel: "Изменить дату записи",
    darkThemeToggle: "Тёмная тема",
    periodDay: "День месячных",
    symptoms: "Симптомы",
    mood: "Настроение",
    cycleFactors: "Факторы цикла",
    cycleFactorsHint:
      "Необязательные теги-контекст, которые могут влиять на сроки цикла.",
    intimacy: "Близость",
    cervicalMucus: "Цервикальная слизь",
    bbt: "БТТ",
    notes: "Заметки",
    manualCycleStart: "Отметить новое начало цикла",
    manualCycleStartYesterday: "Отметить вчера как начало нового цикла",
    cancelAction: "Отмена",
    manualCycleStartSaved: "Начало цикла обновлено локально.",
    saveMessageSelfCare: "Сохранено. Позаботьтесь о себе сегодня 🌸",
    saveMessageFertile:
      "Сохранено. Этот день, вероятно, попадает в Ваше ориентировочное фертильное окно.",
    saveMessageNeutral: "Сохранено.",
    saveMessagePregnancyPaused:
      "Сохранено. После положительного теста на беременность прогнозы цикла приостановлены. При кровотечении, боли или головокружении обратитесь к врачу без промедления.",
    saveMessagePregnancyConcluded:
      "Сохранено. Прогнозы цикла остаются на паузе до следующих месячных. При сильном кровотечении, сильной боли или головокружении срочно обратитесь за медицинской помощью.",
    saveMessagePregnancyActive:
      "Сохранено. Пока отслеживается беременность, прогнозы цикла приостановлены. При кровотечении, боли или головокружении обратитесь к врачу без промедления.",
    manualCycleStartFailed:
      "Не удалось отметить новое начало цикла. Попробуйте ещё раз.",
    invalidCycleStartDate:
      "Новое начало цикла можно отмечать только на сегодня или прошедшие дни.",
    cycleStartSuggestion:
      "Похоже, это первый день месячных. Если да, отметьте его как новое начало цикла.",
    cycleStartReplaceMessage:
      "Вы уже отметили начало цикла %s. Заменить его на %s?",
    cycleStartReplaceAllMessage:
      "Вы уже отметили несколько начал цикла: %s. Заменить их все на %s?",
    cycleStartUncertain: "под вопросом",
    cycleStartReplaceAccept: "Заменить",
    cycleStartReplaceRequired:
      "Подтвердите замену уже отмеченного начала цикла.",
    cycleStartShortGapMessage:
      "⚠️ С прошлого цикла прошло только %s дн. Возможно, это не новый цикл (предыдущая дата: %s).",
    cycleStartPregnancyEndGapMessage:
      "⚠️ Дней с окончания беременности: %s. Кровотечение так скоро обычно не означает новый цикл (дата окончания: %s).",
    cycleStartShortGapAccept: "Отметить всё равно",
    cycleStartConfirmationRequired:
      "Подтвердите отметку начала цикла при коротком интервале.",
    futureCycleStartNotice:
      "Прогнозы будут пересчитаны, когда наступит этот день.",
    cycleStartMarkOnTheDay:
      "Этот день сможет заменить сохранённое начало цикла, только когда наступит. Отметьте его в сам этот день.",
    spottingCycleStartNotice:
      "Этот день отмечен как мажущие выделения, поэтому не может начать месячные. Чтобы отметить начало цикла, выберите интенсивность «Слабая» или сильнее.",
    implantationWarning:
      "Это раннее кровотечение может не быть началом нового цикла — по одним срокам определить нельзя. Если Вы планируете беременность, рекомендуем сделать тест. При боли, головокружении или обильном кровотечении обратитесь к врачу без промедления.",
  },
  es: {
    cycleDay: "Día del ciclo",
    nextPeriod: "Próximo período",
    nextPeriodUnknown: "desconocido",
    nextPeriodPrompt: "Introduce la fecha de inicio de tu último ciclo",
    nextPeriodNeedsMoreCycles: "se necesitan 3 ciclos para un rango fiable",
    approximateDatePrefix: "aproximadamente",
    ovulation: "Ovulación",
    ovulationUnavailable: "No se puede calcular",
    ovulationRange: (startLabel: string, endLabel: string) =>
      `${startLabel} — ${endLabel}`,
    ovulationNeedsMoreCycles:
      "se necesitan 3 ciclos completos antes de mostrar un rango de ovulación",
    fertilityAwaitingFirstCycle:
      "Los detalles de fertilidad esperan a tu primer ciclo completado. Hasta entonces, lo único que hay detrás es la duración del ciclo de la configuración.",
    fertilityAwaitingMoreCycles: (count: number) =>
      `Los detalles de fertilidad esperan a ${count} ${count === 1 ? "ciclo completado" : "ciclos completados"}. Hasta entonces hay muy poco historial detrás para mostrarlos.`,
    ovulationApproximate: "(aproximada)",
    temperatureShiftConfirmed: (dateLabel: string) =>
      `Ascenso de temperatura confirmado: comenzó el ${dateLabel}.`,
    temperatureShiftReadingsAbove: (count: number) =>
      `Desde entonces, ${count} ${count === 1 ? "medición" : "mediciones"} por encima de la línea de cobertura.`,
    temperatureShiftQualifier:
      "Una estimación a posteriori a partir de tus temperaturas registradas, no un estado de fertilidad.",
    predictionsOff: "Predicciones desactivadas",
    predictionsApproximateHint:
      "El modo de ciclo irregular mantiene visibles las predicciones, pero deben leerse como una guía aproximada y no como fechas exactas.",
    predictionVariableRangesHint:
      "La duración de tu ciclo varía, así que tu próxima regla se muestra como un rango en lugar de un solo día.",
    factsOnlyHint:
      "En el modo de ciclo impredecible, las predicciones están desactivadas. Ovumcy muestra solo hechos registrados.",
    pregnancyPausedHint:
      "Las predicciones del ciclo están en pausa tras un test de embarazo positivo. Registra una nueva regla para reanudarlas.",
    pregnancyConcludedPausedHint:
      "Las predicciones del ciclo siguen en pausa hasta tu próxima regla. Regístrala cuando empiece para reanudarlas.",
    postpartumCycleHint:
      "La primera regla después del parto puede tardar semanas o meses, a menudo más durante la lactancia. Regístrala cuando empiece para reanudar las predicciones del ciclo.",
    predictionDisclaimer:
      "Son estimaciones, no consejo médico ni un método anticonceptivo.",
    cycleHeroDayLabel: "Día",
    cycleHeroDayCaption: "día del ciclo",
    forecastEyebrow: "Según la previsión",
    fertileWindow: "Ventana fértil",
    cycleMap: "Mapa del ciclo y previsión",
    cycleHeroRegular: (days: number) => `Ciclo de ${days} días`,
    cycleHeroApproximate: "Ciclo aproximado",
    cycleHeroFactsOnly: "Predicciones desactivadas",
    cycleHeroWaiting: "Añade un inicio de ciclo",
    cycleHeroPaused: "Predicciones en pausa",
    cycleHeroPostpartum: "Esperando tu primera regla después del parto",
    lateCycle: {
      beyondRange: (days: number) =>
          `Este ciclo es ${days} ${days === 1 ? "día" : "días"} más largo que tu rango habitual.`,
      predictionsPaused:
        "Este ciclo ya superó la duración en la que se basan tus predicciones. Las predicciones volverán cuando registres un nuevo ciclo.",
      fertilityPaused:
        "Este ciclo ya superó la duración en la que se basan tus predicciones. La ventana fértil y la estimación de la ovulación volverán cuando registres un nuevo ciclo.",
      noPersonalRange:
        "Por ahora solo el día del ciclo: un rango personal necesita más ciclos completados.",
    },
    cycleHeroPhaseCards: {
      period: "Período",
      follicular: "Folicular",
      ovulation: "Ovulación",
      luteal: "Lútea",
      unknown: "Desconocida",
    },
    cycleRibbon: {
      summary: (day: number, length: number, phase: string) =>
        `Mapa del ciclo: hoy es el día ${day} del ciclo, de unos ${length}. Fase: ${phase}.`,
      daySingle: (day: number) => `día del ciclo ${day}.`,
      daysRange: (start: number, end: number) => `días del ciclo ${start}–${end}.`,
      legendLabel: "Leyenda del mapa del ciclo",
      // The ribbon key's short names; "≈" marks them as estimates.
      legend: {
        ovulation: "Ovulación",
        fertile: "Ventana fértil",
        startWindow: "Inicio del ciclo",
      },
      estimateMark: "≈",
      colon: ":",
      truncated: (days: number) =>
        `La cinta muestra los primeros ${days} días de este ciclo; los días posteriores no se dibujan.`,
      today: "Hoy",
      cycleDay: "Día del ciclo",
      phases: {
        menstrual: "Menstrual",
        follicular: "Folicular",
        ovulation: "Ovulación (estimación)",
        luteal: "Lútea",
        withheld: "Detalles de fertilidad retenidos",
        unknown: "Desconocida",
      },
      fertile: "Ventana fértil (estimación)",
      predictedPeriod: "Días de periodo previstos",
      startWindow: "Ventana de inicio prevista",
      logged: "Registro guardado",
    },
    cycleHeroDayRange: (startDay: number, endDay: number) =>
      startDay === endDay ? `d. ${startDay}` : `d. ${startDay}-${endDay}`,
    todayEditor: "Diario",
    entryDayYesterday: "Ayer",
    entryDayToday: "Hoy",
    entryDaySwitchLabel: "Cambiar la fecha de la entrada",
    darkThemeToggle: "Tema oscuro",
    periodDay: "Día de período",
    symptoms: "Síntomas",
    mood: "Ánimo",
    cycleFactors: "Factores del ciclo",
    cycleFactorsHint:
      "Etiquetas opcionales para cosas que pueden afectar el momento del ciclo.",
    intimacy: "Intimidad",
    cervicalMucus: "Moco cervical",
    bbt: "TCB",
    notes: "Notas",
    manualCycleStart: "Marcar nuevo inicio de ciclo",
    manualCycleStartYesterday: "Marcar ayer como inicio de un nuevo ciclo",
    cancelAction: "Cancelar",
    manualCycleStartSaved: "Inicio de ciclo actualizado localmente.",
    saveMessageSelfCare: "Guardado. Cuídate hoy 🌸",
    saveMessageFertile: "Guardado. Este día probablemente esté dentro de tu ventana fértil estimada.",
    saveMessageNeutral: "Guardado.",
    saveMessagePregnancyPaused:
      "Guardado. Tras una prueba de embarazo positiva, las predicciones del ciclo quedan en pausa. Si tienes sangrado, dolor o mareo, busca atención médica cuanto antes.",
    saveMessagePregnancyConcluded:
      "Guardado. Las predicciones del ciclo siguen en pausa hasta tu próxima regla. Si tienes un sangrado abundante, dolor intenso o mareo, busca atención médica cuanto antes.",
    saveMessagePregnancyActive:
      "Guardado. Mientras se hace seguimiento de un embarazo, las predicciones del ciclo quedan en pausa. Si tienes sangrado, dolor o mareo, busca atención médica cuanto antes.",
    manualCycleStartFailed:
      "No se pudo marcar un nuevo inicio de ciclo. Inténtalo de nuevo.",
    invalidCycleStartDate:
      "Solo se puede marcar un nuevo inicio de ciclo para hoy o para días pasados.",
    cycleStartSuggestion:
      "Puede ser el primer día de tu período. Si es así, márcalo como un nuevo inicio de ciclo.",
    cycleStartReplaceMessage:
      "Ya marcaste un inicio de ciclo el %s. ¿Reemplazarlo por %s?",
    cycleStartReplaceAllMessage:
      "Ya marcaste varios inicios de ciclo: %s. ¿Reemplazarlos todos por %s?",
    cycleStartUncertain: "dudoso",
    cycleStartReplaceAccept: "Reemplazar",
    cycleStartReplaceRequired:
      "Confirma el reemplazo del inicio de ciclo ya marcado.",
    cycleStartShortGapMessage:
      "⚠️ Solo han pasado %s días desde el ciclo anterior. Puede que no sea un ciclo nuevo. Fecha anterior: %s.",
    cycleStartPregnancyEndGapMessage:
      "⚠️ Días desde el final del embarazo: %s. Un sangrado tan pronto no suele ser un ciclo nuevo. Fecha de finalización: %s.",
    cycleStartShortGapAccept: "Marcar de todos modos",
    cycleStartConfirmationRequired:
      "Confirma marcar un inicio de ciclo con un intervalo corto.",
    futureCycleStartNotice:
      "Las predicciones se recalcularán cuando llegue ese día.",
    cycleStartMarkOnTheDay:
      "Este día solo podrá reemplazar tu inicio de ciclo guardado cuando llegue. Márcalo ese mismo día.",
    spottingCycleStartNotice:
      "Este día está registrado como manchado, así que no puede iniciar un período. Para marcar un inicio de ciclo, elige un flujo «Ligero» o más abundante.",
    implantationWarning:
      "Este sangrado temprano puede no ser el inicio de un nuevo ciclo — solo por las fechas no se puede saber. Si buscas embarazo, considera hacerte una prueba. Si va acompañado de dolor, mareo o sangrado abundante, busca atención médica cuanto antes.",
  },
  it: {
    cycleDay: "Giorno del ciclo",
    nextPeriod: "Prossime mestruazioni",
    nextPeriodUnknown: "sconosciuto",
    nextPeriodPrompt: "Inserisci la data di inizio delle tue ultime mestruazioni",
    nextPeriodNeedsMoreCycles:
      "servono 3 cicli per un intervallo affidabile",
    approximateDatePrefix: "intorno al",
    ovulation: "Ovulazione",
    ovulationUnavailable: "Non può essere calcolata",
    ovulationRange: (startLabel: string, endLabel: string) =>
      `${startLabel} — ${endLabel}`,
    ovulationNeedsMoreCycles:
      "servono 3 cicli completati prima di mostrare un intervallo di ovulazione",
    fertilityAwaitingFirstCycle:
      "I dettagli sulla fertilità attendono il primo ciclo completato. Fino ad allora dietro di essi c'è solo la durata del ciclo impostata all'inizio.",
    fertilityAwaitingMoreCycles: (count: number) =>
      `I dettagli sulla fertilità attendono ${count} ${count === 1 ? "ciclo completato" : "cicli completati"}. Fino ad allora dietro di essi c'è troppo poco storico per mostrarli.`,
    ovulationApproximate: "(approssimativo)",
    temperatureShiftConfirmed: (dateLabel: string) =>
      `Rialzo della temperatura confermato: è iniziato il ${dateLabel}.`,
    temperatureShiftReadingsAbove: (count: number) =>
      `Da allora, ${count} ${count === 1 ? "misurazione" : "misurazioni"} sopra la linea di copertura.`,
    temperatureShiftQualifier:
      "Una stima a posteriori dalle temperature registrate, non uno stato di fertilità.",
    predictionsOff: "Previsioni disattivate",
    predictionsApproximateHint:
      "La modalità ciclo irregolare mantiene visibili le previsioni, ma vanno lette come un'indicazione approssimativa e non come date esatte.",
    predictionVariableRangesHint:
      "La lunghezza del tuo ciclo varia, quindi il prossimo ciclo è mostrato come intervallo anziché come un singolo giorno.",
    factsOnlyHint:
      "In modalità ciclo imprevedibile le previsioni sono disattivate. Ovumcy mostra solo i fatti registrati.",
    pregnancyPausedHint:
      "Le previsioni del ciclo sono sospese dopo un test di gravidanza positivo. Registra nuove mestruazioni per riattivarle.",
    pregnancyConcludedPausedHint:
      "Le previsioni del ciclo restano in pausa fino alle prossime mestruazioni. Registrale quando iniziano per riattivarle.",
    postpartumCycleHint:
      "Le prime mestruazioni dopo il parto possono arrivare dopo settimane o mesi, spesso più tardi durante l'allattamento. Registrale quando iniziano per riattivare le previsioni del ciclo.",
    predictionDisclaimer:
      "Queste sono stime, non consigli medici né un metodo contraccettivo.",
    cycleHeroDayLabel: "Giorno",
    cycleHeroDayCaption: "giorno del ciclo",
    forecastEyebrow: "Secondo la previsione",
    fertileWindow: "Finestra fertile",
    cycleMap: "Mappa del ciclo e previsione",
    cycleHeroRegular: (days: number) => `Ciclo di ${days} giorni`,
    cycleHeroApproximate: "Ciclo approssimativo",
    cycleHeroFactsOnly: "Previsioni disattivate",
    cycleHeroWaiting: "Aggiungi un inizio del ciclo",
    cycleHeroPaused: "Previsioni in pausa",
    cycleHeroPostpartum: "In attesa delle prime mestruazioni dopo il parto",
    lateCycle: {
      beyondRange: (days: number) =>
          `Questo ciclo è ${days} ${days === 1 ? "giorno" : "giorni"} più lungo del tuo intervallo abituale.`,
      predictionsPaused:
        "Questo ciclo ha già superato la durata su cui si basano le tue previsioni. Le previsioni torneranno quando registrerai un nuovo ciclo.",
      fertilityPaused:
        "Questo ciclo ha già superato la durata su cui si basano le tue previsioni. La finestra fertile e la stima dell'ovulazione torneranno quando registrerai un nuovo ciclo.",
      noPersonalRange:
        "Per ora solo il giorno del ciclo: un intervallo personale richiede più cicli completati.",
    },
    cycleHeroPhaseCards: {
      period: "Mestruazioni",
      follicular: "Follicolare",
      ovulation: "Ovulazione",
      luteal: "Luteale",
      unknown: "Sconosciuto",
    },
    cycleRibbon: {
      summary: (day: number, length: number, phase: string) =>
        `Mappa del ciclo: oggi è il giorno ${day} del ciclo, su circa ${length}. Fase: ${phase}.`,
      daySingle: (day: number) => `giorno del ciclo ${day}.`,
      daysRange: (start: number, end: number) => `giorni del ciclo ${start}–${end}.`,
      legendLabel: "Legenda della mappa del ciclo",
      // The ribbon key's short names; "≈" marks them as estimates.
      legend: {
        ovulation: "Ovulazione",
        fertile: "Finestra fertile",
        startWindow: "Inizio del ciclo",
      },
      estimateMark: "≈",
      colon: ":",
      truncated: (days: number) =>
        `Il nastro mostra i primi ${days} giorni di questo ciclo; i giorni successivi non sono disegnati.`,
      today: "Oggi",
      cycleDay: "Giorno del ciclo",
      phases: {
        menstrual: "Mestruale",
        follicular: "Follicolare",
        ovulation: "Ovulazione (stima)",
        luteal: "Luteale",
        withheld: "Dettagli sulla fertilità non mostrati",
        unknown: "Sconosciuto",
      },
      fertile: "Finestra fertile (stima)",
      predictedPeriod: "Giorni di periodo previsti",
      startWindow: "Finestra di inizio prevista",
      logged: "Voce registrata",
    },
    cycleHeroDayRange: (startDay: number, endDay: number) =>
      startDay === endDay ? `g. ${startDay}` : `g. ${startDay}-${endDay}`,
    todayEditor: "Diario",
    entryDayYesterday: "Ieri",
    entryDayToday: "Oggi",
    entryDaySwitchLabel: "Cambia la data della voce",
    darkThemeToggle: "Tema scuro",
    periodDay: "Giorno di mestruazioni",
    symptoms: "Sintomi",
    mood: "Umore",
    cycleFactors: "Fattori del ciclo",
    cycleFactorsHint:
      "Tag di contesto facoltativi per elementi che possono influenzare il timing del ciclo.",
    intimacy: "Intimità",
    cervicalMucus: "Muco cervicale",
    bbt: "BBT",
    notes: "Note",
    manualCycleStart: "Segna inizio nuovo ciclo",
    manualCycleStartYesterday: "Segna ieri come inizio di un nuovo ciclo",
    cancelAction: "Annulla",
    manualCycleStartSaved: "Inizio ciclo aggiornato localmente.",
    saveMessageSelfCare: "Salvato. Prenditi cura di te oggi 🌸",
    saveMessageFertile: "Salvato. Questo giorno rientra probabilmente nella tua finestra fertile stimata.",
    saveMessageNeutral: "Salvato.",
    saveMessagePregnancyPaused:
      "Salvato. Dopo un test di gravidanza positivo, le previsioni del ciclo sono in pausa. In caso di sanguinamento, dolore o vertigini, rivolgiti subito a un medico.",
    saveMessagePregnancyConcluded:
      "Salvato. Le previsioni del ciclo restano in pausa fino alle prossime mestruazioni. In caso di sanguinamento abbondante, dolore forte o vertigini, rivolgiti subito a un medico.",
    saveMessagePregnancyActive:
      "Salvato. Mentre è in corso il monitoraggio di una gravidanza, le previsioni del ciclo sono in pausa. In caso di sanguinamento, dolore o vertigini, rivolgiti subito a un medico.",
    manualCycleStartFailed:
      "Impossibile segnare un nuovo inizio ciclo. Riprova.",
    invalidCycleStartDate:
      "Un nuovo inizio ciclo può essere segnato solo per oggi o per giorni passati.",
    cycleStartSuggestion:
      "Questo potrebbe essere il primo giorno delle tue mestruazioni. Se lo è, segnalo come nuovo inizio ciclo.",
    cycleStartReplaceMessage:
      "Hai già segnato un inizio ciclo il %s. Sostituirlo con %s?",
    cycleStartReplaceAllMessage:
      "Hai già segnato più inizi ciclo: %s. Sostituirli tutti con %s?",
    cycleStartUncertain: "incerto",
    cycleStartReplaceAccept: "Sostituisci",
    cycleStartReplaceRequired:
      "Conferma la sostituzione dell'inizio ciclo già segnato.",
    cycleStartShortGapMessage:
      "⚠️ Sono passati solo %s giorni dal ciclo precedente. Potrebbe non trattarsi di un nuovo ciclo. Data precedente: %s.",
    cycleStartPregnancyEndGapMessage:
      "⚠️ Giorni dalla fine della gravidanza: %s. Un sanguinamento così presto di solito non è un nuovo ciclo. Data di fine: %s.",
    cycleStartShortGapAccept: "Segna comunque",
    cycleStartConfirmationRequired:
      "Conferma la marcatura di un inizio ciclo con un intervallo breve.",
    futureCycleStartNotice:
      "Le previsioni saranno ricalcolate quando quel giorno arriverà.",
    cycleStartMarkOnTheDay:
      "Questo giorno potrà sostituire l'inizio ciclo salvato solo quando arriverà. Segnalo quel giorno stesso.",
    spottingCycleStartNotice:
      "Questo giorno è registrato come spotting, quindi non può iniziare un ciclo. Per segnare l'inizio di un ciclo, scegli un flusso «Leggero» o più abbondante.",
    implantationWarning:
      "Questo sanguinamento precoce potrebbe non essere l'inizio di un nuovo ciclo — dai soli tempi non si può stabilire. Se stai cercando una gravidanza, considera di fare un test. Se è accompagnato da dolore, vertigini o flusso abbondante, rivolgiti subito a un medico.",
  },
  da: {
    cycleDay: "Cyklusdag",
    nextPeriod: "Næste menstruation",
    nextPeriodUnknown: "ukendt",
    nextPeriodPrompt: "Indtast startdatoen for din seneste cyklus",
    nextPeriodNeedsMoreCycles: "Der skal 3 cyklusser til for et pålideligt tidsrum",
    approximateDatePrefix: "omkring",
    ovulation: "Ægløsning",
    ovulationUnavailable: "Kan ikke beregnes",
    ovulationRange: (startLabel: string, endLabel: string) =>
      `${startLabel} — ${endLabel}`,
    ovulationNeedsMoreCycles:
      "Der skal 3 afsluttede cyklusser til, før et tidsrum for ægløsning kan vises",
    fertilityAwaitingFirstCycle:
      "De frugtbare detaljer venter på din første afsluttede cyklus. Indtil da bygger de kun på cykluslængden fra opsætningen.",
    fertilityAwaitingMoreCycles: (count: number) =>
      `De frugtbare detaljer venter på ${count} afsluttet${count === 1 ? " cyklus" : "e cyklusser"}. Indtil da er der for lidt historik at bygge på.`,
    ovulationApproximate: "(omtrentlig)",
    temperatureShiftConfirmed: (dateLabel: string) =>
      `Temperaturstigning bekræftet: dine målinger begyndte at stige ${dateLabel}.`,
    temperatureShiftReadingsAbove: (count: number) =>
      `${count} ${count === 1 ? "måling" : "målinger"} over dækningslinjen siden da.`,
    temperatureShiftQualifier:
      "Et estimat bagud i tiden ud fra dine målte temperaturer – det siger ikke, om du er frugtbar.",
    predictionsOff: "Forudsigelser slået fra",
    predictionsApproximateHint:
      "Med uregelmæssig cyklus er forudsigelserne stadig synlige, men de skal læses som omtrentlig vejledning og ikke som præcise datoer.",
    predictionVariableRangesHint:
      "Din cykluslængde varierer, så den næste menstruation vises som et tidsrum og ikke som en enkelt dag.",
    factsOnlyHint:
      "Forudsigelserne er slået fra, fordi din cyklus er uforudsigelig. Ovumcy viser kun det, du selv har registreret.",
    pregnancyPausedHint:
      "Cyklusforudsigelserne er sat på pause efter en positiv graviditetstest. Registrér en ny menstruation for at genoptage dem.",
    pregnancyConcludedPausedHint:
      "Cyklusforudsigelserne er sat på pause, indtil din næste menstruation. Registrér den, når den starter, for at genoptage dem.",
    postpartumCycleHint:
      "Din første menstruation efter fødslen kan lade vente på sig i uger eller måneder, ofte længere, mens du ammer. Registrér den, når den starter, for at genoptage cyklusforudsigelserne.",
    predictionDisclaimer:
      "Det er estimater, ikke lægefaglig rådgivning og ikke en præventionsmetode.",
    cycleHeroDayLabel: "Dag",
    cycleHeroDayCaption: "cyklusdag",
    forecastEyebrow: "Ifølge prognosen",
    fertileWindow: "Frugtbart vindue",
    cycleMap: "Cykluskort og prognose",
    cycleHeroRegular: (days: number) => `Cyklus på ${days} dage`,
    cycleHeroApproximate: "Omtrentlig cyklus",
    cycleHeroFactsOnly: "Forudsigelser slået fra",
    cycleHeroWaiting: "Tilføj en cyklusstart",
    cycleHeroPaused: "Forudsigelser sat på pause",
    cycleHeroPostpartum: "Venter på din første menstruation efter fødslen",
    lateCycle: {
      beyondRange: (days: number) =>
          `Denne cyklus er ${days} ${days === 1 ? "dag" : "dage"} længere end dit sædvanlige interval.`,
      predictionsPaused:
        "Denne cyklus har allerede overskredet den længde, dine forudsigelser bygger på. Forudsigelserne vender tilbage, når du registrerer en ny menstruation.",
      fertilityPaused:
        "Denne cyklus har allerede overskredet den længde, dine forudsigelser bygger på. Det frugtbare vindue og ægløsningsestimatet vender tilbage, når du registrerer en ny menstruation.",
      noPersonalRange:
        "Indtil videre kun cyklusdagen – et personligt interval kræver flere afsluttede cyklusser.",
    },
    cycleHeroPhaseCards: {
      period: "Menstruation",
      follicular: "Follikelfase",
      ovulation: "Ægløsning",
      luteal: "Lutealfase",
      unknown: "Ukendt",
    },
    cycleRibbon: {
      summary: (day: number, length: number, phase: string) =>
        `Cyklusoversigt: i dag er cyklusdag ${day} af ca. ${length}. Fase: ${phase}.`,
      daySingle: (day: number) => `cyklusdag ${day}.`,
      daysRange: (start: number, end: number) => `cyklusdag ${start}–${end}.`,
      legendLabel: "Forklaring til cyklusoversigten",
      // The ribbon key's short names; "≈" marks them as estimates.
      legend: {
        ovulation: "Ægløsning",
        fertile: "Frugtbart vindue",
        startWindow: "Cyklusstart",
      },
      estimateMark: "≈",
      colon: ":",
      truncated: (days: number) =>
        `Båndet viser de første ${days} dage af denne cyklus. Dage ud over dem er ikke tegnet.`,
      today: "I dag",
      cycleDay: "Cyklusdag",
      phases: {
        menstrual: "Menstruation",
        follicular: "Follikelfase",
        ovulation: "Ægløsning (estimat)",
        luteal: "Lutealfase",
        withheld: "Frugtbare detaljer skjules",
        unknown: "Ukendt",
      },
      fertile: "Frugtbart vindue (estimat)",
      predictedPeriod: "Forventede menstruationsdage",
      startWindow: "Forventet startvindue",
      logged: "Registreret indlæg",
    },
    cycleHeroDayRange: (startDay: number, endDay: number) =>
      startDay === endDay ? `Dag ${startDay}` : `Dag ${startDay}-${endDay}`,
    todayEditor: "Dagbog",
    entryDayYesterday: "I går",
    entryDayToday: "I dag",
    entryDaySwitchLabel: "Skift dato for registrering",
    darkThemeToggle: "Mørkt tema",
    periodDay: "Menstruationsdag",
    symptoms: "Symptomer",
    mood: "Humør",
    cycleFactors: "Faktorer i cyklussen",
    cycleFactorsHint:
      "Valgfrie mærkater for ting, der kan påvirke cyklussens timing.",
    intimacy: "Intimitet",
    cervicalMucus: "Livmoderhalsslim",
    bbt: "BBT",
    notes: "Noter",
    manualCycleStart: "Markér ny cyklusstart",
    manualCycleStartYesterday: "Markér i går som ny cyklusstart",
    cancelAction: "Annuller",
    manualCycleStartSaved: "Cyklusstarten er opdateret lokalt.",
    saveMessageSelfCare: "Gemt. Pas på dig selv i dag 🌸",
    saveMessageFertile: "Gemt. Denne dag ligger sandsynligvis i dit estimerede frugtbare vindue.",
    saveMessageNeutral: "Gemt.",
    saveMessagePregnancyPaused:
      "Gemt. Cyklusforudsigelserne er sat på pause efter en positiv graviditetstest. Hvis du får blødning, smerter eller svimmelhed, så søg straks læge.",
    saveMessagePregnancyConcluded:
      "Gemt. Cyklusforudsigelserne er sat på pause, indtil din næste menstruation. Hvis du har kraftig blødning, stærke smerter eller svimmelhed, så søg straks læge.",
    saveMessagePregnancyActive:
      "Gemt. Cyklusforudsigelserne er sat på pause, mens en graviditet følges. Hvis du får blødning, smerter eller svimmelhed, så søg straks læge.",
    manualCycleStartFailed:
      "Kunne ikke markere en ny cyklusstart. Prøv igen.",
    invalidCycleStartDate:
      "En ny cyklusstart kan kun markeres for i dag eller for tidligere dage.",
    cycleStartSuggestion:
      "Det kan være første dag i din menstruation. Hvis det er, så markér dagen som start på en ny cyklus.",
    cycleStartReplaceMessage:
      "Du har allerede markeret en cyklusstart den %s. Vil du erstatte den med %s?",
    cycleStartReplaceAllMessage:
      "Du har allerede markeret flere cyklusstarter: %s. Vil du erstatte dem alle med %s?",
    cycleStartUncertain: "usikker",
    cycleStartReplaceAccept: "Erstat",
    cycleStartReplaceRequired:
      "Bekræft, at du vil erstatte den allerede markerede cyklusstart.",
    cycleStartShortGapMessage:
      "⚠️ Der er kun gået %s dage siden den forrige cyklus. Det er måske ikke en ny cyklus. Forrige dato: %s.",
    cycleStartPregnancyEndGapMessage:
      "⚠️ Dage siden graviditetens afslutning: %s. Blødning så kort tid efter er som regel ikke en ny cyklus. Slutdato: %s.",
    cycleStartShortGapAccept: "Markér alligevel",
    cycleStartConfirmationRequired:
      "Bekræft, at du vil markere en cyklusstart med kort afstand til den forrige.",
    futureCycleStartNotice:
      "Forudsigelserne beregnes igen, når den dag kommer.",
    cycleStartMarkOnTheDay:
      "Du kan først flytte din cyklusstart til denne dag, når dagen er kommet. Markér den på selve dagen.",
    spottingCycleStartNotice:
      "Denne dag er registreret som pletblødning og kan derfor ikke starte en menstruation. For at markere en cyklusstart skal du sætte blødningen til Let eller kraftigere.",
    implantationWarning:
      "Denne tidlige blødning er måske ikke starten på en ny cyklus – timingen alene kan ikke afgøre det. Hvis du forsøger at blive gravid, kan du overveje at tage en test. Hvis den kommer med smerter, svimmelhed eller kraftig blødning, så søg straks læge.",
  },
  ms: {
    cycleDay: "Hari kitaran",
    nextPeriod: "Haid seterusnya",
    nextPeriodUnknown: "tidak diketahui",
    nextPeriodPrompt: "Masukkan tarikh mula kitaran terakhir anda",
    nextPeriodNeedsMoreCycles: "3 kitaran diperlukan untuk julat yang boleh dipercayai",
    approximateDatePrefix: "sekitar",
    ovulation: "Ovulasi",
    ovulationUnavailable: "Tidak dapat dikira",
    ovulationRange: (startLabel: string, endLabel: string) =>
      `${startLabel} — ${endLabel}`,
    ovulationNeedsMoreCycles:
      "3 kitaran selesai diperlukan sebelum julat ovulasi boleh dipaparkan",
    fertilityAwaitingFirstCycle:
      "Butiran kesuburan menunggu kitaran pertama anda selesai. Sehingga itu, ia hanya berasaskan panjang kitaran daripada persediaan.",
    fertilityAwaitingMoreCycles: (count: number) =>
      `Butiran kesuburan menunggu ${count} kitaran selesai. Sehingga itu, sejarah yang ada terlalu sedikit untuk memaparkannya.`,
    ovulationApproximate: "(anggaran)",
    temperatureShiftConfirmed: (dateLabel: string) =>
      `Peralihan suhu disahkan: kenaikan bacaan anda bermula pada ${dateLabel}.`,
    temperatureShiftReadingsAbove: (count: number) =>
      `${count} bacaan di atas garis rujukan sejak itu.`,
    temperatureShiftQualifier:
      "Anggaran selepas kejadian, berdasarkan suhu yang anda rekodkan, bukan status kesuburan.",
    predictionsOff: "Ramalan dimatikan",
    predictionsApproximateHint:
      "Mod kitaran tidak teratur mengekalkan ramalan kelihatan, tetapi ramalan itu perlu dibaca sebagai panduan anggaran, bukan tarikh yang tepat.",
    predictionVariableRangesHint:
      "Panjang kitaran anda berubah-ubah, jadi haid seterusnya dipaparkan sebagai julat, bukan satu hari.",
    factsOnlyHint:
      "Ramalan dimatikan dalam mod kitaran tidak dapat diramal. Ovumcy hanya memaparkan fakta yang direkodkan.",
    pregnancyPausedHint:
      "Ramalan kitaran dijeda selepas ujian kehamilan positif. Rekodkan haid baharu untuk menyambungkannya semula.",
    pregnancyConcludedPausedHint:
      "Ramalan kitaran kekal dijeda sehingga haid anda yang seterusnya. Rekodkannya apabila bermula untuk menyambungkannya semula.",
    postpartumCycleHint:
      "Haid pertama anda selepas bersalin mungkin mengambil masa beberapa minggu atau bulan untuk kembali, selalunya lebih lama semasa menyusu. Rekodkannya apabila bermula untuk menyambung semula ramalan kitaran.",
    predictionDisclaimer:
      "Ini ialah anggaran, bukan nasihat perubatan dan bukan kaedah pencegahan kehamilan.",
    cycleHeroDayLabel: "Hari",
    cycleHeroDayCaption: "hari kitaran",
    forecastEyebrow: "Menurut ramalan",
    fertileWindow: "Tetingkap subur",
    cycleMap: "Peta kitaran dan ramalan",
    cycleHeroRegular: (days: number) => `Kitaran ${days} hari`,
    cycleHeroApproximate: "Kitaran anggaran",
    cycleHeroFactsOnly: "Ramalan dimatikan",
    cycleHeroWaiting: "Tambah permulaan kitaran",
    cycleHeroPaused: "Ramalan dijeda",
    cycleHeroPostpartum: "Menunggu haid pertama anda selepas bersalin",
    lateCycle: {
      beyondRange: (days: number) =>
          `Kitaran ini ${days} hari lebih panjang daripada julat biasa anda.`,
      predictionsPaused:
        "Kitaran ini sudah melebihi tempoh yang menjadi asas ramalan anda. Ramalan akan kembali sebaik sahaja anda merekod haid baharu.",
      fertilityPaused:
        "Kitaran ini sudah melebihi tempoh yang menjadi asas ramalan anda. Tempoh subur dan anggaran ovulasi akan kembali sebaik sahaja anda merekod haid baharu.",
      noPersonalRange:
        "Buat masa ini hanya hari kitaran — julat peribadi memerlukan lebih banyak kitaran lengkap.",
    },
    cycleHeroPhaseCards: {
      period: "Haid",
      follicular: "Folikular",
      ovulation: "Ovulasi",
      luteal: "Luteal",
      unknown: "Tidak diketahui",
    },
    cycleRibbon: {
      summary: (day: number, length: number, phase: string) =>
        `Peta kitaran: hari ini hari kitaran ${day} daripada kira-kira ${length}. Fasa: ${phase}.`,
      daySingle: (day: number) => `hari kitaran ${day}.`,
      daysRange: (start: number, end: number) => `hari kitaran ${start}–${end}.`,
      legendLabel: "Legenda peta kitaran",
      // The ribbon key's short names; "≈" marks them as estimates.
      legend: {
        ovulation: "Ovulasi",
        fertile: "Tempoh subur",
        startWindow: "Permulaan kitaran",
      },
      estimateMark: "≈",
      colon: ":",
      truncated: (days: number) =>
        `Reben memaparkan ${days} hari pertama kitaran ini; hari selepas itu tidak dilukis.`,
      today: "Hari ini",
      cycleDay: "Hari kitaran",
      phases: {
        menstrual: "Haid",
        follicular: "Folikular",
        ovulation: "Ovulasi (anggaran)",
        luteal: "Luteal",
        withheld: "Butiran kesuburan disembunyikan",
        unknown: "Tidak diketahui",
      },
      fertile: "Tempoh subur (anggaran)",
      predictedPeriod: "Hari haid dijangka",
      startWindow: "Julat permulaan dijangka",
      logged: "Entri direkodkan",
    },
    cycleHeroDayRange: (startDay: number, endDay: number) =>
      startDay === endDay ? `Hari ${startDay}` : `Hari ${startDay}-${endDay}`,
    todayEditor: "Jurnal",
    entryDayYesterday: "Semalam",
    entryDayToday: "Hari ini",
    entryDaySwitchLabel: "Tukar tarikh entri",
    darkThemeToggle: "Tema gelap",
    periodDay: "Hari haid",
    symptoms: "Simptom",
    mood: "Mood",
    cycleFactors: "Faktor kitaran",
    cycleFactorsHint:
      "Teg konteks pilihan untuk perkara yang mungkin menjejaskan masa kitaran.",
    intimacy: "Keintiman",
    cervicalMucus: "Lendir serviks",
    bbt: "BBT",
    notes: "Nota",
    manualCycleStart: "Tanda permulaan kitaran baharu",
    manualCycleStartYesterday: "Tanda semalam sebagai permulaan kitaran baharu",
    cancelAction: "Batal",
    manualCycleStartSaved: "Permulaan kitaran dikemas kini secara setempat.",
    saveMessageSelfCare: "Disimpan. Jaga diri anda hari ini 🌸",
    saveMessageFertile: "Disimpan. Hari ini berkemungkinan berada dalam anggaran tempoh subur anda.",
    saveMessageNeutral: "Disimpan.",
    saveMessagePregnancyPaused:
      "Disimpan. Ramalan kitaran dijeda selepas ujian kehamilan positif. Jika anda mengalami pendarahan, sakit atau pening, dapatkan rawatan perubatan dengan segera.",
    saveMessagePregnancyConcluded:
      "Disimpan. Ramalan kitaran kekal dijeda sehingga haid anda yang seterusnya. Jika anda mengalami pendarahan yang banyak, sakit yang teruk atau pening, dapatkan rawatan perubatan dengan segera.",
    saveMessagePregnancyActive:
      "Disimpan. Ramalan kitaran dijeda semasa kehamilan dijejaki. Jika anda mengalami pendarahan, sakit atau pening, dapatkan rawatan perubatan dengan segera.",
    manualCycleStartFailed: "Tidak dapat menanda permulaan kitaran baharu. Cuba lagi.",
    invalidCycleStartDate:
      "Permulaan kitaran baharu hanya boleh ditanda untuk hari ini atau hari lalu.",
    cycleStartSuggestion:
      "Ini mungkin hari pertama haid anda. Jika ya, tandakannya sebagai permulaan kitaran baharu.",
    cycleStartReplaceMessage:
      "Anda sudah menanda permulaan kitaran pada %s. Ganti dengan %s?",
    cycleStartReplaceAllMessage:
      "Anda sudah menanda beberapa permulaan kitaran: %s. Ganti semuanya dengan %s?",
    cycleStartUncertain: "tidak pasti",
    cycleStartReplaceAccept: "Ganti",
    cycleStartReplaceRequired:
      "Sahkan penggantian permulaan kitaran yang sudah ditanda.",
    cycleStartShortGapMessage:
      "⚠️ Hanya %s hari berlalu sejak kitaran sebelumnya. Ini mungkin bukan kitaran baharu. Tarikh sebelumnya: %s.",
    cycleStartPregnancyEndGapMessage:
      "⚠️ Hari sejak kehamilan berakhir: %s. Pendarahan sesingkat ini selepas itu biasanya bukan kitaran baharu. Tarikh tamat: %s.",
    cycleStartShortGapAccept: "Tanda juga",
    cycleStartConfirmationRequired:
      "Sahkan penandaan permulaan kitaran dengan sela yang pendek.",
    futureCycleStartNotice: "Ramalan akan dikira semula apabila hari itu tiba.",
    cycleStartMarkOnTheDay:
      "Hari ini hanya boleh menggantikan permulaan kitaran tersimpan anda apabila ia tiba. Tandakannya pada hari itu.",
    spottingCycleStartNotice:
      "Hari ini direkodkan sebagai bintik darah, jadi ia tidak boleh memulakan haid. Untuk menanda permulaan kitaran, tetapkan aliran kepada Ringan atau lebih banyak.",
    implantationWarning:
      "Pendarahan awal ini mungkin bukan permulaan kitaran baharu — masa sahaja tidak dapat menentukannya. Jika anda sedang cuba hamil, pertimbangkan untuk membuat ujian. Jika disertai sakit, pening atau aliran yang banyak, dapatkan nasihat perubatan dengan segera.",
  },
  de: dashboardCopyDe,
  fr: dashboardCopyFr,
};

export function getDashboardCopy(language: string | null | undefined) {
  return dashboardCopyCatalog[resolveCopyLanguage(language)];
}
