import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

const appCopyEn = {
  appInfo: {
    name: "Ovumcy",
    tagline: "Local-first cycle tracking for iOS and Android.",
  },
  onboarding: {
    progress: {
      step1: "Step 1 of 2",
      step2: "Step 2 of 2",
    },
    buttons: {
      back: "Back",
      next: "Next",
      finish: "Finish",
      skip: "Skip this question",
    },
    step1: {
      title: "When did your last period start?",
      subtitle: "Choose a date from the last 60 days.",
      day1Tip: "Day 1 is the first day of full flow, not spotting.",
      dismissTip: "Dismiss note",
        today: "Today",
        yesterday: "Yesterday",
        twoDaysAgo: "2 days ago",
        datePlaceholder: "dd.mm.yyyy",
        selectedDate: "Selected date",
        privacyNotice:
          "Everything you enter is stored on this device. No account, no tracking.",
        privacyNoticeLink: "Privacy notice",
        skipDate: "I don't remember — I'll add it later",
        skipHint: "Not sure of the date? Skip it and add it later in Settings; estimates start once you have.",
        previousMonth: "Previous month",
        nextMonth: "Next month",
    },
    step2: {
      changeLater: "You can change these values later in Settings.",
      decrease: "Decrease: %s",
      increase: "Increase: %s",
      title: "Set up cycle parameters",
      cycleLength: "Typical cycle length",
      daysShort: "d",
      cycleLengthHint:
        "Move the slider to the cycle length you usually see from one period start to the next. A common baseline is about 21-35 days.",
      periodLength: "Period duration",
      periodLengthHint:
        "This is the number of days with actual period flow, not spotting before it starts.",
      errorIncompatible:
        "Period duration is incompatible with cycle length. Menstruation cannot take up almost the whole cycle.",
      warningApproximate:
        "With these values, ovulation cannot be calculated reliably. Prediction will be approximate.",
      infoAdjusted:
        "Period length was adjusted automatically so at least 10 days remain before the next cycle.",
      infoPeriodLong:
        "A duration above 8 days may indicate cycle irregularities; please discuss with a doctor.",
      infoCycleLong:
        "A cycle longer than 45 days is less common; please discuss with a doctor.",
      infoCycleShort:
        "A cycle shorter than 24 days is less common; please discuss with a doctor.",
      autoPeriodFill: "Auto-mark period days",
      autoPeriodFillHint:
        "When enabled, marking the first day auto-fills the next days based on your period length.",
      predictionMode: "How predictable is your cycle?",
      predictionModeHint: "Choose the option that sounds most like you.",
      predictionModeRegular: "Usually regular",
      predictionModeRegularHint: "Show usual predictions.",
      predictionModeIrregular: "Usually irregular",
      predictionModeIrregularHint: "Show approximate dates.",
      predictionModeFactsOnly: "No predictions",
      predictionModeFactsOnlyHint: "Show your records only.",
      usageGoal: "Why are you using Ovumcy?",
      usageGoalHint:
        "Optional. This changes UI emphasis only, not the prediction algorithm.",
    },
    usageGoal: {
      avoidPregnancy: "Avoid pregnancy",
      tryingToConceive: "Trying to conceive",
      health: "General cycle tracking",
    },
    errors: {
      dateRequired: "Please select a date.",
      dismissError: "Dismiss error",
      invalidLastPeriodStart: "Please select a valid last period start date.",
      lastPeriodRange: "Choose a date within the last 60 days.",
      generic: "Failed to save onboarding data. Please try again.",
    },
    loading: "Loading your local setup…",
  },
} as const;

type AppCopy = WidenLiteral<typeof appCopyEn>;

