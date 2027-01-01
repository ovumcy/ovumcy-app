import type { InterfaceLanguage } from "../models/profile";

/**
 * What the app says about another recovery phrase under protocol v2. At every moment a
 * text says which phrase opens the backup, or that it is not decided and both are kept.
 * None says that a phrase can be thrown away: `result.keepUnused` stands beside one that
 * can still come into use. `%s` is the label of the button on the sync screen.
 */
export type PhraseChangeCopy = {
  changeLabel: string;
  card: { title: string; body: string };
  start: { prompt: string; accept: string; deviceAuthPrompt: string };
  // A change that was begun earlier and has no answer yet.
  waiting: {
    title: string;
    howToEnd: string;
    finishLabel: string;
    prompt: string;
    deviceAuthPrompt: string;
  };
  before: {
    title: string;
    letInHint: string;
    needsRemoval: string;
    nobodyLeaves: string;
    prompt: string;
    accept: string;
  };
  shown: {
    title: string;
    write: string;
    notInUseYet: string;
    // The same where the account has no backup yet.
    firstNotInUseYet: string;
    acknowledge: string;
    leavePrompt: string;
    firstLeavePrompt: string;
    leaveAccept: string;
    leaveCancel: string;
  };
  credentials: {
    explanation: string;
    finishExplanation: string;
    phraseLabel: string;
    // The names of the devices follow.
    removes: string;
    leavesUnfinished: string;
    permissionExpired: string;
    phraseWrong: string;
  };
  working: string;
  result: {
    title: string;
    inUse: string;
    shownNotInUse: string;
    earlierStays: string;
    undecided: string;
    lastShownInUse: string;
    shownBeforeInUse: string;
    // After `shownNotInUse`: the change that arrived is an earlier one.
    earlierShownInUse: string;
    changeAgain: string;
    notChanged: string;
    changedElsewhere: string;
    // The devices follow, one on each line.
    changedOn: string;
    deviceGone: string;
    notYou: string;
    voidsOwn: string;
    keepUnused: string;
    readLabel: string;
    details: string;
    removalFinished: string;
  };
  failure: { noAnswer: string; listFull: string; failed: string; notStored: string };
  giveUp: {
    prompt: string;
    // The names of the devices follow.
    devicesStay: string;
    question: string;
    accept: string;
  };
  copyQuestion: { earlierChange: string; cancelWaits: string };
  // With the removal of a device.
  removal: {
    whenQuestion: string;
    now: string;
    later: string;
    nowHint: string;
    alsoHint: string;
    alsoLabel: string;
    confirmsNew: string;
  };
  // Before the first backup, where nobody has the phrase of this device.
  first: {
    hint: string;
    label: string;
    prompt: string;
    accept: string;
    deviceAuthPrompt: string;
    stored: string;
    declined: string;
    failed: string;
    // Ovumcy Cloud holds the fingerprint of a phrase that was registered before any backup.
    registered: string;
  };
  // A signed-out device that makes keys of its own.
  signedOutPrompt: string;
};

