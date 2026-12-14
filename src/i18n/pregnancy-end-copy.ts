import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

// Copy for ending a pregnancy: the prominent "I gave birth" happy
// path, the quiet loss / "other" paths, hard-deletion of pregnancy data, and
// the two dashboard CTAs. Tone rules (SECURITY.md medical-safety invariant +
// the design brief): the loss/other copy is neutral, warm, and brief — ONE
// respectful acknowledgment, then practical — with NO exclamation marks and no
// euphemism-heavy phrasing; the birth path may be warm ("Congratulations").
// The delete copy states the irreversible consequence plainly. en + ru are
// primary and reviewed against the tone invariant; de/fr/es/it/da/ms are best-effort
// translations pending a native-speaker review before public launch.


const pregnancyEndCopyEn = {
  eyebrow: "Pregnancy",
  title: "Pregnancy tracking",
  subtitle:
    "Record how your pregnancy ended, or manage your pregnancy data. Your entries stay on this device.",
  choice: {
    title: "What would you like to do?",
    birthLabel: "I gave birth",
    birthHint: "Record the birth and end pregnancy tracking.",
    lossLabel: "I experienced a loss",
    lossHint: "Switch back to cycle tracking, quietly.",
    otherLabel: "Something else",
    otherHint: "End pregnancy tracking for another reason.",
    backCta: "Not now",
  },
  birth: {
    title: "Congratulations",
    congratulations:
      "Congratulations on your new arrival. When you're ready, you can finish pregnancy tracking here.",
    // Multiples: plural variants used only when the ACTIVE record's
    // fetusCount >= 2 -- see PregnancyEndFlowScreen's isMultiples prop. Loss
    // and "other" copy is never plural-aware (kept untouched).
    congratulationsPlural:
      "Congratulations on your new arrivals. When you're ready, you can finish pregnancy tracking here.",
    modeQuestion: "How was your baby born?",
    modeQuestionPlural: "How were your babies born?",
    modeHint: "This is optional — you can skip it.",
    modeOptions: {
      vaginal: "Vaginal birth",
      cesarean: "Cesarean (C-section)",
      skip: "Prefer not to say",
    },
    confirmCta: "Finish pregnancy tracking",
    backCta: "Back",
    dialog: {
      title: "Finish pregnancy tracking?",
      body: "Ovumcy will end pregnancy tracking. Your pregnancy entries stay saved on this device.",
      confirm: "Finish",
      cancel: "Keep tracking",
    },
  },
  loss: {
    title: "Ending pregnancy tracking",
    acknowledgment: "We're sorry you're going through this.",
    body: "Ovumcy will switch back to cycle tracking. Your entries stay saved on this device, and nothing is shared. You can remove this pregnancy's data whenever you like.",
    confirmCta: "Continue",
    backCta: "Not now",
    dialog: {
      title: "Switch back to cycle tracking?",
      body: "Ovumcy will stop pregnancy tracking and return to your cycle. You can do this later instead.",
      confirm: "Switch back",
      cancel: "Not now",
    },
  },
  other: {
    title: "Ending pregnancy tracking",
    acknowledgment: "You can end pregnancy tracking here, at your own pace.",
    body: "Ovumcy will switch back to cycle tracking. Your entries stay saved on this device. You can remove this pregnancy's data whenever you like.",
    confirmCta: "Continue",
    backCta: "Not now",
    dialog: {
      title: "Switch back to cycle tracking?",
      body: "Ovumcy will stop pregnancy tracking and return to your cycle. You can do this later instead.",
      confirm: "Switch back",
      cancel: "Not now",
    },
  },
  manage: {
    title: "Manage pregnancy tracking",
    noActiveBody:
      "You don't have an active pregnancy in Ovumcy. You can remove your saved pregnancy data below.",
    emptyBody: "You don't have any pregnancy data in Ovumcy.",
    backCta: "Back",
    // Heading and blurb for the manage screen once postpartum tracking is
    // active, and the title/description of the Settings entry row.
    hubTitle: "Pregnancy and postpartum",
    hubDescription:
      "Manage or delete saved pregnancy, postpartum and check-in data.",
    hubDescriptionStart: "Start postpartum tracking from a birth date.",
  },
  // Update due date: clinician re-dating, offered only while a
  // pregnancy is active. Basis labels, the date field, and the live preview
  // reuse pregnancy-copy.ts's wizard catalog verbatim -- only these three
  // strings are new. Success-free by design: no celebratory copy, matching
  // startPregnancy/endPregnancy's own direct navigation on success.
  updateDueDate: {
    rowLabel: "Update due date",
    stepTitle: "Update your due date",
    confirmCta: "Save due date",
  },
  // The end date asked on every end step (prefilled with today). Also reused
  // by the postpartum birth-details edit form, so the error wording is
  // phrased for both.
  endDate: {
    birthLabel: "Date of birth",
    label: "End date",
    hint: "Change it if this happened on an earlier day.",
    errors: {
      missingDate: "Enter a date.",
      invalidDate: "Enter a valid date as YYYY-MM-DD.",
      future: "The date can't be in the future.",
      beforeStart: "The date can't be before this pregnancy began.",
    },
  },
  delete: {
    cta: "Delete pregnancy data",
    title: "Delete pregnancy data",
    body: "This permanently removes all pregnancy records, kick counts, and contraction sessions from this device. Your cycle history and day logs are not affected. This can't be undone.",
    deviceAuthPrompt: "Confirm it's you to delete pregnancy data",
    dialog: {
      title: "Delete all pregnancy data?",
      body: "This permanently deletes every pregnancy record, kick count, and contraction session on this device. This can't be undone.",
      confirm: "Delete",
      cancel: "Cancel",
    },
    status: {
      deviceAuthUnavailable:
        "Device authentication isn't available, so this can't continue.",
      deviceAuthFailed: "We couldn't verify it's you. Please try again.",
      failed: "We couldn't delete this just now. Please try again.",
    },
  },
  status: {
    endFailed: "We couldn't update this just now. Please try again.",
  },
  dashboard: {
    birthCta: "I gave birth",
    manageCta: "Manage pregnancy tracking",
  },
} as const;

