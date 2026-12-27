import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { ruPlural } from "./ru-plural";
import { resolveCopyLanguage } from "./runtime";

const dayLogCopyEn = {
  title: "Today journal",
  subtitle:
    "Track what happened today without leaving your local-first cycle context.",
  periodDay: "Period day",
  symptoms: "Symptoms",
  mood: "Mood",
  cycleFactors: "Cycle factors",
  cycleFactorsHint:
    "Optional context tags for things that may affect timing this cycle.",
  flow: "Flow",
  intimacy: "Intimacy",
  cervicalMucus: "Cervical mucus",
  cervicalMucusExplainer:
    "Cervical mucus means vaginal discharge. Note what you feel and what you see. A wet, slippery feeling or clear, stretchy mucus usually appears near peak fertility.",
  mucusSensation: "Sensation",
  mucusAppearance: "Appearance",
  lhTest: "LH test",
  lhTestHint: "Optional ovulation strip result for today.",
  pregnancyTest: "Pregnancy test",
  pregnancyTestHint:
    "Optional home pregnancy test result. A positive result pauses cycle predictions.",
  bbt: "BBT",
  bbtHint: "Enter a basal body temperature reading for today.",
  bbtRangeError:
    "Enter a temperature between {min} and {max} {unit}. The saved reading is kept.",
  weightRangeError: "Enter a weight between {min} and {max} kg. The saved weight is kept.",
  bloodPressureRangeError:
    "Systolic must be {sysMin}-{sysMax} and diastolic {diaMin}-{diaMax} mmHg. The saved reading is kept.",
  bbtExcluded: "Leave this reading out of the temperature-shift check",
  bbtTime: "Measured at",
  bbtTimeHint: "Enter the measurement time as HH:MM.",
  bbtDetailsHidden:
    "This reading also has measurement details that are hidden in Settings. Clearing the temperature deletes them too.",
  bbtSite: "Measured where",
  newThermometer: "First reading on a new thermometer",
  weight: "Weight",
  weightUnit: "kg",
  weightHint: "Optional weight reading for today, while pregnancy tracking is active.",
  bloodPressure: "Blood pressure",
  bloodPressureUnit: "mmHg",
  bloodPressureHint:
    "Optional blood pressure reading for today, while pregnancy tracking is active.",
  bloodPressureSystolicPlaceholder: "Systolic",
  bloodPressureDiastolicPlaceholder: "Diastolic",
  notes: "Notes",
  showMoreSymptoms: "More symptoms",
  showFewerSymptoms: "Fewer symptoms",
  notesLimitReached:
    "The note is at its limit of 2000 characters. Anything beyond it is not kept.",
  notesPlaceholder: "Anything you want to remember about today.",
  saveToday: "Save today",
  updateEntry: "Update entry",
  saveDay: "Save entry",
  saving: "Saving locally...",
  saved: "Entry saved locally.",
  saveFailed: "Unable to save this entry. Please try again.",
  deleteEntry: "Clear entry",
  deleted: "Entry removed locally.",
  deleteFailed: "Unable to clear this entry. Please try again.",
  deletePrompt:
    "Clear this entry for this day? Period, symptoms, mood, flow, and notes will be removed from the local record.",
  deletePromptHidden: "Also removed, though hidden on this screen: {kinds}.",
  deleteHint: "This removes the local record for this day.",
  periodOffMovesStart:
    "Un-marking this day moves the start of your cycle. Your statistics will be recalculated.",
  periodOffClears: (days: number) =>
    days === 1
      ? "Un-marking this day also clears the period from 1 other day filled in with it. Your statistics will be recalculated."
      : `Un-marking this day also clears the period from ${days} other days filled in with it. Your statistics will be recalculated.`,
  periodOffMovesStartAndClears: (days: number) =>
    days === 1
      ? "Un-marking this day moves the start of your cycle and clears the period from 1 other day filled in with it. Your statistics will be recalculated."
      : `Un-marking this day moves the start of your cycle and clears the period from ${days} other days filled in with it. Your statistics will be recalculated.`,
  periodOffAccept: "Yes, un-mark",
  periodOffHint: "Flow is available when this day is marked as a period day.",
  bleedingSafetyHint:
    "Guidance, not a diagnosis: bleeding that lasts longer than about 7 days, or very heavy flow over several days, is worth discussing with a clinician.",
    options: {
      mood: [
      { value: 1, label: "😞", secondaryLabel: "Terrible" },
      { value: 2, label: "🙁", secondaryLabel: "Bad" },
      { value: 3, label: "😌", secondaryLabel: "Okay" },
      { value: 4, label: "🙂", secondaryLabel: "Good" },
      { value: 5, label: "🤩", secondaryLabel: "Great" },
    ],
    flow: [
      { value: "none", label: "None" },
      { value: "spotting", label: "Spotting" },
      { value: "light", label: "Light" },
      { value: "medium", label: "Medium" },
      { value: "heavy", label: "Heavy" },
    ],
    sexActivity: [
      { value: "none", label: "None" },
      { value: "protected", label: "Protected" },
      { value: "unprotected", label: "Unprotected" },
    ],
    mucusSensation: [
      { value: "none", label: "Nothing felt" },
      { value: "dry", label: "Dry" },
      { value: "moist", label: "Moist" },
      { value: "wet", label: "Wet / slippery" },
    ],
    mucusAppearance: [
      { value: "none", label: "Nothing seen" },
      { value: "creamy", label: "Thick / creamy / sticky" },
      { value: "stretchy", label: "Clear / stretchy" },
    ],
    cervicalMucus: [
      { value: "none", label: "None" },
      { value: "dry", label: "Dry" },
      { value: "moist", label: "Moist" },
      { value: "creamy", label: "Creamy" },
      { value: "eggwhite", label: "Peak-type" },
    ],
    lhTest: [
      { value: "none", label: "None" },
      { value: "negative", label: "Negative" },
      { value: "high", label: "High" },
      { value: "peak", label: "Peak" },
    ],
    bbtSite: [
      { value: "none", label: "Not recorded" },
      { value: "oral", label: "Oral" },
      { value: "vaginal", label: "Vaginal" },
      { value: "rectal", label: "Rectal" },
      { value: "axillary", label: "Armpit" },
    ],
    pregnancyTest: [
      { value: "none", label: "None" },
      { value: "negative", label: "Negative" },
      { value: "positive", label: "Positive" },
    ],
    cycleFactors: {
      stress: { label: "Stress", icon: "⚡" },
      illness: { label: "Illness", icon: "🤒" },
      travel: { label: "Travel", icon: "✈️" },
      sleep_disruption: { label: "Sleep disruption", icon: "🌙" },
      medication_change: { label: "Medication change", icon: "💊" },
      alcohol: { label: "Alcohol", icon: "🍷" },
    },
  },
} as const;

type DayLogCopy = WidenLiteral<typeof dayLogCopyEn>;