const appCopyDe: AppCopy = {
  appInfo: {
    name: "Ovumcy",
    tagline: "Lokales Zyklus-Tracking für iOS und Android.",
  },
  onboarding: {
    progress: {
      step1: "Schritt 1 von 2",
      step2: "Schritt 2 von 2",
    },
    buttons: {
      back: "Zurück",
      next: "Weiter",
      finish: "Fertig",
      skip: "Diese Frage überspringen",
    },
    step1: {
      title: "Wann hat Ihre letzte Periode begonnen?",
      subtitle: "Wählen Sie ein Datum aus den letzten 60 Tagen.",
      day1Tip: "Tag 1 ist der erste Tag mit voller Blutung, nicht Schmierblutung.",
      dismissTip: "Hinweis schließen",
      today: "Heute",
      yesterday: "Gestern",
      twoDaysAgo: "Vor 2 Tagen",
      datePlaceholder: "tt.mm.jjjj",
      selectedDate: "Ausgewähltes Datum",
      privacyNotice:
        "Alles, was Sie eingeben, bleibt auf diesem Gerät. Kein Konto, kein Tracking.",
      privacyNoticeLink: "Datenschutzhinweis",
      skipDate: "Ich weiß es nicht mehr — ich trage es später ein",
      skipHint: "Sie sind sich beim Datum nicht sicher? Überspringen Sie es und tragen Sie es später in den Einstellungen ein; Schätzungen gibt es, sobald Sie es getan haben.",
      previousMonth: "Vorheriger Monat",
      nextMonth: "Nächster Monat",
    },
    step2: {
      changeLater: "Sie können diese Werte später in den Einstellungen ändern.",
      decrease: "Verringern: %s",
      increase: "Erhöhen: %s",
      title: "Zyklusparameter einrichten",
      cycleLength: "Übliche Zykluslänge",
      daysShort: "T",
      cycleLengthHint:
        "Stellen Sie den Regler auf die Zykluslänge ein, die Sie normalerweise vom Beginn einer Periode bis zum Beginn der nächsten sehen. Ein häufiger Ausgangswert liegt bei etwa 21 bis 35 Tagen.",
      periodLength: "Periodendauer",
      periodLengthHint:
        "Das ist die Anzahl der Tage mit echter Blutung, nicht mit Schmierblutung davor.",
      errorIncompatible:
        "Die Periodendauer passt nicht zur Zykluslänge. Die Menstruation kann nicht fast den ganzen Zyklus einnehmen.",
      warningApproximate:
        "Mit diesen Werten lässt sich der Eisprung nicht zuverlässig berechnen. Die Vorhersage wird nur ungefähr sein.",
      infoAdjusted:
        "Die Periodendauer wurde automatisch angepasst, damit mindestens 10 Tage bis zum nächsten Zyklus bleiben.",
      infoPeriodLong:
        "Eine Dauer von mehr als 8 Tagen kann auf Zyklusunregelmäßigkeiten hinweisen. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
      infoCycleLong:
        "Ein Zyklus von mehr als 45 Tagen ist seltener. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
      infoCycleShort:
        "Ein Zyklus unter 24 Tagen ist seltener. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
      autoPeriodFill: "Periodentage automatisch markieren",
      autoPeriodFillHint:
        "Wenn diese Option aktiviert ist, füllt das Markieren des ersten Tages die folgenden Tage automatisch auf Basis Ihrer Periodendauer aus.",
      predictionMode: "Wie vorhersagbar ist Ihr Zyklus?",
      predictionModeHint: "Wählen Sie die Option, die am ehesten zu Ihnen passt.",
      predictionModeRegular: "Meist regelmäßig",
      predictionModeRegularHint: "Normale Vorhersagen anzeigen.",
      predictionModeIrregular: "Meist unregelmäßig",
      predictionModeIrregularHint: "Ungefähre Daten anzeigen.",
      predictionModeFactsOnly: "Keine Vorhersagen",
      predictionModeFactsOnlyHint: "Nur Ihre Einträge anzeigen.",
      usageGoal: "Wofür nutzen Sie Ovumcy?",
      usageGoalHint:
        "Optional. Das verändert nur die Betonung in der Oberfläche, nicht den Vorhersagealgorithmus.",
    },
    usageGoal: {
      avoidPregnancy: "Schwangerschaft vermeiden",
      tryingToConceive: "Schwanger werden",
      health: "Allgemeines Zyklus-Tracking",
    },
    errors: {
      dateRequired: "Bitte wählen Sie ein Datum aus.",
      dismissError: "Fehler schließen",
      invalidLastPeriodStart:
        "Bitte wählen Sie ein gültiges Startdatum für Ihre letzte Periode aus.",
      lastPeriodRange: "Wählen Sie ein Datum innerhalb der letzten 60 Tage aus.",
      generic:
        "Die Onboarding-Daten konnten nicht gespeichert werden. Bitte versuchen Sie es erneut.",
    },
    loading: "Ihre lokale Einrichtung wird geladen…",
  },
};