type PregnancyEndCopy = WidenLiteral<typeof pregnancyEndCopyEn>;

const pregnancyEndCopyRu: PregnancyEndCopy = {
  eyebrow: "Беременность",
  title: "Отслеживание беременности",
  subtitle:
    "Отметьте, как завершилась беременность, или управляйте данными о ней. Ваши записи остаются на этом устройстве.",
  choice: {
    title: "Что Вы хотите сделать?",
    birthLabel: "Я родила",
    birthHint: "Отметить рождение и завершить отслеживание беременности.",
    lossLabel: "Я потеряла беременность",
    lossHint: "Тихо вернуться к отслеживанию цикла.",
    otherLabel: "Другое",
    otherHint: "Завершить отслеживание беременности по другой причине.",
    backCta: "Не сейчас",
  },
  birth: {
    title: "Поздравляем",
    congratulations:
      "Поздравляем с рождением малыша. Когда будете готовы, можно завершить отслеживание беременности здесь.",
    congratulationsPlural:
      "Поздравляем с рождением малышей. Когда будете готовы, можно завершить отслеживание беременности здесь.",
    modeQuestion: "Как прошли роды?",
    modeQuestionPlural: "Как появились на свет малыши?",
    modeHint: "Это необязательно — можно пропустить.",
    modeOptions: {
      vaginal: "Роды через естественные родовые пути",
      cesarean: "Кесарево сечение",
      skip: "Не указывать",
    },
    confirmCta: "Завершить отслеживание беременности",
    backCta: "Назад",
    dialog: {
      title: "Завершить отслеживание беременности?",
      body: "Ovumcy завершит отслеживание беременности. Ваши записи о беременности останутся на этом устройстве.",
      confirm: "Завершить",
      cancel: "Продолжить отслеживание",
    },
  },
  loss: {
    title: "Завершение отслеживания беременности",
    acknowledgment: "Нам жаль, что Вам приходится через это проходить.",
    body: "Ovumcy вернётся к отслеживанию цикла. Ваши записи останутся на этом устройстве, и ничего не передаётся. Данные об этой беременности можно удалить в любой момент.",
    confirmCta: "Продолжить",
    backCta: "Не сейчас",
    dialog: {
      title: "Вернуться к отслеживанию цикла?",
      body: "Ovumcy остановит отслеживание беременности и вернётся к Вашему циклу. Это можно сделать и позже.",
      confirm: "Вернуться к циклу",
      cancel: "Не сейчас",
    },
  },
  other: {
    title: "Завершение отслеживания беременности",
    acknowledgment:
      "Вы можете завершить отслеживание беременности здесь, в удобном для Вас темпе.",
    body: "Ovumcy вернётся к отслеживанию цикла. Ваши записи останутся на этом устройстве. Данные об этой беременности можно удалить в любой момент.",
    confirmCta: "Продолжить",
    backCta: "Не сейчас",
    dialog: {
      title: "Вернуться к отслеживанию цикла?",
      body: "Ovumcy остановит отслеживание беременности и вернётся к Вашему циклу. Это можно сделать и позже.",
      confirm: "Вернуться к циклу",
      cancel: "Не сейчас",
    },
  },
  manage: {
    title: "Управление отслеживанием беременности",
    noActiveBody:
      "Сейчас в Ovumcy нет активной беременности. Вы можете удалить сохранённые данные о беременности ниже.",
    emptyBody: "В Ovumcy нет данных о беременности.",
    backCta: "Назад",
    hubTitle: "Беременность и послеродовой период",
    hubDescription:
      "Управление сохранёнными данными о беременности, послеродовом периоде и опросах о самочувствии, а также их удаление.",
    hubDescriptionStart: "Начать отслеживание послеродового периода с даты родов.",
  },
  updateDueDate: {
    rowLabel: "Обновить дату родов",
    stepTitle: "Обновление даты родов",
    confirmCta: "Сохранить дату родов",
  },
  endDate: {
    birthLabel: "Дата родов",
    label: "Дата окончания",
    hint: "Измените её, если это произошло в один из прошлых дней.",
    errors: {
      missingDate: "Введите дату.",
      invalidDate: "Введите корректную дату в формате ГГГГ-ММ-ДД.",
      future: "Дата не может быть в будущем.",
      beforeStart: "Дата не может быть раньше начала этой беременности.",
    },
  },
  delete: {
    cta: "Удалить данные о беременности",
    title: "Удалить данные о беременности",
    body: "Это безвозвратно удалит все записи о беременности, подсчёты шевелений и сессии схваток с этого устройства. История цикла и дневник дней не затрагиваются. Отменить нельзя.",
    deviceAuthPrompt:
      "Подтвердите, что это Вы, чтобы удалить данные о беременности",
    dialog: {
      title: "Удалить все данные о беременности?",
      body: "Это безвозвратно удалит все записи о беременности, подсчёты шевелений и сессии схваток на этом устройстве. Отменить нельзя.",
      confirm: "Удалить",
      cancel: "Отмена",
    },
    status: {
      deviceAuthUnavailable:
        "Аутентификация устройства недоступна, поэтому действие нельзя продолжить.",
      deviceAuthFailed:
        "Не удалось подтвердить, что это Вы. Попробуйте снова.",
      failed: "Не удалось удалить сейчас. Попробуйте снова.",
    },
  },
  status: {
    endFailed: "Не удалось обновить сейчас. Попробуйте снова.",
  },
  dashboard: {
    birthCta: "Я родила",
    manageCta: "Управление отслеживанием беременности",
  },
};