const dayLogCopyDe: DayLogCopy = {
  title: "Heutiges Journal",
  subtitle:
    "Halten Sie fest, was heute passiert ist, ohne Ihren lokalen Zykluskontext zu verlassen.",
  periodDay: "Periodentag",
  symptoms: "Symptome",
  mood: "Stimmung",
  cycleFactors: "Zyklusfaktoren",
  cycleFactorsHint:
    "Optionale Kontext-Tags für Dinge, die den Rhythmus dieses Zyklus beeinflussen können.",
  flow: "Stärke",
  intimacy: "Intimität",
  cervicalMucus: "Zervixschleim",
  cervicalMucusExplainer:
    "Zervixschleim bezeichnet vaginalen Ausfluss. Notieren Sie, was Sie spüren und was Sie sehen. Ein nasses, rutschiges Gefühl oder klarer, spinnbarer Schleim erscheint meist in der Nähe der höchsten Fruchtbarkeit.",
  mucusSensation: "Empfinden",
  mucusAppearance: "Aussehen",
  lhTest: "LH-Test",
  lhTestHint: "Optionales Ergebnis eines Ovulationstests für heute.",
  pregnancyTest: "Schwangerschaftstest",
  pregnancyTestHint:
    "Optionales Ergebnis eines Heimtests. Bei positivem Ergebnis pausieren die Zyklusvorhersagen.",
  bbt: "BBT",
  bbtHint: "Tragen Sie für heute einen Basaltemperaturwert ein.",
  bbtRangeError:
    "Geben Sie eine Temperatur zwischen {min} und {max} {unit} ein. Der gespeicherte Wert bleibt erhalten.",
  weightRangeError:
    "Geben Sie ein Gewicht zwischen {min} und {max} kg ein. Der gespeicherte Wert bleibt erhalten.",
  bloodPressureRangeError:
    "Systolisch muss {sysMin}-{sysMax} und diastolisch {diaMin}-{diaMax} mmHg betragen. Der gespeicherte Wert bleibt erhalten.",
  bbtExcluded: "Diesen Wert bei der Prüfung auf einen Temperaturanstieg nicht berücksichtigen",
  bbtTime: "Gemessen um",
  bbtTimeHint: "Geben Sie die Messzeit als HH:MM ein.",
  bbtDetailsHidden:
    "Zu diesem Wert gehören auch Messdetails, die in den Einstellungen ausgeblendet sind. Sie werden gelöscht, wenn Sie die Temperatur entfernen.",
  bbtSite: "Gemessen wo",
  newThermometer: "Erste Messung mit einem neuen Thermometer",
  weight: "Gewicht",
  weightUnit: "kg",
  weightHint:
    "Optionaler Gewichtswert für heute, solange die Schwangerschaftsverfolgung aktiv ist.",
  bloodPressure: "Blutdruck",
  bloodPressureUnit: "mmHg",
  bloodPressureHint:
    "Optionaler Blutdruckwert für heute, solange die Schwangerschaftsverfolgung aktiv ist.",
  bloodPressureSystolicPlaceholder: "Systolisch",
  bloodPressureDiastolicPlaceholder: "Diastolisch",
  notes: "Notizen",
  showMoreSymptoms: "Mehr Symptome",
  showFewerSymptoms: "Weniger Symptome",
  notesLimitReached:
    "Die Notiz hat die Höchstlänge von 2000 Zeichen erreicht. Was darüber hinausgeht, wird nicht gespeichert.",
  notesPlaceholder: "Alles, woran Sie sich heute erinnern möchten.",
  saveToday: "Heute speichern",
  updateEntry: "Eintrag aktualisieren",
  saveDay: "Eintrag speichern",
  saving: "Wird lokal gespeichert...",
  saved: "Eintrag lokal gespeichert.",
  saveFailed: "Dieser Eintrag konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.",
  deleteEntry: "Eintrag löschen",
  deleted: "Eintrag lokal entfernt.",
  deleteFailed: "Dieser Eintrag konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.",
  deletePrompt:
    "Diesen Eintrag für diesen Tag löschen? Periode, Symptome, Stimmung, Stärke und Notizen werden aus dem lokalen Eintrag entfernt.",
  deletePromptHidden: "Auch entfernt, obwohl hier ausgeblendet: {kinds}.",
  deleteHint: "Dadurch wird der lokale Eintrag für diesen Tag entfernt.",
  periodOffMovesStart:
    "Wenn Sie diesen Tag abwählen, verschiebt sich der Beginn Ihres Zyklus. Ihre Statistiken werden neu berechnet.",
  periodOffClears: (days: number) =>
    days === 1
      ? "Wenn Sie diesen Tag abwählen, wird die Periode auch an 1 weiteren Tag entfernt, der mit ihm ausgefüllt wurde. Ihre Statistiken werden neu berechnet."
      : `Wenn Sie diesen Tag abwählen, wird die Periode auch an ${days} weiteren Tagen entfernt, die mit ihm ausgefüllt wurden. Ihre Statistiken werden neu berechnet.`,
  periodOffMovesStartAndClears: (days: number) =>
    days === 1
      ? "Wenn Sie diesen Tag abwählen, verschiebt sich der Beginn Ihres Zyklus und die Periode wird an 1 weiteren Tag entfernt, der mit ihm ausgefüllt wurde. Ihre Statistiken werden neu berechnet."
      : `Wenn Sie diesen Tag abwählen, verschiebt sich der Beginn Ihres Zyklus und die Periode wird an ${days} weiteren Tagen entfernt, die mit ihm ausgefüllt wurden. Ihre Statistiken werden neu berechnet.`,
  periodOffAccept: "Ja, abwählen",
  periodOffHint:
    "Die Blutungsstärke ist verfügbar, wenn dieser Tag als Periodentag markiert ist.",
  bleedingSafetyHint:
    "Ein Hinweis, keine Diagnose: Blutungen, die länger als etwa 7 Tage dauern, oder sehr starker Fluss über mehrere Tage sollten ärztlich abgeklärt werden.",
  options: {
    mood: [
      { value: 1, label: "😞", secondaryLabel: "Sehr schlecht" },
      { value: 2, label: "🙁", secondaryLabel: "Schlecht" },
      { value: 3, label: "😌", secondaryLabel: "Okay" },
      { value: 4, label: "🙂", secondaryLabel: "Gut" },
      { value: 5, label: "🤩", secondaryLabel: "Großartig" },
    ],
    flow: [
      { value: "none", label: "Keine" },
      { value: "spotting", label: "Schmierblutung" },
      { value: "light", label: "Leicht" },
      { value: "medium", label: "Mittel" },
      { value: "heavy", label: "Stark" },
    ],
    sexActivity: [
      { value: "none", label: "Keine" },
      { value: "protected", label: "Geschützt" },
      { value: "unprotected", label: "Ungeschützt" },
    ],
    mucusSensation: [
      { value: "none", label: "Nichts gespürt" },
      { value: "dry", label: "Trocken" },
      { value: "moist", label: "Feucht" },
      { value: "wet", label: "Nass / rutschig" },
    ],
    mucusAppearance: [
      { value: "none", label: "Nichts gesehen" },
      { value: "creamy", label: "Dick / cremig / klebrig" },
      { value: "stretchy", label: "Klar / spinnbar" },
    ],
    cervicalMucus: [
      { value: "none", label: "Keiner" },
      { value: "dry", label: "Trocken" },
      { value: "moist", label: "Feucht" },
      { value: "creamy", label: "Cremig" },
      { value: "eggwhite", label: "Höhepunkt-Typ" },
    ],
    lhTest: [
      { value: "none", label: "Kein Test" },
      { value: "negative", label: "Negativ" },
      { value: "high", label: "Hoch" },
      { value: "peak", label: "Peak" },
    ],
    bbtSite: [
      { value: "none", label: "Nicht angegeben" },
      { value: "oral", label: "Oral" },
      { value: "vaginal", label: "Vaginal" },
      { value: "rectal", label: "Rektal" },
      { value: "axillary", label: "Achsel" },
    ],
    pregnancyTest: [
      { value: "none", label: "Kein Test" },
      { value: "negative", label: "Negativ" },
      { value: "positive", label: "Positiv" },
    ],
    cycleFactors: {
      stress: { label: "Stress", icon: "⚡" },
      illness: { label: "Krankheit", icon: "🤒" },
      travel: { label: "Reise", icon: "✈️" },
      sleep_disruption: { label: "Schlafstörung", icon: "🌙" },
      medication_change: { label: "Medikamentenwechsel", icon: "💊" },
      alcohol: { label: "Alkohol", icon: "🍷" },
    },
  },
};

