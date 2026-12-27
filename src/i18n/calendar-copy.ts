import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

const calendarCopyEn = {
  title: "Calendar",
  prev: "Prev",
  next: "Next",
  today: "Today",
  dayEditorTitle: "Day details",
  dayEditorSubtitle: "Daily log",
  noEntry: "No entry for this day yet.",
  addEntry: "Add entry",
  editEntry: "Edit entry",
  doneEdit: "Done",
  futureEntryWarning:
    "This is a future date. Entries logged in advance may affect prediction accuracy.",
  farFutureMarkRefused:
    "A period day or a pregnancy test can be recorded up to 2 days ahead.",
  dismissNotice: "Dismiss notice",
  predictionModeIrregular:
    "Irregular cycle mode is on. Ovumcy still shows predictions here, but they should be read as approximate guidance rather than exact dates.",
  predictionModeUnpredictable:
    "Facts-only mode is on. Calendar predictions are off, so this screen shows recorded facts and saved markers only.",
  predictionPregnancyPaused:
    "Pregnancy tracking is active. Calendar predictions are paused, so this screen shows recorded facts and saved markers only.",
  predictionAwaitingCycleStart:
    "No cycle start is logged yet, so the calendar shows no predictions. Open the day your last period started and tap \"Mark new cycle start\".",
  calendarMeaning: "What this day means",
  calendarMarkers: "Extra markers",
  periodDayYes: "Yes",
  periodDayNo: "No",
  noData: "-",
  legendGuide:
    "The cell style shows the day type. Saved markers appear inside the cell.",
  stateHints: {
    neutral: "No recorded or predicted event is attached to this day yet.",
    recordedPeriod:
      "You marked this as a factual period day, so predictions recalculate around it.",
    predictedPeriod:
      "This lighter range is predicted from your cycle settings and recorded history.",
    lowProbability:
      "This day comes before the estimated fertile window.",
    fertilityEdge: "This day falls within the estimated fertile window.",
    fertilityPeak:
      "This day is one of the days just before the estimated ovulation day.",
    ovulation: "This is the predicted ovulation day based on the current cycle model.",
    ovulationTentative:
      "This is a possible ovulation day without temperature confirmation.",
    loggedEntry: "You already saved a local entry for this day.",
  },
  legend: {
    meaningTitle: "Day styles",
    markersTitle: "Your markers",
    recordedPeriod: "Logged period",
    predictedPeriod: "Predicted period",
    lowProbability: "Before the fertile window (estimate)",
    fertilityEdge: "Fertile window (estimate)",
    fertilityPeak: "Days before ovulation (estimate)",
    ovulation: "Ovulation day (estimate)",
    ovulationTentative: "Possible ovulation day",
    loggedEntry: "Logged entry",
    sexLogged: "Intimacy logged",
    today: "Today",
  },
  // The legend's visible captions (web calendar.legend_short.*); the full
  // wording above stays the entry's screen-reader label.
  legendShort: {
    recordedPeriod: "Period",
    predictedPeriod: "Cycle start",
    lowProbability: "Before the window",
    fertilityEdge: "Fertile window",
    fertilityPeak: "Before ovulation",
    ovulation: "Ovulation",
    ovulationUnconfirmed: "dash: not yet confirmed",
    loggedEntry: "Logged",
  },
} as const;

type CalendarCopy = WidenLiteral<typeof calendarCopyEn>;