const pregnancyEndCopyDe: PregnancyEndCopy = {
  eyebrow: "Schwangerschaft",
  title: "Schwangerschafts-Tracking",
  subtitle:
    "Halten Sie fest, wie Ihre Schwangerschaft geendet hat, oder verwalten Sie Ihre Schwangerschaftsdaten. Ihre Einträge bleiben auf diesem Gerät.",
  choice: {
    title: "Was möchten Sie tun?",
    birthLabel: "Ich habe entbunden",
    birthHint: "Die Geburt festhalten und das Schwangerschafts-Tracking beenden.",
    lossLabel: "Ich habe einen Verlust erlebt",
    lossHint: "Ruhig zum Zyklus-Tracking zurückkehren.",
    otherLabel: "Etwas anderes",
    otherHint:
      "Das Schwangerschafts-Tracking aus einem anderen Grund beenden.",
    backCta: "Jetzt nicht",
  },
  birth: {
    title: "Herzlichen Glückwunsch",
    congratulations:
      "Herzlichen Glückwunsch zu Ihrem Nachwuchs. Wenn Sie bereit sind, können Sie das Schwangerschafts-Tracking hier beenden.",
    congratulationsPlural:
      "Herzlichen Glückwunsch zu Ihren Neugeborenen. Wenn Sie bereit sind, können Sie das Schwangerschafts-Tracking hier beenden.",
    modeQuestion: "Wie kam Ihr Baby zur Welt?",
    modeQuestionPlural: "Wie kamen Ihre Babys zur Welt?",
    modeHint: "Das ist optional — Sie können es überspringen.",
    modeOptions: {
      vaginal: "Vaginale Geburt",
      cesarean: "Kaiserschnitt",
      skip: "Keine Angabe",
    },
    confirmCta: "Schwangerschafts-Tracking beenden",
    backCta: "Zurück",
    dialog: {
      title: "Schwangerschafts-Tracking beenden?",
      body: "Ovumcy beendet das Schwangerschafts-Tracking. Ihre Schwangerschaftseinträge bleiben auf diesem Gerät gespeichert.",
      confirm: "Beenden",
      cancel: "Weiter verfolgen",
    },
  },
  loss: {
    title: "Schwangerschafts-Tracking beenden",
    acknowledgment: "Es tut uns leid, dass Sie das durchmachen müssen.",
    body: "Ovumcy wechselt zurück zum Zyklus-Tracking. Ihre Einträge bleiben auf diesem Gerät gespeichert und nichts wird geteilt. Sie können die Daten dieser Schwangerschaft jederzeit entfernen.",
    confirmCta: "Weiter",
    backCta: "Jetzt nicht",
    dialog: {
      title: "Zum Zyklus-Tracking zurückkehren?",
      body: "Ovumcy beendet das Schwangerschafts-Tracking und kehrt zu Ihrem Zyklus zurück. Sie können das auch später tun.",
      confirm: "Zurückwechseln",
      cancel: "Jetzt nicht",
    },
  },
  other: {
    title: "Schwangerschafts-Tracking beenden",
    acknowledgment:
      "Sie können das Schwangerschafts-Tracking hier beenden, in Ihrem eigenen Tempo.",
    body: "Ovumcy wechselt zurück zum Zyklus-Tracking. Ihre Einträge bleiben auf diesem Gerät gespeichert. Sie können die Daten dieser Schwangerschaft jederzeit entfernen.",
    confirmCta: "Weiter",
    backCta: "Jetzt nicht",
    dialog: {
      title: "Zum Zyklus-Tracking zurückkehren?",
      body: "Ovumcy beendet das Schwangerschafts-Tracking und kehrt zu Ihrem Zyklus zurück. Sie können das auch später tun.",
      confirm: "Zurückwechseln",
      cancel: "Jetzt nicht",
    },
  },
  manage: {
    title: "Schwangerschafts-Tracking verwalten",
    noActiveBody:
      "Sie haben keine aktive Schwangerschaft in Ovumcy. Sie können Ihre gespeicherten Schwangerschaftsdaten unten entfernen.",
    emptyBody: "Sie haben keine Schwangerschaftsdaten in Ovumcy.",
    backCta: "Zurück",
    hubTitle: "Schwangerschaft und Wochenbett",
    hubDescription:
      "Gespeicherte Daten zu Schwangerschaft, Wochenbett und Check-ins verwalten oder löschen.",
    hubDescriptionStart: "Wochenbett-Tracking mit einem Geburtsdatum starten.",
  },
  updateDueDate: {
    rowLabel: "Termin aktualisieren",
    stepTitle: "Ihren Termin aktualisieren",
    confirmCta: "Termin speichern",
  },
  endDate: {
    birthLabel: "Geburtsdatum",
    label: "Enddatum",
    hint: "Ändern Sie es, wenn es an einem früheren Tag war.",
    errors: {
      missingDate: "Bitte geben Sie ein Datum ein.",
      invalidDate: "Bitte geben Sie ein gültiges Datum als JJJJ-MM-TT ein.",
      future: "Das Datum darf nicht in der Zukunft liegen.",
      beforeStart:
        "Das Datum darf nicht vor dem Beginn dieser Schwangerschaft liegen.",
    },
  },
  delete: {
    cta: "Schwangerschaftsdaten löschen",
    title: "Schwangerschaftsdaten löschen",
    body: "Damit werden alle Schwangerschaftseinträge, Tritt-Zählungen und Wehen-Sitzungen dauerhaft von diesem Gerät entfernt. Ihr Zyklusverlauf und Ihre Tageseinträge sind nicht betroffen. Das kann nicht rückgängig gemacht werden.",
    deviceAuthPrompt:
      "Bestätigen Sie, dass Sie es sind, um Schwangerschaftsdaten zu löschen",
    dialog: {
      title: "Alle Schwangerschaftsdaten löschen?",
      body: "Damit werden alle Schwangerschaftseinträge, Tritt-Zählungen und Wehen-Sitzungen auf diesem Gerät dauerhaft gelöscht. Das kann nicht rückgängig gemacht werden.",
      confirm: "Löschen",
      cancel: "Abbrechen",
    },
    status: {
      deviceAuthUnavailable:
        "Die Geräteauthentifizierung ist nicht verfügbar, daher kann dies nicht fortgesetzt werden.",
      deviceAuthFailed:
        "Wir konnten nicht bestätigen, dass Sie es sind. Bitte versuchen Sie es erneut.",
      failed:
        "Wir konnten das gerade nicht löschen. Bitte versuchen Sie es erneut.",
    },
  },
  status: {
    endFailed:
      "Wir konnten das gerade nicht aktualisieren. Bitte versuchen Sie es erneut.",
  },
  dashboard: {
    birthCta: "Ich habe entbunden",
    manageCta: "Schwangerschafts-Tracking verwalten",
  },
};