const dayLogCopyFr: DayLogCopy = {
  title: "Journal du jour",
  subtitle:
    "Enregistrez ce qui s'est passé aujourd'hui sans quitter votre contexte de cycle local.",
  periodDay: "Jour de règles",
  symptoms: "Symptômes",
  mood: "Humeur",
  cycleFactors: "Facteurs du cycle",
  cycleFactorsHint:
    "Étiquettes de contexte facultatives pour les éléments qui peuvent influencer le rythme de ce cycle.",
  flow: "Flux",
  intimacy: "Intimité",
  cervicalMucus: "Glaire cervicale",
  cervicalMucusExplainer:
    "La glaire cervicale désigne les pertes vaginales. Notez ce que vous ressentez et ce que vous voyez. Une sensation mouillée et glissante ou une glaire claire et filante apparaît généralement près du pic de fertilité.",
  mucusSensation: "Sensation",
  mucusAppearance: "Aspect",
  lhTest: "Test LH",
  lhTestHint: "Résultat optionnel de test d'ovulation pour aujourd'hui.",
  pregnancyTest: "Test de grossesse",
  pregnancyTestHint:
    "Résultat optionnel d'un test à domicile. Un résultat positif met en pause les prédictions de cycle.",
  bbt: "TB",
  bbtHint: "Saisissez une température basale pour aujourd'hui.",
  bbtRangeError:
    "Saisissez une température entre {min} et {max} {unit}. La valeur enregistrée est conservée.",
  weightRangeError:
    "Saisissez un poids entre {min} et {max} kg. La valeur enregistrée est conservée.",
  bloodPressureRangeError:
    "La systolique doit être de {sysMin} à {sysMax} et la diastolique de {diaMin} à {diaMax} mmHg. La valeur enregistrée est conservée.",
  bbtExcluded: "Ne pas prendre en compte cette mesure pour détecter une hausse de température",
  bbtTime: "Mesurée à",
  bbtTimeHint: "Saisissez l’heure de la mesure au format HH:MM.",
  bbtDetailsHidden:
    "Cette mesure a aussi des détails masqués dans les Réglages. Ils sont supprimés si la température est effacée.",
  bbtSite: "Lieu de mesure",
  newThermometer: "Première mesure avec un nouveau thermomètre",
  weight: "Poids",
  weightUnit: "kg",
  weightHint:
    "Relevé de poids facultatif pour aujourd'hui, tant que le suivi de grossesse est actif.",
  bloodPressure: "Tension artérielle",
  bloodPressureUnit: "mmHg",
  bloodPressureHint:
    "Relevé de tension artérielle facultatif pour aujourd'hui, tant que le suivi de grossesse est actif.",
  bloodPressureSystolicPlaceholder: "Systolique",
  bloodPressureDiastolicPlaceholder: "Diastolique",
  notes: "Notes",
  showMoreSymptoms: "Plus de symptômes",
  showFewerSymptoms: "Moins de symptômes",
  notesLimitReached:
    "La note a atteint la limite de 2000 caractères. Ce qui dépasse n'est pas conservé.",
  notesPlaceholder: "Tout ce dont vous voulez vous souvenir aujourd'hui.",
  saveToday: "Enregistrer aujourd'hui",
  updateEntry: "Mettre à jour l'entrée",
  saveDay: "Enregistrer l'entrée",
  saving: "Enregistrement local...",
  saved: "Entrée enregistrée localement.",
  saveFailed: "Impossible d'enregistrer cette entrée. Réessayez.",
  deleteEntry: "Effacer l'entrée",
  deleted: "Entrée supprimée localement.",
  deleteFailed: "Impossible d'effacer cette entrée. Réessayez.",
  deletePrompt:
    "Effacer cette entrée pour cette journée ? Les règles, symptômes, humeur, flux et notes seront retirés de l'enregistrement local.",
  deletePromptHidden: "Aussi retirés, bien que masqués sur cet écran : {kinds}.",
  deleteHint: "Cela supprime l'enregistrement local pour cette journée.",
  periodOffMovesStart:
    "Si vous décochez ce jour, le début de votre cycle sera déplacé. Vos statistiques seront recalculées.",
  periodOffClears: (days: number) =>
    days === 1
      ? "Si vous décochez ce jour, les règles seront aussi retirées sur 1 autre jour rempli avec lui. Vos statistiques seront recalculées."
      : `Si vous décochez ce jour, les règles seront aussi retirées sur ${days} autres jours remplis avec lui. Vos statistiques seront recalculées.`,
  periodOffMovesStartAndClears: (days: number) =>
    days === 1
      ? "Si vous décochez ce jour, le début de votre cycle sera déplacé et les règles seront retirées sur 1 autre jour rempli avec lui. Vos statistiques seront recalculées."
      : `Si vous décochez ce jour, le début de votre cycle sera déplacé et les règles seront retirées sur ${days} autres jours remplis avec lui. Vos statistiques seront recalculées.`,
  periodOffAccept: "Oui, décocher",
  periodOffHint:
    "Le flux est disponible quand cette journée est marquée comme jour de règles.",
  bleedingSafetyHint:
    "Une indication, pas un diagnostic : des saignements qui durent plus de 7 jours environ, ou un flux très abondant pendant plusieurs jours, méritent d'en parler à un médecin.",
  options: {
    mood: [
      { value: 1, label: "😞", secondaryLabel: "Très mal" },
      { value: 2, label: "🙁", secondaryLabel: "Mal" },
      { value: 3, label: "😌", secondaryLabel: "Ça va" },
      { value: 4, label: "🙂", secondaryLabel: "Bien" },
      { value: 5, label: "🤩", secondaryLabel: "Super" },
    ],
    flow: [
      { value: "none", label: "Aucun" },
      { value: "spotting", label: "Spotting" },
      { value: "light", label: "Léger" },
      { value: "medium", label: "Moyen" },
      { value: "heavy", label: "Abondant" },
    ],
    sexActivity: [
      { value: "none", label: "Aucune" },
      { value: "protected", label: "Protégé" },
      { value: "unprotected", label: "Non protégé" },
    ],
    mucusSensation: [
      { value: "none", label: "Rien ressenti" },
      { value: "dry", label: "Sèche" },
      { value: "moist", label: "Humide" },
      { value: "wet", label: "Mouillée / glissante" },
    ],
    mucusAppearance: [
      { value: "none", label: "Rien vu" },
      { value: "creamy", label: "Épaisse / crémeuse / collante" },
      { value: "stretchy", label: "Claire / filante" },
    ],
    cervicalMucus: [
      { value: "none", label: "Aucune" },
      { value: "dry", label: "Sèche" },
      { value: "moist", label: "Humide" },
      { value: "creamy", label: "Crémeuse" },
      { value: "eggwhite", label: "De type pic" },
    ],
    lhTest: [
      { value: "none", label: "Pas de test" },
      { value: "negative", label: "Négatif" },
      { value: "high", label: "Élevé" },
      { value: "peak", label: "Pic" },
    ],
    bbtSite: [
      { value: "none", label: "Non indiqué" },
      { value: "oral", label: "Buccale" },
      { value: "vaginal", label: "Vaginale" },
      { value: "rectal", label: "Rectale" },
      { value: "axillary", label: "Aisselle" },
    ],
    pregnancyTest: [
      { value: "none", label: "Pas de test" },
      { value: "negative", label: "Négatif" },
      { value: "positive", label: "Positif" },
    ],
    cycleFactors: {
      stress: { label: "Stress", icon: "⚡" },
      illness: { label: "Maladie", icon: "🤒" },
      travel: { label: "Voyage", icon: "✈️" },
      sleep_disruption: { label: "Sommeil perturbé", icon: "🌙" },
      medication_change: { label: "Changement de traitement", icon: "💊" },
      alcohol: { label: "Alcool", icon: "🍷" },
    },
  },
};