const calendarCopyDe: CalendarCopy = {
  title: "Kalender",
  prev: "Zurück",
  next: "Weiter",
  today: "Heute",
  dayEditorTitle: "Tagesdetails",
  dayEditorSubtitle: "Tagesprotokoll",
  noEntry: "Für diesen Tag gibt es noch keinen Eintrag.",
  addEntry: "Eintrag hinzufügen",
  editEntry: "Eintrag bearbeiten",
  doneEdit: "Fertig",
  futureEntryWarning:
    "Dies ist ein zukünftiges Datum. Vorab eingetragene Daten können die Vorhersagegenauigkeit beeinflussen.",
  farFutureMarkRefused:
    "Periodentage und Schwangerschaftstests lassen sich höchstens 2 Tage im Voraus eintragen.",
  dismissNotice: "Hinweis schließen",
  predictionModeIrregular:
    "Der Modus für unregelmäßige Zyklen ist aktiv. Ovumcy zeigt hier weiterhin Vorhersagen an, aber sie sollten als ungefähre Orientierung und nicht als exakte Daten gelesen werden.",
  predictionModeUnpredictable:
    "Der Modus „Nur Fakten“ ist aktiv. Kalender-Vorhersagen sind ausgeschaltet, daher zeigt dieser Bildschirm nur erfasste Fakten und gespeicherte Marker.",
  predictionPregnancyPaused:
    "Das Schwangerschafts-Tracking ist aktiv. Kalender-Vorhersagen sind pausiert, daher zeigt dieser Bildschirm nur erfasste Fakten und gespeicherte Marker.",
  predictionAwaitingCycleStart:
    "Es ist noch kein Zyklusbeginn erfasst, daher zeigt der Kalender keine Vorhersagen. Öffnen Sie den Tag, an dem Ihre letzte Periode begann, und tippen Sie auf „Neuen Zyklusbeginn markieren“.",
  calendarMeaning: "Was dieser Tag bedeutet",
  calendarMarkers: "Zusätzliche Marker",
  periodDayYes: "Ja",
  periodDayNo: "Nein",
  noData: "-",
  legendGuide:
    "Der Zellstil zeigt den Tagestyp. Gespeicherte Marker erscheinen innerhalb der Zelle.",
  stateHints: {
    neutral: "Diesem Tag ist noch kein erfasstes oder vorhergesagtes Ereignis zugeordnet.",
    recordedPeriod:
      "Sie haben diesen Tag als tatsächlichen Periodentag markiert. Die Vorhersagen werden darum neu berechnet.",
    predictedPeriod:
      "Dieser hellere Bereich wird aus Ihren Zykluseinstellungen und Ihrem Verlauf vorhergesagt.",
    lowProbability:
      "Dieser Tag liegt vor dem geschätzten fruchtbaren Fenster.",
    fertilityEdge: "Dieser Tag liegt im geschätzten fruchtbaren Fenster.",
    fertilityPeak:
      "Dieser Tag gehört zu den Tagen kurz vor dem geschätzten Eisprungtag.",
    ovulation:
      "Dies ist der vorhergesagte Eisprungtag auf Basis des aktuellen Zyklusmodells.",
    ovulationTentative:
      "Dies ist ein möglicher Eisprungtag ohne Temperaturbestätigung.",
    loggedEntry: "Für diesen Tag ist bereits ein lokaler Eintrag gespeichert.",
  },
  legend: {
    meaningTitle: "Tagesstile",
    markersTitle: "Ihre Marker",
    recordedPeriod: "Erfasste Periode",
    predictedPeriod: "Vorhergesagte Periode",
    lowProbability: "Vor dem fruchtbaren Fenster (Schätzung)",
    fertilityEdge: "Fruchtbares Fenster (Schätzung)",
    fertilityPeak: "Tage vor dem Eisprung (Schätzung)",
    ovulation: "Eisprungtag (Schätzung)",
    ovulationTentative: "Möglicher Eisprungtag",
    loggedEntry: "Eintrag gespeichert",
    sexLogged: "Intimität erfasst",
    today: "Heute",
  },
  legendShort: {
    recordedPeriod: "Periode",
    predictedPeriod: "Zyklusbeginn",
    lowProbability: "Vor dem Fenster",
    fertilityEdge: "Fruchtbares Fenster",
    fertilityPeak: "Vor dem Eisprung",
    ovulation: "Eisprung",
    ovulationUnconfirmed: "Strich: noch nicht bestätigt",
    loggedEntry: "Eintrag vorhanden",
  },
};