const pregnancyEndCopyFr: PregnancyEndCopy = {
  eyebrow: "Grossesse",
  title: "Suivi de grossesse",
  subtitle:
    "Indiquez comment votre grossesse s'est terminée, ou gérez vos données de grossesse. Vos entrées restent sur cet appareil.",
  choice: {
    title: "Que souhaitez-vous faire ?",
    birthLabel: "J'ai accouché",
    birthHint: "Enregistrer la naissance et terminer le suivi de grossesse.",
    lossLabel: "J'ai vécu une perte",
    lossHint: "Revenir discrètement au suivi du cycle.",
    otherLabel: "Autre chose",
    otherHint: "Terminer le suivi de grossesse pour une autre raison.",
    backCta: "Pas maintenant",
  },
  birth: {
    title: "Félicitations",
    congratulations:
      "Félicitations pour l'arrivée de votre bébé. Quand vous serez prête, vous pourrez terminer ici le suivi de grossesse.",
    congratulationsPlural:
      "Félicitations pour l'arrivée de vos bébés. Quand vous serez prête, vous pourrez terminer ici le suivi de grossesse.",
    modeQuestion: "Comment votre bébé est-il né ?",
    modeQuestionPlural: "Comment vos bébés sont-ils nés ?",
    modeHint: "C'est facultatif — vous pouvez passer cette étape.",
    modeOptions: {
      vaginal: "Accouchement par voie basse",
      cesarean: "Césarienne",
      skip: "Préfère ne pas répondre",
    },
    confirmCta: "Terminer le suivi de grossesse",
    backCta: "Retour",
    dialog: {
      title: "Terminer le suivi de grossesse ?",
      body: "Ovumcy mettra fin au suivi de grossesse. Vos entrées de grossesse restent enregistrées sur cet appareil.",
      confirm: "Terminer",
      cancel: "Continuer le suivi",
    },
  },
  loss: {
    title: "Fin du suivi de grossesse",
    acknowledgment: "Nous sommes désolés pour ce que vous traversez.",
    body: "Ovumcy reviendra au suivi du cycle. Vos entrées restent enregistrées sur cet appareil et rien n'est partagé. Vous pouvez supprimer les données de cette grossesse quand vous le souhaitez.",
    confirmCta: "Continuer",
    backCta: "Pas maintenant",
    dialog: {
      title: "Revenir au suivi du cycle ?",
      body: "Ovumcy arrêtera le suivi de grossesse et reviendra à votre cycle. Vous pouvez aussi le faire plus tard.",
      confirm: "Revenir au cycle",
      cancel: "Pas maintenant",
    },
  },
  other: {
    title: "Fin du suivi de grossesse",
    acknowledgment:
      "Vous pouvez terminer le suivi de grossesse ici, à votre rythme.",
    body: "Ovumcy reviendra au suivi du cycle. Vos entrées restent enregistrées sur cet appareil. Vous pouvez supprimer les données de cette grossesse quand vous le souhaitez.",
    confirmCta: "Continuer",
    backCta: "Pas maintenant",
    dialog: {
      title: "Revenir au suivi du cycle ?",
      body: "Ovumcy arrêtera le suivi de grossesse et reviendra à votre cycle. Vous pouvez aussi le faire plus tard.",
      confirm: "Revenir au cycle",
      cancel: "Pas maintenant",
    },
  },
  manage: {
    title: "Gérer le suivi de grossesse",
    noActiveBody:
      "Vous n'avez pas de grossesse active dans Ovumcy. Vous pouvez supprimer vos données de grossesse enregistrées ci-dessous.",
    emptyBody: "Vous n'avez aucune donnée de grossesse dans Ovumcy.",
    backCta: "Retour",
    hubTitle: "Grossesse et post-partum",
    hubDescription:
      "Gérer ou supprimer les données enregistrées de grossesse, de post-partum et de bilans.",
    hubDescriptionStart: "Démarrer le suivi post-partum à partir d'une date de naissance.",
  },
  updateDueDate: {
    rowLabel: "Mettre à jour la date prévue",
    stepTitle: "Mettre à jour votre date prévue",
    confirmCta: "Enregistrer la date",
  },
  endDate: {
    birthLabel: "Date de naissance",
    label: "Date de fin",
    hint: "Modifiez-la si cela s'est passé un jour précédent.",
    errors: {
      missingDate: "Saisissez une date.",
      invalidDate: "Saisissez une date valide au format AAAA-MM-JJ.",
      future: "La date ne peut pas être dans le futur.",
      beforeStart: "La date ne peut pas précéder le début de cette grossesse.",
    },
  },
  delete: {
    cta: "Supprimer les données de grossesse",
    title: "Supprimer les données de grossesse",
    body: "Cela supprime définitivement toutes les données de grossesse, comptages de mouvements et séances de contractions de cet appareil. Votre historique de cycle et vos journaux quotidiens ne sont pas affectés. Cette action est irréversible.",
    deviceAuthPrompt:
      "Confirmez votre identité pour supprimer les données de grossesse",
    dialog: {
      title: "Supprimer toutes les données de grossesse ?",
      body: "Cela supprime définitivement chaque donnée de grossesse, comptage de mouvements et séance de contractions sur cet appareil. Cette action est irréversible.",
      confirm: "Supprimer",
      cancel: "Annuler",
    },
    status: {
      deviceAuthUnavailable:
        "L'authentification de l'appareil n'est pas disponible, cette action ne peut pas continuer.",
      deviceAuthFailed:
        "Nous n'avons pas pu vérifier votre identité. Veuillez réessayer.",
      failed:
        "Nous n'avons pas pu supprimer pour le moment. Veuillez réessayer.",
    },
  },
  status: {
    endFailed:
      "Nous n'avons pas pu mettre à jour pour le moment. Veuillez réessayer.",
  },
  dashboard: {
    birthCta: "J'ai accouché",
    manageCta: "Gérer le suivi de grossesse",
  },
};