const STRINGS: Record<InterfaceLanguage, PhraseChangeCopy> = {
  en: {
    changeLabel: "Change the recovery phrase",
    card: {
      title: "Recovery phrase",
      body: "You can set a new recovery phrase for this account. You need your account password for it.",
    },
    start: {
      prompt:
        "Set a new recovery phrase for this account? You see it first and write it down. The present phrase stays in use until the app says that the new one is in use.",
      accept: "Go on",
      deviceAuthPrompt: "Confirm it's you to change the recovery phrase",
    },
    waiting: {
      title: "A change of the recovery phrase is not finished",
      howToEnd:
        "To finish it, you need the new phrase that was shown for it and your account password. If you do not have the new phrase, press “%s” on the sync screen and give the change up there.",
      finishLabel: "Finish the change",
      prompt:
        "Finish the change of the recovery phrase? You need the new phrase that was shown for it and your account password. If nothing is left to finish, the app can make another new phrase and shows it to you.",
      deviceAuthPrompt: "Confirm it's you to finish the change of the recovery phrase",
    },
    before: {
      title: "Before the phrase is changed",
      letInHint:
        "These devices came into the account through a device that is no longer in the list. If you did not add a device yourself, it can belong to someone else. Answer for each one.",
      needsRemoval:
        "The list of devices is almost full. The phrase can only be changed now if at least one of these devices is removed too.",
      nobodyLeaves: "Your answer was not sent. At least one of these devices has to be removed.",
      prompt: "Go on to the new recovery phrase?",
      accept: "Go on",
    },
    shown: {
      title: "Your new recovery phrase",
      write:
        "Write down these 12 words in this order and keep them where only you find them. The app shows them only once.",
      notInUseYet:
        "This phrase is not in use yet. Keep the earlier one until the app says that the new one is in use.",
      firstNotInUseYet:
        "Once you confirm that you have written it down, it takes the place of the phrase this device was set up with. The first backup opens with it.",
      acknowledge: "I have written it down",
      leavePrompt:
        "Stop here? The phrase on the screen then opens nothing, and the earlier one stays in use.",
      firstLeavePrompt: "Stop here? The phrase on the screen then opens nothing.",
      leaveAccept: "Stop",
      leaveCancel: "Back to the phrase",
    },
    credentials: {
      explanation:
        "Enter your account password, and a current code if two-factor sign-in is on. Only then is the new phrase set.",
      finishExplanation:
        "Enter the new phrase that was shown for this change and your account password, and a current code if two-factor sign-in is on.",
      phraseLabel: "The new recovery phrase",
      removes: "This also removes from the account:",
      leavesUnfinished:
        "If you cancel now, the change stays unfinished. Then keep both phrases: the earlier one and the new one.",
      permissionExpired: "Please confirm once more with your password.",
      phraseWrong: "This is not the phrase that was shown for this change. Check all 12 words.",
    },
    working: "Changing the recovery phrase. Keep the app open.",
    result: {
      title: "About your recovery phrase",
      inUse:
        "The new phrase is in use and opens the backup. The earlier one opens no backup that this device makes from now on.",
      shownNotInUse: "The new phrase that was just shown is not in use and opens nothing.",
      earlierStays: "The earlier recovery phrase stays in use.",
      undecided:
        "It is not decided yet which phrase opens the backup. Keep both: the earlier one and the new one that was shown on this device.",
      lastShownInUse:
        "The change of the recovery phrase has arrived. In use is the new phrase that was shown for it on this device. A phrase from a change that you stopped opens nothing.",
      shownBeforeInUse:
        "A change of the recovery phrase has arrived. In use is the phrase that was shown on this device before the last one. The one shown last opens nothing.",
      earlierShownInUse:
        "In use is a phrase that was shown on this device before it, for a change that you began earlier.",
      changeAgain:
        "If you do not have the phrase in use, change it again. This device needs no phrase for that.",
      notChanged:
        "The new recovery phrase that was shown on this device did not come into use and opens nothing. The earlier phrase stays in use.",
      changedElsewhere:
        "The recovery phrase was changed on another device. The newest phrase is in use, and the ones before it open no backup made since then.",
      changedOn: "It was changed on, in this order:",
      deviceGone: "A device that is no longer in the list",
      notYou:
        "If you know nothing about this change, someone else may be using the account. Remove the device that is not yours and change the phrase.",
      voidsOwn: "A new phrase that was shown on this device opens nothing.",
      keepUnused:
        "Still, keep that unused phrase too, until the phrase or the list of devices changes the next time. Until then the change could arrive after all, and that phrase would be the one in use.",
      readLabel: "I have read this",
      details: "Open “Devices in this account” for more.",
      removalFinished: "A removal that you confirmed earlier has now been finished.",
    },
    failure: {
      noAnswer: "The server did not answer. Try again when you are online.",
      listFull:
        "The list of devices is full and takes no further change, so the recovery phrase can no longer be changed.",
      failed: "That did not work. Please try again.",
      notStored: "That could not be saved, so this message comes again. Please try again.",
    },
    giveUp: {
      prompt:
        "A change of the recovery phrase is not finished. If you upload now, you give it up: the earlier phrase stays in use, and the new one that was shown opens nothing. Afterwards the app says whether you still have to keep the new one.",
      devicesStay: "These devices would have been removed with it, and stay in the list:",
      question: "Give the change up and upload?",
      accept: "Give up and upload",
    },
    copyQuestion: {
      earlierChange: "This belongs to a change that you confirmed earlier.",
      cancelWaits:
        "If you cancel, the earlier change goes on waiting, and until that is decided you keep both phrases.",
    },
    removal: {
      whenQuestion: "When is the phrase to be changed?",
      now: "Now, together with this removal",
      later: "Later",
      nowHint:
        "You see the new phrase before anything is sent. You need your account password for it.",
      alsoHint:
        "If the phrase was ever shown or typed on that device while someone else had it, that person knows it. Then change it too.",
      alsoLabel: "Set a new recovery phrase too",
      confirmsNew:
        "The account also gets a new recovery phrase. You see it before anything is sent.",
    },
    first: {
      hint: "You do not have the phrase of this device? As long as the account has no backup, you can create another one.",
      label: "Create another phrase",
      prompt:
        "Create another recovery phrase? The account has no backup yet, so nothing is lost. The phrase this device was set up with then opens nothing.",
      accept: "Create",
      deviceAuthPrompt: "Confirm it's you to create another recovery phrase",
      stored: "The first backup opens with the new phrase. You can upload it now.",
      declined: "The phrase that was just shown opens nothing. Nothing was changed.",
      failed: "The new phrase could not be saved and opens nothing. Please try again.",
      registered:
        "This account already has a recovery phrase, set up with an earlier version of the app. Ovumcy Cloud does not know the phrase, but it takes a first backup only with that one. If you have it, enter it on this screen. If nobody has it, disconnect this device and create a new account: this one has no backup, and your diary stays on this device. A paid plan stays with this account, so if you have one, write to support@ovumcy.app first.",
    },
    signedOutPrompt:
      "This device is signed out. The account you used here keeps its recovery phrase: only that one opens its backup, so keep it. A new phrase from this device opens nothing there. Create a new phrase and new keys on this device?",
  },
  ru: {
    changeLabel: "Сменить фразу восстановления",
    card: {
      title: "Фраза восстановления",
      body: "Можно задать новую фразу восстановления для этого аккаунта. Для этого понадобится пароль аккаунта.",
    },
    start: {
      prompt:
        "Задать новую фразу восстановления для этого аккаунта? Сначала вы увидите её и запишете. Нынешняя фраза действует, пока приложение не сообщит, что действует новая.",
      accept: "Продолжить",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы сменить фразу восстановления",
    },
    waiting: {
      title: "Смена фразы восстановления не закончена",
      howToEnd:
        "Чтобы её закончить, нужны новая фраза, которую для неё показали, и пароль аккаунта. Если новой фразы у вас нет, нажмите «%s» на экране синхронизации и откажитесь там от смены.",
      finishLabel: "Закончить смену",
      prompt:
        "Закончить смену фразы восстановления? Понадобятся новая фраза, которую для неё показали, и пароль аккаунта. Если заканчивать уже нечего, приложение может создать ещё одну новую фразу и покажет её.",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы закончить смену фразы восстановления",
    },
    before: {
      title: "Перед сменой фразы",
      letInHint:
        "Эти устройства попали в аккаунт через устройство, которого уже нет в списке. Если вы не добавляли устройство сами, оно может быть чужим. Ответьте про каждое.",
      needsRemoval:
        "Список устройств почти заполнен. Сейчас сменить фразу можно, только если убрать и хотя бы одно из этих устройств.",
      nobodyLeaves: "Ваш ответ не отправлен. Нужно убрать хотя бы одно из этих устройств.",
      prompt: "Перейти к новой фразе восстановления?",
      accept: "Продолжить",
    },
    shown: {
      title: "Ваша новая фраза восстановления",
      write:
        "Запишите эти 12 слов в этом порядке и храните там, где их найдёте только вы. Приложение показывает их один раз.",
      notInUseYet:
        "Эта фраза ещё не действует. Храните прежнюю, пока приложение не сообщит, что действует новая.",
      firstNotInUseYet:
        "Когда вы подтвердите, что записали её, она заменит фразу, с которой это устройство настроили. Первая резервная копия откроется ею.",
      acknowledge: "Фраза записана",
      leavePrompt:
        "Остановиться? Тогда фраза на экране ничего не откроет, а прежняя продолжит действовать.",
      firstLeavePrompt: "Остановиться? Тогда фраза на экране ничего не откроет.",
      leaveAccept: "Остановиться",
      leaveCancel: "Назад к фразе",
    },
    credentials: {
      explanation:
        "Введите пароль аккаунта и текущий код, если включён вход с двухфакторной защитой. Только после этого новая фраза будет задана.",
      finishExplanation:
        "Введите новую фразу, которую показали для этой смены, пароль аккаунта и текущий код, если включён вход с двухфакторной защитой.",
      phraseLabel: "Новая фраза восстановления",
      removes: "Вместе с этим из аккаунта будут убраны:",
      leavesUnfinished:
        "Если отменить сейчас, смена останется незаконченной. Тогда храните обе фразы: прежнюю и новую.",
      permissionExpired: "Подтвердите паролем ещё раз.",
      phraseWrong: "Это не та фраза, которую показали для этой смены. Проверьте все 12 слов.",
    },
    working: "Меняем фразу восстановления. Не закрывайте приложение.",
    result: {
      title: "О вашей фразе восстановления",
      inUse:
        "Действует новая фраза, резервную копию открывает она. Прежняя не откроет ни одной копии, которую это устройство сделает с этого момента.",
      shownNotInUse: "Новая фраза, которую только что показали, не действует и ничего не открывает.",
      earlierStays: "Прежняя фраза восстановления продолжает действовать.",
      undecided:
        "Ещё не решено, какая фраза открывает резервную копию. Храните обе: прежнюю и новую, которую показали на этом устройстве.",
      lastShownInUse:
        "Смена фразы восстановления дошла до сервера. Действует новая фраза, которую показали для неё на этом устройстве. Фраза из смены, которую вы остановили, ничего не открывает.",
      shownBeforeInUse:
        "Смена фразы восстановления дошла до сервера. Действует фраза, которую показали на этом устройстве предпоследней. Показанная последней ничего не открывает.",
      earlierShownInUse:
        "Действует фраза, которую показали на этом устройстве до неё, для смены, начатой раньше.",
      changeAgain:
        "Если действующей фразы у вас нет, смените её ещё раз. На этом устройстве фраза для этого не нужна.",
      notChanged:
        "Новая фраза восстановления, которую показали на этом устройстве, не вступила в силу и ничего не открывает. Прежняя фраза продолжает действовать.",
      changedElsewhere:
        "Фразу восстановления сменили на другом устройстве. Действует самая новая фраза, а прежние не открывают копий, сделанных после смены.",
      changedOn: "Её сменили, по порядку, на:",
      deviceGone: "Устройство, которого уже нет в списке",
      notYou:
        "Если вы ничего не знаете об этой смене, аккаунтом может пользоваться кто-то ещё. Уберите чужое устройство и смените фразу.",
      voidsOwn: "Новая фраза, которую показывали на этом устройстве, ничего не открывает.",
      keepUnused:
        "Но сохраните и эту неиспользованную фразу, пока фраза или список устройств не изменятся в следующий раз. До тех пор смена всё же может дойти, и тогда действовать будет эта фраза.",
      readLabel: "Прочитано",
      details: "Подробнее: «Устройства этого аккаунта».",
      removalFinished: "Удаление, которое вы подтвердили раньше, теперь закончено.",
    },
    failure: {
      noAnswer: "Сервер не ответил. Попробуйте снова, когда будет связь.",
      listFull:
        "Список устройств заполнен и больше не меняется, поэтому сменить фразу восстановления уже нельзя.",
      failed: "Не получилось. Попробуйте снова.",
      notStored: "Это не удалось сохранить, поэтому сообщение появится снова. Попробуйте ещё раз.",
    },
    giveUp: {
      prompt:
        "Смена фразы восстановления не закончена. Если отправить копию сейчас, вы от неё откажетесь: прежняя фраза продолжит действовать, а новая, которую показали, ничего не откроет. После этого приложение скажет, нужно ли ещё хранить новую.",
      devicesStay: "Эти устройства были бы убраны вместе с ней, а теперь останутся в списке:",
      question: "Отказаться от смены и отправить копию?",
      accept: "Отказаться и отправить",
    },
    copyQuestion: {
      earlierChange: "Это относится к смене, которую вы подтвердили раньше.",
      cancelWaits:
        "Если отменить, прежняя смена будет ждать дальше, и пока это не решено, храните обе фразы.",
    },
    removal: {
      whenQuestion: "Когда сменить фразу?",
      now: "Сейчас, вместе с этим удалением",
      later: "Позже",
      nowHint:
        "Новую фразу вы увидите до того, как что-либо будет отправлено. Понадобится пароль аккаунта.",
      alsoHint:
        "Если фразу хоть раз показывали или вводили на том устройстве, когда оно было у кого-то другого, этот человек её знает. Тогда смените и её.",
      alsoLabel: "Задать и новую фразу восстановления",
      confirmsNew:
        "Аккаунт получит и новую фразу восстановления. Вы увидите её до того, как что-либо будет отправлено.",
    },
    first: {
      hint: "Нет фразы этого устройства? Пока у аккаунта нет резервной копии, можно создать другую.",
      label: "Создать другую фразу",
      prompt:
        "Создать другую фразу восстановления? У аккаунта ещё нет резервной копии, поэтому ничего не потеряется. Фраза, с которой это устройство настроили, после этого ничего не откроет.",
      accept: "Создать",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы создать другую фразу восстановления",
      stored: "Первая резервная копия откроется новой фразой. Теперь её можно отправить.",
      declined: "Фраза, которую только что показали, ничего не открывает. Ничего не изменилось.",
      failed: "Новую фразу не удалось сохранить, она ничего не открывает. Попробуйте снова.",
      registered:
        "У этого аккаунта уже есть фраза восстановления: её задали в более ранней версии приложения. Самой фразы Ovumcy Cloud не знает, но первую копию принимает только с ней. Если фраза у вас есть, введите её на этом экране. Если её нет ни у кого, отключите это устройство и создайте новый аккаунт: копии в этом аккаунте нет, а дневник останется на устройстве. Оплаченный план остаётся за этим аккаунтом, поэтому, если он у вас есть, сначала напишите на support@ovumcy.app.",
    },
    signedOutPrompt:
      "На этом устройстве выполнен выход. У аккаунта, которым вы здесь пользовались, фраза восстановления остаётся прежней: его резервную копию открывает только она, храните её. Новая фраза этого устройства там ничего не откроет. Создать на этом устройстве новую фразу и новые ключи?",
  },
  es: {
    changeLabel: "Cambiar la frase de recuperación",
    card: {
      title: "Frase de recuperación",
      body: "Puedes poner una nueva frase de recuperación para esta cuenta. Necesitas la contraseña de la cuenta.",
    },
    start: {
      prompt:
        "¿Poner una nueva frase de recuperación para esta cuenta? Primero la ves y la apuntas. La frase actual sigue en uso hasta que la app diga que la nueva está en uso.",
      accept: "Seguir",
      deviceAuthPrompt: "Confirma que eres tú para cambiar la frase de recuperación",
    },
    waiting: {
      title: "Hay un cambio de la frase de recuperación sin terminar",
      howToEnd:
        "Para terminarlo necesitas la frase nueva que se mostró para él y la contraseña de la cuenta. Si no tienes la frase nueva, pulsa «%s» en la pantalla de sincronización y renuncia allí al cambio.",
      finishLabel: "Terminar el cambio",
      prompt:
        "¿Terminar el cambio de la frase de recuperación? Necesitas la frase nueva que se mostró para él y la contraseña de la cuenta. Si ya no queda nada que terminar, la aplicación puede crear otra frase nueva y te la mostrará.",
      deviceAuthPrompt: "Confirma que eres tú para terminar el cambio de la frase de recuperación",
    },
    before: {
      title: "Antes de cambiar la frase",
      letInHint:
        "Estos dispositivos entraron en la cuenta a través de un dispositivo que ya no está en la lista. Si no añadiste tú un dispositivo, puede ser de otra persona. Responde por cada uno.",
      needsRemoval:
        "La lista de dispositivos está casi llena. Ahora la frase solo se puede cambiar si también se quita al menos uno de estos dispositivos.",
      nobodyLeaves: "Tu respuesta no se ha enviado. Hay que quitar al menos uno de estos dispositivos.",
      prompt: "¿Pasar a la nueva frase de recuperación?",
      accept: "Seguir",
    },
    shown: {
      title: "Tu nueva frase de recuperación",
      write:
        "Apunta estas 12 palabras en este orden y guárdalas donde solo tú las encuentres. La app las muestra una sola vez.",
      notInUseYet:
        "Esta frase todavía no está en uso. Conserva la anterior hasta que la app diga que la nueva está en uso.",
      firstNotInUseYet:
        "Cuando confirmes que la has apuntado, sustituye a la frase con la que se preparó este dispositivo. La primera copia se abre con ella.",
      acknowledge: "La he apuntado",
      leavePrompt:
        "¿Parar aquí? Entonces la frase de la pantalla no abre nada y la anterior sigue en uso.",
      firstLeavePrompt: "¿Parar aquí? Entonces la frase de la pantalla no abre nada.",
      leaveAccept: "Parar",
      leaveCancel: "Volver a la frase",
    },
    credentials: {
      explanation:
        "Escribe la contraseña de la cuenta y un código actual si usas la verificación en dos pasos. Solo entonces se pone la frase nueva.",
      finishExplanation:
        "Escribe la frase nueva que se mostró para este cambio, la contraseña de la cuenta y un código actual si usas la verificación en dos pasos.",
      phraseLabel: "La nueva frase de recuperación",
      removes: "Con esto también se quitan de la cuenta:",
      leavesUnfinished:
        "Si cancelas ahora, el cambio queda sin terminar. En ese caso conserva las dos frases: la anterior y la nueva.",
      permissionExpired: "Confirma otra vez con tu contraseña.",
      phraseWrong: "Esta no es la frase que se mostró para este cambio. Revisa las 12 palabras.",
    },
    working: "Cambiando la frase de recuperación. Deja la app abierta.",
    result: {
      title: "Sobre tu frase de recuperación",
      inUse:
        "La frase nueva está en uso y abre la copia. La anterior no abre ninguna copia que haga este dispositivo a partir de ahora.",
      shownNotInUse: "La frase nueva que se acaba de mostrar no está en uso y no abre nada.",
      earlierStays: "La frase de recuperación anterior sigue en uso.",
      undecided:
        "Todavía no está decidido qué frase abre la copia. Conserva las dos: la anterior y la nueva que se mostró en este dispositivo.",
      lastShownInUse:
        "El cambio de la frase de recuperación ha llegado. Está en uso la frase nueva que se mostró para él en este dispositivo. Una frase de un cambio que paraste no abre nada.",
      shownBeforeInUse:
        "Un cambio de la frase de recuperación ha llegado. Está en uso la frase que se mostró en este dispositivo antes de la última. La última que se mostró no abre nada.",
      earlierShownInUse:
        "Está en uso una frase que se mostró antes en este dispositivo, para un cambio que empezaste antes.",
      changeAgain:
        "Si no tienes la frase en uso, cámbiala otra vez. Este dispositivo no necesita ninguna frase para eso.",
      notChanged:
        "La frase de recuperación nueva que se mostró en este dispositivo no ha entrado en uso y no abre nada. La frase anterior sigue en uso.",
      changedElsewhere:
        "La frase de recuperación se cambió en otro dispositivo. Está en uso la más nueva, y las anteriores no abren ninguna copia hecha desde entonces.",
      changedOn: "Se cambió, por este orden, en:",
      deviceGone: "Un dispositivo que ya no está en la lista",
      notYou:
        "Si no sabes nada de este cambio, puede que otra persona use la cuenta. Quita el dispositivo que no es tuyo y cambia la frase.",
      voidsOwn: "Una frase nueva que se mostró en este dispositivo no abre nada.",
      keepUnused:
        "Aun así, conserva también esa frase sin usar hasta que la frase o la lista de dispositivos cambien la próxima vez. Hasta entonces el cambio todavía podría llegar, y esa frase sería la que está en uso.",
      readLabel: "Lo he leído",
      details: "Abre «Dispositivos de esta cuenta» para saber más.",
      removalFinished: "Una retirada que confirmaste antes ha terminado ahora.",
    },
    failure: {
      noAnswer: "El servidor no ha respondido. Inténtalo de nuevo cuando tengas conexión.",
      listFull:
        "La lista de dispositivos está llena y no admite más cambios, así que la frase de recuperación ya no se puede cambiar.",
      failed: "No ha funcionado. Inténtalo de nuevo.",
      notStored: "No se ha podido guardar, así que este mensaje volverá. Inténtalo de nuevo.",
    },
    giveUp: {
      prompt:
        "Hay un cambio de la frase de recuperación sin terminar. Si subes ahora, renuncias a él: la frase anterior sigue en uso y la nueva que se mostró no abre nada. Después la app dice si todavía tienes que conservar la nueva.",
      devicesStay: "Estos dispositivos se habrían quitado con él y se quedan en la lista:",
      question: "¿Renunciar al cambio y subir la copia?",
      accept: "Renunciar y subir",
    },
    copyQuestion: {
      earlierChange: "Esto forma parte de un cambio que confirmaste antes.",
      cancelWaits:
        "Si cancelas, el cambio anterior sigue esperando y, hasta que se decida, conservas las dos frases.",
    },
    removal: {
      whenQuestion: "¿Cuándo quieres cambiar la frase?",
      now: "Ahora, junto con esta retirada",
      later: "Más tarde",
      nowHint:
        "Ves la frase nueva antes de que se envíe nada. Necesitas la contraseña de la cuenta.",
      alsoHint:
        "Si la frase se mostró o se escribió alguna vez en ese dispositivo mientras lo tenía otra persona, esa persona la conoce. En ese caso, cámbiala también.",
      alsoLabel: "Poner también una nueva frase de recuperación",
      confirmsNew:
        "La cuenta recibe también una nueva frase de recuperación. La ves antes de que se envíe nada.",
    },
    first: {
      hint: "¿No tienes la frase de este dispositivo? Mientras la cuenta no tenga ninguna copia, puedes crear otra.",
      label: "Crear otra frase",
      prompt:
        "¿Crear otra frase de recuperación? La cuenta todavía no tiene ninguna copia, así que no se pierde nada. La frase con la que se preparó este dispositivo deja de abrir nada.",
      accept: "Crear",
      deviceAuthPrompt: "Confirma que eres tú para crear otra frase de recuperación",
      stored: "La primera copia se abre con la frase nueva. Ya puedes subirla.",
      declined: "La frase que se acaba de mostrar no abre nada. No se ha cambiado nada.",
      failed: "La frase nueva no se ha podido guardar y no abre nada. Inténtalo de nuevo.",
      registered:
        "Esta cuenta ya tiene una frase de recuperación, creada con una versión anterior de la aplicación. Ovumcy Cloud no conoce la frase, pero solo acepta una primera copia con ella. Si la tienes, escríbela en esta pantalla. Si no la tiene nadie, desconecta este dispositivo y crea una cuenta nueva: esta no tiene ninguna copia, y tu diario se queda en este dispositivo. Un plan de pago se queda con esta cuenta, así que, si tienes uno, escribe antes a support@ovumcy.app.",
    },
    signedOutPrompt:
      "En este dispositivo la sesión está cerrada. La cuenta que usabas aquí conserva su frase de recuperación: solo esa abre su copia, así que guárdala. Una frase nueva de este dispositivo no abre nada allí. ¿Crear una frase y unas claves nuevas en este dispositivo?",
  },
  de: {
    changeLabel: "Wiederherstellungsphrase ändern",
    card: {
      title: "Wiederherstellungsphrase",
      body: "Sie können für dieses Konto eine neue Wiederherstellungsphrase festlegen. Dafür brauchen Sie Ihr Kontopasswort.",
    },
    start: {
      prompt:
        "Eine neue Wiederherstellungsphrase für dieses Konto festlegen? Sie sehen sie zuerst und schreiben sie auf. Die jetzige Phrase gilt, bis die App sagt, dass die neue gilt.",
      accept: "Weiter",
      deviceAuthPrompt: "Bestätigen Sie, dass Sie es sind, um die Wiederherstellungsphrase zu ändern",
    },
    waiting: {
      title: "Eine Änderung der Wiederherstellungsphrase ist nicht abgeschlossen",
      howToEnd:
        "Um sie abzuschließen, brauchen Sie die neue Phrase, die dafür angezeigt wurde, und Ihr Kontopasswort. Wenn Sie die neue Phrase nicht haben, tippen Sie auf dem Sync-Bildschirm auf „%s“ und geben Sie die Änderung dort auf.",
      finishLabel: "Änderung abschließen",
      prompt:
        "Die Änderung der Wiederherstellungsphrase abschließen? Sie brauchen die neue Phrase, die dafür angezeigt wurde, und Ihr Kontopasswort. Falls es nichts mehr abzuschließen gibt, kann die App eine weitere neue Phrase erstellen und zeigt sie Ihnen.",
      deviceAuthPrompt:
        "Bestätigen Sie, dass Sie es sind, um die Änderung der Wiederherstellungsphrase abzuschließen",
    },
    before: {
      title: "Bevor die Phrase geändert wird",
      letInHint:
        "Diese Geräte kamen über ein Gerät ins Konto, das nicht mehr in der Liste steht. Wenn Sie ein Gerät nicht selbst hinzugefügt haben, kann es jemand anderem gehören. Antworten Sie für jedes.",
      needsRemoval:
        "Die Geräteliste ist fast voll. Die Phrase lässt sich jetzt nur ändern, wenn auch mindestens eines dieser Geräte entfernt wird.",
      nobodyLeaves:
        "Ihre Antwort wurde nicht gesendet. Mindestens eines dieser Geräte muss entfernt werden.",
      prompt: "Weiter zur neuen Wiederherstellungsphrase?",
      accept: "Weiter",
    },
    shown: {
      title: "Ihre neue Wiederherstellungsphrase",
      write:
        "Schreiben Sie diese 12 Wörter in dieser Reihenfolge auf und bewahren Sie sie dort auf, wo nur Sie sie finden. Die App zeigt sie nur einmal.",
      notInUseYet:
        "Diese Phrase gilt noch nicht. Bewahren Sie die frühere auf, bis die App sagt, dass die neue gilt.",
      firstNotInUseYet:
        "Sobald Sie bestätigen, dass Sie sie aufgeschrieben haben, ersetzt sie die Phrase, mit der dieses Gerät eingerichtet wurde. Die erste Sicherung öffnet sich mit ihr.",
      acknowledge: "Ich habe sie aufgeschrieben",
      leavePrompt:
        "Hier aufhören? Die Phrase auf dem Bildschirm öffnet dann nichts, und die frühere gilt weiter.",
      firstLeavePrompt: "Hier aufhören? Die Phrase auf dem Bildschirm öffnet dann nichts.",
      leaveAccept: "Aufhören",
      leaveCancel: "Zurück zur Phrase",
    },
    credentials: {
      explanation:
        "Geben Sie Ihr Kontopasswort ein und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist. Erst dann wird die neue Phrase festgelegt.",
      finishExplanation:
        "Geben Sie die neue Phrase ein, die für diese Änderung angezeigt wurde, Ihr Kontopasswort und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist.",
      phraseLabel: "Die neue Wiederherstellungsphrase",
      removes: "Damit werden auch aus dem Konto entfernt:",
      leavesUnfinished:
        "Wenn Sie jetzt abbrechen, bleibt die Änderung offen. Bewahren Sie dann beide Phrasen auf: die frühere und die neue.",
      permissionExpired: "Bitte bestätigen Sie noch einmal mit Ihrem Passwort.",
      phraseWrong:
        "Das ist nicht die Phrase, die für diese Änderung angezeigt wurde. Prüfen Sie alle 12 Wörter.",
    },
    working: "Die Wiederherstellungsphrase wird geändert. Lassen Sie die App geöffnet.",
    result: {
      title: "Zu Ihrer Wiederherstellungsphrase",
      inUse:
        "Die neue Phrase gilt und öffnet die Sicherung. Die frühere öffnet keine Sicherung, die dieses Gerät ab jetzt erstellt.",
      shownNotInUse: "Die neue Phrase, die eben angezeigt wurde, gilt nicht und öffnet nichts.",
      earlierStays: "Die frühere Wiederherstellungsphrase gilt weiter.",
      undecided:
        "Es ist noch nicht entschieden, welche Phrase die Sicherung öffnet. Bewahren Sie beide auf: die frühere und die neue, die auf diesem Gerät angezeigt wurde.",
      lastShownInUse:
        "Die Änderung der Wiederherstellungsphrase ist angekommen. Es gilt die neue Phrase, die auf diesem Gerät dafür angezeigt wurde. Eine Phrase aus einer Änderung, die Sie beendet haben, bevor sie gesendet wurde, öffnet nichts.",
      shownBeforeInUse:
        "Eine Änderung der Wiederherstellungsphrase ist angekommen. Es gilt die Phrase, die auf diesem Gerät vor der letzten angezeigt wurde. Die zuletzt angezeigte öffnet nichts.",
      earlierShownInUse:
        "Es gilt eine Phrase, die auf diesem Gerät vorher angezeigt wurde, für eine früher begonnene Änderung.",
      changeAgain:
        "Wenn Sie die geltende Phrase nicht haben, ändern Sie sie noch einmal. Dieses Gerät braucht dafür keine Phrase.",
      notChanged:
        "Die neue Wiederherstellungsphrase, die auf diesem Gerät angezeigt wurde, ist nicht in Kraft getreten und öffnet nichts. Die frühere Phrase gilt weiter.",
      changedElsewhere:
        "Die Wiederherstellungsphrase wurde auf einem anderen Gerät geändert. Es gilt die neueste, und die früheren öffnen keine Sicherung, die seitdem entstanden ist.",
      changedOn: "Geändert wurde sie, in dieser Reihenfolge, auf:",
      deviceGone: "Ein Gerät, das nicht mehr in der Liste steht",
      notYou:
        "Wenn Sie von dieser Änderung nichts wissen, nutzt vielleicht jemand anderes das Konto. Entfernen Sie das fremde Gerät und ändern Sie die Phrase.",
      voidsOwn: "Eine neue Phrase, die auf diesem Gerät angezeigt wurde, öffnet nichts.",
      keepUnused:
        "Bewahren Sie diese ungenutzte Phrase trotzdem auf, bis sich die Phrase oder die Geräteliste das nächste Mal ändert. Bis dahin könnte die Änderung doch noch ankommen, und dann würde diese Phrase gelten.",
      readLabel: "Ich habe das gelesen",
      details: "Mehr dazu unter „Geräte dieses Kontos“.",
      removalFinished: "Eine früher bestätigte Entfernung ist jetzt abgeschlossen.",
    },
    failure: {
      noAnswer: "Der Server hat nicht geantwortet. Versuchen Sie es erneut, wenn Sie online sind.",
      listFull:
        "Die Geräteliste ist voll und nimmt keine Änderung mehr an, daher lässt sich die Wiederherstellungsphrase nicht mehr ändern.",
      failed: "Das hat nicht geklappt. Bitte versuchen Sie es erneut.",
      notStored:
        "Das konnte nicht gespeichert werden, daher erscheint diese Meldung wieder. Bitte versuchen Sie es erneut.",
    },
    giveUp: {
      prompt:
        "Eine Änderung der Wiederherstellungsphrase ist nicht abgeschlossen. Wenn Sie jetzt hochladen, geben Sie sie auf: Die frühere Phrase gilt weiter, und die neue, die angezeigt wurde, öffnet nichts. Danach sagt die App, ob Sie die neue noch aufbewahren müssen.",
      devicesStay: "Diese Geräte wären damit entfernt worden und bleiben in der Liste:",
      question: "Die Änderung aufgeben und hochladen?",
      accept: "Aufgeben und hochladen",
    },
    copyQuestion: {
      earlierChange: "Das gehört zu einer Änderung, die Sie früher bestätigt haben.",
      cancelWaits:
        "Wenn Sie abbrechen, wartet die frühere Änderung weiter, und bis das entschieden ist, bewahren Sie beide Phrasen auf.",
    },
    removal: {
      whenQuestion: "Wann soll die Phrase geändert werden?",
      now: "Jetzt, zusammen mit dieser Entfernung",
      later: "Später",
      nowHint:
        "Sie sehen die neue Phrase, bevor etwas gesendet wird. Sie brauchen dafür Ihr Kontopasswort.",
      alsoHint:
        "Wenn die Phrase je auf jenem Gerät angezeigt oder eingegeben wurde, während jemand anderes es hatte, kennt diese Person sie. Ändern Sie dann auch die Phrase.",
      alsoLabel: "Auch eine neue Wiederherstellungsphrase festlegen",
      confirmsNew:
        "Das Konto bekommt auch eine neue Wiederherstellungsphrase. Sie sehen sie, bevor etwas gesendet wird.",
    },
    first: {
      hint: "Sie haben die Phrase dieses Geräts nicht? Solange das Konto keine Sicherung hat, können Sie eine andere erstellen.",
      label: "Andere Phrase erstellen",
      prompt:
        "Eine andere Wiederherstellungsphrase erstellen? Das Konto hat noch keine Sicherung, es geht also nichts verloren. Die Phrase, mit der dieses Gerät eingerichtet wurde, öffnet danach nichts.",
      accept: "Erstellen",
      deviceAuthPrompt:
        "Bestätigen Sie, dass Sie es sind, um eine andere Wiederherstellungsphrase zu erstellen",
      stored: "Die erste Sicherung öffnet sich mit der neuen Phrase. Sie können sie jetzt hochladen.",
      declined: "Die eben angezeigte Phrase öffnet nichts. Es wurde nichts geändert.",
      failed:
        "Die neue Phrase konnte nicht gespeichert werden und öffnet nichts. Bitte versuchen Sie es erneut.",
      registered:
        "Dieses Konto hat bereits eine Wiederherstellungsphrase, die mit einer früheren Version der App eingerichtet wurde. Ovumcy Cloud kennt die Phrase nicht, nimmt eine erste Sicherung aber nur mit dieser an. Wenn Sie sie haben, geben Sie sie auf diesem Bildschirm ein. Wenn niemand sie hat, trennen Sie dieses Gerät und erstellen Sie ein neues Konto: Das jetzige hat keine Sicherung, und Ihr Tagebuch bleibt auf diesem Gerät. Ein bezahlter Tarif bleibt bei diesem Konto. Wenn Sie einen haben, schreiben Sie zuerst an support@ovumcy.app.",
    },
    signedOutPrompt:
      "Dieses Gerät ist abgemeldet. Das Konto, das Sie hier genutzt haben, behält seine Wiederherstellungsphrase: Nur sie öffnet dessen Sicherung, bewahren Sie sie also auf. Eine neue Phrase von diesem Gerät öffnet dort nichts. Auf diesem Gerät eine neue Phrase und neue Schlüssel erstellen?",
  },
  fr: {
    changeLabel: "Changer la phrase de récupération",
    card: {
      title: "Phrase de récupération",
      body: "Vous pouvez définir une nouvelle phrase de récupération pour ce compte. Il vous faut le mot de passe du compte.",
    },
    start: {
      prompt:
        "Définir une nouvelle phrase de récupération pour ce compte ? Vous la voyez d'abord et vous la notez. La phrase actuelle reste en vigueur jusqu'à ce que l'application indique que la nouvelle l'est.",
      accept: "Continuer",
      deviceAuthPrompt: "Confirmez votre identité pour changer la phrase de récupération",
    },
    waiting: {
      title: "Un changement de la phrase de récupération n'est pas terminé",
      howToEnd:
        "Pour le terminer, il vous faut la nouvelle phrase affichée à cette occasion et le mot de passe du compte. Si vous n'avez pas la nouvelle phrase, appuyez sur « %s » sur l'écran de synchronisation et abandonnez-y le changement.",
      finishLabel: "Terminer le changement",
      prompt:
        "Terminer le changement de la phrase de récupération ? Il vous faut la nouvelle phrase affichée à cette occasion et le mot de passe du compte. S'il n'y a plus rien à terminer, l'application peut créer une autre nouvelle phrase et vous l'affichera.",
      deviceAuthPrompt:
        "Confirmez votre identité pour terminer le changement de la phrase de récupération",
    },
    before: {
      title: "Avant de changer la phrase",
      letInHint:
        "Ces appareils sont entrés dans le compte par un appareil qui n'est plus dans la liste. Si vous n'avez pas ajouté un appareil vous-même, il peut appartenir à quelqu'un d'autre. Répondez pour chacun.",
      needsRemoval:
        "La liste des appareils est presque pleine. La phrase ne peut être changée maintenant que si au moins un de ces appareils est aussi retiré.",
      nobodyLeaves: "Votre réponse n'a pas été envoyée. Au moins un de ces appareils doit être retiré.",
      prompt: "Passer à la nouvelle phrase de récupération ?",
      accept: "Continuer",
    },
    shown: {
      title: "Votre nouvelle phrase de récupération",
      write:
        "Notez ces 12 mots dans cet ordre et gardez-les là où vous seul pouvez les trouver. L'application ne les affiche qu'une fois.",
      notInUseYet:
        "Cette phrase n'est pas encore en vigueur. Conservez la précédente jusqu'à ce que l'application indique que la nouvelle l'est.",
      firstNotInUseYet:
        "Dès que vous confirmez l'avoir notée, elle remplace la phrase avec laquelle cet appareil a été configuré. La première sauvegarde s'ouvre avec elle.",
      acknowledge: "Je l'ai notée",
      leavePrompt:
        "S'arrêter ici ? La phrase à l'écran n'ouvre alors rien, et la précédente reste en vigueur.",
      firstLeavePrompt: "S'arrêter ici ? La phrase à l'écran n'ouvre alors rien.",
      leaveAccept: "S'arrêter",
      leaveCancel: "Revenir à la phrase",
    },
    credentials: {
      explanation:
        "Saisissez le mot de passe du compte, et un code actuel si la double authentification est activée. La nouvelle phrase n'est définie qu'ensuite.",
      finishExplanation:
        "Saisissez la nouvelle phrase affichée pour ce changement, le mot de passe du compte, et un code actuel si la double authentification est activée.",
      phraseLabel: "La nouvelle phrase de récupération",
      removes: "Cela retire aussi du compte :",
      leavesUnfinished:
        "Si vous annulez maintenant, le changement reste inachevé. Conservez alors les deux phrases : la précédente et la nouvelle.",
      permissionExpired: "Confirmez encore une fois avec votre mot de passe.",
      phraseWrong:
        "Ce n'est pas la phrase affichée pour ce changement. Vérifiez les 12 mots.",
    },
    working: "Changement de la phrase de récupération. Gardez l'application ouverte.",
    result: {
      title: "À propos de votre phrase de récupération",
      inUse:
        "La nouvelle phrase est en vigueur et ouvre la sauvegarde. La précédente n'ouvre aucune sauvegarde que cet appareil fera à partir de maintenant.",
      shownNotInUse:
        "La nouvelle phrase qui vient d'être affichée n'est pas en vigueur et n'ouvre rien.",
      earlierStays: "La phrase de récupération précédente reste en vigueur.",
      undecided:
        "On ne sait pas encore quelle phrase ouvre la sauvegarde. Conservez les deux : la précédente et la nouvelle, affichée sur cet appareil.",
      lastShownInUse:
        "Le changement de la phrase de récupération est arrivé. La nouvelle phrase affichée pour lui sur cet appareil est en vigueur. Une phrase d'un changement que vous avez arrêté n'ouvre rien.",
      shownBeforeInUse:
        "Un changement de la phrase de récupération est arrivé. La phrase en vigueur est celle qui a été affichée sur cet appareil avant la dernière. La dernière affichée n'ouvre rien.",
      earlierShownInUse:
        "La phrase en vigueur est une phrase affichée auparavant sur cet appareil, pour un changement commencé plus tôt.",
      changeAgain:
        "Si vous n'avez pas la phrase en vigueur, changez-la encore une fois. Cet appareil n'a besoin d'aucune phrase pour cela.",
      notChanged:
        "La nouvelle phrase de récupération affichée sur cet appareil n'est pas entrée en vigueur et n'ouvre rien. La phrase précédente reste en vigueur.",
      changedElsewhere:
        "La phrase de récupération a été changée sur un autre appareil. La plus récente est en vigueur, et les précédentes n'ouvrent aucune sauvegarde faite depuis.",
      changedOn: "Elle a été changée, dans cet ordre, sur :",
      deviceGone: "Un appareil qui n'est plus dans la liste",
      notYou:
        "Si vous ne savez rien de ce changement, quelqu'un d'autre utilise peut-être le compte. Retirez l'appareil qui n'est pas à vous et changez la phrase.",
      voidsOwn: "Une nouvelle phrase affichée sur cet appareil n'ouvre rien.",
      keepUnused:
        "Conservez tout de même cette phrase inutilisée jusqu'au prochain changement de la phrase ou de la liste des appareils. D'ici là, le changement pourrait encore arriver, et cette phrase serait alors en vigueur.",
      readLabel: "J'ai lu ce message",
      details: "Ouvrez « Appareils de ce compte » pour en savoir plus.",
      removalFinished: "Un retrait que vous aviez confirmé plus tôt est maintenant terminé.",
    },
    failure: {
      noAnswer: "Le serveur n'a pas répondu. Réessayez quand vous serez en ligne.",
      listFull:
        "La liste des appareils est pleine et n'accepte plus de changement, la phrase de récupération ne peut donc plus être changée.",
      failed: "Cela n'a pas fonctionné. Veuillez réessayer.",
      notStored:
        "Cela n'a pas pu être enregistré, ce message reviendra donc. Veuillez réessayer.",
    },
    giveUp: {
      prompt:
        "Un changement de la phrase de récupération n'est pas terminé. Si vous envoyez maintenant, vous y renoncez : la phrase précédente reste en vigueur, et la nouvelle qui a été affichée n'ouvre rien. L'application indique ensuite si vous devez encore conserver la nouvelle.",
      devicesStay: "Ces appareils auraient été retirés avec lui et restent dans la liste :",
      question: "Renoncer au changement et envoyer ?",
      accept: "Renoncer et envoyer",
    },
    copyQuestion: {
      earlierChange: "Cela fait partie d'un changement que vous avez confirmé plus tôt.",
      cancelWaits:
        "Si vous annulez, le changement précédent continue d'attendre, et tant que ce n'est pas décidé, vous conservez les deux phrases.",
    },
    removal: {
      whenQuestion: "Quand faut-il changer la phrase ?",
      now: "Maintenant, avec ce retrait",
      later: "Plus tard",
      nowHint:
        "Vous voyez la nouvelle phrase avant tout envoi. Il vous faut le mot de passe du compte.",
      alsoHint:
        "Si la phrase a été affichée ou saisie un jour sur cet appareil alors que quelqu'un d'autre l'avait, cette personne la connaît. Dans ce cas, changez-la aussi.",
      alsoLabel: "Définir aussi une nouvelle phrase de récupération",
      confirmsNew:
        "Le compte reçoit aussi une nouvelle phrase de récupération. Vous la voyez avant tout envoi.",
    },
    first: {
      hint: "Vous n'avez pas la phrase de cet appareil ? Tant que le compte n'a pas de sauvegarde, vous pouvez en créer une autre.",
      label: "Créer une autre phrase",
      prompt:
        "Créer une autre phrase de récupération ? Le compte n'a pas encore de sauvegarde, rien n'est donc perdu. La phrase avec laquelle cet appareil a été configuré n'ouvre ensuite plus rien.",
      accept: "Créer",
      deviceAuthPrompt: "Confirmez votre identité pour créer une autre phrase de récupération",
      stored:
        "La première sauvegarde s'ouvre avec la nouvelle phrase. Vous pouvez l'envoyer maintenant.",
      declined: "La phrase qui vient d'être affichée n'ouvre rien. Rien n'a été modifié.",
      failed:
        "La nouvelle phrase n'a pas pu être enregistrée et n'ouvre rien. Veuillez réessayer.",
      registered:
        "Ce compte a déjà une phrase de récupération, créée avec une version précédente de l'application. Ovumcy Cloud ne connaît pas la phrase, mais n'accepte une première sauvegarde qu'avec elle. Si vous l'avez, saisissez-la sur cet écran. Si personne ne l'a, déconnectez cet appareil et créez un nouveau compte : celui-ci n'a pas de sauvegarde, et votre journal reste sur cet appareil. Un abonnement payé reste lié à ce compte : si vous en avez un, écrivez d'abord à support@ovumcy.app.",
    },
    signedOutPrompt:
      "Cet appareil est déconnecté. Le compte que vous utilisiez ici garde sa phrase de récupération : elle seule ouvre sa sauvegarde, conservez-la donc. Une nouvelle phrase de cet appareil n'y ouvre rien. Créer une nouvelle phrase et de nouvelles clés sur cet appareil ?",
  },
  it: {
    changeLabel: "Cambia la frase di recupero",
    card: {
      title: "Frase di recupero",
      body: "Puoi impostare una nuova frase di recupero per questo account. Ti serve la password dell'account.",
    },
    start: {
      prompt:
        "Impostare una nuova frase di recupero per questo account? Prima la vedi e la scrivi. La frase attuale resta in uso finché l'app non dice che è in uso quella nuova.",
      accept: "Continua",
      deviceAuthPrompt: "Conferma la tua identità per cambiare la frase di recupero",
    },
    waiting: {
      title: "Un cambio della frase di recupero non è finito",
      howToEnd:
        "Per finirlo ti servono la nuova frase mostrata per questo cambio e la password dell'account. Se non hai la nuova frase, premi «%s» nella schermata di sincronizzazione e rinuncia lì al cambio.",
      finishLabel: "Finisci il cambio",
      prompt:
        "Finire il cambio della frase di recupero? Ti servono la nuova frase mostrata per questo cambio e la password dell'account. Se non c'è più nulla da finire, l'app può creare un'altra frase nuova e te la mostrerà.",
      deviceAuthPrompt: "Conferma la tua identità per finire il cambio della frase di recupero",
    },
    before: {
      title: "Prima di cambiare la frase",
      letInHint:
        "Questi dispositivi sono entrati nell'account tramite un dispositivo che non è più nell'elenco. Se non hai aggiunto tu un dispositivo, può essere di qualcun altro. Rispondi per ognuno.",
      needsRemoval:
        "L'elenco dei dispositivi è quasi pieno. Ora la frase si può cambiare solo se viene rimosso anche almeno uno di questi dispositivi.",
      nobodyLeaves:
        "La tua risposta non è stata inviata. Almeno uno di questi dispositivi deve essere rimosso.",
      prompt: "Passare alla nuova frase di recupero?",
      accept: "Continua",
    },
    shown: {
      title: "La tua nuova frase di recupero",
      write:
        "Scrivi queste 12 parole in quest'ordine e conservale dove solo tu puoi trovarle. L'app le mostra una volta sola.",
      notInUseYet:
        "Questa frase non è ancora in uso. Conserva quella precedente finché l'app non dice che è in uso quella nuova.",
      firstNotInUseYet:
        "Quando confermi di averla scritta, prende il posto della frase con cui è stato configurato questo dispositivo. Il primo backup si apre con questa.",
      acknowledge: "L'ho scritta",
      leavePrompt:
        "Fermarsi qui? La frase sullo schermo allora non apre nulla e quella precedente resta in uso.",
      firstLeavePrompt: "Fermarsi qui? La frase sullo schermo allora non apre nulla.",
      leaveAccept: "Fermati",
      leaveCancel: "Torna alla frase",
    },
    credentials: {
      explanation:
        "Scrivi la password dell'account e un codice attuale se è attivo l'accesso a due fattori. Solo allora la nuova frase viene impostata.",
      finishExplanation:
        "Scrivi la nuova frase mostrata per questo cambio, la password dell'account e un codice attuale se è attivo l'accesso a due fattori.",
      phraseLabel: "La nuova frase di recupero",
      removes: "Con questo vengono rimossi dall'account anche:",
      leavesUnfinished:
        "Se annulli ora, il cambio resta non finito. In tal caso conserva entrambe le frasi: quella precedente e quella nuova.",
      permissionExpired: "Conferma ancora una volta con la tua password.",
      phraseWrong: "Questa non è la frase mostrata per questo cambio. Controlla tutte le 12 parole.",
    },
    working: "Cambio della frase di recupero in corso. Tieni aperta l'app.",
    result: {
      title: "Sulla tua frase di recupero",
      inUse:
        "La nuova frase è in uso e apre il backup. Quella precedente non apre nessun backup che questo dispositivo farà da ora in poi.",
      shownNotInUse: "La nuova frase appena mostrata non è in uso e non apre nulla.",
      earlierStays: "La frase di recupero precedente resta in uso.",
      undecided:
        "Non è ancora deciso quale frase apre il backup. Conservale entrambe: quella precedente e quella nuova mostrata su questo dispositivo.",
      lastShownInUse:
        "Il cambio della frase di recupero è arrivato. È in uso la nuova frase mostrata per questo cambio sul dispositivo. Una frase di un cambio che hai fermato non apre nulla.",
      shownBeforeInUse:
        "Un cambio della frase di recupero è arrivato. È in uso la frase mostrata su questo dispositivo prima dell'ultima. L'ultima mostrata non apre nulla.",
      earlierShownInUse:
        "È in uso una frase mostrata prima su questo dispositivo, per un cambio che avevi iniziato in precedenza.",
      changeAgain:
        "Se non hai la frase in uso, cambiala di nuovo. A questo dispositivo non serve nessuna frase per farlo.",
      notChanged:
        "La nuova frase di recupero mostrata su questo dispositivo non è entrata in uso e non apre nulla. La frase precedente resta in uso.",
      changedElsewhere:
        "La frase di recupero è stata cambiata su un altro dispositivo. È in uso la più recente, e quelle precedenti non aprono nessun backup fatto da allora.",
      changedOn: "È stata cambiata, in quest'ordine, su:",
      deviceGone: "Un dispositivo che non è più nell'elenco",
      notYou:
        "Se non sai nulla di questo cambio, forse qualcun altro usa l'account. Rimuovi il dispositivo che non è tuo e cambia la frase.",
      voidsOwn: "Una nuova frase mostrata su questo dispositivo non apre nulla.",
      keepUnused:
        "Conserva comunque anche quella frase non usata, finché la frase o l'elenco dei dispositivi non cambiano la prossima volta. Fino ad allora il cambio potrebbe ancora arrivare, e sarebbe in uso quella frase.",
      readLabel: "Ho letto",
      details: "Apri «Dispositivi di questo account» per saperne di più.",
      removalFinished: "Una rimozione che avevi confermato prima ora è finita.",
    },
    failure: {
      noAnswer: "Il server non ha risposto. Riprova quando sei online.",
      listFull:
        "L'elenco dei dispositivi è pieno e non accetta altre modifiche, quindi la frase di recupero non si può più cambiare.",
      failed: "Non ha funzionato. Riprova.",
      notStored: "Non è stato possibile salvarlo, quindi questo messaggio tornerà. Riprova.",
    },
    giveUp: {
      prompt:
        "Un cambio della frase di recupero non è finito. Se carichi ora, ci rinunci: la frase precedente resta in uso e quella nuova che è stata mostrata non apre nulla. Poi l'app dice se devi ancora conservare quella nuova.",
      devicesStay: "Questi dispositivi sarebbero stati rimossi con il cambio e restano nell'elenco:",
      question: "Rinunciare al cambio e caricare?",
      accept: "Rinuncia e carica",
    },
    copyQuestion: {
      earlierChange: "Fa parte di un cambio che hai confermato prima.",
      cancelWaits:
        "Se annulli, il cambio precedente continua ad attendere e, finché non è deciso, conservi entrambe le frasi.",
    },
    removal: {
      whenQuestion: "Quando vuoi cambiare la frase?",
      now: "Ora, insieme a questa rimozione",
      later: "Più tardi",
      nowHint:
        "Vedi la nuova frase prima che venga inviato qualcosa. Ti serve la password dell'account.",
      alsoHint:
        "Se la frase è stata mostrata o scritta su quel dispositivo mentre lo aveva qualcun altro, quella persona la conosce. In tal caso cambia anche la frase.",
      alsoLabel: "Imposta anche una nuova frase di recupero",
      confirmsNew:
        "L'account riceve anche una nuova frase di recupero. La vedi prima che venga inviato qualcosa.",
    },
    first: {
      hint: "Non hai la frase di questo dispositivo? Finché l'account non ha un backup, puoi crearne un'altra.",
      label: "Crea un'altra frase",
      prompt:
        "Creare un'altra frase di recupero? L'account non ha ancora un backup, quindi non si perde nulla. La frase con cui è stato configurato questo dispositivo poi non apre nulla.",
      accept: "Crea",
      deviceAuthPrompt: "Conferma la tua identità per creare un'altra frase di recupero",
      stored: "Il primo backup si apre con la nuova frase. Ora puoi caricarlo.",
      declined: "La frase appena mostrata non apre nulla. Non è cambiato nulla.",
      failed: "Non è stato possibile salvare la nuova frase, che non apre nulla. Riprova.",
      registered:
        "Questo account ha già una frase di recupero, creata con una versione precedente dell'app. Ovumcy Cloud non conosce la frase, ma accetta un primo backup solo con quella. Se ce l'hai, inseriscila in questa schermata. Se non ce l'ha nessuno, disconnetti questo dispositivo e crea un nuovo account: questo non ha alcun backup, e il tuo diario resta su questo dispositivo. Un piano a pagamento resta legato a questo account: se ne hai uno, scrivi prima a support@ovumcy.app.",
    },
    signedOutPrompt:
      "Su questo dispositivo l'accesso è chiuso. L'account che usavi qui mantiene la sua frase di recupero: solo quella apre il suo backup, quindi conservala. Una nuova frase di questo dispositivo lì non apre nulla. Creare una nuova frase e nuove chiavi su questo dispositivo?",
  },
  da: {
    changeLabel: "Skift gendannelsesfrasen",
    card: {
      title: "Gendannelsesfrase",
      body: "Du kan vælge en ny gendannelsesfrase til denne konto. Du skal bruge adgangskoden til kontoen.",
    },
    start: {
      prompt:
        "Vil du vælge en ny gendannelsesfrase til denne konto? Du ser den først og skriver den ned. Den nuværende frase gælder, indtil appen siger, at den nye gælder.",
      accept: "Gå videre",
      deviceAuthPrompt: "Bekræft, at det er dig, for at skifte gendannelsesfrasen",
    },
    waiting: {
      title: "Et skift af gendannelsesfrasen er ikke færdigt",
      howToEnd:
        "For at gøre det færdigt skal du bruge den nye frase, der blev vist til det, og adgangskoden til kontoen. Hvis du ikke har den nye frase, så tryk på “%s” på synkroniseringsskærmen, og opgiv skiftet der.",
      finishLabel: "Gør skiftet færdigt",
      prompt:
        "Vil du gøre skiftet af gendannelsesfrasen færdigt? Du skal bruge den nye frase, der blev vist til det, og adgangskoden til kontoen. Hvis der ikke længere er noget at gøre færdigt, kan appen lave endnu en ny frase og viser dig den.",
      deviceAuthPrompt: "Bekræft, at det er dig, for at gøre skiftet af gendannelsesfrasen færdigt",
    },
    before: {
      title: "Før frasen skiftes",
      letInHint:
        "Disse enheder kom ind på kontoen gennem en enhed, der ikke længere er på listen. Hvis du ikke selv har tilføjet en enhed, kan den tilhøre en anden. Svar for hver af dem.",
      needsRemoval:
        "Listen over enheder er næsten fuld. Frasen kan kun skiftes nu, hvis mindst en af disse enheder også fjernes.",
      nobodyLeaves: "Dit svar blev ikke sendt. Mindst en af disse enheder skal fjernes.",
      prompt: "Vil du gå videre til den nye gendannelsesfrase?",
      accept: "Gå videre",
    },
    shown: {
      title: "Din nye gendannelsesfrase",
      write:
        "Skriv disse 12 ord ned i denne rækkefølge, og gem dem, hvor kun du finder dem. Appen viser dem kun én gang.",
      notInUseYet:
        "Denne frase gælder ikke endnu. Gem den tidligere, indtil appen siger, at den nye gælder.",
      firstNotInUseYet:
        "Når du bekræfter, at du har skrevet den ned, afløser den den frase, som enheden blev sat op med. Den første backup åbnes med den.",
      acknowledge: "Jeg har skrevet den ned",
      leavePrompt:
        "Vil du stoppe her? Så åbner frasen på skærmen ingenting, og den tidligere gælder stadig.",
      firstLeavePrompt: "Vil du stoppe her? Så åbner frasen på skærmen ingenting.",
      leaveAccept: "Stop",
      leaveCancel: "Tilbage til frasen",
    },
    credentials: {
      explanation:
        "Indtast adgangskoden til kontoen og en aktuel kode, hvis totrinslogin er slået til. Først derefter bliver den nye frase valgt.",
      finishExplanation:
        "Indtast den nye frase, der blev vist til dette skift, adgangskoden til kontoen og en aktuel kode, hvis totrinslogin er slået til.",
      phraseLabel: "Den nye gendannelsesfrase",
      removes: "Det fjerner også fra kontoen:",
      leavesUnfinished:
        "Hvis du annullerer nu, er skiftet stadig ikke færdigt. Gem så begge fraser: den tidligere og den nye.",
      permissionExpired: "Bekræft en gang til med din adgangskode.",
      phraseWrong: "Det er ikke den frase, der blev vist til dette skift. Tjek alle 12 ord.",
    },
    working: "Gendannelsesfrasen skiftes. Hold appen åben.",
    result: {
      title: "Om din gendannelsesfrase",
      inUse:
        "Den nye frase gælder og åbner backuppen. Den tidligere åbner ingen backup, som denne enhed laver fra nu af.",
      shownNotInUse: "Den nye frase, der lige blev vist, gælder ikke og åbner ingenting.",
      earlierStays: "Den tidligere gendannelsesfrase gælder stadig.",
      undecided:
        "Det er ikke afgjort endnu, hvilken frase der åbner backuppen. Gem begge: den tidligere og den nye, der blev vist på denne enhed.",
      lastShownInUse:
        "Skiftet af gendannelsesfrasen er nået frem. Den nye frase, der blev vist til det på denne enhed, gælder. En frase fra et skift, som du stoppede, åbner ingenting.",
      shownBeforeInUse:
        "Et skift af gendannelsesfrasen er nået frem. Den frase, der gælder, er den, der blev vist på denne enhed før den sidste. Den sidst viste åbner ingenting.",
      earlierShownInUse:
        "Den frase, der gælder, blev vist på denne enhed før den, til et skift du begyndte tidligere.",
      changeAgain:
        "Hvis du ikke har den frase, der gælder, så skift den igen. Denne enhed behøver ingen frase til det.",
      notChanged:
        "Den nye gendannelsesfrase, der blev vist på denne enhed, er ikke trådt i kraft og åbner ingenting. Den tidligere frase gælder stadig.",
      changedElsewhere:
        "Gendannelsesfrasen blev skiftet på en anden enhed. Den nyeste gælder, og de tidligere åbner ingen backup, der er lavet siden.",
      changedOn: "Den blev skiftet, i denne rækkefølge, på:",
      deviceGone: "En enhed, der ikke længere er på listen",
      notYou:
        "Hvis du ikke kender til dette skift, bruger en anden måske kontoen. Fjern den enhed, der ikke er din, og skift frasen.",
      voidsOwn: "En ny frase, der blev vist på denne enhed, åbner ingenting.",
      keepUnused:
        "Gem alligevel også den ubrugte frase, indtil frasen eller listen over enheder ændres næste gang. Indtil da kan skiftet stadig nå frem, og så er det den frase, der gælder.",
      readLabel: "Jeg har læst det",
      details: "Åbn “Enheder på denne konto” for at se mere.",
      removalFinished: "En fjernelse, som du bekræftede tidligere, er nu færdig.",
    },
    failure: {
      noAnswer: "Serveren svarede ikke. Prøv igen, når du er online.",
      listFull:
        "Listen over enheder er fuld og tager ikke imod flere ændringer, så gendannelsesfrasen kan ikke længere skiftes.",
      failed: "Det lykkedes ikke. Prøv igen.",
      notStored: "Det kunne ikke gemmes, så denne besked kommer igen. Prøv igen.",
    },
    giveUp: {
      prompt:
        "Et skift af gendannelsesfrasen er ikke færdigt. Hvis du uploader nu, opgiver du det: den tidligere frase gælder stadig, og den nye, der blev vist, åbner ingenting. Bagefter siger appen, om du stadig skal gemme den nye.",
      devicesStay: "Disse enheder ville være blevet fjernet med det og bliver på listen:",
      question: "Vil du opgive skiftet og uploade?",
      accept: "Opgiv og upload",
    },
    copyQuestion: {
      earlierChange: "Det hører til et skift, som du bekræftede tidligere.",
      cancelWaits:
        "Hvis du annullerer, venter det tidligere skift stadig, og indtil det er afgjort, gemmer du begge fraser.",
    },
    removal: {
      whenQuestion: "Hvornår skal frasen skiftes?",
      now: "Nu, sammen med denne fjernelse",
      later: "Senere",
      nowHint:
        "Du ser den nye frase, før der sendes noget. Du skal bruge adgangskoden til kontoen.",
      alsoHint:
        "Hvis frasen nogensinde er blevet vist eller indtastet på den enhed, mens en anden havde den, kender den person frasen. Skift den så også.",
      alsoLabel: "Vælg også en ny gendannelsesfrase",
      confirmsNew:
        "Kontoen får også en ny gendannelsesfrase. Du ser den, før der sendes noget.",
    },
    first: {
      hint: "Har du ikke enhedens frase? Så længe kontoen ikke har nogen backup, kan du oprette en anden.",
      label: "Opret en anden frase",
      prompt:
        "Vil du oprette en anden gendannelsesfrase? Kontoen har ingen backup endnu, så intet går tabt. Den frase, som enheden blev sat op med, åbner derefter ingenting.",
      accept: "Opret",
      deviceAuthPrompt: "Bekræft, at det er dig, for at oprette en anden gendannelsesfrase",
      stored: "Den første backup åbnes med den nye frase. Du kan uploade den nu.",
      declined: "Den frase, der lige blev vist, åbner ingenting. Intet blev ændret.",
      failed: "Den nye frase kunne ikke gemmes og åbner ingenting. Prøv igen.",
      registered:
        "Kontoen har allerede en gendannelsesfrase, som blev oprettet med en tidligere version af appen. Ovumcy Cloud kender ikke frasen, men tager kun imod en første backup med den. Hvis du har den, så indtast den på denne skærm. Hvis ingen har den, så afbryd forbindelsen på denne enhed, og opret en ny konto: Den nuværende har ingen backup, og din dagbog bliver på enheden. Et betalt abonnement bliver ved denne konto, så hvis du har et, skal du først skrive til support@ovumcy.app.",
    },
    signedOutPrompt:
      "Denne enhed er logget ud. Den konto, du brugte her, beholder sin gendannelsesfrase: kun den åbner kontoens backup, så gem den. En ny frase fra denne enhed åbner ingenting der. Vil du oprette en ny frase og nye nøgler på denne enhed?",
  },
  ms: {
    changeLabel: "Tukar frasa pemulihan",
    card: {
      title: "Frasa pemulihan",
      body: "Anda boleh menetapkan frasa pemulihan baharu untuk akaun ini. Anda memerlukan kata laluan akaun.",
    },
    start: {
      prompt:
        "Tetapkan frasa pemulihan baharu untuk akaun ini? Anda melihatnya dahulu dan menulisnya. Frasa sekarang terus digunakan sehingga aplikasi menyatakan bahawa frasa baharu digunakan.",
      accept: "Teruskan",
      deviceAuthPrompt: "Sahkan bahawa ini anda untuk menukar frasa pemulihan",
    },
    waiting: {
      title: "Satu penukaran frasa pemulihan belum selesai",
      howToEnd:
        "Untuk menyelesaikannya, anda memerlukan frasa baharu yang dipaparkan untuknya dan kata laluan akaun. Jika frasa baharu tiada pada anda, tekan “%s” pada skrin segerak dan batalkan penukaran itu di sana.",
      finishLabel: "Selesaikan penukaran",
      prompt:
        "Selesaikan penukaran frasa pemulihan? Anda memerlukan frasa baharu yang dipaparkan untuknya dan kata laluan akaun. Jika tiada apa-apa lagi untuk diselesaikan, aplikasi boleh membuat satu lagi frasa baharu dan akan memaparkannya.",
      deviceAuthPrompt: "Sahkan bahawa ini anda untuk menyelesaikan penukaran frasa pemulihan",
    },
    before: {
      title: "Sebelum frasa ditukar",
      letInHint:
        "Peranti ini masuk ke dalam akaun melalui peranti yang tiada lagi dalam senarai. Jika anda tidak menambah sesuatu peranti sendiri, ia mungkin milik orang lain. Jawab untuk setiap satu.",
      needsRemoval:
        "Senarai peranti hampir penuh. Frasa hanya boleh ditukar sekarang jika sekurang-kurangnya satu daripada peranti ini turut dibuang.",
      nobodyLeaves:
        "Jawapan anda tidak dihantar. Sekurang-kurangnya satu daripada peranti ini perlu dibuang.",
      prompt: "Teruskan ke frasa pemulihan baharu?",
      accept: "Teruskan",
    },
    shown: {
      title: "Frasa pemulihan baharu anda",
      write:
        "Tulis 12 perkataan ini mengikut susunan ini dan simpan di tempat yang hanya anda boleh jumpa. Aplikasi memaparkannya sekali sahaja.",
      notInUseYet:
        "Frasa ini belum digunakan. Simpan frasa terdahulu sehingga aplikasi menyatakan bahawa frasa baharu digunakan.",
      firstNotInUseYet:
        "Sebaik sahaja anda mengesahkan bahawa anda telah menulisnya, ia menggantikan frasa yang digunakan semasa peranti ini disediakan. Sandaran pertama dibuka dengannya.",
      acknowledge: "Saya telah menulisnya",
      leavePrompt:
        "Berhenti di sini? Frasa pada skrin kemudian tidak membuka apa-apa, dan frasa terdahulu terus digunakan.",
      firstLeavePrompt: "Berhenti di sini? Frasa pada skrin kemudian tidak membuka apa-apa.",
      leaveAccept: "Berhenti",
      leaveCancel: "Kembali ke frasa",
    },
    credentials: {
      explanation:
        "Masukkan kata laluan akaun, dan kod semasa jika log masuk dua faktor dihidupkan. Hanya selepas itu frasa baharu ditetapkan.",
      finishExplanation:
        "Masukkan frasa baharu yang dipaparkan untuk penukaran ini, kata laluan akaun, dan kod semasa jika log masuk dua faktor dihidupkan.",
      phraseLabel: "Frasa pemulihan yang baharu",
      removes: "Ini turut membuang daripada akaun:",
      leavesUnfinished:
        "Jika anda membatalkan sekarang, penukaran itu kekal belum selesai. Jika begitu, simpan kedua-dua frasa: yang terdahulu dan yang baharu.",
      permissionExpired: "Sila sahkan sekali lagi dengan kata laluan anda.",
      phraseWrong: "Ini bukan frasa yang dipaparkan untuk penukaran ini. Semak kesemua 12 perkataan.",
    },
    working: "Menukar frasa pemulihan. Biarkan aplikasi terbuka.",
    result: {
      title: "Tentang frasa pemulihan anda",
      inUse:
        "Frasa baharu kini digunakan dan membuka sandaran. Frasa terdahulu tidak membuka mana-mana sandaran yang dibuat oleh peranti ini mulai sekarang.",
      shownNotInUse:
        "Frasa baharu yang baru sahaja dipaparkan tidak digunakan dan tidak membuka apa-apa.",
      earlierStays: "Frasa pemulihan terdahulu terus digunakan.",
      undecided:
        "Belum diputuskan frasa mana yang membuka sandaran. Simpan kedua-duanya: yang terdahulu dan yang baharu yang dipaparkan pada peranti ini.",
      lastShownInUse:
        "Penukaran frasa pemulihan telah sampai. Frasa baharu yang dipaparkan untuknya pada peranti ini kini digunakan. Frasa daripada penukaran yang anda hentikan tidak membuka apa-apa.",
      shownBeforeInUse:
        "Satu penukaran frasa pemulihan telah sampai. Frasa yang digunakan ialah frasa yang dipaparkan pada peranti ini sebelum yang terakhir. Frasa yang terakhir dipaparkan tidak membuka apa-apa.",
      earlierShownInUse:
        "Frasa yang digunakan ialah frasa yang dipaparkan pada peranti ini sebelum itu, untuk penukaran yang anda mulakan terlebih dahulu.",
      changeAgain:
        "Jika frasa yang digunakan tiada pada anda, tukar sekali lagi. Peranti ini tidak memerlukan frasa untuk itu.",
      notChanged:
        "Frasa pemulihan baharu yang dipaparkan pada peranti ini tidak mula digunakan dan tidak membuka apa-apa. Frasa terdahulu terus digunakan.",
      changedElsewhere:
        "Frasa pemulihan telah ditukar pada peranti lain. Frasa terbaharu digunakan, dan frasa sebelumnya tidak membuka mana-mana sandaran yang dibuat sejak itu.",
      changedOn: "Ia ditukar, mengikut susunan ini, pada:",
      deviceGone: "Peranti yang tiada lagi dalam senarai",
      notYou:
        "Jika anda tidak tahu tentang penukaran ini, mungkin orang lain menggunakan akaun ini. Buang peranti yang bukan milik anda dan tukar frasa.",
      voidsOwn: "Frasa baharu yang dipaparkan pada peranti ini tidak membuka apa-apa.",
      keepUnused:
        "Walau bagaimanapun, simpan juga frasa yang tidak digunakan itu sehingga frasa atau senarai peranti berubah pada kali seterusnya. Sehingga itu penukaran masih boleh sampai, dan frasa itulah yang akan digunakan.",
      readLabel: "Saya telah membacanya",
      details: "Buka “Peranti dalam akaun ini” untuk maklumat lanjut.",
      removalFinished: "Pembuangan yang anda sahkan sebelum ini kini telah selesai.",
    },
    failure: {
      noAnswer: "Pelayan tidak menjawab. Cuba lagi apabila anda dalam talian.",
      listFull:
        "Senarai peranti penuh dan tidak menerima perubahan lagi, jadi frasa pemulihan tidak dapat ditukar lagi.",
      failed: "Itu tidak berjaya. Sila cuba lagi.",
      notStored: "Itu tidak dapat disimpan, jadi mesej ini akan muncul semula. Sila cuba lagi.",
    },
    giveUp: {
      prompt:
        "Satu penukaran frasa pemulihan belum selesai. Jika anda memuat naik sekarang, anda membatalkannya: frasa terdahulu terus digunakan, dan frasa baharu yang dipaparkan tidak membuka apa-apa. Selepas itu aplikasi menyatakan sama ada anda masih perlu menyimpan frasa baharu.",
      devicesStay: "Peranti ini sepatutnya dibuang bersamanya, dan kekal dalam senarai:",
      question: "Batalkan penukaran dan muat naik?",
      accept: "Batalkan dan muat naik",
    },
    copyQuestion: {
      earlierChange: "Ini sebahagian daripada penukaran yang anda sahkan sebelum ini.",
      cancelWaits:
        "Jika anda membatalkan, penukaran terdahulu terus menunggu, dan sehingga perkara itu diputuskan anda menyimpan kedua-dua frasa.",
    },
    removal: {
      whenQuestion: "Bilakah frasa perlu ditukar?",
      now: "Sekarang, bersama pembuangan ini",
      later: "Kemudian",
      nowHint:
        "Anda melihat frasa baharu sebelum apa-apa dihantar. Anda memerlukan kata laluan akaun.",
      alsoHint:
        "Jika frasa itu pernah dipaparkan atau ditaip pada peranti itu semasa peranti berada pada orang lain, orang itu mengetahuinya. Jika begitu, tukar juga frasa itu.",
      alsoLabel: "Tetapkan juga frasa pemulihan baharu",
      confirmsNew:
        "Akaun juga mendapat frasa pemulihan baharu. Anda melihatnya sebelum apa-apa dihantar.",
    },
    first: {
      hint: "Frasa peranti ini tiada pada anda? Selagi akaun belum mempunyai sandaran, anda boleh mencipta frasa lain.",
      label: "Cipta frasa lain",
      prompt:
        "Cipta frasa pemulihan lain? Akaun belum mempunyai sandaran, jadi tiada apa-apa yang hilang. Frasa yang digunakan semasa peranti ini disediakan tidak membuka apa-apa selepas itu.",
      accept: "Cipta",
      deviceAuthPrompt: "Sahkan bahawa ini anda untuk mencipta frasa pemulihan lain",
      stored: "Sandaran pertama dibuka dengan frasa baharu. Anda boleh memuat naiknya sekarang.",
      declined: "Frasa yang baru sahaja dipaparkan tidak membuka apa-apa. Tiada apa-apa berubah.",
      failed:
        "Frasa baharu tidak dapat disimpan dan tidak membuka apa-apa. Sila cuba lagi.",
      registered:
        "Akaun ini sudah mempunyai frasa pemulihan yang disediakan dengan versi aplikasi yang terdahulu. Ovumcy Cloud tidak mengetahui frasa itu, tetapi hanya menerima sandaran pertama dengannya. Jika anda mempunyainya, masukkannya pada skrin ini. Jika tiada sesiapa mempunyainya, putuskan sambungan peranti ini dan cipta akaun baharu: akaun ini tiada sandaran, dan diari anda kekal pada peranti ini. Pelan berbayar kekal dengan akaun ini, jadi jika anda mempunyainya, tulis kepada support@ovumcy.app dahulu.",
    },
    signedOutPrompt:
      "Peranti ini telah log keluar. Akaun yang anda gunakan di sini mengekalkan frasa pemulihannya: hanya frasa itu membuka sandarannya, jadi simpannya. Frasa baharu daripada peranti ini tidak membuka apa-apa di sana. Cipta frasa baharu dan kunci baharu pada peranti ini?",
  },
};

export function getPhraseChangeCopy(language: InterfaceLanguage): PhraseChangeCopy {
  return STRINGS[language];
}
