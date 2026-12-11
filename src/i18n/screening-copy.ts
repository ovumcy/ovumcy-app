import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

// Mood-screening copy — the MOST sensitive copy surface in the app.
// Tone rules (SECURITY.md medical-safety invariant, applied more strictly here):
// this is a screening check-in, NEVER a diagnosis, verdict, or instruction;
// calm, warm, non-alarming; no exclamation marks anywhere. The result bands are
// supportive signals, not clinical statements.
//
// Instrument: Patient Health Questionnaire-9 (PHQ-9), developed by Drs. Robert
// L. Spitzer, Janet B.W. Williams, Kurt Kroenke and colleagues with an
// educational grant from Pfizer Inc. — "No permission required to reproduce,
// translate, display or distribute." Every locale's `intro.instruction` (the
// stem), `options` and `items` are the OFFICIAL translation published on
// phqscreeners.com, verbatim (en: English; ru: Russian for Russia; de: German
// for Germany; fr: French for France; es: Spanish for Spain; it: Italian for
// Italy; da: Danish for Denmark; ms: Malay for Malaysia) — never edit them as
// ordinary copy. They keep the official register (es/it formal address) even
// where the surrounding app copy is informal. Deviations: de item 3 gains the
// space the source omits after a comma; ms line breaks are joined with single
// spaces and ms item 8's double space after "perasan?" became one. da items 6
// and 8 carry the source's en dash (U+2013), re-checked 2026-12 (APP-80).
//
// No EPDS item text ships: stored EPDS responses surface only as
// date + instrument + score in history.

const screeningCopyEn = {
  // Dashboard offer card. Deliberately gentle-persistent: dismiss is
  // screen-session-local only, so it reappears next visit (see
  // screening-service.buildScreeningOfferViewData).
  offer: {
    title: "A gentle check-in on how you are feeling",
    body: "A short, private set of questions about the past two weeks. It is a check-in you can do at your own pace, not a test.",
    ctaLabel: "Start the check-in",
  },
  intro: {
    title: "How you have been feeling",
    body: "These 9 questions ask how often, over the last 2 weeks, you have been bothered by some common problems. It is a general depression questionnaire, not a diagnosis. There are no right or wrong answers.",
    instruction:
      "Over the last 2 weeks, how often have you been bothered by any of the following problems?",
    privacyNote: "Your answers stay on this device, encrypted.",
    attribution:
      "Patient Health Questionnaire (PHQ-9). Developed by Drs. Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke and colleagues, with an educational grant from Pfizer Inc.",
    startCta: "Begin",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Question ${current} of ${total}`,
    next: "Next",
    back: "Back",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Not at all",
    "Several days",
    "More than half the days",
    "Nearly every day",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Little interest or pleasure in doing things",
    "Feeling down, depressed, or hopeless",
    "Trouble falling or staying asleep, or sleeping too much",
    "Feeling tired or having little energy",
    "Poor appetite or overeating",
    "Feeling bad about yourself — or that you are a failure or have let yourself or your family down",
    "Trouble concentrating on things, such as reading the newspaper or watching television",
    "Moving or speaking so slowly that other people could have noticed? Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual",
    "Thoughts that you would be better off dead or of hurting yourself in some way",
  ],
  result: {
    title: "Your check-in",
    scoreCaption: (score: number) => `Total ${score} of 27`,
    disclaimer:
      "This is a screening check-in, not a diagnosis, and its result can be inaccurate. Only a doctor can assess how you are feeling. It can help to keep track of how these answers change over time.",
    doneCta: "Done",
    saveError:
      "We could not save this check-in, so it will not appear in your history. You can try again later.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Thanks for checking in",
      body: "Your answers do not suggest anything urgent. Keep checking in with yourself, and reach out to your doctor any time something is on your mind.",
    },
    mild: {
      title: "It may help to keep an eye on this",
      body: "Some of your answers suggest things have been harder lately. It can help to check in again in a couple of weeks, and to mention it to your doctor or midwife if it continues.",
    },
    moderate: {
      title: "It may help to talk this through",
      body: "Many people with answers in this range find it helpful to talk it through with their doctor, midwife, or health visitor.",
    },
    moderatelySevere: {
      title: "Sharing this with your doctor could help",
      body: "We would encourage you to share these answers with your doctor soon. Support is available, and you do not have to manage this on your own.",
    },
    severe: {
      title: "Please share this with your doctor soon",
      body: "We would encourage you to contact your doctor soon and share these answers. Support is available, and you do not have to manage this on your own.",
    },
  },
  history: {
    title: "Your check-ins",
    empty: "You have no saved check-ins yet.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, score ${score} of ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Last check-in: ${date}, ${instrument} score ${score} of ${maxScore}`,
    openCta: "See past check-ins",
    backCta: "Back",
  },
  // Delete row + dialog on the manage screen. Same device-auth + confirm shape
  // as the postpartum delete, but a SEPARATE row for a separate sensitive class
  // (screening data is never deleted as a side effect of deleting postpartum
  // data — explicit consent per class).
  delete: {
    cta: "Delete check-in data",
    title: "Delete check-in data",
    body: "This permanently removes every saved check-in from this device. Your cycle history, day logs, pregnancy, and postpartum data are not affected. This cannot be undone.",
    deviceAuthPrompt: "Confirm it is you to delete your check-in data",
    dialog: {
      title: "Delete all check-in data?",
      body: "This permanently deletes every saved check-in on this device. This cannot be undone.",
      confirm: "Delete",
      cancel: "Cancel",
    },
    status: {
      deviceAuthUnavailable:
        "Device authentication is not available, so this cannot continue.",
      deviceAuthFailed: "We could not verify it is you. Please try again.",
      failed: "We could not delete this just now. Please try again.",
    },
  },
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "This is a general depression questionnaire, not a diagnosis, and its result can be inaccurate. It does not replace a doctor. If you are worried about how you feel, please see your doctor.",
} as const;