const pregnancyEndCopyEs: PregnancyEndCopy = {
  eyebrow: "Embarazo",
  title: "Seguimiento del embarazo",
  subtitle:
    "Indica cómo terminó tu embarazo o gestiona tus datos de embarazo. Tus entradas permanecen en este dispositivo.",
  choice: {
    title: "¿Qué te gustaría hacer?",
    birthLabel: "Di a luz",
    birthHint: "Registrar el nacimiento y terminar el seguimiento del embarazo.",
    lossLabel: "Tuve una pérdida",
    lossHint: "Volver al seguimiento del ciclo, de forma discreta.",
    otherLabel: "Otra cosa",
    otherHint: "Terminar el seguimiento del embarazo por otro motivo.",
    backCta: "Ahora no",
  },
  birth: {
    title: "Enhorabuena",
    congratulations:
      "Enhorabuena por la llegada de tu bebé. Cuando quieras, puedes terminar aquí el seguimiento del embarazo.",
    congratulationsPlural:
      "Enhorabuena por la llegada de tus bebés. Cuando quieras, puedes terminar aquí el seguimiento del embarazo.",
    modeQuestion: "¿Cómo nació tu bebé?",
    modeQuestionPlural: "¿Cómo nacieron tus bebés?",
    modeHint: "Es opcional; puedes omitirlo.",
    modeOptions: {
      vaginal: "Parto vaginal",
      cesarean: "Cesárea",
      skip: "Prefiero no decirlo",
    },
    confirmCta: "Terminar el seguimiento del embarazo",
    backCta: "Atrás",
    dialog: {
      title: "¿Terminar el seguimiento del embarazo?",
      body: "Ovumcy terminará el seguimiento del embarazo. Tus entradas del embarazo se mantienen guardadas en este dispositivo.",
      confirm: "Terminar",
      cancel: "Seguir con el seguimiento",
    },
  },
  loss: {
    title: "Finalizar el seguimiento del embarazo",
    acknowledgment: "Sentimos lo que estás viviendo.",
    body: "Ovumcy volverá al seguimiento del ciclo. Tus entradas se mantienen guardadas en este dispositivo y no se comparte nada. Puedes eliminar los datos de este embarazo cuando quieras.",
    confirmCta: "Continuar",
    backCta: "Ahora no",
    dialog: {
      title: "¿Volver al seguimiento del ciclo?",
      body: "Ovumcy detendrá el seguimiento del embarazo y volverá a tu ciclo. También puedes hacerlo más tarde.",
      confirm: "Volver al ciclo",
      cancel: "Ahora no",
    },
  },
  other: {
    title: "Finalizar el seguimiento del embarazo",
    acknowledgment:
      "Puedes finalizar el seguimiento del embarazo aquí, a tu propio ritmo.",
    body: "Ovumcy volverá al seguimiento del ciclo. Tus entradas se mantienen guardadas en este dispositivo. Puedes eliminar los datos de este embarazo cuando quieras.",
    confirmCta: "Continuar",
    backCta: "Ahora no",
    dialog: {
      title: "¿Volver al seguimiento del ciclo?",
      body: "Ovumcy detendrá el seguimiento del embarazo y volverá a tu ciclo. También puedes hacerlo más tarde.",
      confirm: "Volver al ciclo",
      cancel: "Ahora no",
    },
  },
  manage: {
    title: "Gestionar el seguimiento del embarazo",
    noActiveBody:
      "No tienes un embarazo activo en Ovumcy. Puedes eliminar tus datos de embarazo guardados abajo.",
    emptyBody: "No tienes datos de embarazo en Ovumcy.",
    backCta: "Atrás",
    hubTitle: "Embarazo y posparto",
    hubDescription:
      "Gestiona o elimina los datos guardados de embarazo, posparto y chequeos.",
    hubDescriptionStart: "Iniciar el seguimiento posparto desde una fecha de nacimiento.",
  },
  updateDueDate: {
    rowLabel: "Actualizar fecha de parto",
    stepTitle: "Actualiza tu fecha de parto",
    confirmCta: "Guardar fecha",
  },
  endDate: {
    birthLabel: "Fecha de nacimiento",
    label: "Fecha de finalización",
    hint: "Cámbiala si ocurrió en un día anterior.",
    errors: {
      missingDate: "Introduce una fecha.",
      invalidDate: "Introduce una fecha válida con el formato AAAA-MM-DD.",
      future: "La fecha no puede estar en el futuro.",
      beforeStart: "La fecha no puede ser anterior al inicio de este embarazo.",
    },
  },
  delete: {
    cta: "Eliminar datos del embarazo",
    title: "Eliminar datos del embarazo",
    body: "Esto elimina de forma permanente todos los registros del embarazo, recuentos de pataditas y sesiones de contracciones de este dispositivo. Tu historial de ciclo y tus registros diarios no se ven afectados. No se puede deshacer.",
    deviceAuthPrompt:
      "Confirma que eres tú para eliminar los datos del embarazo",
    dialog: {
      title: "¿Eliminar todos los datos del embarazo?",
      body: "Esto elimina de forma permanente todos los registros del embarazo, recuentos de pataditas y sesiones de contracciones de este dispositivo. No se puede deshacer.",
      confirm: "Eliminar",
      cancel: "Cancelar",
    },
    status: {
      deviceAuthUnavailable:
        "La autenticación del dispositivo no está disponible, así que no se puede continuar.",
      deviceAuthFailed:
        "No pudimos verificar que eres tú. Inténtalo de nuevo.",
      failed: "No pudimos eliminarlo ahora mismo. Inténtalo de nuevo.",
    },
  },
  status: {
    endFailed: "No pudimos actualizarlo ahora mismo. Inténtalo de nuevo.",
  },
  dashboard: {
    birthCta: "Di a luz",
    manageCta: "Gestionar el seguimiento del embarazo",
  },
};