const calendarCopyFr: CalendarCopy = {
  title: "Calendrier",
  prev: "Préc.",
  next: "Suiv.",
  today: "Aujourd'hui",
  dayEditorTitle: "Détails du jour",
  dayEditorSubtitle: "Journal quotidien",
  noEntry: "Il n'y a pas encore d'entrée pour ce jour.",
  addEntry: "Ajouter une entrée",
  editEntry: "Modifier l'entrée",
  doneEdit: "Terminé",
  futureEntryWarning:
    "Cette date est dans le futur. Les entrées ajoutées à l'avance peuvent affecter la précision des prédictions.",
  farFutureMarkRefused:
    "Un jour de règles ou un test de grossesse peut être saisi au plus 2 jours à l'avance.",
  dismissNotice: "Fermer l'avis",
  predictionModeIrregular:
    "Le mode cycle irrégulier est activé. Ovumcy affiche encore des prédictions ici, mais elles doivent être lues comme une indication approximative et non comme des dates exactes.",
  predictionModeUnpredictable:
    "Le mode « Seulement les faits » est activé. Les prédictions du calendrier sont désactivées, donc cet écran n'affiche que les faits enregistrés et les marqueurs sauvegardés.",
  predictionPregnancyPaused:
    "Le suivi de grossesse est actif. Les prédictions du calendrier sont en pause, donc cet écran n'affiche que les faits enregistrés et les marqueurs sauvegardés.",
  predictionAwaitingCycleStart:
    "Aucun début de cycle n'est encore enregistré, donc le calendrier n'affiche aucune prédiction. Ouvrez le jour où vos dernières règles ont commencé et touchez « Marquer un nouveau début de cycle ».",
  calendarMeaning: "Ce que signifie ce jour",
  calendarMarkers: "Marqueurs supplémentaires",
  periodDayYes: "Oui",
  periodDayNo: "Non",
  noData: "-",
  legendGuide:
    "Le style de la case montre le type de jour. Les marqueurs enregistrés apparaissent dans la case.",
  stateHints: {
    neutral:
      "Aucun événement enregistré ou prédit n'est encore associé à cette journée.",
    recordedPeriod:
      "Vous avez marqué ce jour comme un vrai jour de règles. Les prédictions sont recalculées autour de lui.",
    predictedPeriod:
      "Cette zone plus claire est prédite à partir de vos réglages de cycle et de votre historique.",
    lowProbability:
      "Ce jour précède la fenêtre fertile estimée.",
    fertilityEdge:
      "Ce jour se situe dans la fenêtre fertile estimée.",
    fertilityPeak:
      "Ce jour fait partie des jours qui précèdent le jour d'ovulation estimé.",
    ovulation:
      "C'est le jour d'ovulation prédit selon le modèle actuel du cycle.",
    ovulationTentative:
      "C'est un jour d'ovulation possible sans confirmation thermique.",
    loggedEntry: "Vous avez déjà enregistré une entrée locale pour cette journée.",
  },
  legend: {
    meaningTitle: "Styles de jour",
    markersTitle: "Vos marqueurs",
    recordedPeriod: "Règles enregistrées",
    predictedPeriod: "Règles prévues",
    lowProbability: "Avant la fenêtre fertile (estimation)",
    fertilityEdge: "Fenêtre fertile (estimation)",
    fertilityPeak: "Jours avant l'ovulation (estimation)",
    ovulation: "Jour d'ovulation (estimation)",
    ovulationTentative: "Jour d'ovulation possible",
    loggedEntry: "Entrée enregistrée",
    sexLogged: "Intimité enregistrée",
    today: "Aujourd'hui",
  },
  legendShort: {
    recordedPeriod: "Règles",
    predictedPeriod: "Début du cycle",
    lowProbability: "Avant la fenêtre",
    fertilityEdge: "Fenêtre fertile",
    fertilityPeak: "Avant l'ovulation",
    ovulation: "Ovulation",
    ovulationUnconfirmed: "tiret : pas encore confirmée",
    loggedEntry: "Saisie faite",
  },
};