type ScreeningCopy = WidenLiteral<typeof screeningCopyEn>;

const screeningCopyRu: ScreeningCopy = {
  offer: {
    title: "Короткий опрос о самочувствии",
    body: "Несколько личных вопросов о последних двух неделях. Отвечайте в своём темпе — это опрос, а не тест.",
    ctaLabel: "Начать опрос",
  },
  intro: {
    title: "Как Вы себя чувствовали",
    body: "Эти 9 вопросов о том, как часто за последние 2 недели Вас беспокоили некоторые распространённые проблемы. Это общий опросник о депрессии, а не диагноз. Здесь нет правильных или неправильных ответов.",
    instruction:
      "Как часто за последние 2 недели Вас беспокоили следующие проблемы?",
    privacyNote: "Ваши ответы остаются на этом устройстве, в зашифрованном виде.",
    attribution:
      "Опросник по состоянию здоровья-9 (PHQ-9). Разработан докторами Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke и их коллегами в рамках образовательного гранта компании Pfizer Inc.",
    startCta: "Начать",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Вопрос ${current} из ${total}`,
    next: "Далее",
    back: "Назад",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Ни разу",
    "Несколько дней",
    "Более недели",
    "Почти каждый день",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Вам не хотелось ничего делать",
    "У Вас было плохое настроение, Вы были подавлены или испытывали чувство безысходности",
    "Вам было трудно заснуть, у Вас был прерывистый сон, или Вы слишком много спали",
    "Вы были утомлены, или у Вас было мало сил",
    "У Вас был плохой аппетит, или Вы переедали",
    "Вы плохо о себе думали: считали себя неудачником (неудачницей), или были в себе разочарованы, или считали, что подвели свою семью",
    "Вам было трудно сосредоточиться (например, на чтении газеты или на просмотре телепередач)",
    "Вы двигались или говорили настолько медленно, что окружающие это замечали? Или, наоборот, Вы были настолько суетливы или взбудоражены, что двигались гораздо больше обычного",
    "Вас посещали мысли о том, что Вам лучше было бы умереть, или о том, чтобы причинить себе какой-нибудь вред",
  ],
  result: {
    title: "Ваш результат",
    scoreCaption: (score: number) => `Всего ${score} из 27`,
    disclaimer:
      "Это скрининговый опрос, а не диагноз, и его результат может быть неточным. Оценить Ваше состояние может только врач. Полезно отслеживать, как эти ответы меняются со временем.",
    doneCta: "Готово",
    saveError:
      "Не удалось сохранить этот опрос, поэтому он не появится в истории. Можно попробовать позже.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Спасибо, что уделили время",
      body: "Ваши ответы не указывают на что-то срочное. Продолжайте прислушиваться к себе и обращайтесь к врачу всякий раз, когда что-то Вас беспокоит.",
    },
    mild: {
      title: "Стоит понаблюдать за собой",
      body: "Некоторые ответы говорят о том, что в последнее время Вам было тяжелее. Можно пройти опрос снова через пару недель, а если так будет продолжаться — рассказать об этом врачу или акушерке.",
    },
    moderate: {
      title: "Возможно, стоит это обсудить",
      body: "Многим с ответами в этом диапазоне помогает обсудить это с врачом, акушеркой или патронажной медсестрой.",
    },
    moderatelySevere: {
      title: "Поделиться этим с врачом может помочь",
      body: "Мы советуем в ближайшее время поделиться этими ответами с врачом. Поддержка доступна, и Вам не нужно справляться с этим в одиночку.",
    },
    severe: {
      title: "Пожалуйста, покажите это врачу в ближайшее время",
      body: "Мы советуем в ближайшее время обратиться к врачу и рассказать об этих ответах. Поддержка доступна, и Вам не нужно справляться с этим в одиночку.",
    },
  },
  history: {
    title: "Ваши опросы",
    empty: "У Вас пока нет сохранённых опросов.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, балл ${score} из ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Последний опрос: ${date}, ${instrument}, балл ${score} из ${maxScore}`,
    openCta: "Смотреть прошлые опросы",
    backCta: "Назад",
  },
  delete: {
    cta: "Удалить данные опросов",
    title: "Удалить данные опросов",
    body: "Это безвозвратно удалит все сохранённые опросы с этого устройства. История цикла, дневник дней, данные о беременности и послеродовом периоде не затрагиваются. Отменить нельзя.",
    deviceAuthPrompt: "Подтвердите, что это Вы, чтобы удалить данные опросов",
    dialog: {
      title: "Удалить все данные опросов?",
      body: "Это безвозвратно удалит все сохранённые опросы на этом устройстве. Отменить нельзя.",
      confirm: "Удалить",
      cancel: "Отмена",
    },
    status: {
      deviceAuthUnavailable:
        "Аутентификация устройства недоступна, поэтому действие нельзя продолжить.",
      deviceAuthFailed: "Не удалось подтвердить, что это Вы. Попробуйте снова.",
      failed: "Не удалось удалить сейчас. Попробуйте снова.",
    },
  },
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Это общий опросник о депрессии, а не диагноз, и его результат может быть неточным. Он не заменяет врача. Если Вас беспокоит Ваше состояние, обратитесь к врачу.",
};