const pregnancyEndCopyIt: PregnancyEndCopy = {
  eyebrow: "Gravidanza",
  title: "Monitoraggio della gravidanza",
  subtitle:
    "Indica come è terminata la tua gravidanza o gestisci i tuoi dati sulla gravidanza. Le tue voci restano su questo dispositivo.",
  choice: {
    title: "Cosa vuoi fare?",
    birthLabel: "Ho partorito",
    birthHint: "Registrare la nascita e terminare il monitoraggio della gravidanza.",
    lossLabel: "Ho perso la gravidanza",
    lossHint: "Tornare al monitoraggio del ciclo, con discrezione.",
    otherLabel: "Qualcos'altro",
    otherHint:
      "Terminare il monitoraggio della gravidanza per un altro motivo.",
    backCta: "Non ora",
  },
  birth: {
    title: "Congratulazioni",
    congratulations:
      "Congratulazioni per l'arrivo del tuo bambino. Quando sei pronta, puoi terminare qui il monitoraggio della gravidanza.",
    congratulationsPlural:
      "Congratulazioni per l'arrivo dei tuoi bambini. Quando sei pronta, puoi terminare qui il monitoraggio della gravidanza.",
    modeQuestion: "Come è nato il tuo bambino?",
    modeQuestionPlural: "Come sono nati i tuoi bambini?",
    modeHint: "È facoltativo — puoi saltarlo.",
    modeOptions: {
      vaginal: "Parto vaginale",
      cesarean: "Cesareo",
      skip: "Preferisco non dirlo",
    },
    confirmCta: "Termina il monitoraggio della gravidanza",
    backCta: "Indietro",
    dialog: {
      title: "Terminare il monitoraggio della gravidanza?",
      body: "Ovumcy terminerà il monitoraggio della gravidanza. Le tue voci sulla gravidanza restano salvate su questo dispositivo.",
      confirm: "Termina",
      cancel: "Continua a monitorare",
    },
  },
  loss: {
    title: "Termine del monitoraggio della gravidanza",
    acknowledgment: "Ci dispiace per quello che stai affrontando.",
    body: "Ovumcy tornerà al monitoraggio del ciclo. Le tue voci restano salvate su questo dispositivo e nulla viene condiviso. Puoi rimuovere i dati di questa gravidanza quando vuoi.",
    confirmCta: "Continua",
    backCta: "Non ora",
    dialog: {
      title: "Tornare al monitoraggio del ciclo?",
      body: "Ovumcy interromperà il monitoraggio della gravidanza e tornerà al tuo ciclo. Puoi farlo anche più tardi.",
      confirm: "Torna al ciclo",
      cancel: "Non ora",
    },
  },
  other: {
    title: "Termine del monitoraggio della gravidanza",
    acknowledgment:
      "Puoi terminare qui il monitoraggio della gravidanza, con i tuoi tempi.",
    body: "Ovumcy tornerà al monitoraggio del ciclo. Le tue voci restano salvate su questo dispositivo. Puoi rimuovere i dati di questa gravidanza quando vuoi.",
    confirmCta: "Continua",
    backCta: "Non ora",
    dialog: {
      title: "Tornare al monitoraggio del ciclo?",
      body: "Ovumcy interromperà il monitoraggio della gravidanza e tornerà al tuo ciclo. Puoi farlo anche più tardi.",
      confirm: "Torna al ciclo",
      cancel: "Non ora",
    },
  },
  manage: {
    title: "Gestisci il monitoraggio della gravidanza",
    noActiveBody:
      "Non hai una gravidanza attiva in Ovumcy. Puoi rimuovere i dati sulla gravidanza salvati qui sotto.",
    emptyBody: "Non hai dati sulla gravidanza in Ovumcy.",
    backCta: "Indietro",
    hubTitle: "Gravidanza e post-partum",
    hubDescription:
      "Gestisci o elimina i dati salvati di gravidanza, post-partum e controlli.",
    hubDescriptionStart: "Avvia il monitoraggio post-partum da una data di nascita.",
  },
  updateDueDate: {
    rowLabel: "Aggiorna la data del parto",
    stepTitle: "Aggiorna la tua data del parto",
    confirmCta: "Salva la data",
  },
  endDate: {
    birthLabel: "Data della nascita",
    label: "Data di fine",
    hint: "Modificala se è successo in un giorno precedente.",
    errors: {
      missingDate: "Inserisci una data.",
      invalidDate: "Inserisci una data valida nel formato AAAA-MM-GG.",
      future: "La data non può essere nel futuro.",
      beforeStart:
        "La data non può essere precedente all'inizio di questa gravidanza.",
    },
  },
  delete: {
    cta: "Elimina i dati sulla gravidanza",
    title: "Elimina i dati sulla gravidanza",
    body: "Questo rimuove definitivamente tutti i record della gravidanza, i conteggi dei movimenti e le sessioni di contrazioni da questo dispositivo. La cronologia del ciclo e i diari giornalieri non sono interessati. Non può essere annullato.",
    deviceAuthPrompt:
      "Conferma che sei tu per eliminare i dati sulla gravidanza",
    dialog: {
      title: "Eliminare tutti i dati sulla gravidanza?",
      body: "Questo elimina definitivamente ogni record della gravidanza, conteggio dei movimenti e sessione di contrazioni su questo dispositivo. Non può essere annullato.",
      confirm: "Elimina",
      cancel: "Annulla",
    },
    status: {
      deviceAuthUnavailable:
        "L'autenticazione del dispositivo non è disponibile, quindi non è possibile continuare.",
      deviceAuthFailed:
        "Non siamo riusciti a verificare la tua identità. Riprova.",
      failed: "Non siamo riusciti a eliminare adesso. Riprova.",
    },
  },
  status: {
    endFailed: "Non siamo riusciti ad aggiornare adesso. Riprova.",
  },
  dashboard: {
    birthCta: "Ho partorito",
    manageCta: "Gestisci il monitoraggio della gravidanza",
  },
};