const calendarCopyCatalog: Record<InterfaceLanguage, CalendarCopy> = {
  en: calendarCopyEn,
  ru: {
    title: "Календарь",
    prev: "Назад",
    next: "Вперёд",
    today: "Сегодня",
    dayEditorTitle: "Детали дня",
    dayEditorSubtitle: "Дневная запись",
    noEntry: "Для этого дня записи пока нет.",
    addEntry: "Добавить запись",
    editEntry: "Изменить запись",
    doneEdit: "Готово",
    futureEntryWarning:
      "Это будущая дата. Записи, добавленные заранее, могут повлиять на точность прогнозов.",
    farFutureMarkRefused:
      "День месячных или тест на беременность можно отметить не более чем на 2 дня вперёд.",
    dismissNotice: "Скрыть уведомление",
    predictionModeIrregular:
      "Включён режим нерегулярного цикла. Ovumcy всё ещё показывает прогнозы, но здесь их нужно читать как приблизительный ориентир, а не как точные даты.",
    predictionModeUnpredictable:
      "Включён режим «Только факты». Прогнозы в календаре выключены, поэтому экран показывает только записанные факты и сохранённые отметки.",
    predictionPregnancyPaused:
      "Отслеживание беременности активно. Прогнозы в календаре приостановлены, поэтому экран показывает только записанные факты и сохранённые отметки.",
    predictionAwaitingCycleStart:
      "Начало цикла ещё не отмечено, поэтому календарь не показывает прогнозов. Откройте день, когда начались последние месячные, и нажмите «Отметить новое начало цикла».",
    calendarMeaning: "Что означает этот день",
    calendarMarkers: "Дополнительные отметки",
    periodDayYes: "Да",
    periodDayNo: "Нет",
    noData: "—",
    legendGuide:
      "Стиль ячейки показывает тип дня. Сохранённые отметки появляются внутри ячейки.",
    stateHints: {
      neutral: "Для этого дня пока нет ни записи, ни прогноза.",
      recordedPeriod:
        "Вы отметили этот день вручную как день месячных, поэтому прогноз пересчитывается с его учётом.",
      predictedPeriod:
        "Этот более светлый диапазон — прогноз по настройкам цикла и Вашей истории.",
      lowProbability:
        "Этот день предшествует ориентировочному фертильному окну.",
      fertilityEdge: "Этот день попадает в ориентировочное фертильное окно.",
      fertilityPeak:
        "Этот день входит в дни непосредственно перед ориентировочным днём овуляции.",
      ovulation: "Это предполагаемый день овуляции по текущей модели цикла.",
      ovulationTentative:
        "Это возможный день овуляции без подтверждения по температуре.",
      loggedEntry: "Для этого дня уже сохранена локальная запись.",
    },
    legend: {
      meaningTitle: "Стили дней",
      markersTitle: "Ваши отметки",
      recordedPeriod: "Месячные (записано)",
      predictedPeriod: "Прогноз: дни месячных",
      lowProbability: "До фертильного окна (оценка)",
      fertilityEdge: "Фертильное окно (оценка)",
      fertilityPeak: "Дни перед овуляцией (оценка)",
      ovulation: "Предполагаемая овуляция",
      ovulationTentative: "Возможный день овуляции",
      loggedEntry: "Есть запись",
      sexLogged: "Секс",
      today: "Сегодня",
    },
    legendShort: {
      recordedPeriod: "Месячные",
      predictedPeriod: "Начало цикла",
      lowProbability: "Перед окном",
      fertilityEdge: "Фертильное окно",
      fertilityPeak: "Перед овуляцией",
      ovulation: "Овуляция",
      ovulationUnconfirmed: "штрих — ещё не подтверждена",
      loggedEntry: "Есть запись",
    },
  },
  es: {
    title: "Calendario",
    prev: "Anterior",
    next: "Siguiente",
    today: "Hoy",
    dayEditorTitle: "Detalles del día",
    dayEditorSubtitle: "Registro diario",
    noEntry: "Todavía no hay registro para este día.",
    addEntry: "Añadir registro",
    editEntry: "Editar registro",
    doneEdit: "Listo",
    futureEntryWarning:
      "Esta es una fecha futura. Las entradas registradas por adelantado pueden afectar a la precisión de las predicciones.",
    farFutureMarkRefused:
      "Un día de período o una prueba de embarazo se puede registrar con 2 días de antelación como máximo.",
    dismissNotice: "Cerrar aviso",
    predictionModeIrregular:
      "El modo de ciclo irregular está activo. Ovumcy seguirá mostrando predicciones aquí, pero deben leerse como una guía aproximada y no como fechas exactas.",
    predictionModeUnpredictable:
      "El modo «Solo hechos» está activo. Las predicciones del calendario están desactivadas, así que esta pantalla muestra solo hechos registrados y marcadores guardados.",
    predictionPregnancyPaused:
      "El seguimiento del embarazo está activo. Las predicciones del calendario están en pausa, así que esta pantalla muestra solo hechos registrados y marcadores guardados.",
    predictionAwaitingCycleStart:
      "Todavía no hay ningún inicio de ciclo registrado, así que el calendario no muestra predicciones. Abre el día en que empezó tu último periodo y toca «Marcar nuevo inicio de ciclo».",
    calendarMeaning: "Qué significa este día",
    calendarMarkers: "Marcadores extra",
    periodDayYes: "Sí",
    periodDayNo: "No",
    noData: "-",
    legendGuide:
      "El estilo de la celda muestra el tipo de día. Los marcadores guardados aparecen dentro de la celda.",
    stateHints: {
      neutral: "Todavía no hay un evento registrado ni previsto para este día.",
      recordedPeriod:
        "Marcaste este día manualmente como período, así que las predicciones se recalculan alrededor de él.",
      predictedPeriod:
        "Este rango más claro se predice a partir de tus ajustes del ciclo y del historial guardado.",
      lowProbability:
        "Este día es anterior a la ventana fértil estimada.",
      fertilityEdge: "Este día está dentro de la ventana fértil estimada.",
      fertilityPeak:
        "Este día es uno de los días justo antes del día de ovulación estimado.",
      ovulation:
        "Este es el día de ovulación previsto según el modelo actual del ciclo.",
      ovulationTentative:
        "Este es un posible día de ovulación sin confirmación térmica.",
      loggedEntry: "Ya guardaste un registro local para este día.",
    },
    legend: {
      meaningTitle: "Estilos de día",
      markersTitle: "Tus marcadores",
      recordedPeriod: "Período registrado",
      predictedPeriod: "Período previsto",
      lowProbability: "Antes de la ventana fértil (estimación)",
      fertilityEdge: "Ventana fértil (estimación)",
      fertilityPeak: "Días antes de la ovulación (estimación)",
      ovulation: "Día de ovulación (estimación)",
      ovulationTentative: "Posible día de ovulación",
      loggedEntry: "Registro guardado",
      sexLogged: "Intimidad registrada",
      today: "Hoy",
    },
    legendShort: {
      recordedPeriod: "Menstruación",
      predictedPeriod: "Inicio del ciclo",
      lowProbability: "Antes de la ventana",
      fertilityEdge: "Ventana fértil",
      fertilityPeak: "Antes de la ovulación",
      ovulation: "Ovulación",
      ovulationUnconfirmed: "trazo: aún sin confirmar",
      loggedEntry: "Con registro",
    },
  },
  it: {
    title: "Calendario",
    prev: "Prec.",
    next: "Succ.",
    today: "Oggi",
    dayEditorTitle: "Dettagli del giorno",
    dayEditorSubtitle: "Registro giornaliero",
    noEntry: "Nessuna voce per questo giorno.",
    addEntry: "Aggiungi voce",
    editEntry: "Modifica voce",
    doneEdit: "Fatto",
    futureEntryWarning:
      "Questa è una data futura. Le voci registrate in anticipo possono influenzare la precisione delle previsioni.",
    farFutureMarkRefused:
      "Un giorno di mestruazioni o un test di gravidanza si può registrare con al massimo 2 giorni di anticipo.",
    dismissNotice: "Chiudi avviso",
    predictionModeIrregular:
      "La modalità ciclo irregolare è attiva. Ovumcy mostra ancora le previsioni qui, ma vanno lette come un'indicazione approssimativa e non come date esatte.",
    predictionModeUnpredictable:
      "La modalità solo fatti è attiva. Le previsioni del calendario sono disattivate, quindi questa schermata mostra solo i fatti registrati e i marcatori salvati.",
    predictionPregnancyPaused:
      "Il monitoraggio della gravidanza è attivo. Le previsioni del calendario sono in pausa, quindi questa schermata mostra solo i fatti registrati e i marcatori salvati.",
    predictionAwaitingCycleStart:
      "Non è ancora registrato alcun inizio del ciclo, quindi il calendario non mostra previsioni. Apri il giorno in cui è iniziato l'ultimo ciclo mestruale e tocca «Segna inizio nuovo ciclo».",
    calendarMeaning: "Cosa significa questo giorno",
    calendarMarkers: "Marcatori aggiuntivi",
    periodDayYes: "Sì",
    periodDayNo: "No",
    noData: "-",
    legendGuide:
      "Lo stile della cella mostra il tipo di giorno. I marcatori salvati appaiono all'interno della cella.",
    stateHints: {
      neutral: "A questo giorno non è ancora associato alcun evento registrato o previsto.",
      recordedPeriod:
        "Hai segnato questo giorno come giorno di mestruazioni effettivo, quindi le previsioni vengono ricalcolate attorno ad esso.",
      predictedPeriod:
        "Questo intervallo più chiaro è previsto in base alle tue impostazioni del ciclo e alla cronologia registrata.",
      lowProbability:
        "Questo giorno precede la finestra fertile stimata.",
      fertilityEdge: "Questo giorno rientra nella finestra fertile stimata.",
      fertilityPeak:
        "Questo giorno è uno dei giorni subito prima del giorno di ovulazione stimato.",
      ovulation: "Questo è il giorno di ovulazione previsto in base al modello attuale del ciclo.",
      ovulationTentative:
        "Questo è un possibile giorno di ovulazione senza conferma della temperatura.",
      loggedEntry: "Hai già salvato una voce locale per questo giorno.",
    },
    legend: {
      meaningTitle: "Stili del giorno",
      markersTitle: "I tuoi marcatori",
      recordedPeriod: "Mestruazioni registrate",
      predictedPeriod: "Mestruazioni previste",
      lowProbability: "Prima della finestra fertile (stima)",
      fertilityEdge: "Finestra fertile (stima)",
      fertilityPeak: "Giorni prima dell'ovulazione (stima)",
      ovulation: "Giorno di ovulazione (stima)",
      ovulationTentative: "Possibile giorno di ovulazione",
      loggedEntry: "Voce registrata",
      sexLogged: "Intimità registrata",
      today: "Oggi",
    },
    legendShort: {
      recordedPeriod: "Mestruazioni",
      predictedPeriod: "Inizio del ciclo",
      lowProbability: "Prima della finestra",
      fertilityEdge: "Finestra fertile",
      fertilityPeak: "Prima dell'ovulazione",
      ovulation: "Ovulazione",
      ovulationUnconfirmed: "tratteggio: non ancora confermata",
      loggedEntry: "Con registrazione",
    },
  },
  da: {
    title: "Kalender",
    prev: "Forrige",
    next: "Næste",
    today: "I dag",
    dayEditorTitle: "Dagens detaljer",
    dayEditorSubtitle: "Dagbog",
    noEntry: "Der er endnu ingen registrering for denne dag.",
    addEntry: "Tilføj registrering",
    editEntry: "Redigér registrering",
    doneEdit: "Færdig",
    futureEntryWarning:
      "Det er en dato i fremtiden. Registreringer, du laver i forvejen, kan gøre forudsigelserne mindre præcise.",
    farFutureMarkRefused:
      "En menstruationsdag eller en graviditetstest kan højst registreres 2 dage frem.",
    dismissNotice: "Luk besked",
    predictionModeIrregular:
      "Tilstanden for uregelmæssig cyklus er slået til. Ovumcy viser stadig forudsigelser her, men de skal læses som en omtrentlig vejledning og ikke som nøjagtige datoer.",
    predictionModeUnpredictable:
      "Tilstanden kun fakta er slået til. Forudsigelserne i kalenderen er slået fra, så denne skærm viser kun registrerede fakta og gemte markeringer.",
    predictionPregnancyPaused:
      "Graviditetsregistrering er aktiv. Forudsigelserne i kalenderen er sat på pause, så denne skærm viser kun registrerede fakta og gemte markeringer.",
    predictionAwaitingCycleStart:
      "Der er endnu ikke registreret nogen cyklusstart, så kalenderen viser ingen forudsigelser. Åbn den dag, hvor din seneste menstruation begyndte, og tryk på “Markér ny cyklusstart”.",
    calendarMeaning: "Hvad denne dag betyder",
    calendarMarkers: "Ekstra markeringer",
    periodDayYes: "Ja",
    periodDayNo: "Nej",
    noData: "-",
    legendGuide:
      "Cellens stil viser dagens type. Gemte markeringer vises inde i cellen.",
    stateHints: {
      neutral: "Der er endnu ikke knyttet nogen registreret eller forudsagt hændelse til denne dag.",
      recordedPeriod:
        "Du har markeret denne dag som en faktisk menstruationsdag, så forudsigelserne bliver beregnet om omkring den.",
      predictedPeriod:
        "Dette lysere område er forudsagt ud fra dine cyklusindstillinger og din registrerede historik.",
      lowProbability:
        "Denne dag ligger før det estimerede frugtbare vindue.",
      fertilityEdge: "Denne dag ligger i det estimerede frugtbare vindue.",
      fertilityPeak:
        "Denne dag er en af dagene lige før den estimerede ægløsningsdag.",
      ovulation: "Det er den forudsagte ægløsningsdag ud fra den nuværende cyklusmodel.",
      ovulationTentative:
        "Det er en mulig ægløsningsdag uden bekræftelse fra temperaturen.",
      loggedEntry: "Du har allerede gemt en lokal registrering for denne dag.",
    },
    legend: {
      meaningTitle: "Dagstyper",
      markersTitle: "Dine markeringer",
      recordedPeriod: "Registreret menstruation",
      predictedPeriod: "Forventet menstruation",
      lowProbability: "Før det frugtbare vindue (estimat)",
      fertilityEdge: "Frugtbart vindue (estimat)",
      fertilityPeak: "Dage før ægløsning (estimat)",
      ovulation: "Ægløsningsdag (estimat)",
      ovulationTentative: "Mulig ægløsningsdag",
      loggedEntry: "Registrering",
      sexLogged: "Intimitet registreret",
      today: "I dag",
    },
    legendShort: {
      recordedPeriod: "Menstruation",
      predictedPeriod: "Cyklusstart",
      lowProbability: "Før vinduet",
      fertilityEdge: "Frugtbart vindue",
      fertilityPeak: "Før ægløsning",
      ovulation: "Ægløsning",
      ovulationUnconfirmed: "streg: endnu ikke bekræftet",
      loggedEntry: "Registreret",
    },
  },
  ms: {
    title: "Kalendar",
    prev: "Sebelumnya",
    next: "Seterusnya",
    today: "Hari ini",
    dayEditorTitle: "Butiran hari",
    dayEditorSubtitle: "Log harian",
    noEntry: "Belum ada entri untuk hari ini.",
    addEntry: "Tambah entri",
    editEntry: "Edit entri",
    doneEdit: "Selesai",
    futureEntryWarning:
      "Ini ialah tarikh akan datang. Entri yang direkodkan lebih awal boleh menjejaskan ketepatan ramalan.",
    farFutureMarkRefused:
      "Hari haid atau ujian kehamilan boleh direkodkan selebih-lebihnya 2 hari ke hadapan.",
    dismissNotice: "Tutup notis",
    predictionModeIrregular:
      "Mod kitaran tidak teratur dihidupkan. Ovumcy masih memaparkan ramalan di sini, tetapi ramalan itu perlu dibaca sebagai panduan anggaran, bukan tarikh yang tepat.",
    predictionModeUnpredictable:
      "Mod fakta sahaja dihidupkan. Ramalan kalendar dimatikan, jadi skrin ini hanya memaparkan fakta yang direkodkan dan penanda yang disimpan.",
    predictionPregnancyPaused:
      "Penjejakan kehamilan aktif. Ramalan kalendar dijeda, jadi skrin ini hanya memaparkan fakta yang direkodkan dan penanda yang disimpan.",
    predictionAwaitingCycleStart:
      "Belum ada permulaan kitaran direkodkan, jadi kalendar tidak memaparkan sebarang ramalan. Buka hari haid terakhir anda bermula dan ketik \"Tanda permulaan kitaran baharu\".",
    calendarMeaning: "Maksud hari ini",
    calendarMarkers: "Penanda tambahan",
    periodDayYes: "Ya",
    periodDayNo: "Tidak",
    noData: "-",
    legendGuide:
      "Gaya sel menunjukkan jenis hari. Penanda yang disimpan dipaparkan di dalam sel.",
    stateHints: {
      neutral: "Belum ada peristiwa yang direkodkan atau dijangka dikaitkan dengan hari ini.",
      recordedPeriod:
        "Anda menandakan hari ini sebagai hari haid sebenar, jadi ramalan dikira semula berdasarkannya.",
      predictedPeriod:
        "Julat yang lebih cerah ini dijangka berdasarkan tetapan kitaran dan sejarah rekod anda.",
      lowProbability:
        "Hari ini sebelum anggaran tempoh subur.",
      fertilityEdge: "Hari ini berada dalam anggaran tempoh subur.",
      fertilityPeak:
        "Hari ini salah satu hari sejurus sebelum anggaran hari ovulasi.",
      ovulation: "Ini ialah hari ovulasi yang dijangka berdasarkan model kitaran semasa.",
      ovulationTentative:
        "Ini mungkin hari ovulasi tanpa pengesahan suhu.",
      loggedEntry: "Anda sudah menyimpan entri setempat untuk hari ini.",
    },
    legend: {
      meaningTitle: "Gaya hari",
      markersTitle: "Penanda anda",
      recordedPeriod: "Haid direkodkan",
      predictedPeriod: "Haid dijangka",
      lowProbability: "Sebelum tempoh subur (anggaran)",
      fertilityEdge: "Tempoh subur (anggaran)",
      fertilityPeak: "Hari sebelum ovulasi (anggaran)",
      ovulation: "Hari ovulasi (anggaran)",
      ovulationTentative: "Kemungkinan hari ovulasi",
      loggedEntry: "Entri direkodkan",
      sexLogged: "Keintiman direkodkan",
      today: "Hari ini",
    },
    legendShort: {
      recordedPeriod: "Haid",
      predictedPeriod: "Permulaan kitaran",
      lowProbability: "Sebelum tetingkap",
      fertilityEdge: "Tempoh subur",
      fertilityPeak: "Sebelum ovulasi",
      ovulation: "Ovulasi",
      ovulationUnconfirmed: "garis putus: belum disahkan",
      loggedEntry: "Ada catatan",
    },
  },
  de: calendarCopyDe,
  fr: calendarCopyFr,
};

export function getCalendarCopy(language: string | null | undefined) {
  return calendarCopyCatalog[resolveCopyLanguage(language)];
}