const screeningCopyDe: ScreeningCopy = {
  offer: {
    title: "Ein sanftes Innehalten, wie es Ihnen geht",
    body: "Eine kurze, private Reihe von Fragen zu den letzten zwei Wochen. Ein Innehalten in Ihrem eigenen Tempo, kein Test.",
    ctaLabel: "Innehalten starten",
  },
  intro: {
    title: "Wie Sie sich gefühlt haben",
    body: "Diese 9 Fragen betreffen, wie oft Sie sich in den letzten 2 Wochen durch einige häufige Beschwerden beeinträchtigt fühlten. Es ist ein allgemeiner Fragebogen zu Depression, keine Diagnose. Es gibt keine richtigen oder falschen Antworten.",
    instruction:
      "Wie oft fühlten Sie sich im Verlauf der letzten 2 Wochen durch die folgenden Beschwerden beeinträchtigt?",
    privacyNote: "Ihre Antworten bleiben verschlüsselt auf diesem Gerät.",
    attribution:
      "Gesundheitsfragebogen für Patienten (PHQ-9). Entwickelt von Dr. Robert L. Spitzer, Dr. Janet B.W. Williams, Dr. Kurt Kroenke und Kollegen, mit Forschungsbeihilfe von Pfizer Inc.",
    startCta: "Beginnen",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Frage ${current} von ${total}`,
    next: "Weiter",
    back: "Zurück",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Überhaupt nicht",
    "An einzelnen Tagen",
    "An mehr als der Hälfte der Tage",
    "Beinahe jeden Tag",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Wenig Interesse oder Freude an Ihren Tätigkeiten",
    "Niedergeschlagenheit, Schwermut oder Hoffnungslosigkeit",
    "Schwierigkeiten, ein- oder durchzuschlafen, oder vermehrter Schlaf",
    "Müdigkeit oder Gefühl, keine Energie zu haben",
    "Verminderter Appetit oder übermäßiges Bedürfnis zu essen",
    "Schlechte Meinung von sich selbst; Gefühl, ein Versager zu sein oder die Familie enttäuscht zu haben",
    "Schwierigkeiten, sich auf etwas zu konzentrieren, z. B. beim Zeitungslesen oder Fernsehen",
    "Waren Ihre Bewegungen oder Ihre Sprache so verlangsamt, dass es auch anderen auffallen würde? Oder waren Sie im Gegenteil „zappelig“ oder ruhelos und hatten dadurch einen stärkeren Bewegungsdrang als sonst?",
    "Gedanken, dass Sie lieber tot wären oder sich Leid zufügen möchten",
  ],
  result: {
    title: "Ihr Innehalten",
    scoreCaption: (score: number) => `Insgesamt ${score} von 27`,
    disclaimer:
      "Dies ist ein Screening-Innehalten, keine Diagnose, und das Ergebnis kann ungenau sein. Nur eine Ärztin oder ein Arzt kann einschätzen, wie es Ihnen geht. Es kann helfen, zu verfolgen, wie sich diese Antworten mit der Zeit verändern.",
    doneCta: "Fertig",
    saveError:
      "Wir konnten dieses Innehalten nicht speichern, daher erscheint es nicht in Ihrem Verlauf. Sie können es später erneut versuchen.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Danke fürs Innehalten",
      body: "Ihre Antworten deuten auf nichts Dringendes hin. Achten Sie weiter auf sich und wenden Sie sich jederzeit an Ihre Ärztin oder Ihren Arzt, wenn Sie etwas beschäftigt.",
    },
    mild: {
      title: "Es kann helfen, das im Blick zu behalten",
      body: "Einige Ihrer Antworten deuten darauf hin, dass es zuletzt schwerer war. Es kann helfen, in ein paar Wochen erneut innezuhalten und es Ihrer Ärztin, Ihrem Arzt oder Ihrer Hebamme zu sagen, wenn es anhält.",
    },
    moderate: {
      title: "Es kann helfen, darüber zu sprechen",
      body: "Vielen Menschen mit Antworten in diesem Bereich hilft es, mit ihrer Ärztin, ihrem Arzt oder ihrer Hebamme darüber zu sprechen.",
    },
    moderatelySevere: {
      title: "Es kann helfen, dies ärztlich zu besprechen",
      body: "Wir möchten Sie ermutigen, diese Antworten bald mit Ihrer Ärztin oder Ihrem Arzt zu teilen. Es gibt Unterstützung, und Sie müssen das nicht allein bewältigen.",
    },
    severe: {
      title: "Bitte sprechen Sie bald mit Ihrer Ärztin oder Ihrem Arzt",
      body: "Wir möchten Sie ermutigen, sich bald an Ihre Ärztin oder Ihren Arzt zu wenden und diese Antworten zu teilen. Es gibt Unterstützung, und Sie müssen das nicht allein bewältigen.",
    },
  },
  history: {
    title: "Ihre Momente des Innehaltens",
    empty: "Sie haben noch keine gespeicherten Einträge.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, Wert ${score} von ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Letztes Innehalten: ${date}, ${instrument}-Wert ${score} von ${maxScore}`,
    openCta: "Frühere Einträge ansehen",
    backCta: "Zurück",
  },
  delete: {
    cta: "Check-in-Daten löschen",
    title: "Check-in-Daten löschen",
    body: "Damit werden alle gespeicherten Einträge dauerhaft von diesem Gerät entfernt. Ihr Zyklusverlauf, Ihre Tageseinträge, Ihre Schwangerschafts- und Wochenbettdaten sind nicht betroffen. Das kann nicht rückgängig gemacht werden.",
    deviceAuthPrompt:
      "Bestätigen Sie, dass Sie es sind, um Ihre Check-in-Daten zu löschen",
    dialog: {
      title: "Alle Check-in-Daten löschen?",
      body: "Damit werden alle gespeicherten Einträge auf diesem Gerät dauerhaft gelöscht. Das kann nicht rückgängig gemacht werden.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Dies ist ein allgemeiner Fragebogen zu Depression, keine Diagnose, und das Ergebnis kann ungenau sein. Er ersetzt keinen Arztbesuch. Wenn Sie sich Sorgen um Ihr Befinden machen, wenden Sie sich bitte an Ihre Ärztin oder Ihren Arzt.",
};

const screeningCopyFr: ScreeningCopy = {
  offer: {
    title: "Un point tout en douceur sur comment vous allez",
    body: "Un court ensemble de questions privées sur les deux dernières semaines. Un point à votre rythme, pas un test.",
    ctaLabel: "Commencer le point",
  },
  intro: {
    title: "Comment vous vous êtes sentie",
    body: "Ces 9 questions portent sur la fréquence à laquelle, au cours des 2 dernières semaines, vous avez été gênée par certains problèmes courants. C'est un questionnaire général sur la dépression, pas un diagnostic. Il n'y a pas de bonnes ni de mauvaises réponses.",
    instruction:
      "Au cours des 2 dernières semaines, selon quelle fréquence avez-vous été gêné(e) par les problèmes suivants ?",
    privacyNote: "Vos réponses restent sur cet appareil, chiffrées.",
    attribution:
      "Questionnaire sur la santé du patient (PHQ-9). Développé par les Dr Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke et leurs collègues grâce à une allocation d’études de Pfizer Inc.",
    startCta: "Commencer",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Question ${current} sur ${total}`,
    next: "Suivant",
    back: "Précédent",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Jamais",
    "Plusieurs jours",
    "Plus de la moitié du temps",
    "Presque tous les jours",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Peu d’intérêt ou de plaisir à faire les choses",
    "Être triste, déprimé(e) ou désespéré(e)",
    "Difficultés à s’endormir ou à rester endormi(e), ou dormir trop",
    "Se sentir fatigué(e) ou manquer d’énergie",
    "Avoir peu d’appétit ou manger trop",
    "Avoir une mauvaise opinion de soi-même, ou avoir le sentiment d’être nul(le), ou d’avoir déçu sa famille ou s’être déçu(e) soi-même",
    "Avoir du mal à se concentrer, par exemple, pour lire le journal ou regarder la télévision",
    "Bouger ou parler si lentement que les autres auraient pu le remarquer. Ou au contraire, être si agité(e) que vous avez eu du mal à tenir en place par rapport à d’habitude",
    "Penser qu’il vaudrait mieux mourir ou envisager de vous faire du mal d’une manière ou d’une autre",
  ],
  result: {
    title: "Votre point",
    scoreCaption: (score: number) => `Total ${score} sur 27`,
    disclaimer:
      "Ceci est un point de dépistage, pas un diagnostic, et son résultat peut être imprécis. Seul un médecin peut évaluer comment vous allez. Il peut être utile de suivre l'évolution de ces réponses au fil du temps.",
    doneCta: "Terminé",
    saveError:
      "Nous n'avons pas pu enregistrer ce point, il n'apparaîtra donc pas dans votre historique. Vous pouvez réessayer plus tard.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Merci d'avoir fait le point",
      body: "Vos réponses ne suggèrent rien d'urgent. Continuez à prendre soin de vous et parlez à votre médecin dès que quelque chose vous préoccupe.",
    },
    mild: {
      title: "Il peut être utile d'y rester attentive",
      body: "Certaines de vos réponses suggèrent que les choses ont été plus difficiles ces derniers temps. Il peut être utile de refaire le point dans quelques semaines et d'en parler à votre médecin ou à votre sage-femme si cela continue.",
    },
    moderate: {
      title: "Il peut être utile d'en parler",
      body: "Beaucoup de personnes ayant des réponses dans cette plage trouvent utile d'en parler à leur médecin ou à leur sage-femme.",
    },
    moderatelySevere: {
      title: "En parler à votre médecin pourrait aider",
      body: "Nous vous encourageons à partager bientôt ces réponses avec votre médecin. Du soutien existe, et vous n'avez pas à gérer cela seule.",
    },
    severe: {
      title: "Parlez-en bientôt à votre médecin",
      body: "Nous vous encourageons à contacter bientôt votre médecin et à lui faire part de ces réponses. Du soutien existe, et vous n'avez pas à gérer cela seule.",
    },
  },
  history: {
    title: "Vos points",
    empty: "Vous n'avez pas encore de point enregistré.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, score ${score} sur ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Dernier point : ${date}, ${instrument} ${score} sur ${maxScore}`,
    openCta: "Voir les points passés",
    backCta: "Retour",
  },
  delete: {
    cta: "Supprimer les données des points",
    title: "Supprimer les données des points",
    body: "Cela supprime définitivement tous les points enregistrés de cet appareil. Votre historique de cycle, vos journaux quotidiens, vos données de grossesse et de post-partum ne sont pas affectés. Cette action est irréversible.",
    deviceAuthPrompt:
      "Confirmez votre identité pour supprimer les données de vos points",
    dialog: {
      title: "Supprimer toutes les données des points ?",
      body: "Cela supprime définitivement tous les points enregistrés sur cet appareil. Cette action est irréversible.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Il s'agit d'un questionnaire général sur la dépression, pas d'un diagnostic, et son résultat peut être imprécis. Il ne remplace pas un médecin. Si votre état vous inquiète, consultez votre médecin.",
};

const screeningCopyEs: ScreeningCopy = {
  offer: {
    title: "Una pausa amable sobre cómo te sientes",
    body: "Un conjunto breve y privado de preguntas sobre las últimas dos semanas. Una pausa a tu ritmo, no una prueba.",
    ctaLabel: "Empezar la pausa",
  },
  intro: {
    title: "Cómo te has sentido",
    body: "Estas 9 preguntas tratan sobre con qué frecuencia, durante las últimas 2 semanas, te han molestado algunos problemas frecuentes. Es un cuestionario general sobre depresión, no un diagnóstico. No hay respuestas correctas ni incorrectas.",
    instruction:
      "Durante las últimas 2 semanas ¿con qué frecuencia le ha molestado alguno de los siguientes problemas?",
    privacyNote: "Tus respuestas se quedan en este dispositivo, cifradas.",
    attribution:
      "Cuestionario de salud del paciente (PHQ-9). Desarrollado por los doctores Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke y colaboradores, con una beca otorgada por Pfizer Inc.",
    startCta: "Empezar",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Pregunta ${current} de ${total}`,
    next: "Siguiente",
    back: "Atrás",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Nunca",
    "Varios días",
    "Más de la mitad de los días",
    "Casi cada día",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Poco interés o alegría por hacer cosas",
    "Sensación de estar decaído/a, deprimido/a o desesperanzado/a",
    "Problemas para quedarse dormido/a, para seguir durmiendo o dormir demasiado",
    "Sensación de cansancio o de tener poca energía",
    "Poco apetito o comer demasiado",
    "Sentirse mal consigo mismo/a; sentir que es un/a fracasado/a o que ha decepcionado a su familia o a sí mismo/a",
    "Problemas para concentrarse en algo, como leer el periódico o ver la televisión",
    "Moverse o hablar tan despacio que los demás pueden haberlo notado. O lo contrario: estar tan inquieto/a o agitado/a que se ha estado moviendo de un lado a otro más de lo habitual",
    "Pensamientos de que estaría mejor muerto/a o de querer hacerse daño de algún modo",
  ],
  result: {
    title: "Tu pausa",
    scoreCaption: (score: number) => `Total ${score} de 27`,
    disclaimer:
      "Esto es una pausa de cribado, no un diagnóstico, y su resultado puede ser impreciso. Solo un médico puede valorar cómo te sientes. Puede ayudar llevar un seguimiento de cómo cambian estas respuestas con el tiempo.",
    doneCta: "Hecho",
    saveError:
      "No pudimos guardar esta pausa, así que no aparecerá en tu historial. Puedes intentarlo de nuevo más tarde.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Gracias por hacer esta pausa",
      body: "Tus respuestas no sugieren nada urgente. Sigue prestándote atención y habla con tu médico siempre que algo te preocupe.",
    },
    mild: {
      title: "Puede ayudar prestarle atención",
      body: "Algunas de tus respuestas sugieren que últimamente las cosas han sido más difíciles. Puede ayudar repetir la pausa en un par de semanas y comentarlo con tu médico o matrona si continúa.",
    },
    moderate: {
      title: "Puede ayudar hablarlo",
      body: "A muchas personas con respuestas en este rango les ayuda hablarlo con su médico o matrona.",
    },
    moderatelySevere: {
      title: "Compartir esto con tu médico podría ayudar",
      body: "Te animamos a compartir pronto estas respuestas con tu médico. Hay apoyo disponible y no tienes que afrontarlo sola.",
    },
    severe: {
      title: "Por favor, coméntalo pronto con tu médico",
      body: "Te animamos a contactar pronto con tu médico y compartir estas respuestas. Hay apoyo disponible y no tienes que afrontarlo sola.",
    },
  },
  history: {
    title: "Tus pausas",
    empty: "Todavía no tienes pausas guardadas.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, puntuación ${score} de ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Última pausa: ${date}, ${instrument} ${score} de ${maxScore}`,
    openCta: "Ver pausas anteriores",
    backCta: "Atrás",
  },
  delete: {
    cta: "Eliminar datos de las pausas",
    title: "Eliminar datos de las pausas",
    body: "Esto elimina de forma permanente todas las pausas guardadas de este dispositivo. Tu historial de ciclo, tus registros diarios y tus datos de embarazo y posparto no se ven afectados. No se puede deshacer.",
    deviceAuthPrompt:
      "Confirma que eres tú para eliminar los datos de tus pausas",
    dialog: {
      title: "¿Eliminar todos los datos de las pausas?",
      body: "Esto elimina de forma permanente todas las pausas guardadas en este dispositivo. No se puede deshacer.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Es un cuestionario general sobre depresión, no un diagnóstico, y su resultado puede ser impreciso. No sustituye a un médico. Si te preocupa cómo te sientes, consulta a tu médico.",
};

const screeningCopyIt: ScreeningCopy = {
  offer: {
    title: "Un momento delicato su come ti senti",
    body: "Una breve serie di domande private sulle ultime due settimane. Un momento con i tuoi tempi, non un test.",
    ctaLabel: "Inizia il momento",
  },
  intro: {
    title: "Come ti sei sentita",
    body: "Queste 9 domande riguardano con quale frequenza, nelle ultime 2 settimane, ti hanno dato fastidio alcuni problemi comuni. È un questionario generale sulla depressione, non una diagnosi. Non ci sono risposte giuste o sbagliate.",
    instruction:
      "Nelle ultime 2 settimane, con quale frequenza le ha dato fastidio ciascuno dei seguenti problemi?",
    privacyNote: "Le tue risposte restano su questo dispositivo, cifrate.",
    attribution:
      "Questionario sulla salute del/della paziente (PHQ-9). Elaborato dai dottori Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke e colleghi, con un finanziamento da parte della Pfizer Inc.",
    startCta: "Inizia",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Domanda ${current} di ${total}`,
    next: "Avanti",
    back: "Indietro",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Mai",
    "Alcuni giorni",
    "Per più della metà dei giorni",
    "Quasi ogni giorno",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Scarso interesse o piacere nel fare le cose",
    "Sentirsi giù, triste o disperato/a",
    "Problemi ad addormentarsi o a dormire tutta la notte senza svegliarsi, o a dormire troppo",
    "Sentirsi stanco/a o avere poca energia",
    "Scarso appetito o mangiare troppo",
    "Avere una scarsa opinione di sé, o sentirsi un/una fallito/a o aver deluso se stesso/a o i propri familiari",
    "Difficoltà a concentrarsi su qualcosa, per esempio leggere il giornale o guardare la televisione",
    "Muoversi o parlare così lentamente da poter essere notato/a da altre persone. O, al contrario, essere così irrequieto/a da muoversi molto più del solito",
    "Pensare che sarebbe meglio morire o farsi del male in un modo o nell’altro",
  ],
  result: {
    title: "Il tuo momento",
    scoreCaption: (score: number) => `Totale ${score} su 27`,
    disclaimer:
      "Questo è un momento di screening, non una diagnosi, e il risultato può essere impreciso. Solo un medico può valutare come stai. Può aiutare tenere traccia di come queste risposte cambiano nel tempo.",
    doneCta: "Fatto",
    saveError:
      "Non siamo riusciti a salvare questo momento, quindi non comparirà nella cronologia. Puoi riprovare più tardi.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Grazie per esserti fermata un momento",
      body: "Le tue risposte non suggeriscono nulla di urgente. Continua ad ascoltarti e rivolgiti al tuo medico ogni volta che qualcosa ti preoccupa.",
    },
    mild: {
      title: "Può aiutare tenerlo d'occhio",
      body: "Alcune delle tue risposte suggeriscono che ultimamente è stato più difficile. Può aiutare ripetere il momento tra un paio di settimane e parlarne con il tuo medico o la tua ostetrica se continua.",
    },
    moderate: {
      title: "Può aiutare parlarne",
      body: "Molte persone con risposte in questo intervallo trovano utile parlarne con il proprio medico o la propria ostetrica.",
    },
    moderatelySevere: {
      title: "Condividerlo con il tuo medico potrebbe aiutare",
      body: "Ti incoraggiamo a condividere presto queste risposte con il tuo medico. Il supporto è disponibile e non devi affrontarlo da sola.",
    },
    severe: {
      title: "Per favore, parlane presto con il tuo medico",
      body: "Ti incoraggiamo a contattare presto il tuo medico e a condividere queste risposte. Il supporto è disponibile e non devi affrontarlo da sola.",
    },
  },
  history: {
    title: "I tuoi momenti",
    empty: "Non hai ancora momenti salvati.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, punteggio ${score} su ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Ultimo momento: ${date}, ${instrument} ${score} su ${maxScore}`,
    openCta: "Vedi i momenti passati",
    backCta: "Indietro",
  },
  delete: {
    cta: "Elimina i dati dei momenti",
    title: "Elimina i dati dei momenti",
    body: "Questo rimuove definitivamente ogni momento salvato da questo dispositivo. La cronologia del ciclo, i diari giornalieri e i dati su gravidanza e post-partum non sono interessati. Non può essere annullato.",
    deviceAuthPrompt:
      "Conferma che sei tu per eliminare i dati dei tuoi momenti",
    dialog: {
      title: "Eliminare tutti i dati dei momenti?",
      body: "Questo elimina definitivamente ogni momento salvato su questo dispositivo. Non può essere annullato.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "È un questionario generale sulla depressione, non una diagnosi, e il risultato può essere impreciso. Non sostituisce un medico. Se sei preoccupata per come ti senti, rivolgiti al tuo medico.",
};

const screeningCopyDa: ScreeningCopy = {
  offer: {
    title: "En blid check-in om, hvordan du har det",
    body: "Nogle få private spørgsmål om de seneste to uger. Du kan tage den i dit eget tempo – det er en check-in, ikke en test.",
    ctaLabel: "Start check-in",
  },
  intro: {
    title: "Hvordan du har haft det",
    body: "Disse 9 spørgsmål handler om, hvor ofte du de seneste 2 uger har været generet af nogle almindelige problemer. Det er et generelt spørgeskema om depression, ikke en diagnose. Der er ingen rigtige eller forkerte svar.",
    instruction:
      "Inden for de seneste 2 uger, hvor ofte har du været generet af følgende problemer?",
    privacyNote: "Dine svar bliver på denne enhed, krypteret.",
    attribution:
      "Spørgeskema om dit helbred-9 (PHQ-9). Udviklet af dr. Robert L. Spitzer, dr. Janet B.W. Williams, dr. Kurt Kroenke og kolleger med et uddannelseslegat fra Pfizer Inc.",
    startCta: "Begynd",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Spørgsmål ${current} af ${total}`,
    next: "Næste",
    back: "Tilbage",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Slet ikke",
    "Flere dage",
    "Mere end halvdelen af dagene",
    "Næsten hver dag",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Lille interesse i eller glæde ved at gøre ting",
    "Følt dig nedtrykt, håbløs eller været deprimeret",
    "Problemer med at falde i søvn eller sove, eller med at sove for meget",
    "Følt dig træt eller har kun haft lidt energi",
    "Ringe appetit eller spist for meget",
    "Haft det dårligt med dig selv – eller følt, at du er en fiasko eller har skuffet dig selv eller din familie",
    "Problemer med at koncentrere dig om ting, såsom at læse avisen eller se TV",
    "Har bevæget dig eller talt så langsomt, at andre kunne have bemærket det? Eller det modsatte – været så rastløs eller hvileløs, at du har bevæget dig mere omkring end sædvanligt",
    "Tanker om, at det ville være bedre, hvis du var død eller om at gøre skade på dig selv på en eller anden måde",
  ],
  result: {
    title: "Din check-in",
    scoreCaption: (score: number) => `I alt ${score} af 27`,
    disclaimer:
      "Det er en screening-check-in, ikke en diagnose, og resultatet kan være upræcist. Kun en læge kan vurdere, hvordan du har det. Det kan hjælpe at holde øje med, hvordan svarene ændrer sig over tid.",
    doneCta: "Færdig",
    saveError:
      "Vi kunne ikke gemme denne check-in, så den vises ikke i din historik. Du kan prøve igen senere.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Tak, fordi du tjekkede ind",
      body: "Dine svar tyder ikke på noget akut. Bliv ved med at mærke efter, og kontakt din læge, når der er noget, du tænker på.",
    },
    mild: {
      title: "Det kan hjælpe at holde lidt øje med det",
      body: "Nogle af dine svar tyder på, at det har været sværere på det seneste. Det kan hjælpe at tjekke ind igen om et par uger og at nævne det for din læge eller jordemoder, hvis det fortsætter.",
    },
    moderate: {
      title: "Det kan hjælpe at tale om det",
      body: "Mange med svar i dette område oplever, at det hjælper at tale om det med deres læge, jordemoder eller sundhedsplejerske.",
    },
    moderatelySevere: {
      title: "Det kan hjælpe at dele det med din læge",
      body: "Vi vil opfordre dig til at dele disse svar med din læge snart. Der findes støtte, og du behøver ikke klare det alene.",
    },
    severe: {
      title: "Del det gerne med din læge snart",
      body: "Vi vil opfordre dig til at kontakte din læge snart og dele disse svar. Der findes støtte, og du behøver ikke klare det alene.",
    },
  },
  history: {
    title: "Dine check-ins",
    empty: "Du har ingen gemte check-ins endnu.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, score ${score} af ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Seneste check-in: ${date}, ${instrument}, score ${score} af ${maxScore}`,
    openCta: "Se tidligere check-ins",
    backCta: "Tilbage",
  },
  delete: {
    cta: "Slet check-in-data",
    title: "Slet check-in-data",
    body: "Det fjerner for altid alle gemte check-ins fra denne enhed. Din cyklushistorik, dagsregistreringer samt data om graviditet og efterfødselsperiode påvirkes ikke. Det kan ikke fortrydes.",
    deviceAuthPrompt: "Bekræft, at det er dig, for at slette dine check-in-data",
    dialog: {
      title: "Slet alle check-in-data?",
      body: "Det sletter for altid alle gemte check-ins på denne enhed. Det kan ikke fortrydes.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Det er et generelt spørgeskema om depression, ikke en diagnose, og resultatet kan være upræcist. Det erstatter ikke en læge. Hvis du er bekymret for, hvordan du har det, så tal med din læge.",
};

const screeningCopyMs: ScreeningCopy = {
  offer: {
    title: "Semakan ringkas tentang perasaan anda",
    body: "Beberapa soalan peribadi yang ringkas tentang dua minggu yang lalu. Ia ialah semakan yang boleh anda lakukan mengikut rentak anda sendiri, bukan ujian.",
    ctaLabel: "Mulakan semakan",
  },
  intro: {
    title: "Perasaan anda sejak kebelakangan ini",
    body: "9 soalan ini bertanya berapa kerap anda terganggu oleh beberapa masalah biasa dalam tempoh 2 minggu yang lalu. Ia ialah soal selidik umum tentang kemurungan, bukan diagnosis. Tiada jawapan yang betul atau salah.",
    instruction:
      "Dalam tempoh 2 minggu yang lalu, berapa kerapkah anda telah terganggu oleh sebarang masalah yang berikut?",
    privacyNote: "Jawapan anda kekal pada peranti ini, disulitkan.",
    attribution:
      "Soal Selidik Kesihatan Pesakit-9 (PHQ-9). Dibangunkan oleh Dr. Robert L. Spitzer, Dr. Janet B.W. Williams, Dr. Kurt Kroenke dan rakan-rakan, dengan bantuan pembiayaan pendidikan dari Pfizer Inc.",
    startCta: "Mula",
  },
  flow: {
    progress: (current: number, total: number) =>
      `Soalan ${current} daripada ${total}`,
    next: "Seterusnya",
    back: "Kembali",
  },
  // Official PHQ-9 response scale, ascending score order (0-3).
  options: [
    "Tiada langsung",
    "Beberapa hari",
    "Lebih daripada 7 hari",
    "Hampir setiap hari",
  ],
  // The nine official PHQ-9 items; the stem is intro.instruction.
  items: [
    "Kurang berminat atau keseronokan dalam melakukan sesuatu perkara",
    "Rasa sedih, tidak gembira atau putus asa",
    "Masalah untuk tidur atau tidur nyenyak atau tidur berlebihan",
    "Rasa letih atau mempunyai sedikit tenaga",
    "Kurang selera atau makan berlebihan",
    "Rasa buruk mengenai diri anda — atau anda seorang yang gagal atau anda telah menyebabkan diri anda atau keluarga anda kecewa",
    "Masalah untuk menumpukan perhatian ke atas sesuatu perkara seperti membaca surat khabar atau menonton televisyen",
    "Bergerak atau bercakap terlalu perlahan sehinggakan orang lain perasan? Atau sebaliknya — menjadi sangat resah atau gelisah sehinggakan anda telah bergerak dengan banyak daripada biasa",
    "Memikirkan adalah lebih baik saja jika anda mati atau mencederakan diri sendiri dalam beberapa cara",
  ],
  result: {
    title: "Semakan anda",
    scoreCaption: (score: number) => `Jumlah ${score} daripada 27`,
    disclaimer:
      "Ini ialah semakan saringan, bukan diagnosis, dan keputusannya mungkin tidak tepat. Hanya doktor yang boleh menilai perasaan anda. Ia mungkin membantu untuk memerhatikan bagaimana jawapan ini berubah dari semasa ke semasa.",
    doneCta: "Selesai",
    saveError:
      "Kami tidak dapat menyimpan semakan ini, jadi ia tidak akan muncul dalam sejarah anda. Anda boleh cuba lagi kemudian.",
  },
  // Neutral per-band result copy on the standard PHQ-9 cut-points
  // (5/10/15/20). Same calm register throughout; no band names a severity.
  bands: {
    minimal: {
      title: "Terima kasih kerana menyemak",
      body: "Jawapan anda tidak menunjukkan sesuatu yang mendesak. Teruskan menyemak perasaan diri sendiri, dan hubungi doktor anda pada bila-bila masa jika ada sesuatu yang mengganggu fikiran anda.",
    },
    mild: {
      title: "Mungkin membantu jika anda memerhatikan perkara ini",
      body: "Sesetengah jawapan anda menunjukkan keadaan lebih sukar kebelakangan ini. Mungkin membantu untuk membuat semakan lagi dalam beberapa minggu, dan memberitahu doktor atau bidan anda jika ia berterusan.",
    },
    moderate: {
      title: "Mungkin membantu jika anda berbincang tentangnya",
      body: "Ramai orang yang jawapannya dalam julat ini mendapati ia membantu untuk berbincang dengan doktor, bidan atau jururawat kesihatan mereka.",
    },
    moderatelySevere: {
      title: "Berkongsi perkara ini dengan doktor anda mungkin membantu",
      body: "Kami menggalakkan anda berkongsi jawapan ini dengan doktor anda tidak lama lagi. Sokongan tersedia, dan anda tidak perlu menanganinya seorang diri.",
    },
    severe: {
      title: "Sila kongsikan perkara ini dengan doktor anda tidak lama lagi",
      body: "Kami menggalakkan anda menghubungi doktor anda tidak lama lagi dan berkongsi jawapan ini. Sokongan tersedia, dan anda tidak perlu menanganinya seorang diri.",
    },
  },
  history: {
    title: "Semakan anda",
    empty: "Anda belum mempunyai semakan yang disimpan.",
    // Answers never surface in history — date, instrument and score only.
    rowLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `${date} — ${instrument}, skor ${score} daripada ${maxScore}`,
    lastCheckInLabel: (date: string, instrument: string, score: number, maxScore: number) =>
      `Semakan terakhir: ${date}, ${instrument}, skor ${score} daripada ${maxScore}`,
    openCta: "Lihat semakan lalu",
    backCta: "Kembali",
  },
  delete: {
    cta: "Padam data semakan",
    title: "Padam data semakan",
    body: "Ini membuang semua semakan yang disimpan daripada peranti ini secara kekal. Sejarah kitaran, log harian, data kehamilan dan data selepas bersalin anda tidak terjejas. Ini tidak boleh dibatalkan.",
    deviceAuthPrompt: "Sahkan ini anda untuk memadam data semakan anda",
    dialog: {
      title: "Padam semua data semakan?",
      body: "Ini memadam semua semakan yang disimpan pada peranti ini secara kekal. Ini tidak boleh dibatalkan.",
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
  // Shared safety line shown under the questionnaire and result.
  disclaimer:
    "Ini ialah soal selidik umum tentang kemurungan, bukan diagnosis, dan keputusannya mungkin tidak tepat. Ia tidak menggantikan doktor. Jika anda bimbang tentang perasaan anda, sila berjumpa doktor anda.",
};

const screeningCopyCatalog: Record<InterfaceLanguage, ScreeningCopy> = {
  en: screeningCopyEn,
  ru: screeningCopyRu,
  es: screeningCopyEs,
  de: screeningCopyDe,
  fr: screeningCopyFr,
  it: screeningCopyIt,
  da: screeningCopyDa,
  ms: screeningCopyMs,
};

export type { ScreeningCopy };

export function getScreeningCopy(language: string | null | undefined) {
  return screeningCopyCatalog[resolveCopyLanguage(language)];
}