const pregnancyEndCopyDa: PregnancyEndCopy = {
  eyebrow: "Graviditet",
  title: "Registrering af graviditet",
  subtitle:
    "Notér, hvordan din graviditet sluttede, eller administrer dine graviditetsdata. Dine registreringer bliver på denne enhed.",
  choice: {
    title: "Hvad vil du gøre?",
    birthLabel: "Jeg har født",
    birthHint: "Notér fødslen og afslut registreringen af graviditeten.",
    lossLabel: "Jeg har oplevet et tab",
    lossHint: "Skift stille tilbage til registrering af din cyklus.",
    otherLabel: "Noget andet",
    otherHint: "Afslut registreringen af graviditeten af en anden grund.",
    backCta: "Ikke nu",
  },
  birth: {
    title: "Tillykke",
    congratulations:
      "Tillykke med din nye lille. Når du er klar, kan du afslutte registreringen af graviditeten her.",
    congratulationsPlural:
      "Tillykke med dine nye små. Når du er klar, kan du afslutte registreringen af graviditeten her.",
    modeQuestion: "Hvordan blev din baby født?",
    modeQuestionPlural: "Hvordan blev dine babyer født?",
    modeHint: "Det er valgfrit – du kan springe det over.",
    modeOptions: {
      vaginal: "Vaginal fødsel",
      cesarean: "Kejsersnit",
      skip: "Det vil jeg helst ikke sige",
    },
    confirmCta: "Afslut registreringen af graviditeten",
    backCta: "Tilbage",
    dialog: {
      title: "Afslut registreringen af graviditeten?",
      body: "Ovumcy afslutter registreringen af graviditeten. Dine registreringer fra graviditeten forbliver gemt på denne enhed.",
      confirm: "Afslut",
      cancel: "Fortsæt registreringen",
    },
  },
  loss: {
    title: "Afslutning af graviditetsregistreringen",
    acknowledgment: "Vi er kede af, at du går igennem det her.",
    body: "Ovumcy skifter tilbage til registrering af din cyklus. Dine registreringer forbliver gemt på denne enhed, og intet bliver delt. Du kan fjerne denne graviditets data, når du har lyst.",
    confirmCta: "Fortsæt",
    backCta: "Ikke nu",
    dialog: {
      title: "Skift tilbage til registrering af cyklus?",
      body: "Ovumcy stopper registreringen af graviditeten og vender tilbage til din cyklus. Du kan også gøre det senere.",
      confirm: "Skift tilbage",
      cancel: "Ikke nu",
    },
  },
  other: {
    title: "Afslutning af graviditetsregistreringen",
    acknowledgment:
      "Du kan afslutte registreringen af graviditeten her, i dit eget tempo.",
    body: "Ovumcy skifter tilbage til registrering af din cyklus. Dine registreringer forbliver gemt på denne enhed. Du kan fjerne denne graviditets data, når du har lyst.",
    confirmCta: "Fortsæt",
    backCta: "Ikke nu",
    dialog: {
      title: "Skift tilbage til registrering af cyklus?",
      body: "Ovumcy stopper registreringen af graviditeten og vender tilbage til din cyklus. Du kan også gøre det senere.",
      confirm: "Skift tilbage",
      cancel: "Ikke nu",
    },
  },
  manage: {
    title: "Administrer graviditetsregistrering",
    noActiveBody:
      "Du har ingen aktiv graviditet i Ovumcy. Du kan fjerne dine gemte graviditetsdata nedenfor.",
    emptyBody: "Du har ingen graviditetsdata i Ovumcy.",
    backCta: "Tilbage",
    hubTitle: "Graviditet og efterfødselsperiode",
    hubDescription:
      "Administrer eller slet gemte data om graviditet, efterfødselsperiode og check-ins.",
    hubDescriptionStart: "Start efterfødselssporing fra en fødselsdato.",
  },
  updateDueDate: {
    rowLabel: "Opdater termin",
    stepTitle: "Opdater din termin",
    confirmCta: "Gem termin",
  },
  endDate: {
    birthLabel: "Fødselsdato",
    label: "Slutdato",
    hint: "Ret den, hvis det skete på en tidligere dag.",
    errors: {
      missingDate: "Indtast en dato.",
      invalidDate: "Indtast en gyldig dato som ÅÅÅÅ-MM-DD.",
      future: "Datoen kan ikke ligge i fremtiden.",
      beforeStart: "Datoen kan ikke ligge før denne graviditets start.",
    },
  },
  delete: {
    cta: "Slet graviditetsdata",
    title: "Slet graviditetsdata",
    body: "Det fjerner for altid alle graviditetsregistreringer, sparketællinger og veerregistreringer fra denne enhed. Din cyklushistorik og dine dagsregistreringer påvirkes ikke. Det kan ikke fortrydes.",
    deviceAuthPrompt: "Bekræft, at det er dig, for at slette graviditetsdata",
    dialog: {
      title: "Slet alle graviditetsdata?",
      body: "Det sletter for altid alle graviditetsregistreringer, sparketællinger og veerregistreringer på denne enhed. Det kan ikke fortrydes.",
      confirm: "Slet",
      cancel: "Annullér",
    },
    status: {
      deviceAuthUnavailable:
        "Enhedsgodkendelse er ikke tilgængelig, så du kan ikke fortsætte.",
      deviceAuthFailed: "Vi kunne ikke bekræfte, at det er dig. Prøv igen.",
      failed: "Vi kunne ikke slette det lige nu. Prøv igen.",
    },
  },
  status: {
    endFailed: "Vi kunne ikke opdatere det lige nu. Prøv igen.",
  },
  dashboard: {
    birthCta: "Jeg har født",
    manageCta: "Administrer graviditetsregistrering",
  },
};