const appCopyFr: AppCopy = {
  appInfo: {
    name: "Ovumcy",
    tagline: "Suivi du cycle en local pour iOS et Android.",
  },
  onboarding: {
    progress: {
      step1: "Étape 1 sur 2",
      step2: "Étape 2 sur 2",
    },
    buttons: {
      back: "Retour",
      next: "Suivant",
      finish: "Terminer",
      skip: "Passer cette question",
    },
    step1: {
      title: "Quand vos dernières règles ont-elles commencé ?",
      subtitle: "Choisissez une date dans les 60 derniers jours.",
      day1Tip: "Le jour 1 est le premier jour de flux abondant, pas de spotting.",
      dismissTip: "Fermer la note",
      today: "Aujourd'hui",
      yesterday: "Hier",
      twoDaysAgo: "Il y a 2 jours",
      datePlaceholder: "jj.mm.aaaa",
      selectedDate: "Date sélectionnée",
      privacyNotice:
        "Tout ce que vous saisissez reste sur cet appareil. Sans compte, sans pistage.",
      privacyNoticeLink: "Avis de confidentialité",
      skipDate: "Je ne m'en souviens pas — je l'ajouterai plus tard",
      skipHint: "Vous ne vous souvenez pas de la date exacte ? Passez cette étape et ajoutez-la plus tard dans les Paramètres ; les estimations commenceront une fois la date saisie.",
      previousMonth: "Mois précédent",
      nextMonth: "Mois suivant",
    },
    step2: {
      changeLater: "Vous pourrez modifier ces valeurs plus tard dans les Paramètres.",
      decrease: "Diminuer : %s",
      increase: "Augmenter : %s",
      title: "Configurer les paramètres du cycle",
      cycleLength: "Durée habituelle du cycle",
      daysShort: "j",
      cycleLengthHint:
        "Déplacez le curseur vers la durée du cycle que vous observez habituellement entre le début d'une période et le début de la suivante. Une base fréquente se situe autour de 21 à 35 jours.",
      periodLength: "Durée des règles",
      periodLengthHint:
        "Il s'agit du nombre de jours avec un vrai flux, pas des légers saignements avant.",
      errorIncompatible:
        "La durée des règles n'est pas compatible avec la durée du cycle. Les règles ne peuvent pas occuper presque tout le cycle.",
      warningApproximate:
        "Avec ces valeurs, l'ovulation ne peut pas être calculée de façon fiable. La prédiction sera approximative.",
      infoAdjusted:
        "La durée des règles a été ajustée automatiquement pour qu'il reste au moins 10 jours avant le cycle suivant.",
      infoPeriodLong:
        "Une durée supérieure à 8 jours peut indiquer des irrégularités du cycle. Parlez-en avec un médecin.",
      infoCycleLong:
        "Un cycle de plus de 45 jours est moins courant. Parlez-en avec un médecin.",
      infoCycleShort:
        "Un cycle inférieur à 24 jours est moins courant. Parlez-en avec un médecin.",
      autoPeriodFill: "Marquer automatiquement les jours de règles",
      autoPeriodFillHint:
        "Quand cette option est activée, marquer le premier jour remplit automatiquement les jours suivants selon la durée de vos règles.",
      predictionMode: "À quel point votre cycle est-il prévisible ?",
      predictionModeHint: "Choisissez l'option qui vous correspond le mieux.",
      predictionModeRegular: "Plutôt régulier",
      predictionModeRegularHint: "Afficher les prédictions habituelles.",
      predictionModeIrregular: "Plutôt irrégulier",
      predictionModeIrregularHint: "Afficher des dates approximatives.",
      predictionModeFactsOnly: "Pas de prédictions",
      predictionModeFactsOnlyHint: "Afficher seulement vos enregistrements.",
      usageGoal: "Pourquoi utilisez-vous Ovumcy ?",
      usageGoalHint:
        "Optionnel. Cela change seulement l'accent mis dans l'interface, pas l'algorithme de prédiction.",
    },
    usageGoal: {
      avoidPregnancy: "Éviter une grossesse",
      tryingToConceive: "Essayer de concevoir",
      health: "Suivi général du cycle",
    },
    errors: {
      dateRequired: "Veuillez sélectionner une date.",
      dismissError: "Fermer l'erreur",
      invalidLastPeriodStart:
        "Veuillez sélectionner une date valide de début des dernières règles.",
      lastPeriodRange: "Choisissez une date dans les 60 derniers jours.",
      generic:
        "Impossible d'enregistrer les données de configuration. Réessayez.",
    },
    loading: "Chargement de votre configuration locale…",
  },
};