const dayLogCopyDa: DayLogCopy = {
  title: "Dagens journal",
  subtitle:
    "Skriv ned, hvad der er sket i dag, uden at forlade din lokale cyklus.",
  periodDay: "Menstruationsdag",
  symptoms: "Symptomer",
  mood: "Humør",
  cycleFactors: "Cyklusfaktorer",
  cycleFactorsHint:
    "Valgfri kontekst-tags til ting, der kan påvirke timingen i denne cyklus.",
  flow: "Blødning",
  intimacy: "Intimitet",
  cervicalMucus: "Livmoderhalsslim",
  cervicalMucusExplainer:
    "Livmoderhalsslim er det udflåd, der kommer fra skeden. Skriv, hvordan det føles, og hvordan det ser ud. Når det føles vådt og glat eller er klart og trækker tråde, er du som regel tæt på dine mest frugtbare dage.",
  mucusSensation: "Fornemmelse",
  mucusAppearance: "Udseende",
  lhTest: "LH-test",
  lhTestHint: "Valgfrit resultat af ægløsningstest for i dag.",
  pregnancyTest: "Graviditetstest",
  pregnancyTestHint:
    "Valgfrit resultat af en graviditetstest derhjemme. Et positivt resultat sætter cyklusforudsigelserne på pause.",
  bbt: "BBT",
  bbtHint: "Indtast en basaltemperatur for i dag.",
  bbtRangeError:
    "Indtast en temperatur mellem {min} og {max} {unit}. Den gemte måling bevares.",
  weightRangeError:
    "Indtast en vægt mellem {min} og {max} kg. Den gemte vægt bevares.",
  bloodPressureRangeError:
    "Systolisk skal være {sysMin}-{sysMax} og diastolisk {diaMin}-{diaMax} mmHg. Den gemte måling bevares.",
  bbtExcluded: "Udelad denne måling fra tjekket for temperaturstigning",
  bbtTime: "Målt kl.",
  bbtTimeHint: "Indtast tidspunktet for målingen som TT:MM.",
  bbtDetailsHidden:
    "Målingen har også detaljer, der er skjult i Indstillinger. De slettes, hvis du fjerner temperaturen.",
  bbtSite: "Målt hvor",
  newThermometer: "Første måling med nyt termometer",
  weight: "Vægt",
  weightUnit: "kg",
  weightHint: "Valgfri vægtmåling for i dag, mens graviditetsregistrering er aktiv.",
  bloodPressure: "Blodtryk",
  bloodPressureUnit: "mmHg",
  bloodPressureHint:
    "Valgfri blodtryksmåling for i dag, mens graviditetsregistrering er aktiv.",
  bloodPressureSystolicPlaceholder: "Systolisk",
  bloodPressureDiastolicPlaceholder: "Diastolisk",
  notes: "Noter",
  showMoreSymptoms: "Flere symptomer",
  showFewerSymptoms: "Færre symptomer",
  notesLimitReached:
    "Noten har nået grænsen på 2000 tegn. Det, der går ud over den, bliver ikke gemt.",
  notesPlaceholder: "Alt, hvad du vil huske om i dag.",
  saveToday: "Gem i dag",
  updateEntry: "Opdater registrering",
  saveDay: "Gem registrering",
  saving: "Gemmer lokalt...",
  saved: "Registreringen er gemt lokalt.",
  saveFailed: "Registreringen kunne ikke gemmes. Prøv igen.",
  deleteEntry: "Ryd registrering",
  deleted: "Registreringen er fjernet lokalt.",
  deleteFailed: "Registreringen kunne ikke ryddes. Prøv igen.",
  deletePrompt:
    "Vil du rydde registreringen for denne dag? Menstruation, symptomer, humør, blødning og noter fjernes fra den lokale registrering.",
  deletePromptHidden: "Fjernes også, selv om det er skjult på denne skærm: {kinds}.",
  deleteHint: "Det fjerner den lokale registrering for denne dag.",
  periodOffMovesStart:
    "Hvis du fjerner markeringen, flytter starten på din cyklus sig, og din statistik bliver regnet om.",
  periodOffClears: (days: number) =>
    days === 1
      ? "Hvis du fjerner markeringen, bliver menstruationen også fjernet fra 1 anden dag, der blev udfyldt sammen med den, og din statistik bliver regnet om."
      : `Hvis du fjerner markeringen, bliver menstruationen også fjernet fra ${days} andre dage, der blev udfyldt sammen med den, og din statistik bliver regnet om.`,
  periodOffMovesStartAndClears: (days: number) =>
    days === 1
      ? "Hvis du fjerner markeringen, flytter starten på din cyklus sig, og menstruationen bliver fjernet fra 1 anden dag, der blev udfyldt sammen med den. Din statistik bliver regnet om."
      : `Hvis du fjerner markeringen, flytter starten på din cyklus sig, og menstruationen bliver fjernet fra ${days} andre dage, der blev udfyldt sammen med den. Din statistik bliver regnet om.`,
  periodOffAccept: "Ja, fjern markering",
  periodOffHint:
    "Blødning kan vælges, når dagen er markeret som menstruationsdag.",
  bleedingSafetyHint:
    "Vejledning, ikke en diagnose: Blødning, der varer længere end cirka 7 dage, eller meget kraftig blødning over flere dage bør tages op med en læge.",
  options: {
    mood: [
      { value: 1, label: "😞", secondaryLabel: "Forfærdeligt" },
      { value: 2, label: "🙁", secondaryLabel: "Dårligt" },
      { value: 3, label: "😌", secondaryLabel: "Okay" },
      { value: 4, label: "🙂", secondaryLabel: "Godt" },
      { value: 5, label: "🤩", secondaryLabel: "Fantastisk" },
    ],
    flow: [
      { value: "none", label: "Ingen" },
      { value: "spotting", label: "Pletblødning" },
      { value: "light", label: "Let" },
      { value: "medium", label: "Middel" },
      { value: "heavy", label: "Kraftig" },
    ],
    sexActivity: [
      { value: "none", label: "Ingen" },
      { value: "protected", label: "Beskyttet" },
      { value: "unprotected", label: "Ubeskyttet" },
    ],
    mucusSensation: [
      { value: "none", label: "Ingen fornemmelse" },
      { value: "dry", label: "Tør" },
      { value: "moist", label: "Fugtig" },
      { value: "wet", label: "Våd / glat" },
    ],
    mucusAppearance: [
      { value: "none", label: "Intet set" },
      { value: "creamy", label: "Tyk / cremet / klistret" },
      { value: "stretchy", label: "Klar / elastisk" },
    ],
    cervicalMucus: [
      { value: "none", label: "Ingen" },
      { value: "dry", label: "Tør" },
      { value: "moist", label: "Fugtig" },
      { value: "creamy", label: "Cremet" },
      { value: "eggwhite", label: "Af toptypen" },
    ],
    lhTest: [
      { value: "none", label: "Ingen" },
      { value: "negative", label: "Negativ" },
      { value: "high", label: "Høj" },
      { value: "peak", label: "Peak" },
    ],
    bbtSite: [
      { value: "none", label: "Ikke noteret" },
      { value: "oral", label: "I munden" },
      { value: "vaginal", label: "Vaginalt" },
      { value: "rectal", label: "Rektalt" },
      { value: "axillary", label: "Armhulen" },
    ],
    pregnancyTest: [
      { value: "none", label: "Ingen" },
      { value: "negative", label: "Negativ" },
      { value: "positive", label: "Positiv" },
    ],
    cycleFactors: {
      stress: { label: "Stress", icon: "⚡" },
      illness: { label: "Sygdom", icon: "🤒" },
      travel: { label: "Rejse", icon: "✈️" },
      sleep_disruption: { label: "Forstyrret søvn", icon: "🌙" },
      medication_change: { label: "Ændret medicin", icon: "💊" },
      alcohol: { label: "Alkohol", icon: "🍷" },
    },
  },
};