const pregnancyEndCopyMs: PregnancyEndCopy = {
  eyebrow: "Kehamilan",
  title: "Penjejakan kehamilan",
  subtitle:
    "Rekodkan bagaimana kehamilan anda berakhir, atau urus data kehamilan anda. Entri anda kekal pada peranti ini.",
  choice: {
    title: "Apa yang anda mahu lakukan?",
    birthLabel: "Saya telah bersalin",
    birthHint: "Rekodkan kelahiran dan tamatkan penjejakan kehamilan.",
    lossLabel: "Saya mengalami kehilangan",
    lossHint: "Beralih kembali kepada penjejakan kitaran, secara senyap.",
    otherLabel: "Sesuatu yang lain",
    otherHint: "Tamatkan penjejakan kehamilan atas sebab lain.",
    backCta: "Bukan sekarang",
  },
  birth: {
    title: "Tahniah",
    congratulations:
      "Tahniah atas kedatangan ahli baharu anda. Apabila anda bersedia, anda boleh menamatkan penjejakan kehamilan di sini.",
    congratulationsPlural:
      "Tahniah atas kedatangan ahli baharu anda. Apabila anda bersedia, anda boleh menamatkan penjejakan kehamilan di sini.",
    modeQuestion: "Bagaimana bayi anda dilahirkan?",
    modeQuestionPlural: "Bagaimana bayi-bayi anda dilahirkan?",
    modeHint: "Ini pilihan — anda boleh melangkaunya.",
    modeOptions: {
      vaginal: "Kelahiran pervaginam",
      cesarean: "Pembedahan caesarean",
      skip: "Lebih suka tidak menyatakan",
    },
    confirmCta: "Tamatkan penjejakan kehamilan",
    backCta: "Kembali",
    dialog: {
      title: "Tamatkan penjejakan kehamilan?",
      body: "Ovumcy akan menamatkan penjejakan kehamilan. Entri kehamilan anda kekal disimpan pada peranti ini.",
      confirm: "Tamatkan",
      cancel: "Teruskan penjejakan",
    },
  },
  loss: {
    title: "Menamatkan penjejakan kehamilan",
    acknowledgment: "Kami bersimpati atas apa yang sedang anda lalui.",
    body: "Ovumcy akan beralih kembali kepada penjejakan kitaran. Entri anda kekal disimpan pada peranti ini, dan tiada apa-apa dikongsi. Anda boleh membuang data kehamilan ini pada bila-bila masa.",
    confirmCta: "Teruskan",
    backCta: "Bukan sekarang",
    dialog: {
      title: "Beralih kembali kepada penjejakan kitaran?",
      body: "Ovumcy akan menghentikan penjejakan kehamilan dan kembali ke kitaran anda. Anda juga boleh melakukannya kemudian.",
      confirm: "Beralih kembali",
      cancel: "Bukan sekarang",
    },
  },
  other: {
    title: "Menamatkan penjejakan kehamilan",
    acknowledgment:
      "Anda boleh menamatkan penjejakan kehamilan di sini, mengikut rentak anda sendiri.",
    body: "Ovumcy akan beralih kembali kepada penjejakan kitaran. Entri anda kekal disimpan pada peranti ini. Anda boleh membuang data kehamilan ini pada bila-bila masa.",
    confirmCta: "Teruskan",
    backCta: "Bukan sekarang",
    dialog: {
      title: "Beralih kembali kepada penjejakan kitaran?",
      body: "Ovumcy akan menghentikan penjejakan kehamilan dan kembali ke kitaran anda. Anda juga boleh melakukannya kemudian.",
      confirm: "Beralih kembali",
      cancel: "Bukan sekarang",
    },
  },
  manage: {
    title: "Urus penjejakan kehamilan",
    noActiveBody:
      "Anda tidak mempunyai kehamilan aktif dalam Ovumcy. Anda boleh membuang data kehamilan yang disimpan di bawah.",
    emptyBody: "Anda tidak mempunyai sebarang data kehamilan dalam Ovumcy.",
    backCta: "Kembali",
    hubTitle: "Kehamilan dan selepas bersalin",
    hubDescription:
      "Urus atau padam data kehamilan, selepas bersalin dan semakan yang disimpan.",
    hubDescriptionStart: "Mulakan penjejakan selepas bersalin dari tarikh lahir.",
  },
  updateDueDate: {
    rowLabel: "Kemas kini tarikh jangkaan bersalin",
    stepTitle: "Kemas kini tarikh jangkaan bersalin anda",
    confirmCta: "Simpan tarikh jangkaan bersalin",
  },
  endDate: {
    birthLabel: "Tarikh lahir",
    label: "Tarikh tamat",
    hint: "Ubah jika ini berlaku pada hari yang lebih awal.",
    errors: {
      missingDate: "Masukkan tarikh.",
      invalidDate: "Masukkan tarikh yang sah sebagai YYYY-MM-DD.",
      future: "Tarikh tidak boleh pada masa hadapan.",
      beforeStart: "Tarikh tidak boleh sebelum kehamilan ini bermula.",
    },
  },
  delete: {
    cta: "Padam data kehamilan",
    title: "Padam data kehamilan",
    body: "Ini membuang semua rekod kehamilan, kiraan tendangan dan sesi kontraksi daripada peranti ini secara kekal. Sejarah kitaran dan log harian anda tidak terjejas. Ini tidak boleh dibatalkan.",
    deviceAuthPrompt: "Sahkan ini anda untuk memadam data kehamilan",
    dialog: {
      title: "Padam semua data kehamilan?",
      body: "Ini memadam setiap rekod kehamilan, kiraan tendangan dan sesi kontraksi pada peranti ini secara kekal. Ini tidak boleh dibatalkan.",
      confirm: "Padam",
      cancel: "Batal",
    },
    status: {
      deviceAuthUnavailable:
        "Pengesahan peranti tidak tersedia, jadi ini tidak dapat diteruskan.",
      deviceAuthFailed: "Kami tidak dapat mengesahkan ini anda. Cuba lagi.",
      failed: "Kami tidak dapat memadamkannya sekarang. Cuba lagi.",
    },
  },
  status: {
    endFailed: "Kami tidak dapat mengemas kininya sekarang. Cuba lagi.",
  },
  dashboard: {
    birthCta: "Saya telah bersalin",
    manageCta: "Urus penjejakan kehamilan",
  },
};

const pregnancyEndCopyCatalog: Record<InterfaceLanguage, PregnancyEndCopy> = {
  en: pregnancyEndCopyEn,
  ru: pregnancyEndCopyRu,
  es: pregnancyEndCopyEs,
  de: pregnancyEndCopyDe,
  fr: pregnancyEndCopyFr,
  it: pregnancyEndCopyIt,
  da: pregnancyEndCopyDa,
  ms: pregnancyEndCopyMs,
};

export type { PregnancyEndCopy };

export function getPregnancyEndCopy(language: string | null | undefined) {
  return pregnancyEndCopyCatalog[resolveCopyLanguage(language)];
}