const appCopyCatalog: Record<InterfaceLanguage, AppCopy> = {
  en: appCopyEn,
  ru: {
    appInfo: {
      name: "Ovumcy",
      tagline: "Локальный календарь цикла для iOS и Android.",
    },
    onboarding: {
      progress: {
        step1: "Шаг 1 из 2",
        step2: "Шаг 2 из 2",
      },
      buttons: {
        back: "Назад",
        next: "Далее",
        finish: "Завершить",
        skip: "Пропустить этот вопрос",
      },
      step1: {
        title: "Когда начались последние месячные?",
        subtitle: "Выберите дату за последние 60 дней.",
        day1Tip: "День 1 — это первый день полноценного кровотечения, а не мажущих выделений.",
        dismissTip: "Скрыть подсказку",
        today: "Сегодня",
        yesterday: "Вчера",
        twoDaysAgo: "2 дня назад",
        datePlaceholder: "дд.мм.гггг",
        selectedDate: "Выбранная дата",
        privacyNotice:
          "Всё, что Вы вводите, хранится на этом устройстве. Без аккаунта и без слежки.",
        privacyNoticeLink: "Уведомление о конфиденциальности",
        skipDate: "Не помню — отмечу позже",
        skipHint: "Не уверены в дате? Пропустите её и добавьте позже в настройках; оценки появятся, как только Вы это сделаете.",
        previousMonth: "Предыдущий месяц",
        nextMonth: "Следующий месяц",
      },
      step2: {
        changeLater: "Значения можно изменить позже в настройках.",
        decrease: "Уменьшить: %s",
        increase: "Увеличить: %s",
        title: "Настройте параметры цикла",
        cycleLength: "Обычная длина цикла",
        daysShort: "д",
        cycleLengthHint:
          "Передвиньте ползунок к длине цикла от начала одних месячных до начала следующих. Часто ориентиром считают диапазон около 24-38 дней.",
        periodLength: "Длина месячных",
        periodLengthHint:
          "Это число дней с полноценным кровотечением, а не с мажущими выделениями до него.",
        errorIncompatible:
          "Длина месячных несовместима с длиной цикла. Месячные не могут занимать почти весь цикл.",
        warningApproximate:
          "С такими значениями овуляцию нельзя вычислить надёжно. Прогноз будет приблизительным.",
        infoAdjusted:
          "Длина месячных была автоматически ограничена, чтобы до следующего цикла оставалось минимум 10 дней.",
        infoPeriodLong:
          "Длительность более 8 дней может указывать на нерегулярность цикла; обсудите это с врачом.",
        infoCycleLong:
          "Цикл длиннее 45 дней встречается реже; обсудите это с врачом.",
        infoCycleShort:
          "Цикл короче 24 дней встречается реже; обсудите это с врачом.",
        autoPeriodFill: "Автоматически отмечать дни месячных",
        autoPeriodFillHint:
          "Когда опция включена, отметка первого дня автоматически заполнит следующие дни на основе длительности месячных.",
        predictionMode: "Насколько регулярен Ваш цикл?",
        predictionModeHint: "Выберите вариант, который Вам ближе.",
        predictionModeRegular: "Обычно регулярный",
        predictionModeRegularHint: "Показывать обычные прогнозы.",
        predictionModeIrregular: "Обычно нерегулярный",
        predictionModeIrregularHint: "Показывать примерные даты.",
        predictionModeFactsOnly: "Без прогнозов",
        predictionModeFactsOnlyHint: "Показывать только Ваши записи.",
        usageGoal: "Зачем Вы используете Ovumcy?",
        usageGoalHint:
          "Необязательно. Это меняет только акценты интерфейса, а не алгоритм прогноза.",
      },
      usageGoal: {
        avoidPregnancy: "Избежать беременности",
        tryingToConceive: "Планирую беременность",
        health: "Общее отслеживание цикла",
      },
      errors: {
        dateRequired: "Пожалуйста, выберите дату.",
        dismissError: "Скрыть ошибку",
        invalidLastPeriodStart:
          "Пожалуйста, выберите корректную дату начала последних месячных.",
        lastPeriodRange: "Выберите дату в пределах последних 60 дней.",
        generic: "Не удалось сохранить введённые данные. Попробуйте ещё раз.",
      },
      loading: "Загружаем локальную настройку…",
    },
  },
  es: {
    appInfo: {
      name: "Ovumcy",
      tagline: "Seguimiento del ciclo local-first para iOS y Android.",
    },
    onboarding: {
      progress: {
        step1: "Paso 1 de 2",
        step2: "Paso 2 de 2",
      },
      buttons: {
        back: "Atrás",
        next: "Siguiente",
        finish: "Finalizar",
        skip: "Omitir esta pregunta",
      },
      step1: {
        title: "¿Cuándo empezó tu último período?",
        subtitle: "Elige una fecha de los últimos 60 días.",
        day1Tip: "El día 1 es el primer día de flujo completo, no de manchado.",
        dismissTip: "Cerrar nota",
        today: "Hoy",
        yesterday: "Ayer",
        twoDaysAgo: "Hace 2 días",
        datePlaceholder: "dd.mm.aaaa",
        selectedDate: "Fecha seleccionada",
        privacyNotice:
          "Todo lo que introduces se guarda en este dispositivo. Sin cuenta y sin rastreo.",
        privacyNoticeLink: "Aviso de privacidad",
        skipDate: "No lo recuerdo — lo añadiré más tarde",
        skipHint: "¿No recuerdas la fecha exacta? Omítela y añádela más tarde en Ajustes; las estimaciones empezarán cuando lo hagas.",
        previousMonth: "Mes anterior",
        nextMonth: "Mes siguiente",
      },
      step2: {
        changeLater: "Puedes cambiar estos valores más tarde en Configuración.",
        decrease: "Reducir: %s",
        increase: "Aumentar: %s",
        title: "Configura los parámetros del ciclo",
        cycleLength: "Duración habitual del ciclo",
        daysShort: "d",
        cycleLengthHint:
          "Mueve el control hasta la duración del ciclo que sueles ver desde el inicio de un período hasta el siguiente. Un punto de partida común es entre 21 y 35 días.",
        periodLength: "Duración del período",
        periodLengthHint:
          "Es el número de días con flujo real, no el manchado previo.",
        errorIncompatible:
          "La duración del período es incompatible con la duración del ciclo. La menstruación no puede ocupar casi todo el ciclo.",
        warningApproximate:
          "Con estos valores no se puede calcular la ovulación con fiabilidad. La predicción será aproximada.",
        infoAdjusted:
          "La duración del período se ajustó automáticamente para que queden al menos 10 días antes del siguiente ciclo.",
        infoPeriodLong:
          "Una duración superior a 8 días puede indicar irregularidades; coméntalo con un profesional de la salud.",
        infoCycleLong:
          "Un ciclo de más de 45 días es menos común; coméntalo con un profesional de la salud.",
        infoCycleShort:
          "Un ciclo más corto de 24 días es menos común; coméntalo con un profesional de la salud.",
        autoPeriodFill: "Marcar automáticamente los días del período",
        autoPeriodFillHint:
          "Cuando está activado, marcar el primer día completa automáticamente los días siguientes según la duración del período.",
        predictionMode: "¿Qué tan predecible es tu ciclo?",
        predictionModeHint: "Elige la opción que más se parece a ti.",
        predictionModeRegular: "Suele ser regular",
        predictionModeRegularHint: "Mostrar predicciones normales.",
        predictionModeIrregular: "Suele ser irregular",
        predictionModeIrregularHint: "Mostrar fechas aproximadas.",
        predictionModeFactsOnly: "Sin predicciones",
        predictionModeFactsOnlyHint: "Mostrar solo tus registros.",
        usageGoal: "¿Por qué usas Ovumcy?",
        usageGoalHint:
          "Opcional. Esto solo cambia el énfasis de la interfaz, no el algoritmo de predicción.",
      },
      usageGoal: {
        avoidPregnancy: "Evitar embarazo",
        tryingToConceive: "Intentar concebir",
        health: "Seguimiento general del ciclo",
      },
      errors: {
        dateRequired: "Selecciona una fecha.",
        dismissError: "Cerrar error",
        invalidLastPeriodStart:
          "Selecciona una fecha válida de inicio del último período.",
        lastPeriodRange: "Elige una fecha dentro de los últimos 60 días.",
        generic: "No se pudieron guardar los datos iniciales. Inténtalo de nuevo.",
      },
      loading: "Cargando tu configuración local…",
    },
  },
  it: {
    appInfo: {
      name: "Ovumcy",
      tagline: "Tracciamento del ciclo local-first per iOS e Android.",
    },
    onboarding: {
      progress: {
        step1: "Passo 1 di 2",
        step2: "Passo 2 di 2",
      },
      buttons: {
        back: "Indietro",
        next: "Avanti",
        finish: "Fine",
        skip: "Salta questa domanda",
      },
      step1: {
        title: "Quando è iniziato il tuo ultimo ciclo?",
        subtitle: "Scegli una data negli ultimi 60 giorni.",
        day1Tip: "Il Giorno 1 è il primo giorno di flusso pieno, non di perdite.",
        dismissTip: "Chiudi nota",
        today: "Oggi",
        yesterday: "Ieri",
        twoDaysAgo: "2 giorni fa",
        datePlaceholder: "gg.mm.aaaa",
        selectedDate: "Data selezionata",
        privacyNotice:
          "Tutto ciò che inserisci resta su questo dispositivo. Nessun account, nessun tracciamento.",
        privacyNoticeLink: "Informativa sulla privacy",
        skipDate: "Non ricordo — lo aggiungerò più tardi",
        skipHint: "Non ricordi la data esatta? Saltala e aggiungila più tardi nelle Impostazioni; le stime partiranno quando lo avrai fatto.",
        previousMonth: "Mese precedente",
        nextMonth: "Mese successivo",
      },
      step2: {
        changeLater: "Puoi modificare questi valori più tardi nelle Impostazioni.",
        decrease: "Diminuisci: %s",
        increase: "Aumenta: %s",
        title: "Imposta i parametri del ciclo",
        cycleLength: "Lunghezza tipica del ciclo",
        daysShort: "g",
        cycleLengthHint:
          "Sposta il cursore sulla lunghezza del ciclo che vedi di solito da un inizio del ciclo al successivo. Una base comune è circa 21-35 giorni.",
        periodLength: "Durata delle mestruazioni",
        periodLengthHint:
          "Questo è il numero di giorni con flusso effettivo, non le perdite prima dell'inizio.",
        errorIncompatible:
          "La durata delle mestruazioni è incompatibile con la lunghezza del ciclo. La mestruazione non può occupare quasi tutto il ciclo.",
        warningApproximate:
          "Con questi valori, l'ovulazione non può essere calcolata in modo affidabile. La previsione sarà approssimativa.",
        infoAdjusted:
          "La durata delle mestruazioni è stata regolata automaticamente in modo che rimangano almeno 10 giorni prima del ciclo successivo.",
        infoPeriodLong:
          "Una durata superiore a 8 giorni può indicare irregolarità del ciclo; parlane con un medico.",
        infoCycleLong:
          "Un ciclo più lungo di 45 giorni è meno comune; parlane con un medico.",
        infoCycleShort:
          "Un ciclo più corto di 24 giorni è meno comune; parlane con un medico.",
        autoPeriodFill: "Segna automaticamente i giorni di ciclo",
        autoPeriodFillHint:
          "Se abilitato, segnare il primo giorno compila automaticamente i giorni successivi in base alla durata delle mestruazioni.",
        predictionMode: "Quanto è prevedibile il tuo ciclo?",
        predictionModeHint: "Scegli l'opzione che ti somiglia di più.",
        predictionModeRegular: "Di solito regolare",
        predictionModeRegularHint: "Mostra le previsioni abituali.",
        predictionModeIrregular: "Di solito irregolare",
        predictionModeIrregularHint: "Mostra date approssimative.",
        predictionModeFactsOnly: "Nessuna previsione",
        predictionModeFactsOnlyHint: "Mostra solo i tuoi dati.",
        usageGoal: "Perché usi Ovumcy?",
        usageGoalHint:
          "Opzionale. Modifica solo l'enfasi dell'interfaccia, non l'algoritmo di previsione.",
      },
      usageGoal: {
        avoidPregnancy: "Evitare una gravidanza",
        tryingToConceive: "Cercare una gravidanza",
        health: "Tracciamento generale del ciclo",
      },
      errors: {
        dateRequired: "Seleziona una data.",
        dismissError: "Chiudi errore",
        invalidLastPeriodStart:
          "Seleziona una data valida di inizio dell'ultimo ciclo.",
        lastPeriodRange: "Scegli una data entro gli ultimi 60 giorni.",
        generic: "Impossibile salvare i dati di configurazione. Riprova.",
      },
      loading: "Caricamento della tua configurazione locale…",
    },
  },
  da: {
    appInfo: {
      name: "Ovumcy",
      tagline: "Local-first cyklusregistrering til iOS og Android.",
    },
    onboarding: {
      progress: {
        step1: "Trin 1 af 2",
        step2: "Trin 2 af 2",
      },
      buttons: {
        back: "Tilbage",
        next: "Næste",
        finish: "Afslut",
        skip: "Spring spørgsmålet over",
      },
      step1: {
        title: "Hvornår startede din seneste menstruation?",
        subtitle: "Vælg en dato inden for de seneste 60 dage.",
        day1Tip: "Dag 1 er den første dag med rigtig blødning – ikke pletblødning.",
        dismissTip: "Luk note",
        today: "I dag",
        yesterday: "I går",
        twoDaysAgo: "For 2 dage siden",
        datePlaceholder: "dd.mm.åååå",
        selectedDate: "Valgt dato",
        privacyNotice:
          "Alt, hvad du skriver, bliver gemt på denne enhed. Ingen konto, ingen sporing.",
        privacyNoticeLink: "Privatlivsoplysninger",
        skipDate: "Jeg kan ikke huske det – jeg tilføjer det senere",
        skipHint: "Kan du ikke huske datoen? Spring over, og tilføj den senere under Indstillinger. Så snart den er tilføjet, begynder Ovumcy at lave estimater.",
        previousMonth: "Forrige måned",
        nextMonth: "Næste måned",
      },
      step2: {
        changeLater: "Du kan ændre værdierne senere under Indstillinger.",
        decrease: "Mindsk: %s",
        increase: "Øg: %s",
        title: "Opsæt cyklusparametre",
        cycleLength: "Typisk cykluslængde",
        daysShort: "d",
        cycleLengthHint:
          "Flyt skyderen til den cykluslængde, du plejer at have fra første dag i en menstruation til første dag i den næste. Et almindeligt udgangspunkt er omkring 21-35 dage.",
        periodLength: "Menstruationens varighed",
        periodLengthHint:
          "Tæl kun dagene med rigtig blødning – ikke pletblødning op til.",
        errorIncompatible:
          "Menstruationen er for lang i forhold til cyklussen. Den kan ikke fylde næsten hele cyklussen.",
        warningApproximate:
          "Med disse værdier kan ægløsningen ikke beregnes sikkert, så forudsigelserne bliver kun omtrentlige.",
        infoAdjusted:
          "Menstruationens længde er rettet automatisk, så der er mindst 10 dage til næste cyklus.",
        infoPeriodLong:
          "Menstruation i mere end 8 dage kan være tegn på, at cyklussen er uregelmæssig. Tal gerne med en læge om det.",
        infoCycleLong:
          "Det er mindre almindeligt med en cyklus på over 45 dage. Tal gerne med en læge om det.",
        infoCycleShort:
          "Det er mindre almindeligt med en cyklus på under 24 dage. Tal gerne med en læge om det.",
        autoPeriodFill: "Markér menstruationsdage automatisk",
        autoPeriodFillHint:
          "Når du markerer første menstruationsdag, bliver de næste dage markeret automatisk ud fra, hvor længe din menstruation plejer at vare.",
        predictionMode: "Hvor forudsigelig er din cyklus?",
        predictionModeHint: "Vælg det, der passer bedst på dig.",
        predictionModeRegular: "Som regel regelmæssig",
        predictionModeRegularHint: "Vis de almindelige forudsigelser.",
        predictionModeIrregular: "Som regel uregelmæssig",
        predictionModeIrregularHint: "Vis omtrentlige datoer.",
        predictionModeFactsOnly: "Ingen forudsigelser",
        predictionModeFactsOnlyHint: "Vis kun dine registreringer.",
        usageGoal: "Hvorfor bruger du Ovumcy?",
        usageGoalHint:
          "Valgfrit. Det ændrer kun, hvad appen fremhæver, ikke forudsigelsesalgoritmen.",
      },
      usageGoal: {
        avoidPregnancy: "Undgå graviditet",
        tryingToConceive: "Prøver at blive gravid",
        health: "Almindelig cyklusregistrering",
      },
      errors: {
        dateRequired: "Vælg en dato.",
        dismissError: "Luk fejl",
        invalidLastPeriodStart: "Vælg en gyldig startdato for seneste menstruation.",
        lastPeriodRange: "Vælg en dato inden for de seneste 60 dage.",
        generic: "Opsætningen kunne ikke gemmes. Prøv igen.",
      },
      loading: "Indlæser din lokale opsætning…",
    },
  },
  ms: {
    appInfo: {
      name: "Ovumcy",
      tagline: "Penjejakan kitaran local-first untuk iOS dan Android.",
    },
    onboarding: {
      progress: {
        step1: "Langkah 1 daripada 2",
        step2: "Langkah 2 daripada 2",
      },
      buttons: {
        back: "Kembali",
        next: "Seterusnya",
        finish: "Selesai",
        skip: "Langkau soalan ini",
      },
      step1: {
        title: "Bilakah haid terakhir anda bermula?",
        subtitle: "Pilih tarikh dalam 60 hari terakhir.",
        day1Tip: "Hari 1 ialah hari pertama aliran penuh, bukan bintik darah.",
        dismissTip: "Tutup nota",
        today: "Hari ini",
        yesterday: "Semalam",
        twoDaysAgo: "2 hari lalu",
        datePlaceholder: "hh.bb.tttt",
        selectedDate: "Tarikh dipilih",
        privacyNotice:
          "Semua yang anda masukkan disimpan pada peranti ini. Tiada akaun, tiada penjejakan.",
        privacyNoticeLink: "Notis privasi",
        skipDate: "Saya tidak ingat - saya akan tambah kemudian",
        skipHint: "Tidak pasti tarikhnya? Langkau dahulu dan tambah kemudian dalam Tetapan; anggaran bermula selepas itu.",
        previousMonth: "Bulan sebelumnya",
        nextMonth: "Bulan seterusnya",
      },
      step2: {
        changeLater: "Anda boleh menukar nilai ini kemudian dalam Tetapan.",
        decrease: "Kurangkan: %s",
        increase: "Tambah: %s",
        title: "Tetapkan parameter kitaran",
        cycleLength: "Panjang kitaran biasa",
        daysShort: "h",
        cycleLengthHint:
          "Gerakkan peluncur ke panjang kitaran yang biasanya anda alami dari permulaan haid ke permulaan haid seterusnya. Asas yang biasa ialah kira-kira 21-35 hari.",
        periodLength: "Tempoh haid",
        periodLengthHint:
          "Ini bilangan hari dengan aliran haid sebenar, bukan bintik darah sebelum ia bermula.",
        errorIncompatible:
          "Tempoh haid tidak serasi dengan panjang kitaran. Haid tidak mungkin mengambil hampir seluruh kitaran.",
        warningApproximate:
          "Dengan nilai ini, ovulasi tidak dapat dikira dengan pasti. Ramalan akan bersifat anggaran.",
        infoAdjusted:
          "Tempoh haid dilaraskan secara automatik supaya sekurang-kurangnya 10 hari tinggal sebelum kitaran seterusnya.",
        infoPeriodLong:
          "Tempoh melebihi 8 hari mungkin menandakan kitaran tidak teratur; sila berbincang dengan doktor.",
        infoCycleLong:
          "Kitaran yang lebih panjang daripada 45 hari kurang lazim; sila berbincang dengan doktor.",
        infoCycleShort:
          "Kitaran yang lebih pendek daripada 24 hari kurang lazim; sila berbincang dengan doktor.",
        autoPeriodFill: "Tanda hari haid secara automatik",
        autoPeriodFillHint:
          "Apabila dihidupkan, menanda hari pertama akan mengisi hari berikutnya secara automatik berdasarkan tempoh haid anda.",
        predictionMode: "Sejauh mana kitaran anda boleh diramal?",
        predictionModeHint: "Pilih pilihan yang paling menggambarkan anda.",
        predictionModeRegular: "Biasanya teratur",
        predictionModeRegularHint: "Tunjukkan ramalan biasa.",
        predictionModeIrregular: "Biasanya tidak teratur",
        predictionModeIrregularHint: "Tunjukkan tarikh anggaran.",
        predictionModeFactsOnly: "Tiada ramalan",
        predictionModeFactsOnlyHint: "Tunjukkan rekod anda sahaja.",
        usageGoal: "Mengapa anda menggunakan Ovumcy?",
        usageGoalHint:
          "Pilihan. Ini hanya mengubah penekanan UI, bukan algoritma ramalan.",
      },
      usageGoal: {
        avoidPregnancy: "Elak kehamilan",
        tryingToConceive: "Cuba hamil",
        health: "Penjejakan kitaran am",
      },
      errors: {
        dateRequired: "Pilih tarikh.",
        dismissError: "Tutup ralat",
        invalidLastPeriodStart: "Pilih tarikh mula haid terakhir yang sah.",
        lastPeriodRange: "Pilih tarikh dalam 60 hari terakhir.",
        generic: "Gagal menyimpan data persediaan. Cuba lagi.",
      },
      loading: "Memuatkan persediaan setempat anda…",
    },
  },
  de: appCopyDe,
  fr: appCopyFr,
};

export function getOnboardingCopy(language: string | null | undefined) {
  return appCopyCatalog[resolveCopyLanguage(language)].onboarding;
}