const dayLogCopyMs: DayLogCopy = {
  title: "Jurnal hari ini",
  subtitle:
    "Rekodkan apa yang berlaku hari ini tanpa meninggalkan konteks kitaran setempat anda.",
  periodDay: "Hari haid",
  symptoms: "Simptom",
  mood: "Mood",
  cycleFactors: "Faktor kitaran",
  cycleFactorsHint:
    "Teg konteks pilihan untuk perkara yang mungkin menjejaskan masa kitaran ini.",
  flow: "Aliran",
  intimacy: "Keintiman",
  cervicalMucus: "Lendir serviks",
  cervicalMucusExplainer:
    "Lendir serviks bermaksud lelehan faraj. Catat apa yang anda rasa dan apa yang anda lihat. Rasa basah dan licin atau lendir jernih yang meleret biasanya muncul hampir dengan puncak kesuburan.",
  mucusSensation: "Rasa",
  mucusAppearance: "Rupa",
  lhTest: "Ujian LH",
  lhTestHint: "Keputusan jalur ovulasi pilihan untuk hari ini.",
  pregnancyTest: "Ujian kehamilan",
  pregnancyTestHint:
    "Keputusan ujian kehamilan di rumah (pilihan). Keputusan positif menjeda ramalan kitaran.",
  bbt: "BBT",
  bbtHint: "Masukkan bacaan suhu badan basal untuk hari ini.",
  bbtRangeError:
    "Masukkan suhu antara {min} dan {max} {unit}. Bacaan yang disimpan dikekalkan.",
  weightRangeError: "Masukkan berat antara {min} dan {max} kg. Berat yang disimpan dikekalkan.",
  bloodPressureRangeError:
    "Sistolik mestilah {sysMin}-{sysMax} dan diastolik {diaMin}-{diaMax} mmHg. Bacaan yang disimpan dikekalkan.",
  bbtExcluded: "Kecualikan bacaan ini daripada pemeriksaan peralihan suhu",
  bbtTime: "Diukur pada",
  bbtTimeHint: "Masukkan masa ukuran dalam format HH:MM.",
  bbtDetailsHidden:
    "Bacaan ini juga mempunyai butiran ukuran yang disembunyikan dalam Tetapan. Butiran itu dipadamkan jika suhu dikosongkan.",
  bbtSite: "Diukur di mana",
  newThermometer: "Bacaan pertama dengan termometer baharu",
  weight: "Berat",
  weightUnit: "kg",
  weightHint: "Bacaan berat pilihan untuk hari ini, semasa penjejakan kehamilan aktif.",
  bloodPressure: "Tekanan darah",
  bloodPressureUnit: "mmHg",
  bloodPressureHint:
    "Bacaan tekanan darah pilihan untuk hari ini, semasa penjejakan kehamilan aktif.",
  bloodPressureSystolicPlaceholder: "Sistolik",
  bloodPressureDiastolicPlaceholder: "Diastolik",
  notes: "Nota",
  showMoreSymptoms: "Lebih banyak simptom",
  showFewerSymptoms: "Kurang simptom",
  notesLimitReached:
    "Nota telah mencapai had 2000 aksara. Teks yang melebihinya tidak disimpan.",
  notesPlaceholder: "Apa-apa sahaja yang anda mahu ingat tentang hari ini.",
  saveToday: "Simpan hari ini",
  updateEntry: "Kemas kini entri",
  saveDay: "Simpan entri",
  saving: "Menyimpan secara setempat...",
  saved: "Entri disimpan secara setempat.",
  saveFailed: "Tidak dapat menyimpan entri ini. Cuba lagi.",
  deleteEntry: "Kosongkan entri",
  deleted: "Entri dibuang secara setempat.",
  deleteFailed: "Tidak dapat mengosongkan entri ini. Cuba lagi.",
  deletePrompt:
    "Kosongkan entri untuk hari ini? Haid, simptom, mood, aliran dan nota akan dibuang daripada rekod setempat.",
  deletePromptHidden: "Turut dibuang, walaupun disembunyikan pada skrin ini: {kinds}.",
  deleteHint: "Ini membuang rekod setempat untuk hari ini.",
  periodOffMovesStart:
    "Nyahtanda hari ini akan mengalihkan permulaan kitaran anda. Statistik anda akan dikira semula.",
  periodOffClears: (days: number) =>
    `Nyahtanda hari ini juga akan mengosongkan haid dari ${days} hari lain yang diisi bersamanya. Statistik anda akan dikira semula.`,
  periodOffMovesStartAndClears: (days: number) =>
    `Nyahtanda hari ini akan mengalihkan permulaan kitaran anda dan mengosongkan haid dari ${days} hari lain yang diisi bersamanya. Statistik anda akan dikira semula.`,
  periodOffAccept: "Ya, nyahtanda",
  periodOffHint: "Aliran tersedia apabila hari ini ditanda sebagai hari haid.",
  bleedingSafetyHint:
    "Panduan, bukan diagnosis: pendarahan yang berlangsung lebih daripada kira-kira 7 hari, atau aliran yang sangat banyak selama beberapa hari, wajar dibincangkan dengan doktor.",
  options: {
    mood: [
      { value: 1, label: "😞", secondaryLabel: "Sangat teruk" },
      { value: 2, label: "🙁", secondaryLabel: "Tidak baik" },
      { value: 3, label: "😌", secondaryLabel: "Okey" },
      { value: 4, label: "🙂", secondaryLabel: "Baik" },
      { value: 5, label: "🤩", secondaryLabel: "Hebat" },
    ],
    flow: [
      { value: "none", label: "Tiada" },
      { value: "spotting", label: "Bintik darah" },
      { value: "light", label: "Ringan" },
      { value: "medium", label: "Sederhana" },
      { value: "heavy", label: "Banyak" },
    ],
    sexActivity: [
      { value: "none", label: "Tiada" },
      { value: "protected", label: "Dilindungi" },
      { value: "unprotected", label: "Tidak dilindungi" },
    ],
    mucusSensation: [
      { value: "none", label: "Tiada yang dirasa" },
      { value: "dry", label: "Kering" },
      { value: "moist", label: "Lembap" },
      { value: "wet", label: "Basah / licin" },
    ],
    mucusAppearance: [
      { value: "none", label: "Tiada yang kelihatan" },
      { value: "creamy", label: "Pekat / berkrim / melekit" },
      { value: "stretchy", label: "Jernih / meleret" },
    ],
    cervicalMucus: [
      { value: "none", label: "Tiada" },
      { value: "dry", label: "Kering" },
      { value: "moist", label: "Lembap" },
      { value: "creamy", label: "Berkrim" },
      { value: "eggwhite", label: "Jenis puncak" },
    ],
    lhTest: [
      { value: "none", label: "Tiada" },
      { value: "negative", label: "Negatif" },
      { value: "high", label: "Tinggi" },
      { value: "peak", label: "Puncak" },
    ],
    bbtSite: [
      { value: "none", label: "Tidak direkodkan" },
      { value: "oral", label: "Mulut" },
      { value: "vaginal", label: "Faraj" },
      { value: "rectal", label: "Rektum" },
      { value: "axillary", label: "Ketiak" },
    ],
    pregnancyTest: [
      { value: "none", label: "Tiada" },
      { value: "negative", label: "Negatif" },
      { value: "positive", label: "Positif" },
    ],
    cycleFactors: {
      stress: { label: "Tekanan", icon: "⚡" },
      illness: { label: "Penyakit", icon: "🤒" },
      travel: { label: "Perjalanan", icon: "✈️" },
      sleep_disruption: { label: "Gangguan tidur", icon: "🌙" },
      medication_change: { label: "Perubahan ubat", icon: "💊" },
      alcohol: { label: "Alkohol", icon: "🍷" },
    },
  },
};

const dayLogCopyCatalog: Record<InterfaceLanguage, DayLogCopy> = {
  en: dayLogCopyEn,
  ru: {
    title: "Сегодняшний журнал",
    subtitle:
      "Фиксируйте то, что произошло сегодня, не выходя из локального контекста цикла.",
    periodDay: "День месячных",
    symptoms: "Симптомы",
    mood: "Настроение",
    cycleFactors: "Факторы цикла",
    cycleFactorsHint:
      "Необязательные теги-контекст для того, что могло повлиять на сроки этого цикла.",
    flow: "Обильность",
    intimacy: "Близость",
    cervicalMucus: "Цервикальная слизь",
    cervicalMucusExplainer:
      "Цервикальная слизь — это вагинальные выделения. Отмечайте, что Вы ощущаете и что видите. Мокрое, скользкое ощущение или прозрачная тянущаяся слизь обычно появляются ближе к пику фертильности.",
    mucusSensation: "Ощущение",
    mucusAppearance: "Вид",
    lhTest: "ЛГ-тест",
    lhTestHint: "Необязательный результат овуляционного теста за сегодня.",
    pregnancyTest: "Тест на беременность",
    pregnancyTestHint:
      "Необязательный результат домашнего теста. При положительном результате прогнозы цикла приостанавливаются.",
    bbt: "БТТ",
    bbtHint: "Введите сегодняшнее значение базальной температуры тела.",
    bbtRangeError:
      "Введите температуру от {min} до {max} {unit}. Сохранённое значение не изменится.",
    weightRangeError:
      "Введите вес от {min} до {max} кг. Сохранённое значение не изменится.",
    bloodPressureRangeError:
      "Систолическое должно быть {sysMin}-{sysMax}, диастолическое {diaMin}-{diaMax} мм рт. ст. Сохранённое значение не изменится.",
    bbtExcluded: "Не учитывать это показание при поиске температурного сдвига",
    bbtTime: "Время измерения",
    bbtTimeHint: "Укажите время измерения в формате ЧЧ:ММ.",
    bbtDetailsHidden:
      "У этого измерения есть и подробности, скрытые в настройках. Если стереть температуру, они тоже удалятся.",
    bbtSite: "Место измерения",
    newThermometer: "Первое измерение новым термометром",
    weight: "Вес",
    weightUnit: "кг",
    weightHint:
      "Необязательное значение веса за сегодня, пока активно отслеживание беременности.",
    bloodPressure: "Давление",
    bloodPressureUnit: "мм рт. ст.",
    bloodPressureHint:
      "Необязательное значение давления за сегодня, пока активно отслеживание беременности.",
    bloodPressureSystolicPlaceholder: "Систолическое",
    bloodPressureDiastolicPlaceholder: "Диастолическое",
    notes: "Заметки",
    showMoreSymptoms: "Ещё симптомы",
    showFewerSymptoms: "Свернуть симптомы",
    notesLimitReached:
      "В заметке уже 2000 знаков, это предел. Всё, что дальше, не сохраняется.",
    notesPlaceholder: "Всё, что Вы хотите запомнить о сегодняшнем дне.",
    saveToday: "Сохранить сегодня",
    updateEntry: "Обновить запись",
    saveDay: "Сохранить запись",
    saving: "Локальное сохранение...",
    saved: "Запись сохранена локально.",
    saveFailed: "Не удалось сохранить запись. Попробуйте ещё раз.",
    deleteEntry: "Очистить запись",
    deleted: "Запись удалена локально.",
    deleteFailed: "Не удалось очистить запись. Попробуйте ещё раз.",
    deletePrompt:
      "Очистить запись за этот день? Из локальной записи будут удалены месячные, симптомы, настроение, обильность и заметки.",
    deletePromptHidden: "Будет удалено и то, что скрыто на этом экране: {kinds}.",
    deleteHint: "Это удаляет локальную запись для этого дня.",
    periodOffMovesStart:
      "Если снять отметку с этого дня, начало Вашего цикла сдвинется. Статистика будет пересчитана.",
    periodOffClears: (days: number) =>
      `Если снять отметку с этого дня, месячные будут сняты и с ${days} ${ruPlural(days, "другого дня, заполненного", "других дней, заполненных", "других дней, заполненных")} вместе с ним. Статистика будет пересчитана.`,
    periodOffMovesStartAndClears: (days: number) =>
      `Если снять отметку с этого дня, начало Вашего цикла сдвинется, а месячные будут сняты и с ${days} ${ruPlural(days, "другого дня, заполненного", "других дней, заполненных", "других дней, заполненных")} вместе с ним. Статистика будет пересчитана.`,
    periodOffAccept: "Да, снять отметку",
    periodOffHint:
      "Обильность доступна, когда этот день отмечен как день месячных.",
    bleedingSafetyHint:
      "Это ориентир, а не диагноз: кровотечение дольше примерно 7 дней или очень обильные выделения несколько дней подряд стоит обсудить с врачом.",
    options: {
      mood: [
        { value: 1, label: "😞", secondaryLabel: "Очень плохое" },
        { value: 2, label: "🙁", secondaryLabel: "Плохое" },
        { value: 3, label: "😌", secondaryLabel: "Нормальное" },
        { value: 4, label: "🙂", secondaryLabel: "Хорошее" },
        { value: 5, label: "🤩", secondaryLabel: "Очень хорошее" },
      ],
      flow: [
        { value: "none", label: "Нет" },
        { value: "spotting", label: "Мажущие" },
        { value: "light", label: "Слабая" },
        { value: "medium", label: "Средняя" },
        { value: "heavy", label: "Сильная" },
      ],
      sexActivity: [
        { value: "none", label: "Нет" },
        { value: "protected", label: "Защищённый" },
        { value: "unprotected", label: "Незащищённый" },
      ],
      mucusSensation: [
        { value: "none", label: "Ничего не ощущается" },
        { value: "dry", label: "Сухо" },
        { value: "moist", label: "Влажно" },
        { value: "wet", label: "Мокро / скользко" },
      ],
      mucusAppearance: [
        { value: "none", label: "Ничего не видно" },
        { value: "creamy", label: "Густая / кремообразная / липкая" },
        { value: "stretchy", label: "Прозрачная / тянущаяся" },
      ],
      cervicalMucus: [
        { value: "none", label: "Нет" },
        { value: "dry", label: "Сухо" },
        { value: "moist", label: "Влажно" },
        { value: "creamy", label: "Кремообразная" },
        { value: "eggwhite", label: "Пикового типа" },
      ],
      lhTest: [
        { value: "none", label: "Нет теста" },
        { value: "negative", label: "Отрицательный" },
        { value: "high", label: "Высокий" },
        { value: "peak", label: "Пик" },
      ],
      bbtSite: [
        { value: "none", label: "Не указано" },
        { value: "oral", label: "Во рту" },
        { value: "vaginal", label: "Вагинально" },
        { value: "rectal", label: "Ректально" },
        { value: "axillary", label: "Подмышкой" },
      ],
      pregnancyTest: [
        { value: "none", label: "Нет теста" },
        { value: "negative", label: "Отрицательный" },
        { value: "positive", label: "Положительный" },
      ],
      cycleFactors: {
        stress: { label: "Стресс", icon: "⚡" },
        illness: { label: "Болезнь", icon: "🤒" },
        travel: { label: "Поездка", icon: "✈️" },
        sleep_disruption: { label: "Сбой сна", icon: "🌙" },
        medication_change: { label: "Изменение лекарств", icon: "💊" },
        alcohol: { label: "Алкоголь", icon: "🍷" },
      },
    },
  },
  es: {
    title: "Registro de hoy",
    subtitle:
      "Registra lo que ocurrió hoy sin salir de tu contexto local-first del ciclo.",
    periodDay: "Día de período",
    symptoms: "Síntomas",
    mood: "Ánimo",
    cycleFactors: "Factores del ciclo",
    cycleFactorsHint:
      "Etiquetas opcionales para cosas que pueden afectar el momento de este ciclo.",
    flow: "Flujo",
    intimacy: "Intimidad",
    cervicalMucus: "Moco cervical",
    cervicalMucusExplainer:
      "El moco cervical es el flujo vaginal. Anota lo que sientes y lo que ves. Una sensación mojada y resbaladiza o un moco transparente y elástico suele aparecer cerca del pico fértil.",
    mucusSensation: "Sensación",
    mucusAppearance: "Aspecto",
    lhTest: "Test LH",
    lhTestHint: "Resultado opcional del test de ovulación para hoy.",
    pregnancyTest: "Test de embarazo",
    pregnancyTestHint:
      "Resultado opcional de un test casero. Un resultado positivo pausa las predicciones del ciclo.",
    bbt: "TCB",
    bbtHint: "Introduce una lectura de temperatura basal para hoy.",
    bbtRangeError:
      "Introduce una temperatura entre {min} y {max} {unit}. Se mantiene la lectura guardada.",
    weightRangeError:
      "Introduce un peso entre {min} y {max} kg. Se mantiene el valor guardado.",
    bloodPressureRangeError:
      "La sistólica debe estar entre {sysMin} y {sysMax} y la diastólica entre {diaMin} y {diaMax} mmHg. Se mantiene el valor guardado.",
    bbtExcluded: "No tener en cuenta esta medición para detectar una subida de temperatura",
    bbtTime: "Medida a las",
    bbtTimeHint: "Introduce la hora de la medición como HH:MM.",
    bbtDetailsHidden:
      "Esta medición también tiene detalles ocultos en Ajustes. Se eliminan si borras la temperatura.",
    bbtSite: "Dónde se midió",
    newThermometer: "Primera medición con un termómetro nuevo",
    weight: "Peso",
    weightUnit: "kg",
    weightHint:
      "Lectura de peso opcional para hoy, mientras el seguimiento del embarazo esté activo.",
    bloodPressure: "Tensión arterial",
    bloodPressureUnit: "mmHg",
    bloodPressureHint:
      "Lectura de tensión arterial opcional para hoy, mientras el seguimiento del embarazo esté activo.",
    bloodPressureSystolicPlaceholder: "Sistólica",
    bloodPressureDiastolicPlaceholder: "Diastólica",
    notes: "Notas",
    showMoreSymptoms: "Más síntomas",
    showFewerSymptoms: "Menos síntomas",
    notesLimitReached:
      "La nota ha llegado al límite de 2000 caracteres. Lo que lo supera no se guarda.",
    notesPlaceholder: "Cualquier cosa que quieras recordar sobre hoy.",
    saveToday: "Guardar hoy",
    updateEntry: "Actualizar registro",
    saveDay: "Guardar registro",
    saving: "Guardando localmente...",
    saved: "Registro guardado localmente.",
    saveFailed: "No se pudo guardar el registro. Inténtalo de nuevo.",
    deleteEntry: "Borrar registro",
    deleted: "Registro eliminado localmente.",
    deleteFailed: "No se pudo borrar el registro. Inténtalo de nuevo.",
    deletePrompt:
      "¿Borrar este registro de este día? El período, los síntomas, el ánimo, el flujo y las notas se quitarán del registro local.",
    deletePromptHidden: "También se quitará lo que está oculto en esta pantalla: {kinds}.",
    deleteHint: "Esto elimina el registro local de este día.",
    periodOffMovesStart:
      "Si desmarcas este día, el inicio de tu ciclo se moverá. Tus estadísticas se recalcularán.",
    periodOffClears: (days: number) =>
      days === 1
        ? "Si desmarcas este día, el período también se desmarcará en otro día que se rellenó con él. Tus estadísticas se recalcularán."
        : `Si desmarcas este día, el período también se desmarcará en otros ${days} días que se rellenaron con él. Tus estadísticas se recalcularán.`,
    periodOffMovesStartAndClears: (days: number) =>
      days === 1
        ? "Si desmarcas este día, el inicio de tu ciclo se moverá y el período se desmarcará en otro día que se rellenó con él. Tus estadísticas se recalcularán."
        : `Si desmarcas este día, el inicio de tu ciclo se moverá y el período se desmarcará en otros ${days} días que se rellenaron con él. Tus estadísticas se recalcularán.`,
    periodOffAccept: "Sí, desmarcar",
    periodOffHint:
      "El flujo está disponible cuando este día está marcado como día de período.",
    bleedingSafetyHint:
      "Una orientación, no un diagnóstico: un sangrado que dura más de unos 7 días, o un flujo muy abundante durante varios días, conviene consultarlo con un médico.",
    options: {
      mood: [
        { value: 1, label: "😞", secondaryLabel: "Muy mal" },
        { value: 2, label: "🙁", secondaryLabel: "Mal" },
        { value: 3, label: "😌", secondaryLabel: "Normal" },
        { value: 4, label: "🙂", secondaryLabel: "Bien" },
        { value: 5, label: "🤩", secondaryLabel: "Genial" },
      ],
      flow: [
        { value: "none", label: "Ninguno" },
        { value: "spotting", label: "Manchado" },
        { value: "light", label: "Ligero" },
        { value: "medium", label: "Medio" },
        { value: "heavy", label: "Abundante" },
      ],
      sexActivity: [
        { value: "none", label: "Ninguna" },
        { value: "protected", label: "Con protección" },
        { value: "unprotected", label: "Sin protección" },
      ],
      mucusSensation: [
        { value: "none", label: "No noto nada" },
        { value: "dry", label: "Seco" },
        { value: "moist", label: "Húmedo" },
        { value: "wet", label: "Mojado / resbaladizo" },
      ],
      mucusAppearance: [
        { value: "none", label: "No veo nada" },
        { value: "creamy", label: "Espeso / cremoso / pegajoso" },
        { value: "stretchy", label: "Transparente / elástico" },
      ],
      cervicalMucus: [
        { value: "none", label: "Ninguno" },
        { value: "dry", label: "Seco" },
        { value: "moist", label: "Húmedo" },
        { value: "creamy", label: "Cremoso" },
        { value: "eggwhite", label: "De tipo pico" },
      ],
      lhTest: [
        { value: "none", label: "Sin test" },
        { value: "negative", label: "Negativo" },
        { value: "high", label: "Alto" },
        { value: "peak", label: "Pico" },
      ],
      bbtSite: [
        { value: "none", label: "Sin indicar" },
        { value: "oral", label: "Oral" },
        { value: "vaginal", label: "Vaginal" },
        { value: "rectal", label: "Rectal" },
        { value: "axillary", label: "Axila" },
      ],
      pregnancyTest: [
        { value: "none", label: "Sin test" },
        { value: "negative", label: "Negativo" },
        { value: "positive", label: "Positivo" },
      ],
      cycleFactors: {
        stress: { label: "Estrés", icon: "⚡" },
        illness: { label: "Enfermedad", icon: "🤒" },
        travel: { label: "Viaje", icon: "✈️" },
        sleep_disruption: { label: "Sueño alterado", icon: "🌙" },
        medication_change: { label: "Cambio de medicación", icon: "💊" },
        alcohol: { label: "Alcohol", icon: "🍷" },
      },
    },
  },
  it: {
    title: "Diario di oggi",
    subtitle:
      "Registra cosa è successo oggi senza uscire dal tuo contesto local-first del ciclo.",
    periodDay: "Giorno di mestruazioni",
    symptoms: "Sintomi",
    mood: "Umore",
    cycleFactors: "Fattori del ciclo",
    cycleFactorsHint:
      "Tag di contesto facoltativi per elementi che possono influenzare il timing di questo ciclo.",
    flow: "Flusso",
    intimacy: "Intimità",
    cervicalMucus: "Muco cervicale",
    cervicalMucusExplainer:
      "Il muco cervicale indica le perdite vaginali. Annota ciò che senti e ciò che vedi. Una sensazione bagnata e scivolosa o un muco trasparente e filante di solito appare vicino al picco di fertilità.",
    mucusSensation: "Sensazione",
    mucusAppearance: "Aspetto",
    lhTest: "Test LH",
    lhTestHint: "Risultato facoltativo dello stick di ovulazione per oggi.",
    pregnancyTest: "Test di gravidanza",
    pregnancyTestHint:
      "Risultato facoltativo di un test di gravidanza casalingo. Un risultato positivo sospende le previsioni del ciclo.",
    bbt: "BBT",
    bbtHint: "Inserisci una rilevazione della temperatura basale per oggi.",
    bbtRangeError:
      "Inserisci una temperatura tra {min} e {max} {unit}. Il valore salvato resta invariato.",
    weightRangeError:
      "Inserisci un peso tra {min} e {max} kg. Il valore salvato resta invariato.",
    bloodPressureRangeError:
      "La sistolica deve essere tra {sysMin} e {sysMax} e la diastolica tra {diaMin} e {diaMax} mmHg. Il valore salvato resta invariato.",
    bbtExcluded: "Non considerare questa rilevazione per individuare un rialzo della temperatura",
    bbtTime: "Rilevata alle",
    bbtTimeHint: "Inserisci l’ora della rilevazione come HH:MM.",
    bbtDetailsHidden:
      "Questa rilevazione ha anche dettagli nascosti nelle Impostazioni. Vengono eliminati se cancelli la temperatura.",
    bbtSite: "Dove è stata rilevata",
    newThermometer: "Prima rilevazione con un termometro nuovo",
    weight: "Peso",
    weightUnit: "kg",
    weightHint:
      "Rilevazione del peso facoltativa per oggi, mentre il monitoraggio della gravidanza è attivo.",
    bloodPressure: "Pressione",
    bloodPressureUnit: "mmHg",
    bloodPressureHint:
      "Rilevazione della pressione facoltativa per oggi, mentre il monitoraggio della gravidanza è attivo.",
    bloodPressureSystolicPlaceholder: "Sistolica",
    bloodPressureDiastolicPlaceholder: "Diastolica",
    notes: "Note",
    showMoreSymptoms: "Altri sintomi",
    showFewerSymptoms: "Meno sintomi",
    notesLimitReached:
      "La nota ha raggiunto il limite di 2000 caratteri. Ciò che lo supera non viene salvato.",
    notesPlaceholder: "Qualsiasi cosa tu voglia ricordare di oggi.",
    saveToday: "Salva oggi",
    updateEntry: "Aggiorna voce",
    saveDay: "Salva voce",
    saving: "Salvataggio locale...",
    saved: "Voce salvata localmente.",
    saveFailed: "Impossibile salvare questa voce. Riprova.",
    deleteEntry: "Cancella voce",
    deleted: "Voce rimossa localmente.",
    deleteFailed: "Impossibile cancellare questa voce. Riprova.",
    deletePrompt:
      "Cancellare questa voce per questo giorno? Mestruazioni, sintomi, umore, flusso e note verranno rimossi dal record locale.",
    deletePromptHidden: "Verrà rimosso anche ciò che è nascosto in questa schermata: {kinds}.",
    deleteHint: "Questo rimuove il record locale per questo giorno.",
    periodOffMovesStart:
      "Se deselezioni questo giorno, l'inizio del tuo ciclo si sposterà. Le tue statistiche verranno ricalcolate.",
    periodOffClears: (days: number) =>
      days === 1
        ? "Se deselezioni questo giorno, le mestruazioni verranno tolte anche da 1 altro giorno compilato insieme a esso. Le tue statistiche verranno ricalcolate."
        : `Se deselezioni questo giorno, le mestruazioni verranno tolte anche da altri ${days} giorni compilati insieme a esso. Le tue statistiche verranno ricalcolate.`,
    periodOffMovesStartAndClears: (days: number) =>
      days === 1
        ? "Se deselezioni questo giorno, l'inizio del tuo ciclo si sposterà e le mestruazioni verranno tolte da 1 altro giorno compilato insieme a esso. Le tue statistiche verranno ricalcolate."
        : `Se deselezioni questo giorno, l'inizio del tuo ciclo si sposterà e le mestruazioni verranno tolte da altri ${days} giorni compilati insieme a esso. Le tue statistiche verranno ricalcolate.`,
    periodOffAccept: "Sì, deseleziona",
    periodOffHint:
      "Il flusso è disponibile quando questo giorno è segnato come giorno di mestruazioni.",
    bleedingSafetyHint:
      "Un'indicazione, non una diagnosi: un sanguinamento che dura più di circa 7 giorni, o un flusso molto abbondante per più giorni, è opportuno discuterne con un medico.",
    options: {
      mood: [
        { value: 1, label: "😞", secondaryLabel: "Pessimo" },
        { value: 2, label: "🙁", secondaryLabel: "Male" },
        { value: 3, label: "😌", secondaryLabel: "Così così" },
        { value: 4, label: "🙂", secondaryLabel: "Bene" },
        { value: 5, label: "🤩", secondaryLabel: "Benissimo" },
      ],
      flow: [
        { value: "none", label: "Nessuno" },
        { value: "spotting", label: "Spotting" },
        { value: "light", label: "Leggero" },
        { value: "medium", label: "Moderato" },
        { value: "heavy", label: "Abbondante" },
      ],
      sexActivity: [
        { value: "none", label: "Nessuna" },
        { value: "protected", label: "Protetto" },
        { value: "unprotected", label: "Non protetto" },
      ],
      mucusSensation: [
        { value: "none", label: "Nessuna sensazione" },
        { value: "dry", label: "Secco" },
        { value: "moist", label: "Umido" },
        { value: "wet", label: "Bagnato / scivoloso" },
      ],
      mucusAppearance: [
        { value: "none", label: "Niente di visibile" },
        { value: "creamy", label: "Denso / cremoso / appiccicoso" },
        { value: "stretchy", label: "Trasparente / filante" },
      ],
      cervicalMucus: [
        { value: "none", label: "Nessuno" },
        { value: "dry", label: "Secco" },
        { value: "moist", label: "Umido" },
        { value: "creamy", label: "Cremoso" },
        { value: "eggwhite", label: "Di tipo picco" },
      ],
      lhTest: [
        { value: "none", label: "Nessun test" },
        { value: "negative", label: "Negativo" },
        { value: "high", label: "Alto" },
        { value: "peak", label: "Picco" },
      ],
      bbtSite: [
        { value: "none", label: "Non indicato" },
        { value: "oral", label: "Orale" },
        { value: "vaginal", label: "Vaginale" },
        { value: "rectal", label: "Rettale" },
        { value: "axillary", label: "Ascellare" },
      ],
      pregnancyTest: [
        { value: "none", label: "Nessun test" },
        { value: "negative", label: "Negativo" },
        { value: "positive", label: "Positivo" },
      ],
      cycleFactors: {
        stress: { label: "Stress", icon: "⚡" },
        illness: { label: "Malattia", icon: "🤒" },
        travel: { label: "Viaggio", icon: "✈️" },
        sleep_disruption: { label: "Disturbi del sonno", icon: "🌙" },
        medication_change: { label: "Cambio di farmaco", icon: "💊" },
        alcohol: { label: "Alcol", icon: "🍷" },
      },
    },
  },
  da: dayLogCopyDa,
  ms: dayLogCopyMs,
  de: dayLogCopyDe,
  fr: dayLogCopyFr,
};

export function getDayLogCopy(language: string | null | undefined) {
  return dayLogCopyCatalog[resolveCopyLanguage(language)];
}
