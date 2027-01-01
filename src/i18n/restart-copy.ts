import type { InterfaceLanguage } from "../models/profile";

/**
 * What the app says where the server lost, shortened or replaced the backup of an account
 * under protocol v2, and where only a new backup with a new phrase is left. A text about a
 * replaced backup says that it is gone for good. `%s` is a date, a label or the word to
 * type, and `%d` a number.
 */
export type RestartCopy = {
  offer: {
    title: string;
    body: string;
    label: string;
    // An earlier version of the app made the backup: nothing of it comes back.
    earlierVersion: string;
    earlierVersionLabel: string;
    // In the device list alone, after it has refused a change.
    listFullTitle: string;
    listFull: string;
    // Before the rest where the account's phrase can add this device again.
    joinFirst: string;
  };
  question: {
    readFirst: string;
    titles: { put_back: string; whole_list: string; start_over: string };
    again: string;
    otherDeviceFirst: string;
    mayBeOutdated: string;
    finishesEarlier: string;
    effects: { put_back: string; whole_list: string; start_over: string };
    startedElsewhere: string;
    listWithout: string;
    listUnreadable: string;
    // The names of the devices follow.
    listShown: string;
    othersJoinAgain: string;
    allJoinAgain: string;
    listAfter: string;
    erased: string;
    savedOn: string;
    mayStillOpen: string;
    earlierVersion: string;
    noBackup: string;
    earlierKey: string;
    emptyDiary: string;
    lacksKnown: string;
    diaryStays: string;
    nextPhrase: string;
    cancelKeeps: string;
    wordLabel: string;
    // Typed in any case, so every language takes one that its keyboard has.
    word: string;
    wordWrong: string;
    accept: { put_back: string; whole_list: string; start_over: string; erase: string };
    confirmReplace: string;
    confirmSend: string;
    restoreAuthPrompt: string;
    startOverAuthPrompt: string;
  };
  leavePhrasePrompt: string;
  credentials: {
    title: string;
    restore: string;
    startOver: string;
    finish: string;
    leavesUnfinished: string;
    phraseWrong: string;
  };
  // In place of the words for a start-over where a refused first backup goes out after all:
  // no new phrase is shown for it.
  firstBackup: {
    undecided: string;
    howToEnd: string;
    effect: string;
    finish: string;
    leavesUnfinished: string;
    phraseWrong: string;
    done: string;
    needsPhraseChange: string;
  };
  working: string;
  result: {
    title: string;
    done: { put_back: string; whole_list: string; start_over: string };
    ownBackup: string;
    newPhrase: string;
    keptPhrase: string;
    needsPhraseChange: string;
    sessionsEnded: string;
    sessionsNeedCredentials: string;
    sessionsUnknown: string;
    stepUpExplanation: string;
  };
  failure: {
    notNeeded: string;
    nothingThere: string;
    onlyCopy: string;
    noAnswer: string;
    failed: string;
  };
  // What is said about the phrase, in place of the words for a change of it.
  news: { undecided: string; arrived: string; arrivedBefore: string; nothingChanged: string };
  waiting: { title: string; howToEnd: string; finishLabel: string };
  giveUp: { prompt: string; question: string };
  // Before an upload from a device that lost its own records.
  lostDiaryPrompt: string;
};

const STRINGS: Record<InterfaceLanguage, RestartCopy> = {
  en: {
    offer: {
      title: "Bring the backup back",
      body: "If the server has lost, shortened or replaced the backup of this account, this device can help. The app first looks at what is there, and asks you before it replaces anything.",
      label: "Bring my backup back",
      earlierVersion:
        "This version of the app can make a new backup from the diary on this device. The old one does not come back by that. The app first looks at what is there, and tells you what would be lost before it replaces anything.",
      earlierVersionLabel: "Set the backup up anew",
      listFullTitle: "The list of devices is full",
      listFull:
        "The list has taken as many changes as it can hold. The devices in it can go on uploading and restoring the backup, but none can be added or removed any more, and the recovery phrase cannot be changed. If you need neither, there is no hurry. Both become possible again only after a start-over from the diary on this device. Every other device then has to join the account again with a new recovery phrase. The app first tells you what would be lost, and asks you before it replaces anything.",
      joinFirst:
        "First try the recovery phrase of the account: enter it on the “Backup & sync” screen. This device then joins the account again, and the backup and the other devices stay. If you started over on another device, use the new phrase that was shown there. Go on here only if no phrase works.",
    },
    question: {
      readFirst: "Read this first. Nothing is replaced before you confirm.",
      titles: {
        put_back: "Bring the backup back?",
        whole_list: "Replace what is on the server?",
        start_over: "Start over with a new backup?",
      },
      again:
        "What is on the server has changed since you answered. Please read this again: your earlier answer no longer counts.",
      otherDeviceFirst:
        "First open the app on your other devices and upload a backup there. One of them may still have what is missing here and bring everything back. Nothing is lost by that. After a start-over it is too late.",
      mayBeOutdated:
        "This device cannot tell whether its list of devices is the newest one. If you have removed a device or changed the recovery phrase on another device, cancel and bring the backup back there. Otherwise a removed device can be in the list again, and an earlier recovery phrase can open the backup again.",
      finishesEarlier:
        "This finishes the start-over that you began earlier, with the new recovery phrase that was shown for it.",
      effects: {
        put_back:
          "The server has lost a part of this account's list of devices, or all of it. This device puts the missing part back and uploads a backup of its diary. The recovery phrase stays the same.",
        whole_list:
          "This device puts its own list of devices and a backup of its diary in the place of what is on the server. The recovery phrase that belongs to this device's list then opens the backup.",
        start_over:
          "The app makes a new backup from the diary on this device, with a new recovery phrase. No earlier phrase opens it.",
      },
      startedElsewhere:
        "Did you start over on another of your devices? Then cancel here, or the new backup from there is lost. Enter the new phrase that was shown there on the “Backup & sync” screen instead.",
      listWithout: "The server shows a list of devices that this device was never in.",
      listUnreadable: "The list of devices on the server could not be verified.",
      listShown: "The server shows these other devices:",
      othersJoinAgain:
        "A device that is not in this device's list has to join again with the recovery phrase.",
      allJoinAgain:
        "Every other device has to join the account again with the new phrase. Until then it can neither open the new backup nor replace it.",
      listAfter: "Devices in the list afterwards: %d",
      erased: "The backup that is on the server now is erased for good.",
      savedOn: "The server says that it was saved on %s.",
      mayStillOpen:
        "Another device of the account, or its recovery phrase, may still be able to open that backup. Afterwards nobody can.",
      earlierVersion:
        "An earlier version of the app made the backup on the server. It is erased for good, and it may hold more than this device. That earlier version can still open it and export the records to a file. If you are not sure that everything is on this device, cancel and do that first.",
      noBackup: "The server shows no backup that would be replaced.",
      earlierKey:
        "The server shows no backup, only a key that an earlier version of the app stored. The key is replaced.",
      emptyDiary: "The diary on this device is empty. If you go on, the new backup is empty too.",
      lacksKnown:
        "The last backup that this device knows of may hold more than the diary here. Records that are not on this device will be missing from the new backup. If another device has them, cancel and make a backup there.",
      diaryStays: "The diary on this device stays as it is.",
      nextPhrase:
        "Next the app shows you the new phrase to write down. Nothing is sent before you have confirmed it and entered your account password.",
      cancelKeeps: "If you cancel, nothing changes.",
      wordLabel: "To start over, type the word %s",
      word: "REPLACE",
      wordWrong: "This is not the word yet. Type %s to go on. Nothing was changed.",
      accept: {
        put_back: "Bring the backup back",
        whole_list: "Replace it",
        start_over: "Start over",
        erase: "Erase the backup and start over",
      },
      confirmReplace:
        "Replace the backup on the server with the diary on this device? The backup that is there now is then gone for good.",
      confirmSend: "Send this device's list of devices and a backup of its diary to the server?",
      restoreAuthPrompt: "Confirm it's you to bring the backup back",
      startOverAuthPrompt: "Confirm it's you to start over with a new backup",
    },
    leavePhrasePrompt:
      "Stop here? The phrase on the screen then opens nothing, and nothing on the server changes.",
    credentials: {
      title: "Confirm with your password",
      restore:
        "Enter your account password, and a current code if two-factor sign-in is on. Only then are the list of devices and the backup sent.",
      startOver:
        "Enter your account password, and a current code if two-factor sign-in is on. Only then is the new backup sent. It takes the place of everything the server holds for this account.",
      finish:
        "Enter the new phrase that was shown for the start-over, your account password, and a current code if two-factor sign-in is on. If you no longer have that phrase, leave its field empty. The start-over is finished all the same, and you can set another phrase right after it.",
      leavesUnfinished:
        "If you cancel now, the start-over stays unfinished and can still arrive. Then keep both phrases: the earlier one and the new one.",
      phraseWrong:
        "This is not the phrase that was shown for the start-over. Check all 12 words, or leave the field empty if you no longer have it.",
    },
    firstBackup: {
      undecided:
        "It is not decided yet whether the first backup reaches the server. Keep the recovery phrase that you confirmed for it.",
      howToEnd:
        "To finish it, you need your account password and, if you still have it, the recovery phrase that you confirmed for the first backup on this device.",
      effect:
        "The app sends the first backup that you began on this device, with the diary as it is now. Only the recovery phrase that you confirmed for it opens that backup. Every other device has to join the account again with that phrase.",
      finish:
        "Enter the recovery phrase that you confirmed for the first backup on this device, your account password, and a current code if two-factor sign-in is on. If you no longer have that phrase, leave its field empty. The backup is made all the same, and you can set another phrase right after it.",
      leavesUnfinished:
        "If you cancel now, that first backup can still arrive. Keep the recovery phrase that you confirmed for it.",
      phraseWrong:
        "This is not the phrase that you confirmed for the first backup. Check all 12 words, or leave the field empty if you no longer have it.",
      done: "The account has a new list with this device alone. Only the recovery phrase that you confirmed for this backup opens it. On each other device, sign in and enter that phrase, so that it joins again.",
      needsPhraseChange:
        "The phrase of this backup was not entered. Without it no other device can join, and if this device is lost, nobody can open the backup. If you do not have the phrase, set another one now. This device needs no phrase for that.",
    },
    working: "The app is working on the backup. Keep it open.",
    result: {
      title: "About your backup",
      done: {
        put_back: "The server has the whole list of this account's devices again.",
        whole_list:
          "This device's list of devices has taken the place of the one on the server. A device that is not in it has to join again with the recovery phrase.",
        start_over:
          "You have started over. The account has a new list with this device alone. On each other device, sign in and enter the new recovery phrase, so that it joins again.",
      },
      ownBackup: "The backup on the server now comes from the diary on this device.",
      newPhrase:
        "The new recovery phrase is in use and opens the backup. No earlier phrase opens it.",
      keptPhrase: "No new recovery phrase was made. In use is the newest one that this device knows of.",
      needsPhraseChange:
        "The new phrase of this start-over was not entered. Without it no other device can join, and if this device is lost, nobody can open the backup. If you do not have the phrase, set another one now. This device needs no phrase for that.",
      sessionsEnded:
        "The server ended the sign-ins it knew of devices that are not in the list. A sign-in that it does not link to a device can still be open.",
      sessionsNeedCredentials:
        "The server asks for your password and a code before it ends the sign-ins of devices that are not in the list. Until then they can stay signed in, but they cannot open the new backup.",
      sessionsUnknown:
        "The server did not say whether devices that are not in the list are still signed in. The app asks it again with the next backup.",
      stepUpExplanation:
        "Enter your account password and a current code to end the sign-ins of devices that are not in the list.",
    },
    failure: {
      notNeeded:
        "The list of devices on the server is in order, and this device is in it. Nothing was replaced. Go on with “%s” on the sync screen.",
      nothingThere:
        "The server holds nothing for this account, and this device knows of no backup that was there. Nothing was replaced. Make the first backup with “%s”.",
      onlyCopy:
        "Nothing was replaced. An earlier version of the app made the backup on the server, and this device has no records of its own, so that backup may be the only copy. Open it with the earlier version and export the records to a file. You can then import the file here.",
      noAnswer:
        "The server did not answer, so it is not certain whether the list and the backup have arrived. Try again when you are online. The app first looks at what is there.",
      failed: "That did not work. Please try again. The app first looks at what is there.",
    },
    news: {
      undecided:
        "It is not decided yet whether the start-over reaches the server. Keep both phrases: the earlier one and the new one that was shown on this device.",
      arrived:
        "The start-over has arrived, and the account has a new backup. In use is the phrase that was shown for it on this device. Every other device has to join again with that phrase.",
      arrivedBefore:
        "An earlier start-over has arrived, and the account has a new backup. In use is the phrase that was shown on this device before the last one. The one shown last opens nothing.",
      nothingChanged: "Nothing on the server was changed.",
    },
    waiting: {
      title: "A start-over is not finished",
      howToEnd:
        "To finish it, you need your account password and, if you still have it, the new phrase that was shown for it. If the earlier backup is there again and you want to keep that one, press “%s” on the sync screen: the app then asks whether you give the start-over up.",
      finishLabel: "Finish the start-over",
    },
    giveUp: {
      prompt:
        "A start-over is not finished. If you upload now, you give it up: the devices in the list and the earlier phrase stay in use, and the new phrase that was shown opens nothing. Afterwards the app says whether you still have to keep the new one.",
      question: "Give the start-over up and upload?",
    },
    lostDiaryPrompt:
      "The records that the app had on this device were lost or reset. The backup on the server may hold records that are no longer here. Uploading now replaces that backup, and those records are lost. To get them back, cancel and restore the backup instead. Replace it?",
  },
  ru: {
    offer: {
      title: "Вернуть резервную копию",
      body: "Если сервер потерял, урезал или подменил резервную копию этого аккаунта, это устройство может помочь. Приложение сначала посмотрит, что там есть, и спросит вас, прежде чем что-то заменить.",
      label: "Вернуть мою копию",
      earlierVersion:
        "Эта версия приложения может сделать новую резервную копию из дневника на этом устройстве. Старая копия от этого не вернётся. Приложение сначала посмотрит, что там есть, и до любой замены скажет, что пропадёт.",
      earlierVersionLabel: "Настроить копию заново",
      listFullTitle: "Список устройств заполнен",
      listFull:
        "Список больше не вмещает изменений. Устройства из него могут и дальше отправлять и восстанавливать резервную копию, но добавить или убрать устройство уже нельзя, и фразу восстановления не сменить. Если вам это сейчас не нужно, спешить некуда. Снова это станет возможно, только если начать заново с дневника на этом устройстве. Тогда каждому другому устройству придётся ещё раз войти в аккаунт по новой фразе восстановления. Сначала приложение скажет, что пропадёт, и спросит вас, прежде чем что-то заменить.",
      joinFirst:
        "Сначала попробуйте фразу восстановления аккаунта: введите её на экране «Резервная копия и синхронизация». Тогда это устройство снова войдёт в аккаунт, а копия и другие устройства останутся. Если вы начали заново на другом устройстве, вводите новую фразу, которую показали там. Продолжайте здесь, только если ни одна фраза не подходит.",
    },
    question: {
      readFirst: "Сначала прочитайте. Пока вы не подтвердите, ничего не заменится.",
      titles: {
        put_back: "Вернуть резервную копию?",
        whole_list: "Заменить то, что есть на сервере?",
        start_over: "Начать заново с новой копией?",
      },
      again:
        "То, что есть на сервере, изменилось после вашего ответа. Прочитайте ещё раз: прежний ответ больше не считается.",
      otherDeviceFirst:
        "Сначала откройте приложение на других своих устройствах и отправьте копию оттуда. На одном из них может быть то, чего не хватает здесь, и тогда вернётся всё. Вы ничего при этом не потеряете. Когда вы начнёте заново, будет уже поздно.",
      mayBeOutdated:
        "Это устройство не может узнать, самый ли новый у него список устройств. Если вы удаляли устройство или меняли фразу восстановления на другом устройстве, нажмите «Отмена» и верните копию оттуда. Иначе удалённое устройство может снова оказаться в списке, а прежняя фраза восстановления — снова открывать копию.",
      finishesEarlier:
        "Так закончится начало заново, которое вы запустили раньше, с новой фразой восстановления, которую для него показали.",
      effects: {
        put_back:
          "Сервер потерял часть списка устройств этого аккаунта или весь список. Это устройство вернёт недостающее и отправит копию своего дневника. Фраза восстановления останется той же.",
        whole_list:
          "Это устройство поставит свой список устройств и копию своего дневника на место того, что есть на сервере. Копию тогда будет открывать фраза восстановления, которая относится к списку этого устройства.",
        start_over:
          "Приложение сделает новую копию из дневника на этом устройстве, с новой фразой восстановления. Ни одна прежняя фраза её не откроет.",
      },
      startedElsewhere:
        "Вы начали заново на другом своём устройстве? Тогда нажмите здесь «Отмена», иначе новая копия оттуда пропадёт. Вместо этого введите новую фразу, которую показали там, на экране «Резервная копия и синхронизация».",
      listWithout: "Сервер показывает список устройств, в котором этого устройства никогда не было.",
      listUnreadable: "Список устройств на сервере не удалось проверить.",
      listShown: "Сервер показывает эти другие устройства:",
      othersJoinAgain:
        "Устройству, которого нет в списке этого устройства, придётся войти в аккаунт снова по фразе восстановления.",
      allJoinAgain:
        "Каждому другому устройству придётся снова войти в аккаунт по новой фразе. До этого оно не сможет ни открыть новую копию, ни заменить её.",
      listAfter: "Устройств в списке после этого: %d",
      erased: "Копия, которая сейчас на сервере, будет стёрта навсегда.",
      savedOn: "По словам сервера, она сохранена %s.",
      mayStillOpen:
        "Другое устройство аккаунта или его фраза восстановления, возможно, ещё могут открыть эту копию. После замены её не откроет никто.",
      earlierVersion:
        "Копию на сервере сделала более ранняя версия приложения. Она будет стёрта навсегда, а в ней может быть больше, чем на этом устройстве. Та ранняя версия ещё может открыть её и выгрузить записи в файл. Если вы не уверены, что здесь есть всё, нажмите «Отмена» и сначала сделайте это.",
      noBackup: "Сервер не показывает копии, которую пришлось бы заменить.",
      earlierKey:
        "Копии сервер не показывает, есть только ключ, который сохранила более ранняя версия приложения. Он будет заменён.",
      emptyDiary:
        "Дневник на этом устройстве пуст. Если продолжить, новая копия тоже будет пустой.",
      lacksKnown:
        "В последней копии, о которой знает это устройство, может быть больше, чем в дневнике здесь. Записей, которых нет на этом устройстве, не будет и в новой копии. Если они есть на другом устройстве, нажмите «Отмена» и сделайте копию там.",
      diaryStays: "Дневник на этом устройстве останется как есть.",
      nextPhrase:
        "Дальше приложение покажет новую фразу, чтобы вы её записали. Пока вы это не подтвердите и не введёте пароль аккаунта, ничего не отправится.",
      cancelKeeps: "Если отменить, ничего не изменится.",
      wordLabel: "Чтобы начать заново, введите слово %s",
      word: "ЗАМЕНИТЬ",
      wordWrong: "Это пока не то слово. Чтобы продолжить, введите %s. Ничего не изменено.",
      accept: {
        put_back: "Вернуть копию",
        whole_list: "Заменить",
        start_over: "Начать заново",
        erase: "Стереть копию и начать заново",
      },
      confirmReplace:
        "Заменить копию на сервере дневником с этого устройства? Копия, которая там сейчас, пропадёт навсегда.",
      confirmSend:
        "Отправить на сервер список устройств с этого устройства и копию его дневника?",
      restoreAuthPrompt: "Подтвердите, что это вы, чтобы вернуть резервную копию",
      startOverAuthPrompt: "Подтвердите, что это вы, чтобы начать заново с новой копией",
    },
    leavePhrasePrompt:
      "Остановиться? Тогда фраза на экране ничего не откроет, и на сервере ничего не изменится.",
    credentials: {
      title: "Подтвердите паролем",
      restore:
        "Введите пароль аккаунта и текущий код, если включён вход с двухфакторной защитой. Только после этого отправятся список устройств и копия.",
      startOver:
        "Введите пароль аккаунта и текущий код, если включён вход с двухфакторной защитой. Только после этого отправится новая копия. Она займёт место всего, что сервер хранит для этого аккаунта.",
      finish:
        "Введите новую фразу, которую показали, когда вы начинали заново, пароль аккаунта и текущий код, если включён вход с двухфакторной защитой. Если этой фразы у вас уже нет, оставьте её поле пустым: начало заново всё равно закончится, и сразу после него можно задать другую фразу.",
      leavesUnfinished:
        "Если отменить сейчас, начало заново останется незаконченным и ещё может дойти. Тогда храните обе фразы: прежнюю и новую.",
      phraseWrong:
        "Это не та фраза, которую показали, когда вы начинали заново. Проверьте все 12 слов или оставьте поле пустым, если фразы у вас уже нет.",
    },
    firstBackup: {
      undecided:
        "Ещё не решено, дойдёт ли до сервера первая копия. Храните фразу восстановления, которую вы для неё подтвердили.",
      howToEnd:
        "Чтобы закончить, нужны пароль аккаунта и, если она у вас ещё есть, фраза восстановления, которую вы подтвердили на этом устройстве для первой копии.",
      effect:
        "Приложение отправит первую копию, которую вы начали делать на этом устройстве, с дневником в его нынешнем виде. Откроет её только та фраза восстановления, которую вы для неё подтвердили. Каждому другому устройству придётся снова войти в аккаунт по этой фразе.",
      finish:
        "Введите фразу восстановления, которую вы подтвердили на этом устройстве для первой копии, пароль аккаунта и текущий код, если включён вход с двухфакторной защитой. Если этой фразы у вас уже нет, оставьте её поле пустым: копия всё равно будет сделана, и сразу после этого можно задать другую фразу.",
      leavesUnfinished:
        "Если отменить сейчас, первая копия ещё может дойти. Храните фразу восстановления, которую вы для неё подтвердили.",
      phraseWrong:
        "Это не та фраза, которую вы подтвердили для первой копии. Проверьте все 12 слов или оставьте поле пустым, если фразы у вас уже нет.",
      done: "В новом списке аккаунта пока только это устройство. Копию открывает только та фраза восстановления, которую вы для неё подтвердили. На каждом другом устройстве войдите в аккаунт и введите эту фразу, чтобы оно снова в него попало.",
      needsPhraseChange:
        "Фразу этой копии вы не ввели. Без неё ни одно другое устройство не сможет войти в аккаунт, а если это устройство пропадёт, копию не откроет никто. Если фразы у вас нет, задайте сейчас другую. Этому устройству фраза для этого не нужна.",
    },
    working: "Приложение работает с резервной копией. Не закрывайте его.",
    result: {
      title: "О вашей резервной копии",
      done: {
        put_back: "На сервере снова весь список устройств этого аккаунта.",
        whole_list:
          "Список устройств с этого устройства занял место того, что был на сервере. Устройству, которого в нём нет, придётся войти снова по фразе восстановления.",
        start_over:
          "Вы начали заново. В новом списке аккаунта пока только это устройство. На каждом другом войдите в аккаунт и введите новую фразу восстановления, чтобы оно снова в него попало.",
      },
      ownBackup: "Копия на сервере теперь сделана из дневника на этом устройстве.",
      newPhrase:
        "Новая фраза восстановления действует и открывает копию. Ни одна прежняя её не открывает.",
      keptPhrase:
        "Новой фразы восстановления не создавали. Действует самая новая из тех, о которых знает это устройство.",
      needsPhraseChange:
        "Новую фразу этого начала заново не ввели. Без неё не войдёт ни одно другое устройство, а если потерять это, копию не откроет никто. Если фразы у вас нет, задайте сейчас другую. Этому устройству фраза для этого не нужна.",
      sessionsEnded:
        "Сервер завершил известные ему входы устройств, которых нет в списке. Вход, который он не связывает с устройством, может оставаться открытым.",
      sessionsNeedCredentials:
        "Сервер просит пароль и код, прежде чем завершить входы устройств, которых нет в списке. До этого они могут оставаться в аккаунте, но открыть новую копию не могут.",
      sessionsUnknown:
        "Сервер не ответил, остались ли в аккаунте устройства, которых нет в списке. Приложение спросит его снова со следующей копией.",
      stepUpExplanation:
        "Введите пароль аккаунта и текущий код, чтобы завершить входы устройств, которых нет в списке.",
    },
    failure: {
      notNeeded:
        "Список устройств на сервере в порядке, и это устройство в нём есть. Ничего не заменено. Продолжайте кнопкой «%s» на экране синхронизации.",
      nothingThere:
        "Сервер ничего не хранит для этого аккаунта, и это устройство не знает о копии, которая там была. Ничего не заменено. Сделайте первую копию кнопкой «%s».",
      onlyCopy:
        "Ничего не заменено. Копию на сервере сделала более ранняя версия приложения, а на этом устройстве своих записей нет, поэтому та копия может быть единственной. Откройте её в ранней версии и выгрузите записи в файл. Потом файл можно загрузить здесь.",
      noAnswer:
        "Сервер не ответил, поэтому неизвестно, дошли ли список и копия. Попробуйте снова, когда будет связь. Приложение сначала посмотрит, что там есть.",
      failed: "Не получилось. Попробуйте снова. Приложение сначала посмотрит, что там есть.",
    },
    news: {
      undecided:
        "Ещё не решено, дойдёт ли до сервера начало заново. Храните обе фразы: прежнюю и новую, которую показали на этом устройстве.",
      arrived:
        "Начало заново дошло до сервера, и у аккаунта новая копия. Действует фраза, которую для неё показали на этом устройстве. Каждому другому устройству придётся войти снова по этой фразе.",
      arrivedBefore:
        "До сервера дошло более раннее начало заново, и у аккаунта новая копия. Действует фраза, которую показали на этом устройстве перед последней. Показанная последней ничего не открывает.",
      nothingChanged: "На сервере ничего не изменилось.",
    },
    waiting: {
      title: "Начало заново не закончено",
      howToEnd:
        "Чтобы его закончить, нужны пароль аккаунта и новая фраза, которую для него показали, если она у вас ещё есть. Если прежняя копия снова на месте и вы хотите оставить её, нажмите «%s» на экране синхронизации: приложение спросит, отказываетесь ли вы от начала заново.",
      finishLabel: "Закончить начало заново",
    },
    giveUp: {
      prompt:
        "Начало заново не закончено. Если отправить копию сейчас, вы от него откажетесь: устройства в списке и прежняя фраза продолжат действовать, а новая фраза, которую показали, ничего не откроет. После этого приложение скажет, нужно ли ещё хранить новую.",
      question: "Отказаться от начала заново и отправить копию?",
    },
    lostDiaryPrompt:
      "Записи, которые были у приложения на этом устройстве, потеряны или сброшены. В копии на сервере могут быть записи, которых здесь уже нет. Если отправить копию сейчас, она заменит ту, и эти записи пропадут. Чтобы вернуть их, нажмите «Отмена» и восстановите дневник из копии. Заменить?",
  },
  es: {
    offer: {
      title: "Recuperar la copia",
      body: "Si el servidor ha perdido, recortado o cambiado la copia de esta cuenta, este dispositivo puede ayudar. La aplicación mira primero qué hay allí y te pregunta antes de sustituir nada.",
      label: "Recuperar mi copia",
      earlierVersion:
        "Esta versión de la aplicación puede hacer una copia nueva con el diario de este dispositivo. La antigua no vuelve con eso. La aplicación mira primero qué hay allí y te dice qué se perdería antes de sustituir nada.",
      earlierVersionLabel: "Configurar la copia de nuevo",
      listFullTitle: "La lista de dispositivos está llena",
      listFull:
        "La lista ya no admite más cambios. Los dispositivos que están en ella pueden seguir subiendo y restaurando la copia, pero ya no se puede añadir ni quitar ninguno, ni cambiar la frase de recuperación. Si no necesitas hacerlo ahora, no hay prisa. Eso solo vuelve a ser posible si se empieza de nuevo con el diario de este dispositivo. Entonces todos los demás dispositivos tendrán que unirse otra vez a la cuenta con una frase de recuperación nueva. La aplicación te dice primero qué se perdería y te pregunta antes de sustituir nada.",
      joinFirst:
        "Prueba primero la frase de recuperación de la cuenta: escríbela en la pantalla «Copia y sync». Así este dispositivo vuelve a unirse a la cuenta, y la copia y los demás dispositivos se conservan. Si empezaste de nuevo en otro dispositivo, usa la frase nueva que se mostró allí. Sigue aquí solo si no sirve ninguna frase.",
    },
    question: {
      readFirst: "Lee esto primero. No se sustituye nada antes de que lo confirmes.",
      titles: {
        put_back: "¿Recuperar la copia?",
        whole_list: "¿Sustituir lo que hay en el servidor?",
        start_over: "¿Empezar de nuevo con una copia nueva?",
      },
      again:
        "Lo que hay en el servidor ha cambiado desde tu respuesta. Léelo otra vez: tu respuesta anterior ya no vale.",
      otherDeviceFirst:
        "Abre primero la aplicación en tus otros dispositivos y sube una copia desde allí. Puede que uno de ellos aún tenga lo que falta aquí y lo recupere todo. Con eso no se pierde nada. Después de empezar de nuevo ya es tarde.",
      mayBeOutdated:
        "Este dispositivo no puede saber si su lista de dispositivos es la más reciente. Si quitaste un dispositivo o cambiaste la frase de recuperación en otro dispositivo, cancela y recupera la copia desde allí. Si no, un dispositivo que quitaste puede volver a estar en la lista y una frase de recuperación anterior puede volver a abrir la copia.",
      finishesEarlier:
        "Esto termina el nuevo comienzo que iniciaste antes, con la frase de recuperación nueva que se mostró para él.",
      effects: {
        put_back:
          "El servidor ha perdido una parte de la lista de dispositivos de esta cuenta, o toda. Este dispositivo devuelve lo que falta y sube una copia de su diario. La frase de recuperación sigue siendo la misma.",
        whole_list:
          "Este dispositivo pone su propia lista de dispositivos y una copia de su diario en lugar de lo que hay en el servidor. La copia se abrirá con la frase de recuperación de la lista de este dispositivo.",
        start_over:
          "La aplicación hace una copia nueva con el diario de este dispositivo y con una frase de recuperación nueva. Ninguna frase anterior la abre.",
      },
      startedElsewhere:
        "¿Empezaste de nuevo en otro de tus dispositivos? Entonces cancela aquí, o se perderá la copia nueva de allí. En su lugar, escribe en la pantalla «Copia y sync» la frase nueva que se mostró allí.",
      listWithout:
        "El servidor muestra una lista de dispositivos en la que este dispositivo nunca ha estado.",
      listUnreadable: "No se ha podido comprobar la lista de dispositivos del servidor.",
      listShown: "El servidor muestra estos otros dispositivos:",
      othersJoinAgain:
        "Un dispositivo que no esté en la lista de este tendrá que unirse otra vez con la frase de recuperación.",
      allJoinAgain:
        "Todos los demás dispositivos tendrán que unirse otra vez a la cuenta con la frase nueva. Hasta entonces no podrán abrir la copia nueva ni sustituirla.",
      listAfter: "Dispositivos en la lista después: %d",
      erased: "La copia que hay ahora en el servidor se borra para siempre.",
      savedOn: "Según el servidor, se guardó el %s.",
      mayStillOpen:
        "Puede que otro dispositivo de la cuenta, o su frase de recuperación, aún pueda abrir esa copia. Después no podrá nadie.",
      earlierVersion:
        "La copia del servidor se hizo con una versión anterior de la aplicación. Se borra para siempre y puede contener más que este dispositivo. Esa versión anterior aún puede abrirla y exportar los registros a un archivo. Si no tienes la seguridad de que todo está en este dispositivo, cancela y haz eso primero.",
      noBackup: "El servidor no muestra ninguna copia que se fuera a sustituir.",
      earlierKey:
        "El servidor no muestra ninguna copia, solo una clave que guardó una versión anterior de la aplicación. Esa clave se sustituye.",
      emptyDiary:
        "El diario de este dispositivo está vacío. Si sigues, la copia nueva también estará vacía.",
      lacksKnown:
        "La última copia que conoce este dispositivo puede contener más que el diario de aquí. Los registros que no estén en este dispositivo faltarán en la copia nueva. Si los tiene otro dispositivo, cancela y haz una copia allí.",
      diaryStays: "El diario de este dispositivo se queda como está.",
      nextPhrase:
        "A continuación, la aplicación te muestra la frase nueva para que la anotes. No se envía nada hasta que lo confirmes y escribas la contraseña de tu cuenta.",
      cancelKeeps: "Si cancelas, no cambia nada.",
      wordLabel: "Para empezar de nuevo, escribe la palabra %s",
      word: "SUSTITUIR",
      wordWrong: "Todavía no es la palabra. Escribe %s para seguir. No se ha cambiado nada.",
      accept: {
        put_back: "Recuperar la copia",
        whole_list: "Sustituir",
        start_over: "Empezar de nuevo",
        erase: "Borrar la copia y empezar de nuevo",
      },
      confirmReplace:
        "¿Sustituir la copia del servidor por el diario de este dispositivo? La copia que hay ahora allí se pierde para siempre.",
      confirmSend:
        "¿Enviar al servidor la lista de dispositivos de este dispositivo y una copia de su diario?",
      restoreAuthPrompt: "Confirma que eres tú para recuperar la copia",
      startOverAuthPrompt: "Confirma que eres tú para empezar de nuevo con una copia nueva",
    },
    leavePhrasePrompt:
      "¿Parar aquí? Entonces la frase de la pantalla no abre nada y en el servidor no cambia nada.",
    credentials: {
      title: "Confirma con tu contraseña",
      restore:
        "Escribe la contraseña de tu cuenta y un código actual si usas la verificación en dos pasos. Solo entonces se envían la lista de dispositivos y la copia.",
      startOver:
        "Escribe la contraseña de tu cuenta y un código actual si usas la verificación en dos pasos. Solo entonces se envía la copia nueva. Ocupa el lugar de todo lo que el servidor guarda de esta cuenta.",
      finish:
        "Escribe la frase nueva que se mostró al empezar de nuevo, la contraseña de tu cuenta y un código actual si usas la verificación en dos pasos. Si ya no tienes esa frase, deja su campo vacío. El nuevo comienzo se termina igualmente, y justo después puedes poner otra frase.",
      leavesUnfinished:
        "Si cancelas ahora, el nuevo comienzo queda sin terminar y aún puede llegar. En ese caso guarda las dos frases: la anterior y la nueva.",
      phraseWrong:
        "Esta no es la frase que se mostró al empezar de nuevo. Comprueba las 12 palabras, o deja el campo vacío si ya no la tienes.",
    },
    firstBackup: {
      undecided:
        "Aún no está decidido si la primera copia llega al servidor. Guarda la frase de recuperación que confirmaste para ella.",
      howToEnd:
        "Para terminar necesitas la contraseña de tu cuenta y, si aún la tienes, la frase de recuperación que confirmaste en este dispositivo para la primera copia.",
      effect:
        "La aplicación envía la primera copia que empezaste en este dispositivo, con el diario tal como está ahora. Solo la abre la frase de recuperación que confirmaste para ella. Todos los demás dispositivos tendrán que unirse otra vez a la cuenta con esa frase.",
      finish:
        "Escribe la frase de recuperación que confirmaste en este dispositivo para la primera copia, la contraseña de tu cuenta y un código actual si usas la verificación en dos pasos. Si ya no tienes esa frase, deja su campo vacío. La copia se hace igualmente, y justo después puedes poner otra frase.",
      leavesUnfinished:
        "Si cancelas ahora, esa primera copia aún puede llegar. Guarda la frase de recuperación que confirmaste para ella.",
      phraseWrong:
        "Esta no es la frase que confirmaste para la primera copia. Comprueba las 12 palabras, o deja el campo vacío si ya no la tienes.",
      done: "La cuenta tiene una lista nueva solo con este dispositivo. Solo la frase de recuperación que confirmaste para esta copia la abre. En cada uno de los demás dispositivos, inicia sesión y escribe esa frase para que vuelva a unirse.",
      needsPhraseChange:
        "No se escribió la frase de esta copia. Sin ella ningún otro dispositivo puede unirse, y si pierdes este dispositivo, nadie podrá abrir la copia. Si no tienes la frase, pon otra ahora. Este dispositivo no necesita ninguna frase para eso.",
    },
    working: "La aplicación está trabajando con la copia. No la cierres.",
    result: {
      title: "Sobre tu copia",
      done: {
        put_back:
          "El servidor vuelve a tener la lista completa de dispositivos de esta cuenta.",
        whole_list:
          "La lista de dispositivos de este dispositivo ha ocupado el lugar de la del servidor. Un dispositivo que no esté en ella tiene que unirse otra vez con la frase de recuperación.",
        start_over:
          "Has empezado de nuevo. La cuenta tiene una lista nueva solo con este dispositivo. En cada uno de los demás, inicia sesión y escribe la frase de recuperación nueva para que vuelva a unirse.",
      },
      ownBackup: "La copia del servidor viene ahora del diario de este dispositivo.",
      newPhrase:
        "La frase de recuperación nueva está en uso y abre la copia. Ninguna frase anterior la abre.",
      keptPhrase:
        "No se ha creado ninguna frase de recuperación nueva. Está en uso la más reciente que conoce este dispositivo.",
      needsPhraseChange:
        "No se ha escrito la frase nueva de este nuevo comienzo. Sin ella no puede unirse ningún otro dispositivo y, si se pierde este, nadie podrá abrir la copia. Si no tienes la frase, pon otra ahora. Este dispositivo no necesita ninguna frase para eso.",
      sessionsEnded:
        "El servidor ha cerrado las sesiones que conocía de dispositivos que no están en la lista. Una sesión que no relacione con un dispositivo puede seguir abierta.",
      sessionsNeedCredentials:
        "El servidor pide tu contraseña y un código antes de cerrar las sesiones de los dispositivos que no están en la lista. Hasta entonces pueden seguir con la sesión iniciada, pero no pueden abrir la copia nueva.",
      sessionsUnknown:
        "El servidor no ha dicho si los dispositivos que no están en la lista siguen con la sesión iniciada. La aplicación se lo pregunta otra vez con la próxima copia.",
      stepUpExplanation:
        "Escribe la contraseña de tu cuenta y un código actual para cerrar las sesiones de los dispositivos que no están en la lista.",
    },
    failure: {
      notNeeded:
        "La lista de dispositivos del servidor está en orden y este dispositivo está en ella. No se ha sustituido nada. Sigue con «%s» en la pantalla de sincronización.",
      nothingThere:
        "El servidor no guarda nada de esta cuenta, y este dispositivo no sabe de ninguna copia que hubiera allí. No se ha sustituido nada. Haz la primera copia con «%s».",
      onlyCopy:
        "No se ha sustituido nada. La copia del servidor se hizo con una versión anterior de la aplicación y este dispositivo no tiene registros propios, así que puede ser la única copia. Ábrela con la versión anterior y exporta los registros a un archivo. Después puedes importar el archivo aquí.",
      noAnswer:
        "El servidor no ha respondido, así que no es seguro si han llegado la lista y la copia. Inténtalo de nuevo cuando tengas conexión. La aplicación mira primero qué hay allí.",
      failed:
        "No ha funcionado. Inténtalo de nuevo. La aplicación mira primero qué hay allí.",
    },
    news: {
      undecided:
        "Aún no se ha decidido si el nuevo comienzo llega al servidor. Guarda las dos frases: la anterior y la nueva que se mostró en este dispositivo.",
      arrived:
        "El nuevo comienzo ha llegado y la cuenta tiene una copia nueva. Está en uso la frase que se mostró para ella en este dispositivo. Todos los demás dispositivos tienen que unirse otra vez con esa frase.",
      arrivedBefore:
        "Ha llegado un nuevo comienzo anterior y la cuenta tiene una copia nueva. Está en uso la frase que se mostró en este dispositivo antes de la última. La última que se mostró no abre nada.",
      nothingChanged: "En el servidor no ha cambiado nada.",
    },
    waiting: {
      title: "Hay un nuevo comienzo sin terminar",
      howToEnd:
        "Para terminarlo necesitas la contraseña de tu cuenta y, si aún la tienes, la frase nueva que se mostró para él. Si la copia anterior vuelve a estar allí y quieres conservarla, pulsa «%s» en la pantalla de sincronización: la aplicación te pregunta entonces si renuncias al nuevo comienzo.",
      finishLabel: "Terminar el nuevo comienzo",
    },
    giveUp: {
      prompt:
        "Hay un nuevo comienzo sin terminar. Si subes ahora, renuncias a él: los dispositivos de la lista y la frase anterior siguen en uso, y la frase nueva que se mostró no abre nada. Después la aplicación te dice si aún tienes que guardar la nueva.",
      question: "¿Renunciar al nuevo comienzo y subir la copia?",
    },
    lostDiaryPrompt:
      "Los registros que la aplicación tenía en este dispositivo se han perdido o restablecido. La copia del servidor puede contener registros que ya no están aquí. Si subes ahora, se sustituye esa copia y esos registros se pierden. Para recuperarlos, cancela y restaura la copia. ¿Sustituirla?",
  },
  de: {
    offer: {
      title: "Sicherung zurückholen",
      body: "Wenn der Server die Sicherung dieses Kontos verloren, gekürzt oder ausgetauscht hat, kann dieses Gerät helfen. Die App sieht zuerst nach, was dort liegt, und fragt Sie, bevor sie etwas ersetzt.",
      label: "Meine Sicherung zurückholen",
      earlierVersion:
        "Diese Version der App kann aus dem Tagebuch auf diesem Gerät eine neue Sicherung erstellen. Die alte kommt dadurch nicht zurück. Die App sieht zuerst nach, was dort liegt, und sagt Ihnen, was verloren ginge, bevor sie etwas ersetzt.",
      earlierVersionLabel: "Sicherung neu einrichten",
      listFullTitle: "Die Geräteliste ist voll",
      listFull:
        "Die Liste nimmt keine Änderung mehr auf. Die Geräte darin können die Sicherung weiterhin hochladen und wiederherstellen, aber es lässt sich keines mehr hinzufügen oder entfernen, und die Wiederherstellungsphrase lässt sich nicht ändern. Wenn Sie das gerade nicht brauchen, eilt es nicht. Das geht erst wieder, wenn Sie mit dem Tagebuch auf diesem Gerät neu beginnen. Jedes andere Gerät muss dem Konto dann mit einer neuen Wiederherstellungsphrase neu beitreten. Die App sagt Ihnen zuerst, was verloren ginge, und fragt Sie, bevor sie etwas ersetzt.",
      joinFirst:
        "Versuchen Sie es zuerst mit der Wiederherstellungsphrase des Kontos: Geben Sie sie auf dem Bildschirm „Backup & Sync“ ein. Dann tritt dieses Gerät dem Konto wieder bei, und die Sicherung und die anderen Geräte bleiben. Wenn Sie auf einem anderen Gerät neu begonnen haben, nehmen Sie die neue Phrase, die dort angezeigt wurde. Machen Sie hier nur weiter, wenn keine Phrase passt.",
    },
    question: {
      readFirst: "Lesen Sie das zuerst. Es wird nichts ersetzt, bevor Sie es bestätigen.",
      titles: {
        put_back: "Sicherung zurückholen?",
        whole_list: "Ersetzen, was auf dem Server liegt?",
        start_over: "Mit einer neuen Sicherung neu beginnen?",
      },
      again:
        "Was auf dem Server liegt, hat sich seit Ihrer Antwort geändert. Bitte lesen Sie noch einmal: Ihre frühere Antwort gilt nicht mehr.",
      otherDeviceFirst:
        "Öffnen Sie zuerst die App auf Ihren anderen Geräten und laden Sie dort eine Sicherung hoch. Eines davon hat vielleicht noch, was hier fehlt, und kann alles zurückbringen. Dabei geht nichts verloren. Nach einem Neubeginn ist es dafür zu spät.",
      mayBeOutdated:
        "Dieses Gerät kann nicht erkennen, ob seine Geräteliste die neueste ist. Wenn Sie auf einem anderen Gerät ein Gerät entfernt oder die Wiederherstellungsphrase geändert haben, brechen Sie ab und holen Sie die Sicherung dort zurück. Sonst kann ein entferntes Gerät wieder in der Liste stehen, und eine frühere Wiederherstellungsphrase kann die Sicherung wieder öffnen.",
      finishesEarlier:
        "Damit wird der Neubeginn abgeschlossen, den Sie früher begonnen haben, mit der neuen Wiederherstellungsphrase, die dafür angezeigt wurde.",
      effects: {
        put_back:
          "Der Server hat einen Teil der Geräteliste dieses Kontos verloren oder die ganze. Dieses Gerät bringt den fehlenden Teil zurück und lädt eine Sicherung seines Tagebuchs hoch. Die Wiederherstellungsphrase bleibt dieselbe.",
        whole_list:
          "Dieses Gerät setzt seine eigene Geräteliste und eine Sicherung seines Tagebuchs an die Stelle dessen, was auf dem Server liegt. Die Sicherung öffnet sich dann mit der Wiederherstellungsphrase, die zur Liste dieses Geräts gehört.",
        start_over:
          "Die App erstellt aus dem Tagebuch auf diesem Gerät eine neue Sicherung mit einer neuen Wiederherstellungsphrase. Keine frühere Phrase öffnet sie.",
      },
      startedElsewhere:
        "Haben Sie auf einem anderen Ihrer Geräte neu begonnen? Dann brechen Sie hier ab, sonst geht die neue Sicherung von dort verloren. Geben Sie stattdessen auf dem Bildschirm „Backup & Sync“ die neue Phrase ein, die dort angezeigt wurde.",
      listWithout: "Der Server zeigt eine Geräteliste, in der dieses Gerät nie stand.",
      listUnreadable: "Die Geräteliste auf dem Server ließ sich nicht prüfen.",
      listShown: "Der Server zeigt diese anderen Geräte:",
      othersJoinAgain:
        "Ein Gerät, das nicht in der Liste dieses Geräts steht, muss mit der Wiederherstellungsphrase neu beitreten.",
      allJoinAgain:
        "Jedes andere Gerät muss dem Konto mit der neuen Phrase neu beitreten. Bis dahin kann es die neue Sicherung weder öffnen noch ersetzen.",
      listAfter: "Geräte in der Liste danach: %d",
      erased: "Die Sicherung, die jetzt auf dem Server liegt, wird endgültig gelöscht.",
      savedOn: "Laut Server wurde sie am %s gespeichert.",
      mayStillOpen:
        "Ein anderes Gerät des Kontos oder dessen Wiederherstellungsphrase kann diese Sicherung vielleicht noch öffnen. Danach kann es niemand mehr.",
      earlierVersion:
        "Die Sicherung auf dem Server wurde mit einer früheren Version der App erstellt. Sie wird endgültig gelöscht und kann mehr enthalten als dieses Gerät. Die frühere Version kann sie noch öffnen und die Einträge in eine Datei exportieren. Wenn Sie nicht sicher sind, dass alles auf diesem Gerät ist, brechen Sie ab und tun Sie das zuerst.",
      noBackup: "Der Server zeigt keine Sicherung, die ersetzt würde.",
      earlierKey:
        "Der Server zeigt keine Sicherung, nur einen Schlüssel, den eine frühere Version der App gespeichert hat. Er wird ersetzt.",
      emptyDiary:
        "Das Tagebuch auf diesem Gerät ist leer. Wenn Sie weitermachen, ist auch die neue Sicherung leer.",
      lacksKnown:
        "Die letzte Sicherung, die dieses Gerät kennt, kann mehr enthalten als das Tagebuch hier. Einträge, die nicht auf diesem Gerät sind, fehlen in der neuen Sicherung. Wenn ein anderes Gerät sie hat, brechen Sie ab und erstellen Sie die Sicherung dort.",
      diaryStays: "Das Tagebuch auf diesem Gerät bleibt, wie es ist.",
      nextPhrase:
        "Als Nächstes zeigt Ihnen die App die neue Phrase zum Aufschreiben. Es wird nichts gesendet, bevor Sie das bestätigt und Ihr Kontopasswort eingegeben haben.",
      cancelKeeps: "Wenn Sie abbrechen, ändert sich nichts.",
      wordLabel: "Um neu zu beginnen, geben Sie das Wort %s ein",
      word: "ERSETZEN",
      wordWrong:
        "Das ist noch nicht das Wort. Geben Sie %s ein, um weiterzumachen. Es wurde nichts geändert.",
      accept: {
        put_back: "Sicherung zurückholen",
        whole_list: "Ersetzen",
        start_over: "Neu beginnen",
        erase: "Sicherung löschen und neu beginnen",
      },
      confirmReplace:
        "Die Sicherung auf dem Server durch das Tagebuch auf diesem Gerät ersetzen? Die Sicherung, die jetzt dort liegt, ist dann endgültig weg.",
      confirmSend:
        "Die Geräteliste dieses Geräts und eine Sicherung seines Tagebuchs an den Server senden?",
      restoreAuthPrompt: "Bestätigen Sie, dass Sie es sind, um die Sicherung zurückzuholen",
      startOverAuthPrompt:
        "Bestätigen Sie, dass Sie es sind, um mit einer neuen Sicherung neu zu beginnen",
    },
    leavePhrasePrompt:
      "Hier aufhören? Dann öffnet die Phrase auf dem Bildschirm nichts, und auf dem Server ändert sich nichts.",
    credentials: {
      title: "Mit Ihrem Passwort bestätigen",
      restore:
        "Geben Sie Ihr Kontopasswort ein und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist. Erst dann werden die Geräteliste und die Sicherung gesendet.",
      startOver:
        "Geben Sie Ihr Kontopasswort ein und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist. Erst dann wird die neue Sicherung gesendet. Sie tritt an die Stelle von allem, was der Server für dieses Konto speichert.",
      finish:
        "Geben Sie die neue Phrase ein, die beim Neubeginn angezeigt wurde, dazu Ihr Kontopasswort und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist. Wenn Sie die Phrase nicht mehr haben, lassen Sie ihr Feld leer. Der Neubeginn wird trotzdem abgeschlossen, und gleich danach können Sie eine andere Phrase festlegen.",
      leavesUnfinished:
        "Wenn Sie jetzt abbrechen, bleibt der Neubeginn offen und kann noch ankommen. Bewahren Sie dann beide Phrasen auf: die frühere und die neue.",
      phraseWrong:
        "Das ist nicht die Phrase, die beim Neubeginn angezeigt wurde. Prüfen Sie alle 12 Wörter, oder lassen Sie das Feld leer, wenn Sie sie nicht mehr haben.",
    },
    firstBackup: {
      undecided:
        "Es ist noch nicht entschieden, ob die erste Sicherung den Server erreicht. Bewahren Sie die Wiederherstellungsphrase auf, die Sie dafür bestätigt haben.",
      howToEnd:
        "Zum Abschließen brauchen Sie Ihr Kontopasswort und, falls Sie sie noch haben, die Wiederherstellungsphrase, die Sie auf diesem Gerät für die erste Sicherung bestätigt haben.",
      effect:
        "Die App sendet die erste Sicherung, die Sie auf diesem Gerät begonnen haben, mit dem Tagebuch, wie es jetzt ist. Nur die Wiederherstellungsphrase, die Sie dafür bestätigt haben, öffnet sie. Jedes andere Gerät muss dem Konto mit dieser Phrase neu beitreten.",
      finish:
        "Geben Sie die Wiederherstellungsphrase ein, die Sie auf diesem Gerät für die erste Sicherung bestätigt haben, dazu Ihr Kontopasswort und einen aktuellen Code, falls die Zwei-Faktor-Anmeldung aktiv ist. Wenn Sie die Phrase nicht mehr haben, lassen Sie ihr Feld leer. Die Sicherung wird trotzdem erstellt, und gleich danach können Sie eine andere Phrase festlegen.",
      leavesUnfinished:
        "Wenn Sie jetzt abbrechen, kann die erste Sicherung noch ankommen. Bewahren Sie die Wiederherstellungsphrase auf, die Sie dafür bestätigt haben.",
      phraseWrong:
        "Das ist nicht die Phrase, die Sie für die erste Sicherung bestätigt haben. Prüfen Sie alle 12 Wörter, oder lassen Sie das Feld leer, wenn Sie sie nicht mehr haben.",
      done: "Das Konto hat eine neue Liste, in der nur dieses Gerät steht. Nur die Wiederherstellungsphrase, die Sie für diese Sicherung bestätigt haben, öffnet sie. Melden Sie sich auf jedem anderen Gerät an und geben Sie diese Phrase ein, damit es wieder beitritt.",
      needsPhraseChange:
        "Die Phrase dieser Sicherung wurde nicht eingegeben. Ohne sie kann kein anderes Gerät beitreten, und wenn dieses Gerät verloren geht, kann niemand die Sicherung öffnen. Wenn Sie die Phrase nicht haben, legen Sie jetzt eine andere fest. Dieses Gerät braucht dafür keine Phrase.",
    },
    working: "Die App arbeitet an der Sicherung. Lassen Sie sie geöffnet.",
    result: {
      title: "Zu Ihrer Sicherung",
      done: {
        put_back: "Der Server hat wieder die ganze Geräteliste dieses Kontos.",
        whole_list:
          "Die Geräteliste dieses Geräts steht jetzt an der Stelle der Liste, die auf dem Server lag. Ein Gerät, das nicht darin steht, muss mit der Wiederherstellungsphrase neu beitreten.",
        start_over:
          "Sie haben neu begonnen. Das Konto hat eine neue Liste, in der nur dieses Gerät steht. Melden Sie sich auf jedem anderen Gerät an und geben Sie die neue Wiederherstellungsphrase ein, damit es wieder beitritt.",
      },
      ownBackup: "Die Sicherung auf dem Server stammt jetzt aus dem Tagebuch auf diesem Gerät.",
      newPhrase:
        "Die neue Wiederherstellungsphrase gilt und öffnet die Sicherung. Keine frühere Phrase öffnet sie.",
      keptPhrase:
        "Es wurde keine neue Wiederherstellungsphrase erstellt. Es gilt die neueste, die dieses Gerät kennt.",
      needsPhraseChange:
        "Die neue Phrase dieses Neubeginns wurde nicht eingegeben. Ohne sie kann kein anderes Gerät beitreten, und wenn dieses Gerät verloren geht, kann niemand die Sicherung öffnen. Wenn Sie die Phrase nicht haben, legen Sie jetzt eine andere fest. Dieses Gerät braucht dafür keine Phrase.",
      sessionsEnded:
        "Der Server hat die ihm bekannten Anmeldungen von Geräten beendet, die nicht in der Liste stehen. Eine Anmeldung, die er keinem Gerät zuordnet, kann noch offen sein.",
      sessionsNeedCredentials:
        "Der Server verlangt Ihr Passwort und einen Code, bevor er die Anmeldungen von Geräten beendet, die nicht in der Liste stehen. Bis dahin können sie angemeldet bleiben, die neue Sicherung aber nicht öffnen.",
      sessionsUnknown:
        "Der Server hat nicht gesagt, ob Geräte, die nicht in der Liste stehen, noch angemeldet sind. Die App fragt ihn mit der nächsten Sicherung noch einmal.",
      stepUpExplanation:
        "Geben Sie Ihr Kontopasswort und einen aktuellen Code ein, um die Anmeldungen von Geräten zu beenden, die nicht in der Liste stehen.",
    },
    failure: {
      notNeeded:
        "Die Geräteliste auf dem Server ist in Ordnung, und dieses Gerät steht darin. Es wurde nichts ersetzt. Machen Sie auf dem Sync-Bildschirm mit „%s“ weiter.",
      nothingThere:
        "Der Server speichert nichts für dieses Konto, und dieses Gerät weiß von keiner Sicherung, die dort lag. Es wurde nichts ersetzt. Erstellen Sie die erste Sicherung mit „%s“.",
      onlyCopy:
        "Es wurde nichts ersetzt. Die Sicherung auf dem Server wurde mit einer früheren Version der App erstellt, und dieses Gerät hat keine eigenen Einträge. Sie kann also die einzige Kopie sein. Öffnen Sie sie mit der früheren Version und exportieren Sie die Einträge in eine Datei. Diese Datei können Sie dann hier importieren.",
      noAnswer:
        "Der Server hat nicht geantwortet. Es ist daher nicht sicher, ob die Liste und die Sicherung angekommen sind. Versuchen Sie es noch einmal, wenn Sie online sind. Die App sieht zuerst nach, was dort liegt.",
      failed:
        "Das hat nicht geklappt. Bitte versuchen Sie es noch einmal. Die App sieht zuerst nach, was dort liegt.",
    },
    news: {
      undecided:
        "Es steht noch nicht fest, ob der Neubeginn den Server erreicht. Bewahren Sie beide Phrasen auf: die frühere und die neue, die auf diesem Gerät angezeigt wurde.",
      arrived:
        "Der Neubeginn ist angekommen, und das Konto hat eine neue Sicherung. Es gilt die Phrase, die dafür auf diesem Gerät angezeigt wurde. Jedes andere Gerät muss mit dieser Phrase neu beitreten.",
      arrivedBefore:
        "Ein früherer Neubeginn ist angekommen, und das Konto hat eine neue Sicherung. Es gilt die Phrase, die auf diesem Gerät vor der letzten angezeigt wurde. Die zuletzt angezeigte öffnet nichts.",
      nothingChanged: "Auf dem Server hat sich nichts geändert.",
    },
    waiting: {
      title: "Ein Neubeginn ist nicht abgeschlossen",
      howToEnd:
        "Um ihn abzuschließen, brauchen Sie Ihr Kontopasswort und, falls Sie sie noch haben, die neue Phrase, die dafür angezeigt wurde. Wenn die frühere Sicherung wieder da ist und Sie diese behalten möchten, tippen Sie auf dem Sync-Bildschirm auf „%s“: Die App fragt dann, ob Sie den Neubeginn aufgeben.",
      finishLabel: "Neubeginn abschließen",
    },
    giveUp: {
      prompt:
        "Ein Neubeginn ist nicht abgeschlossen. Wenn Sie jetzt hochladen, geben Sie ihn auf: Die Geräte in der Liste und die frühere Phrase gelten weiter, und die neue Phrase, die angezeigt wurde, öffnet nichts. Danach sagt die App, ob Sie die neue noch aufbewahren müssen.",
      question: "Den Neubeginn aufgeben und hochladen?",
    },
    lostDiaryPrompt:
      "Die Einträge, die die App auf diesem Gerät hatte, sind verloren gegangen oder wurden zurückgesetzt. Die Sicherung auf dem Server kann Einträge enthalten, die hier nicht mehr da sind. Wenn Sie jetzt hochladen, wird sie ersetzt, und diese Einträge gehen verloren. Um sie zurückzuholen, brechen Sie ab und stellen Sie stattdessen die Sicherung wieder her. Ersetzen?",
  },
  fr: {
    offer: {
      title: "Récupérer la sauvegarde",
      body: "Si le serveur a perdu, raccourci ou changé la sauvegarde de ce compte, cet appareil peut aider. L'application regarde d'abord ce qui s'y trouve et vous demande votre accord avant de remplacer quoi que ce soit.",
      label: "Récupérer ma sauvegarde",
      earlierVersion:
        "Cette version de l'application peut faire une nouvelle sauvegarde à partir du journal de cet appareil. L'ancienne ne revient pas pour autant. L'application regarde d'abord ce qui se trouve sur le serveur et vous dit ce qui serait perdu avant de remplacer quoi que ce soit.",
      earlierVersionLabel: "Refaire la sauvegarde",
      listFullTitle: "La liste des appareils est pleine",
      listFull:
        "La liste n'accepte plus aucun changement. Les appareils qui y figurent peuvent continuer à envoyer et à restaurer la sauvegarde, mais aucun ne peut plus être ajouté ni retiré, et la phrase de récupération ne peut plus être changée. Si vous n'en avez pas besoin maintenant, rien ne presse. Cela ne redevient possible que si vous recommencez avec le journal de cet appareil. Tous les autres appareils devront alors rejoindre le compte à nouveau avec une nouvelle phrase de récupération. L'application vous dit d'abord ce qui serait perdu et vous demande votre accord avant de remplacer quoi que ce soit.",
      joinFirst:
        "Essayez d'abord la phrase de récupération du compte : saisissez-la sur l'écran « Sauvegarde et sync ». Cet appareil rejoint alors le compte, et la sauvegarde et les autres appareils restent. Si vous avez recommencé sur un autre appareil, prenez la nouvelle phrase qui y a été affichée. Ne continuez ici que si aucune phrase ne convient.",
    },
    question: {
      readFirst: "Lisez d'abord ceci. Rien n'est remplacé avant votre confirmation.",
      titles: {
        put_back: "Récupérer la sauvegarde ?",
        whole_list: "Remplacer ce qui est sur le serveur ?",
        start_over: "Recommencer avec une nouvelle sauvegarde ?",
      },
      again:
        "Ce qui est sur le serveur a changé depuis votre réponse. Relisez ceci : votre réponse précédente ne compte plus.",
      otherDeviceFirst:
        "Ouvrez d'abord l'application sur vos autres appareils et envoyez une sauvegarde depuis ceux-ci. L'un d'eux a peut-être encore ce qui manque ici et peut tout ramener. Vous n'y perdez rien. Une fois que vous aurez recommencé, il sera trop tard.",
      mayBeOutdated:
        "Cet appareil ne peut pas savoir si sa liste des appareils est la plus récente. Si vous avez retiré un appareil ou changé la phrase de récupération sur un autre appareil, annulez et récupérez la sauvegarde depuis celui-ci. Sinon, un appareil retiré peut se retrouver dans la liste, et une ancienne phrase de récupération peut de nouveau ouvrir la sauvegarde.",
      finishesEarlier:
        "Cela termine le nouveau départ que vous avez lancé plus tôt, avec la nouvelle phrase de récupération affichée pour lui.",
      effects: {
        put_back:
          "Le serveur a perdu une partie de la liste des appareils de ce compte, ou toute la liste. Cet appareil remet ce qui manque et envoie une sauvegarde de son journal. La phrase de récupération reste la même.",
        whole_list:
          "Cet appareil met sa propre liste d'appareils et une sauvegarde de son journal à la place de ce qui est sur le serveur. La sauvegarde s'ouvre alors avec la phrase de récupération liée à la liste de cet appareil.",
        start_over:
          "L'application fait une nouvelle sauvegarde à partir du journal de cet appareil, avec une nouvelle phrase de récupération. Aucune phrase précédente ne l'ouvre.",
      },
      startedElsewhere:
        "Avez-vous recommencé sur un autre de vos appareils ? Alors annulez ici, sinon la nouvelle sauvegarde faite là-bas est perdue. Saisissez plutôt, sur l'écran « Sauvegarde et sync », la nouvelle phrase qui y a été affichée.",
      listWithout:
        "Le serveur montre une liste d'appareils dans laquelle cet appareil n'a jamais figuré.",
      listUnreadable: "La liste des appareils du serveur n'a pas pu être vérifiée.",
      listShown: "Le serveur montre ces autres appareils :",
      othersJoinAgain:
        "Un appareil absent de la liste de celui-ci devra rejoindre le compte à nouveau avec la phrase de récupération.",
      allJoinAgain:
        "Tous les autres appareils devront rejoindre le compte à nouveau avec la nouvelle phrase. D'ici là, ils ne pourront ni ouvrir la nouvelle sauvegarde ni la remplacer.",
      listAfter: "Appareils dans la liste ensuite : %d",
      erased: "La sauvegarde qui est maintenant sur le serveur est effacée définitivement.",
      savedOn: "D'après le serveur, elle a été enregistrée le %s.",
      mayStillOpen:
        "Un autre appareil du compte, ou sa phrase de récupération, peut peut-être encore ouvrir cette sauvegarde. Ensuite, plus personne ne le pourra.",
      earlierVersion:
        "La sauvegarde du serveur a été faite par une version antérieure de l'application. Elle est effacée définitivement, et elle contient peut-être plus que cet appareil. Cette version antérieure peut encore l'ouvrir et exporter les entrées dans un fichier. Si vous n'êtes pas sûr que tout soit sur cet appareil, annulez et faites-le d'abord.",
      noBackup: "Le serveur ne montre aucune sauvegarde à remplacer.",
      earlierKey:
        "Le serveur ne montre aucune sauvegarde, seulement une clé enregistrée par une version antérieure de l'application. Cette clé est remplacée.",
      emptyDiary:
        "Le journal de cet appareil est vide. Si vous continuez, la nouvelle sauvegarde sera vide aussi.",
      lacksKnown:
        "La dernière sauvegarde que cet appareil connaît contient peut-être plus que le journal d'ici. Les entrées absentes de cet appareil manqueront dans la nouvelle sauvegarde. Si un autre appareil les a, annulez et faites une sauvegarde là-bas.",
      diaryStays: "Le journal de cet appareil reste tel quel.",
      nextPhrase:
        "L'application vous montre ensuite la nouvelle phrase à noter. Rien n'est envoyé avant que vous l'ayez confirmé et que vous ayez saisi le mot de passe de votre compte.",
      cancelKeeps: "Si vous annulez, rien ne change.",
      wordLabel: "Pour recommencer, saisissez le mot %s",
      word: "REMPLACER",
      wordWrong:
        "Ce n'est pas encore le bon mot. Saisissez %s pour continuer. Rien n'a été modifié.",
      accept: {
        put_back: "Récupérer la sauvegarde",
        whole_list: "Remplacer",
        start_over: "Recommencer",
        erase: "Effacer la sauvegarde et recommencer",
      },
      confirmReplace:
        "Remplacer la sauvegarde du serveur par le journal de cet appareil ? La sauvegarde qui s'y trouve maintenant est alors perdue définitivement.",
      confirmSend:
        "Envoyer au serveur la liste d'appareils de cet appareil et une sauvegarde de son journal ?",
      restoreAuthPrompt: "Confirmez que c'est vous pour récupérer la sauvegarde",
      startOverAuthPrompt:
        "Confirmez que c'est vous pour recommencer avec une nouvelle sauvegarde",
    },
    leavePhrasePrompt:
      "S'arrêter ici ? La phrase à l'écran n'ouvre alors rien, et rien ne change sur le serveur.",
    credentials: {
      title: "Confirmez avec votre mot de passe",
      restore:
        "Saisissez le mot de passe de votre compte, et un code actuel si la connexion à deux facteurs est activée. La liste des appareils et la sauvegarde ne sont envoyées qu'ensuite.",
      startOver:
        "Saisissez le mot de passe de votre compte, et un code actuel si la connexion à deux facteurs est activée. La nouvelle sauvegarde n'est envoyée qu'ensuite. Elle prend la place de tout ce que le serveur conserve pour ce compte.",
      finish:
        "Saisissez la nouvelle phrase affichée quand vous avez recommencé, le mot de passe de votre compte, et un code actuel si la connexion à deux facteurs est activée. Si vous n'avez plus cette phrase, laissez son champ vide. Le nouveau départ se termine quand même, et vous pouvez choisir une autre phrase juste après.",
      leavesUnfinished:
        "Si vous annulez maintenant, le nouveau départ reste inachevé et peut encore arriver. Gardez alors les deux phrases : la précédente et la nouvelle.",
      phraseWrong:
        "Ce n'est pas la phrase affichée quand vous avez recommencé. Vérifiez les 12 mots, ou laissez le champ vide si vous ne l'avez plus.",
    },
    firstBackup: {
      undecided:
        "On ne sait pas encore si la première sauvegarde arrivera au serveur. Conservez la phrase de récupération que vous avez confirmée pour elle.",
      howToEnd:
        "Pour terminer, il vous faut le mot de passe de votre compte et, si vous l'avez encore, la phrase de récupération que vous avez confirmée sur cet appareil pour la première sauvegarde.",
      effect:
        "L'application envoie la première sauvegarde que vous avez commencée sur cet appareil, avec le journal tel qu'il est maintenant. Seule la phrase de récupération que vous avez confirmée pour elle l'ouvre. Tous les autres appareils devront rejoindre le compte à nouveau avec cette phrase.",
      finish:
        "Saisissez la phrase de récupération que vous avez confirmée sur cet appareil pour la première sauvegarde, le mot de passe de votre compte, et un code actuel si la connexion à deux facteurs est activée. Si vous n'avez plus cette phrase, laissez son champ vide. La sauvegarde est faite quand même, et vous pouvez choisir une autre phrase juste après.",
      leavesUnfinished:
        "Si vous annulez maintenant, cette première sauvegarde peut encore arriver. Gardez la phrase de récupération que vous avez confirmée pour elle.",
      phraseWrong:
        "Ce n'est pas la phrase que vous avez confirmée pour la première sauvegarde. Vérifiez les 12 mots, ou laissez le champ vide si vous ne l'avez plus.",
      done: "Le compte a une nouvelle liste avec cet appareil seul. Seule la phrase de récupération que vous avez confirmée pour cette sauvegarde l'ouvre. Sur chaque autre appareil, connectez-vous et saisissez cette phrase pour qu'il rejoigne le compte.",
      needsPhraseChange:
        "La phrase de cette sauvegarde n'a pas été saisie. Sans elle, aucun autre appareil ne peut rejoindre le compte, et si cet appareil est perdu, personne ne peut ouvrir la sauvegarde. Si vous n'avez pas la phrase, choisissez-en une autre maintenant. Cet appareil n'a besoin d'aucune phrase pour cela.",
    },
    working: "L'application travaille sur la sauvegarde. Gardez-la ouverte.",
    result: {
      title: "À propos de votre sauvegarde",
      done: {
        put_back: "Le serveur a de nouveau toute la liste des appareils de ce compte.",
        whole_list:
          "La liste d'appareils de cet appareil a pris la place de celle du serveur. Un appareil qui n'y figure pas doit rejoindre le compte à nouveau avec la phrase de récupération.",
        start_over:
          "Vous avez recommencé. Le compte a une nouvelle liste avec cet appareil seul. Sur chaque autre appareil, connectez-vous et saisissez la nouvelle phrase de récupération pour qu'il rejoigne le compte.",
      },
      ownBackup: "La sauvegarde du serveur vient maintenant du journal de cet appareil.",
      newPhrase:
        "La nouvelle phrase de récupération est en vigueur et ouvre la sauvegarde. Aucune phrase précédente ne l'ouvre.",
      keptPhrase:
        "Aucune nouvelle phrase de récupération n'a été créée. La plus récente que cet appareil connaît est en vigueur.",
      needsPhraseChange:
        "La nouvelle phrase de ce nouveau départ n'a pas été saisie. Sans elle, aucun autre appareil ne peut rejoindre le compte, et si cet appareil est perdu, personne ne pourra ouvrir la sauvegarde. Si vous n'avez pas la phrase, choisissez-en une autre maintenant. Cet appareil n'a besoin d'aucune phrase pour cela.",
      sessionsEnded:
        "Le serveur a fermé les connexions qu'il connaissait pour les appareils absents de la liste. Une connexion qu'il ne relie à aucun appareil peut encore être ouverte.",
      sessionsNeedCredentials:
        "Le serveur demande votre mot de passe et un code avant de fermer les connexions des appareils absents de la liste. D'ici là, ils peuvent rester connectés, mais ils ne peuvent pas ouvrir la nouvelle sauvegarde.",
      sessionsUnknown:
        "Le serveur n'a pas dit si des appareils absents de la liste sont encore connectés. L'application le lui redemande avec la prochaine sauvegarde.",
      stepUpExplanation:
        "Saisissez le mot de passe de votre compte et un code actuel pour fermer les connexions des appareils absents de la liste.",
    },
    failure: {
      notNeeded:
        "La liste des appareils du serveur est en ordre, et cet appareil y figure. Rien n'a été remplacé. Continuez avec « %s » sur l'écran de synchronisation.",
      nothingThere:
        "Le serveur ne conserve rien pour ce compte, et cet appareil ne connaît aucune sauvegarde qui s'y serait trouvée. Rien n'a été remplacé. Faites la première sauvegarde avec « %s ».",
      onlyCopy:
        "Rien n'a été remplacé. La sauvegarde du serveur a été faite par une version antérieure de l'application, et cet appareil n'a aucune entrée. C'est donc peut-être la seule copie. Ouvrez-la avec la version antérieure et exportez les entrées dans un fichier. Vous pourrez ensuite importer ce fichier ici.",
      noAnswer:
        "Le serveur n'a pas répondu, il n'est donc pas certain que la liste et la sauvegarde soient arrivées. Réessayez quand vous serez en ligne. L'application regarde d'abord ce qui s'y trouve.",
      failed:
        "Cela n'a pas fonctionné. Veuillez réessayer. L'application regarde d'abord ce qui se trouve sur le serveur.",
    },
    news: {
      undecided:
        "On ne sait pas encore si le nouveau départ atteindra le serveur. Gardez les deux phrases : la précédente et la nouvelle affichée sur cet appareil.",
      arrived:
        "Le nouveau départ est arrivé, et le compte a une nouvelle sauvegarde. La phrase affichée pour elle sur cet appareil est en vigueur. Tous les autres appareils doivent rejoindre le compte à nouveau avec cette phrase.",
      arrivedBefore:
        "Un nouveau départ précédent est arrivé, et le compte a une nouvelle sauvegarde. La phrase en vigueur est celle affichée sur cet appareil avant la dernière. La dernière affichée n'ouvre rien.",
      nothingChanged: "Rien n'a changé sur le serveur.",
    },
    waiting: {
      title: "Un nouveau départ n'est pas terminé",
      howToEnd:
        "Pour le terminer, il vous faut le mot de passe de votre compte et, si vous l'avez encore, la nouvelle phrase affichée pour lui. Si la sauvegarde précédente est de nouveau là et que vous voulez la garder, appuyez sur « %s » sur l'écran de synchronisation : l'application vous demande alors si vous renoncez au nouveau départ.",
      finishLabel: "Terminer le nouveau départ",
    },
    giveUp: {
      prompt:
        "Un nouveau départ n'est pas terminé. Si vous envoyez une sauvegarde maintenant, vous y renoncez : les appareils de la liste et la phrase précédente restent en vigueur, et la nouvelle phrase affichée n'ouvre rien. L'application dit ensuite si vous devez encore garder la nouvelle.",
      question: "Renoncer au nouveau départ et envoyer la sauvegarde ?",
    },
    lostDiaryPrompt:
      "Les entrées que l'application avait sur cet appareil ont été perdues ou réinitialisées. La sauvegarde du serveur contient peut-être des entrées qui ne sont plus ici. Un envoi maintenant la remplace, et ces entrées sont perdues. Pour les retrouver, annulez et restaurez plutôt la sauvegarde. La remplacer ?",
  },
  it: {
    offer: {
      title: "Recupera il backup",
      body: "Se il server ha perso, accorciato o cambiato il backup di questo account, questo dispositivo può aiutare. L'app guarda prima che cosa c'è e ti chiede prima di sostituire qualcosa.",
      label: "Recupera il mio backup",
      earlierVersion:
        "Questa versione dell'app può creare un nuovo backup dal diario di questo dispositivo. Quello vecchio non torna per questo. L'app guarda prima che cosa c'è e ti dice che cosa andrebbe perso prima di sostituire qualcosa.",
      earlierVersionLabel: "Configura di nuovo il backup",
      listFullTitle: "L'elenco dei dispositivi è pieno",
      listFull:
        "L'elenco non accetta più modifiche. I dispositivi che contiene possono continuare a caricare e ripristinare il backup, ma non se ne può più aggiungere o rimuovere nessuno, e la frase di recupero non si può cambiare. Se ora non ti serve, non c'è fretta. Tornerà possibile solo ricominciando dal diario su questo dispositivo. Tutti gli altri dispositivi dovranno allora rientrare nell'account con una nuova frase di recupero. L'app ti dice prima che cosa andrebbe perso e ti chiede conferma prima di sostituire qualcosa.",
      joinFirst:
        "Prova prima la frase di recupero dell'account: inseriscila nella schermata «Backup & sync». Così questo dispositivo rientra nell'account, e il backup e gli altri dispositivi restano. Se hai ricominciato su un altro dispositivo, usa la nuova frase mostrata lì. Continua qui solo se nessuna frase funziona.",
    },
    question: {
      readFirst: "Leggi prima questo. Non viene sostituito nulla prima della tua conferma.",
      titles: {
        put_back: "Recuperare il backup?",
        whole_list: "Sostituire ciò che c'è sul server?",
        start_over: "Ricominciare con un nuovo backup?",
      },
      again:
        "Ciò che c'è sul server è cambiato dopo la tua risposta. Leggi di nuovo: la risposta di prima non vale più.",
      otherDeviceFirst:
        "Prima apri l'app sugli altri tuoi dispositivi e carica un backup da lì. Uno di loro potrebbe avere ancora ciò che manca qui e riportare tutto. Così non si perde nulla. Dopo aver ricominciato sarà troppo tardi.",
      mayBeOutdated:
        "Questo dispositivo non può sapere se il suo elenco dei dispositivi è il più recente. Se hai rimosso un dispositivo o cambiato la frase di recupero su un altro dispositivo, annulla e recupera il backup da lì. Altrimenti un dispositivo rimosso può tornare nell'elenco e una frase di recupero precedente può aprire di nuovo il backup.",
      finishesEarlier:
        "Questo completa il nuovo inizio che avevi avviato prima, con la nuova frase di recupero mostrata allora.",
      effects: {
        put_back:
          "Il server ha perso una parte dell'elenco dei dispositivi di questo account, o tutto l'elenco. Questo dispositivo rimette ciò che manca e carica un backup del suo diario. La frase di recupero resta la stessa.",
        whole_list:
          "Questo dispositivo mette il proprio elenco dei dispositivi e un backup del suo diario al posto di ciò che c'è sul server. Il backup si apre poi con la frase di recupero legata all'elenco di questo dispositivo.",
        start_over:
          "L'app crea un nuovo backup dal diario di questo dispositivo, con una nuova frase di recupero. Nessuna frase precedente lo apre.",
      },
      startedElsewhere:
        "Hai ricominciato su un altro dei tuoi dispositivi? Allora annulla qui, altrimenti il nuovo backup fatto lì va perso. Inserisci invece nella schermata «Backup & sync» la nuova frase mostrata lì.",
      listWithout:
        "Il server mostra un elenco di dispositivi in cui questo dispositivo non è mai stato.",
      listUnreadable: "Non è stato possibile verificare l'elenco dei dispositivi sul server.",
      listShown: "Il server mostra questi altri dispositivi:",
      othersJoinAgain:
        "Un dispositivo che non è nell'elenco di questo dovrà rientrare con la frase di recupero.",
      allJoinAgain:
        "Tutti gli altri dispositivi dovranno rientrare nell'account con la nuova frase. Fino ad allora non potranno né aprire il nuovo backup né sostituirlo.",
      listAfter: "Dispositivi nell'elenco dopo: %d",
      erased: "Il backup che ora è sul server viene cancellato per sempre.",
      savedOn: "Secondo il server è stato salvato il %s.",
      mayStillOpen:
        "Un altro dispositivo dell'account, o la sua frase di recupero, potrebbe ancora aprire quel backup. Dopo non potrà più farlo nessuno.",
      earlierVersion:
        "Il backup sul server è stato creato da una versione precedente dell'app. Viene cancellato per sempre e può contenere più di questo dispositivo. Quella versione precedente può ancora aprirlo ed esportare le voci in un file. Se non hai la certezza che tutto sia su questo dispositivo, annulla e fai prima questo.",
      noBackup: "Il server non mostra alcun backup da sostituire.",
      earlierKey:
        "Il server non mostra alcun backup, solo una chiave salvata da una versione precedente dell'app. La chiave viene sostituita.",
      emptyDiary:
        "Il diario su questo dispositivo è vuoto. Se continui, anche il nuovo backup sarà vuoto.",
      lacksKnown:
        "L'ultimo backup che questo dispositivo conosce può contenere più del diario che c'è qui. Le voci che non sono su questo dispositivo mancheranno nel nuovo backup. Se le ha un altro dispositivo, annulla e fai il backup lì.",
      diaryStays: "Il diario su questo dispositivo resta com'è.",
      nextPhrase:
        "Poi l'app ti mostra la nuova frase da annotare. Non viene inviato nulla prima che tu l'abbia confermato e abbia inserito la password dell'account.",
      cancelKeeps: "Se annulli, non cambia nulla.",
      wordLabel: "Per ricominciare, scrivi la parola %s",
      word: "SOSTITUIRE",
      wordWrong:
        "Non è ancora la parola giusta. Scrivi %s per continuare. Non è stato cambiato nulla.",
      accept: {
        put_back: "Recupera il backup",
        whole_list: "Sostituisci",
        start_over: "Ricomincia",
        erase: "Cancella il backup e ricomincia",
      },
      confirmReplace:
        "Sostituire il backup sul server con il diario di questo dispositivo? Il backup che c'è ora va perso per sempre.",
      confirmSend:
        "Inviare al server l'elenco dei dispositivi di questo dispositivo e un backup del suo diario?",
      restoreAuthPrompt: "Conferma che sei tu per recuperare il backup",
      startOverAuthPrompt: "Conferma che sei tu per ricominciare con un nuovo backup",
    },
    leavePhrasePrompt:
      "Fermarti qui? La frase sullo schermo allora non apre nulla e sul server non cambia nulla.",
    credentials: {
      title: "Conferma con la password",
      restore:
        "Inserisci la password dell'account e un codice attuale se l'accesso a due fattori è attivo. Solo allora vengono inviati l'elenco dei dispositivi e il backup.",
      startOver:
        "Inserisci la password dell'account e un codice attuale se l'accesso a due fattori è attivo. Solo allora viene inviato il nuovo backup. Prende il posto di tutto ciò che il server conserva per questo account.",
      finish:
        "Inserisci la nuova frase mostrata quando hai ricominciato, la password dell'account e un codice attuale se l'accesso a due fattori è attivo. Se non hai più quella frase, lascia vuoto il suo campo. Il nuovo inizio si completa lo stesso, e subito dopo puoi impostare un'altra frase.",
      leavesUnfinished:
        "Se annulli ora, il nuovo inizio resta incompleto e può ancora arrivare. In quel caso conserva entrambe le frasi: la precedente e la nuova.",
      phraseWrong:
        "Questa non è la frase mostrata quando hai ricominciato. Controlla tutte le 12 parole, o lascia vuoto il campo se non l'hai più.",
    },
    firstBackup: {
      undecided:
        "Non è ancora deciso se il primo backup arriverà al server. Conserva la frase di recupero che hai confermato per quel backup.",
      howToEnd:
        "Per completarlo ti servono la password dell'account e, se l'hai ancora, la frase di recupero che hai confermato su questo dispositivo per il primo backup.",
      effect:
        "L'app invia il primo backup che avevi iniziato su questo dispositivo, con il diario com'è adesso. Lo apre solo la frase di recupero che hai confermato per quel backup. Tutti gli altri dispositivi dovranno rientrare nell'account con quella frase.",
      finish:
        "Inserisci la frase di recupero che hai confermato su questo dispositivo per il primo backup, la password dell'account e un codice attuale se l'accesso a due fattori è attivo. Se non hai più quella frase, lascia vuoto il suo campo. Il backup viene creato lo stesso, e subito dopo puoi impostare un'altra frase.",
      leavesUnfinished:
        "Se annulli ora, quel primo backup può ancora arrivare. Conserva la frase di recupero che hai confermato per quel backup.",
      phraseWrong:
        "Questa non è la frase che hai confermato per il primo backup. Controlla tutte le 12 parole, o lascia vuoto il campo se non l'hai più.",
      done: "L'account ha un nuovo elenco con questo solo dispositivo. Solo la frase di recupero che hai confermato per questo backup lo apre. Su ogni altro dispositivo accedi e inserisci quella frase, così rientra.",
      needsPhraseChange:
        "La frase di questo backup non è stata inserita. Senza di essa nessun altro dispositivo può entrare, e se questo dispositivo va perso nessuno può aprire il backup. Se non hai la frase, impostane un'altra adesso. A questo dispositivo non serve alcuna frase per farlo.",
    },
    working: "L'app sta lavorando sul backup. Tienila aperta.",
    result: {
      title: "Il tuo backup",
      done: {
        put_back: "Il server ha di nuovo l'elenco completo dei dispositivi di questo account.",
        whole_list:
          "L'elenco dei dispositivi di questo dispositivo ha preso il posto di quello sul server. Un dispositivo che non vi compare deve rientrare con la frase di recupero.",
        start_over:
          "Hai ricominciato. L'account ha un nuovo elenco con questo solo dispositivo. Su ogni altro dispositivo accedi e inserisci la nuova frase di recupero, così rientra.",
      },
      ownBackup: "Il backup sul server ora viene dal diario di questo dispositivo.",
      newPhrase:
        "La nuova frase di recupero è in uso e apre il backup. Nessuna frase precedente lo apre.",
      keptPhrase:
        "Non è stata creata alcuna nuova frase di recupero. È in uso la più recente che questo dispositivo conosce.",
      needsPhraseChange:
        "La nuova frase di questo nuovo inizio non è stata inserita. Senza di essa nessun altro dispositivo può entrare e, se questo dispositivo va perso, nessuno può aprire il backup. Se non hai la frase, impostane un'altra adesso. A questo dispositivo non serve alcuna frase per farlo.",
      sessionsEnded:
        "Il server ha chiuso gli accessi che conosceva di dispositivi che non sono nell'elenco. Un accesso che non collega a un dispositivo può essere ancora aperto.",
      sessionsNeedCredentials:
        "Il server chiede la tua password e un codice prima di chiudere gli accessi dei dispositivi che non sono nell'elenco. Fino ad allora possono restare collegati, ma non possono aprire il nuovo backup.",
      sessionsUnknown:
        "Il server non ha detto se dispositivi che non sono nell'elenco sono ancora collegati. L'app glielo chiede di nuovo con il prossimo backup.",
      stepUpExplanation:
        "Inserisci la password dell'account e un codice attuale per chiudere gli accessi dei dispositivi che non sono nell'elenco.",
    },
    failure: {
      notNeeded:
        "L'elenco dei dispositivi sul server è in ordine e questo dispositivo c'è. Non è stato sostituito nulla. Continua con «%s» nella schermata di sincronizzazione.",
      nothingThere:
        "Il server non conserva nulla per questo account, e questo dispositivo non sa di alcun backup che ci fosse. Non è stato sostituito nulla. Fai il primo backup con «%s».",
      onlyCopy:
        "Non è stato sostituito nulla. Il backup sul server è stato creato da una versione precedente dell'app e questo dispositivo non ha voci proprie, quindi può essere l'unica copia. Aprilo con la versione precedente ed esporta le voci in un file. Poi puoi importare il file qui.",
      noAnswer:
        "Il server non ha risposto, quindi non è certo se l'elenco e il backup siano arrivati. Riprova quando hai la connessione. L'app guarda prima che cosa c'è.",
      failed: "Non ha funzionato. Riprova. L'app guarda prima che cosa c'è.",
    },
    news: {
      undecided:
        "Non è ancora deciso se il nuovo inizio arriva al server. Conserva entrambe le frasi: la precedente e la nuova mostrata su questo dispositivo.",
      arrived:
        "Il nuovo inizio è arrivato e l'account ha un nuovo backup. È in uso la frase mostrata per esso su questo dispositivo. Tutti gli altri dispositivi devono rientrare con quella frase.",
      arrivedBefore:
        "È arrivato un nuovo inizio precedente e l'account ha un nuovo backup. È in uso la frase mostrata su questo dispositivo prima dell'ultima. L'ultima mostrata non apre nulla.",
      nothingChanged: "Sul server non è cambiato nulla.",
    },
    waiting: {
      title: "Un nuovo inizio non è completo",
      howToEnd:
        "Per completarlo ti servono la password dell'account e, se l'hai ancora, la nuova frase mostrata allora. Se il backup precedente è di nuovo lì e vuoi tenere quello, premi «%s» nella schermata di sincronizzazione: l'app ti chiede allora se rinunci al nuovo inizio.",
      finishLabel: "Completa il nuovo inizio",
    },
    giveUp: {
      prompt:
        "Un nuovo inizio non è completo. Se carichi ora, vi rinunci: i dispositivi nell'elenco e la frase precedente restano in uso, e la nuova frase mostrata non apre nulla. Dopo l'app dice se devi ancora conservare quella nuova.",
      question: "Rinunciare al nuovo inizio e caricare?",
    },
    lostDiaryPrompt:
      "Le voci che l'app aveva su questo dispositivo sono andate perse o sono state azzerate. Il backup sul server può contenere voci che qui non ci sono più. Se carichi ora, quel backup viene sostituito e quelle voci vanno perse. Per riaverle, annulla e ripristina invece il backup. Sostituirlo?",
  },
  da: {
    offer: {
      title: "Hent backuppen tilbage",
      body: "Hvis serveren har mistet, forkortet eller udskiftet backuppen for denne konto, kan denne enhed hjælpe. Appen ser først, hvad der ligger der, og spørger dig, før den erstatter noget.",
      label: "Hent min backup tilbage",
      earlierVersion:
        "Denne version af appen kan lave en ny backup ud fra dagbogen på denne enhed. Den gamle kommer ikke tilbage ved det. Appen ser først, hvad der ligger der, og siger, hvad der ville gå tabt, før den erstatter noget.",
      earlierVersionLabel: "Sæt backuppen op på ny",
      listFullTitle: "Listen over enheder er fuld",
      listFull:
        "Listen tager ikke imod flere ændringer. Enhederne på den kan stadig uploade og gendanne backuppen, men der kan ikke længere tilføjes eller fjernes nogen, og gendannelsesfrasen kan ikke skiftes. Har du ikke brug for det nu, haster det ikke. Det bliver først muligt igen, hvis du begynder forfra med dagbogen på denne enhed. Så skal alle andre enheder med i kontoen igen med en ny gendannelsesfrase. Appen fortæller dig først, hvad der ville gå tabt, og spørger dig, før den erstatter noget.",
      joinFirst:
        "Prøv først kontoens gendannelsesfrase: Indtast den på skærmen “Backup og synkronisering”. Så kommer denne enhed med i kontoen igen, og backuppen og de andre enheder bliver. Hvis du er begyndt forfra på en anden enhed, så brug den nye frase, der blev vist der. Gå kun videre her, hvis ingen frase virker.",
    },
    question: {
      readFirst: "Læs dette først. Intet erstattes, før du bekræfter.",
      titles: {
        put_back: "Hent backuppen tilbage?",
        whole_list: "Erstat det, der ligger på serveren?",
        start_over: "Begynd forfra med en ny backup?",
      },
      again:
        "Det, der ligger på serveren, har ændret sig, siden du svarede. Læs det igen: Dit tidligere svar gælder ikke længere.",
      otherDeviceFirst:
        "Åbn først appen på dine andre enheder, og upload en backup derfra. En af dem har måske stadig det, der mangler her, og kan bringe alt tilbage. Du mister intet ved det. Når du er begyndt forfra, er det for sent.",
      mayBeOutdated:
        "Denne enhed kan ikke se, om dens liste over enheder er den nyeste. Hvis du har fjernet en enhed eller skiftet gendannelsesfrase på en anden enhed, så annuller, og hent backuppen tilbage derfra. Ellers kan en fjernet enhed komme på listen igen, og en tidligere gendannelsesfrase kan igen åbne backuppen.",
      finishesEarlier:
        "Det afslutter den nye start, som du begyndte på tidligere, med den nye gendannelsesfrase, der blev vist til den.",
      effects: {
        put_back:
          "Serveren har mistet en del af listen over kontoens enheder eller hele listen. Denne enhed lægger det manglende tilbage og uploader en backup af sin dagbog. Gendannelsesfrasen er den samme som før.",
        whole_list:
          "Denne enhed sætter sin egen liste over enheder og en backup af sin dagbog i stedet for det, der ligger på serveren. Backuppen åbnes derefter med den gendannelsesfrase, der hører til denne enheds liste.",
        start_over:
          "Appen laver en ny backup ud fra dagbogen på denne enhed med en ny gendannelsesfrase. Ingen tidligere frase åbner den.",
      },
      startedElsewhere:
        "Er du begyndt forfra på en anden af dine enheder? Så annuller her, ellers går den nye backup derfra tabt. Indtast i stedet den nye frase, der blev vist der, på skærmen “Backup og synkronisering”.",
      listWithout: "Serveren viser en liste over enheder, som denne enhed aldrig har været på.",
      listUnreadable: "Listen over enheder på serveren kunne ikke kontrolleres.",
      listShown: "Serveren viser disse andre enheder:",
      othersJoinAgain:
        "En enhed, der ikke er på denne enheds liste, skal med igen ved hjælp af gendannelsesfrasen.",
      allJoinAgain:
        "Alle andre enheder skal med i kontoen igen ved hjælp af den nye frase. Indtil da kan de hverken åbne den nye backup eller erstatte den.",
      listAfter: "Enheder på listen bagefter: %d",
      erased: "Backuppen, der ligger på serveren nu, slettes for altid.",
      savedOn: "Ifølge serveren blev den gemt den %s.",
      mayStillOpen:
        "En anden af kontoens enheder eller dens gendannelsesfrase kan måske stadig åbne den backup. Bagefter kan ingen.",
      earlierVersion:
        "Backuppen på serveren er lavet af en tidligere version af appen. Den slettes for altid, og den kan indeholde mere end denne enhed. Den tidligere version kan stadig åbne den og eksportere registreringerne til en fil. Hvis du ikke er sikker på, at alt er på denne enhed, så annuller og gør det først.",
      noBackup: "Serveren viser ingen backup, der ville blive erstattet.",
      earlierKey:
        "Serveren viser ingen backup, kun en nøgle, som en tidligere version af appen har gemt. Nøglen erstattes.",
      emptyDiary:
        "Dagbogen på denne enhed er tom. Hvis du går videre, bliver den nye backup også tom.",
      lacksKnown:
        "Den sidste backup, som denne enhed kender, kan indeholde mere end dagbogen her. Registreringer, der ikke er på denne enhed, kommer til at mangle i den nye backup. Hvis en anden enhed har dem, så annuller og lav en backup der.",
      diaryStays: "Dagbogen på denne enhed bliver, som den er.",
      nextPhrase:
        "Derefter viser appen dig den nye frase, så du kan skrive den ned. Intet sendes, før du har bekræftet det og indtastet adgangskoden til din konto.",
      cancelKeeps: "Hvis du annullerer, ændres intet.",
      wordLabel: "Skriv ordet %s for at begynde forfra",
      word: "ERSTAT",
      wordWrong: "Det er ikke ordet endnu. Skriv %s for at gå videre. Intet blev ændret.",
      accept: {
        put_back: "Hent backuppen tilbage",
        whole_list: "Erstat",
        start_over: "Begynd forfra",
        erase: "Slet backuppen og begynd forfra",
      },
      confirmReplace:
        "Erstat backuppen på serveren med dagbogen på denne enhed? Backuppen, der ligger der nu, er derefter væk for altid.",
      confirmSend:
        "Send denne enheds liste over enheder og en backup af dens dagbog til serveren?",
      restoreAuthPrompt: "Bekræft, at det er dig, for at hente backuppen tilbage",
      startOverAuthPrompt: "Bekræft, at det er dig, for at begynde forfra med en ny backup",
    },
    leavePhrasePrompt:
      "Stop her? Så åbner frasen på skærmen ingenting, og intet ændres på serveren.",
    credentials: {
      title: "Bekræft med din adgangskode",
      restore:
        "Indtast adgangskoden til din konto og en aktuel kode, hvis totrinslogin er slået til. Først derefter sendes listen over enheder og backuppen.",
      startOver:
        "Indtast adgangskoden til din konto og en aktuel kode, hvis totrinslogin er slået til. Først derefter sendes den nye backup. Den træder i stedet for alt, hvad serveren har gemt for denne konto.",
      finish:
        "Indtast den nye frase, der blev vist, da du begyndte forfra, adgangskoden til din konto og en aktuel kode, hvis totrinslogin er slået til. Hvis du ikke længere har frasen, så lad feltet stå tomt. Den nye start afsluttes alligevel, og lige bagefter kan du vælge en anden frase.",
      leavesUnfinished:
        "Hvis du annullerer nu, er den nye start ikke afsluttet og kan stadig nå frem. Behold så begge fraser: den tidligere og den nye.",
      phraseWrong:
        "Det er ikke frasen, der blev vist, da du begyndte forfra. Kontrollér alle 12 ord, eller lad feltet stå tomt, hvis du ikke længere har den.",
    },
    firstBackup: {
      undecided:
        "Det er endnu ikke afgjort, om den første backup når frem til serveren. Gem den gendannelsesfrase, du bekræftede til den.",
      howToEnd:
        "For at afslutte den skal du bruge adgangskoden til din konto og, hvis du stadig har den, den gendannelsesfrase, du bekræftede på denne enhed til den første backup.",
      effect:
        "Appen sender den første backup, som du begyndte på på denne enhed, med dagbogen, som den er nu. Kun den gendannelsesfrase, du bekræftede til den, åbner den. Alle andre enheder skal med i kontoen igen ved hjælp af den frase.",
      finish:
        "Indtast den gendannelsesfrase, du bekræftede på denne enhed til den første backup, adgangskoden til din konto og en aktuel kode, hvis totrinslogin er slået til. Hvis du ikke længere har frasen, så lad feltet stå tomt. Backuppen laves alligevel, og lige bagefter kan du vælge en anden frase.",
      leavesUnfinished:
        "Hvis du annullerer nu, kan den første backup stadig nå frem. Behold den gendannelsesfrase, du bekræftede til den.",
      phraseWrong:
        "Det er ikke den frase, du bekræftede til den første backup. Kontrollér alle 12 ord, eller lad feltet stå tomt, hvis du ikke længere har den.",
      done: "Kontoen har en ny liste med kun denne enhed. Kun den gendannelsesfrase, du bekræftede til denne backup, åbner den. Log ind på hver af de andre enheder, og indtast den frase, så de kommer med igen.",
      needsPhraseChange:
        "Frasen til denne backup blev ikke indtastet. Uden den kan ingen anden enhed komme med, og hvis denne enhed går tabt, kan ingen åbne backuppen. Hvis du ikke har frasen, så vælg en anden nu. Denne enhed skal ikke bruge nogen frase til det.",
    },
    working: "Appen arbejder på backuppen. Hold den åben.",
    result: {
      title: "Om din backup",
      done: {
        put_back: "Serveren har igen hele listen over denne kontos enheder.",
        whole_list:
          "Denne enheds liste over enheder er trådt i stedet for den på serveren. En enhed, der ikke er på den, skal med igen ved hjælp af gendannelsesfrasen.",
        start_over:
          "Du er begyndt forfra. Kontoen har en ny liste med kun denne enhed. Log ind på hver af de andre enheder, og indtast den nye gendannelsesfrase, så de kommer med igen.",
      },
      ownBackup: "Backuppen på serveren kommer nu fra dagbogen på denne enhed.",
      newPhrase:
        "Den nye gendannelsesfrase er i brug og åbner backuppen. Ingen tidligere frase åbner den.",
      keptPhrase:
        "Der blev ikke lavet nogen ny gendannelsesfrase. Den nyeste, som denne enhed kender, er i brug.",
      needsPhraseChange:
        "Den nye frase til denne nye start blev ikke indtastet. Uden den kan ingen anden enhed komme med, og hvis denne enhed går tabt, kan ingen åbne backuppen. Hvis du ikke har frasen, så vælg en anden nu. Denne enhed behøver ingen frase til det.",
      sessionsEnded:
        "Serveren har logget de enheder ud, som den kendte, og som ikke er på listen. Et login, som den ikke knytter til en enhed, kan stadig være åbent.",
      sessionsNeedCredentials:
        "Serveren beder om din adgangskode og en kode, før den logger enheder ud, der ikke er på listen. Indtil da kan de forblive logget ind, men de kan ikke åbne den nye backup.",
      sessionsUnknown:
        "Serveren sagde ikke, om enheder, der ikke er på listen, stadig er logget ind. Appen spørger den igen ved næste backup.",
      stepUpExplanation:
        "Indtast adgangskoden til din konto og en aktuel kode for at logge enheder ud, der ikke er på listen.",
    },
    failure: {
      notNeeded:
        "Listen over enheder på serveren er i orden, og denne enhed er på den. Intet blev erstattet. Fortsæt med “%s” på synkroniseringsskærmen.",
      nothingThere:
        "Serveren har intet gemt for denne konto, og denne enhed kender ikke til nogen backup, der har ligget der. Intet blev erstattet. Lav den første backup med “%s”.",
      onlyCopy:
        "Intet blev erstattet. Backuppen på serveren er lavet af en tidligere version af appen, og denne enhed har ingen egne registreringer, så den backup kan være den eneste kopi. Åbn den med den tidligere version, og eksportér registreringerne til en fil. Derefter kan du importere filen her.",
      noAnswer:
        "Serveren svarede ikke, så det er ikke sikkert, om listen og backuppen er nået frem. Prøv igen, når du er online. Appen ser først, hvad der ligger der.",
      failed: "Det lykkedes ikke. Prøv igen. Appen ser først, hvad der ligger der.",
    },
    news: {
      undecided:
        "Det er endnu ikke afgjort, om den nye start når frem til serveren. Behold begge fraser: den tidligere og den nye, der blev vist på denne enhed.",
      arrived:
        "Den nye start er nået frem, og kontoen har en ny backup. Den frase, der blev vist til den på denne enhed, er i brug. Alle andre enheder skal med igen ved hjælp af den frase.",
      arrivedBefore:
        "En tidligere ny start er nået frem, og kontoen har en ny backup. Frasen i brug er den, der blev vist på denne enhed før den sidste. Den, der blev vist sidst, åbner ingenting.",
      nothingChanged: "Intet blev ændret på serveren.",
    },
    waiting: {
      title: "En ny start er ikke afsluttet",
      howToEnd:
        "For at afslutte den skal du bruge adgangskoden til din konto og, hvis du stadig har den, den nye frase, der blev vist til den. Hvis den tidligere backup er der igen, og du vil beholde den, så tryk på “%s” på synkroniseringsskærmen: Appen spørger da, om du opgiver den nye start.",
      finishLabel: "Afslut den nye start",
    },
    giveUp: {
      prompt:
        "En ny start er ikke afsluttet. Hvis du uploader nu, opgiver du den: Enhederne på listen og den tidligere frase er fortsat i brug, og den nye frase, der blev vist, åbner ingenting. Bagefter siger appen, om du stadig skal beholde den nye.",
      question: "Vil du opgive den nye start og uploade?",
    },
    lostDiaryPrompt:
      "De registreringer, som appen havde på denne enhed, er gået tabt eller nulstillet. Backuppen på serveren kan indeholde registreringer, der ikke længere er her. Hvis du uploader nu, erstattes den, og de registreringer går tabt. Hvis du vil have dem tilbage, så annuller og gendan backuppen i stedet. Vil du erstatte den?",
  },
  ms: {
    offer: {
      title: "Dapatkan semula sandaran",
      body: "Jika pelayan telah kehilangan, memendekkan atau menukar sandaran akaun ini, peranti ini boleh membantu. Aplikasi melihat dahulu apa yang ada di sana dan bertanya kepada anda sebelum menggantikan apa-apa.",
      label: "Dapatkan semula sandaran saya",
      earlierVersion:
        "Versi aplikasi ini boleh membuat sandaran baharu daripada diari pada peranti ini. Sandaran lama tidak kembali dengan cara itu. Aplikasi melihat dahulu apa yang ada di sana dan memberitahu anda apa yang akan hilang sebelum menggantikan apa-apa.",
      earlierVersionLabel: "Sediakan sandaran semula",
      listFullTitle: "Senarai peranti sudah penuh",
      listFull:
        "Senarai itu tidak menerima perubahan lagi. Peranti di dalamnya masih boleh memuat naik dan memulihkan sandaran, tetapi tiada peranti boleh ditambahkan atau dibuang lagi, dan frasa pemulihan tidak dapat ditukar. Jika anda tidak memerlukannya sekarang, tidak perlu tergesa-gesa. Semua itu hanya boleh dilakukan semula jika anda mula semula dengan diari pada peranti ini. Setiap peranti lain kemudiannya perlu menyertai akaun semula dengan frasa pemulihan baharu. Aplikasi memberitahu anda dahulu apa yang akan hilang, dan bertanya sebelum menggantikan apa-apa.",
      joinFirst:
        "Cuba frasa pemulihan akaun dahulu: masukkannya pada skrin “Sandaran & segerak”. Peranti ini kemudian menyertai akaun semula, dan sandaran serta peranti lain kekal. Jika anda telah bermula semula pada peranti lain, gunakan frasa baharu yang dipaparkan di sana. Teruskan di sini hanya jika tiada frasa yang berfungsi.",
    },
    question: {
      readFirst: "Baca ini dahulu. Tiada apa-apa digantikan sebelum anda mengesahkan.",
      titles: {
        put_back: "Dapatkan semula sandaran?",
        whole_list: "Gantikan apa yang ada pada pelayan?",
        start_over: "Mula semula dengan sandaran baharu?",
      },
      again:
        "Apa yang ada pada pelayan telah berubah sejak anda menjawab. Sila baca semula: jawapan anda yang terdahulu tidak lagi dikira.",
      otherDeviceFirst:
        "Buka aplikasi pada peranti anda yang lain dahulu dan muat naik sandaran dari sana. Salah satunya mungkin masih mempunyai apa yang tiada di sini dan boleh mengembalikan semuanya. Tiada apa-apa hilang dengan cara itu. Selepas bermula semula, sudah terlambat.",
      mayBeOutdated:
        "Peranti ini tidak dapat mengetahui sama ada senarai perantinya ialah yang terbaharu. Jika anda telah mengalih keluar peranti atau menukar frasa pemulihan pada peranti lain, batalkan dan dapatkan semula sandaran dari sana. Jika tidak, peranti yang telah dialih keluar boleh berada dalam senarai semula, dan frasa pemulihan yang terdahulu boleh membuka sandaran semula.",
      finishesEarlier:
        "Ini menyelesaikan permulaan semula yang anda mulakan sebelum ini, dengan frasa pemulihan baharu yang dipaparkan untuknya.",
      effects: {
        put_back:
          "Pelayan telah kehilangan sebahagian daripada senarai peranti akaun ini, atau semuanya. Peranti ini mengembalikan bahagian yang hilang dan memuat naik sandaran diarinya. Frasa pemulihan tetap sama.",
        whole_list:
          "Peranti ini meletakkan senarai perantinya sendiri dan sandaran diarinya di tempat apa yang ada pada pelayan. Sandaran itu kemudian dibuka dengan frasa pemulihan bagi senarai peranti ini.",
        start_over:
          "Aplikasi membuat sandaran baharu daripada diari pada peranti ini, dengan frasa pemulihan baharu. Tiada frasa terdahulu yang membukanya.",
      },
      startedElsewhere:
        "Adakah anda telah bermula semula pada peranti anda yang lain? Jika ya, batalkan di sini, jika tidak sandaran baharu dari sana akan hilang. Sebaliknya, masukkan frasa baharu yang dipaparkan di sana pada skrin “Sandaran & segerak”.",
      listWithout:
        "Pelayan memaparkan senarai peranti yang tidak pernah mengandungi peranti ini.",
      listUnreadable: "Senarai peranti pada pelayan tidak dapat disahkan.",
      listShown: "Pelayan memaparkan peranti lain ini:",
      othersJoinAgain:
        "Peranti yang tiada dalam senarai peranti ini perlu menyertai semula dengan frasa pemulihan.",
      allJoinAgain:
        "Setiap peranti lain perlu menyertai akaun semula dengan frasa baharu. Sehingga itu, ia tidak dapat membuka atau menggantikan sandaran baharu.",
      listAfter: "Peranti dalam senarai selepas itu: %d",
      erased: "Sandaran yang ada pada pelayan sekarang dipadamkan buat selama-lamanya.",
      savedOn: "Menurut pelayan, ia disimpan pada %s.",
      mayStillOpen:
        "Peranti lain dalam akaun ini, atau frasa pemulihannya, mungkin masih boleh membuka sandaran itu. Selepas itu, tiada sesiapa yang boleh.",
      earlierVersion:
        "Sandaran pada pelayan dibuat oleh versi aplikasi yang lebih lama. Ia dipadamkan buat selama-lamanya, dan mungkin mengandungi lebih banyak daripada peranti ini. Versi lama itu masih boleh membukanya dan mengeksport rekod ke dalam fail. Jika anda tidak pasti bahawa semuanya ada pada peranti ini, batalkan dan lakukan itu dahulu.",
      noBackup: "Pelayan tidak memaparkan sandaran yang akan digantikan.",
      earlierKey:
        "Pelayan tidak memaparkan sandaran, hanya kunci yang disimpan oleh versi aplikasi yang lebih lama. Kunci itu digantikan.",
      emptyDiary:
        "Diari pada peranti ini kosong. Jika anda teruskan, sandaran baharu juga kosong.",
      lacksKnown:
        "Sandaran terakhir yang diketahui oleh peranti ini mungkin mengandungi lebih banyak daripada diari di sini. Rekod yang tiada pada peranti ini tidak akan ada dalam sandaran baharu. Jika peranti lain mempunyainya, batalkan dan buat sandaran di sana.",
      diaryStays: "Diari pada peranti ini kekal seperti sedia ada.",
      nextPhrase:
        "Seterusnya aplikasi memaparkan frasa baharu untuk anda tulis. Tiada apa-apa dihantar sebelum anda mengesahkannya dan memasukkan kata laluan akaun anda.",
      cancelKeeps: "Jika anda batalkan, tiada apa-apa berubah.",
      wordLabel: "Untuk mula semula, taip perkataan %s",
      word: "GANTI",
      wordWrong:
        "Ini belum perkataan yang betul. Taip %s untuk meneruskan. Tiada apa-apa diubah.",
      accept: {
        put_back: "Dapatkan semula sandaran",
        whole_list: "Gantikan",
        start_over: "Mula semula",
        erase: "Padam sandaran dan mula semula",
      },
      confirmReplace:
        "Gantikan sandaran pada pelayan dengan diari pada peranti ini? Sandaran yang ada di sana sekarang akan hilang buat selama-lamanya.",
      confirmSend:
        "Hantar senarai peranti daripada peranti ini dan sandaran diarinya kepada pelayan?",
      restoreAuthPrompt: "Sahkan bahawa ini anda untuk mendapatkan semula sandaran",
      startOverAuthPrompt: "Sahkan bahawa ini anda untuk mula semula dengan sandaran baharu",
    },
    leavePhrasePrompt:
      "Berhenti di sini? Frasa pada skrin kemudian tidak membuka apa-apa, dan tiada apa-apa berubah pada pelayan.",
    credentials: {
      title: "Sahkan dengan kata laluan anda",
      restore:
        "Masukkan kata laluan akaun anda, dan kod semasa jika log masuk dua faktor dihidupkan. Hanya selepas itu senarai peranti dan sandaran dihantar.",
      startOver:
        "Masukkan kata laluan akaun anda, dan kod semasa jika log masuk dua faktor dihidupkan. Hanya selepas itu sandaran baharu dihantar. Ia mengambil tempat semua yang disimpan oleh pelayan untuk akaun ini.",
      finish:
        "Masukkan frasa baharu yang dipaparkan semasa anda bermula semula, kata laluan akaun anda, dan kod semasa jika log masuk dua faktor dihidupkan. Jika anda tidak lagi mempunyai frasa itu, biarkan medannya kosong. Permulaan semula itu tetap diselesaikan, dan anda boleh menetapkan frasa lain sejurus selepasnya.",
      leavesUnfinished:
        "Jika anda batalkan sekarang, permulaan semula itu belum selesai dan masih boleh sampai. Jadi simpan kedua-dua frasa: yang terdahulu dan yang baharu.",
      phraseWrong:
        "Ini bukan frasa yang dipaparkan semasa anda bermula semula. Semak kesemua 12 perkataan, atau biarkan medan itu kosong jika anda tidak lagi mempunyainya.",
    },
    firstBackup: {
      undecided:
        "Belum pasti sama ada sandaran pertama itu akan sampai ke pelayan. Simpan frasa pemulihan yang anda sahkan untuknya.",
      howToEnd:
        "Untuk menyelesaikannya, anda memerlukan kata laluan akaun anda dan, jika anda masih mempunyainya, frasa pemulihan yang anda sahkan pada peranti ini untuk sandaran pertama.",
      effect:
        "Aplikasi menghantar sandaran pertama yang anda mulakan pada peranti ini, dengan diari seperti keadaannya sekarang. Hanya frasa pemulihan yang anda sahkan untuknya dapat membukanya. Setiap peranti lain perlu menyertai akaun semula dengan frasa itu.",
      finish:
        "Masukkan frasa pemulihan yang anda sahkan pada peranti ini untuk sandaran pertama, kata laluan akaun anda, dan kod semasa jika log masuk dua faktor dihidupkan. Jika anda tidak lagi mempunyai frasa itu, biarkan medannya kosong. Sandaran tetap dibuat, dan anda boleh menetapkan frasa lain sejurus selepasnya.",
      leavesUnfinished:
        "Jika anda batalkan sekarang, sandaran pertama itu masih boleh sampai. Simpan frasa pemulihan yang anda sahkan untuknya.",
      phraseWrong:
        "Ini bukan frasa yang anda sahkan untuk sandaran pertama. Semak kesemua 12 perkataan, atau biarkan medan itu kosong jika anda tidak lagi mempunyainya.",
      done: "Akaun ini mempunyai senarai baharu dengan peranti ini sahaja. Hanya frasa pemulihan yang anda sahkan untuk sandaran ini dapat membukanya. Pada setiap peranti lain, log masuk dan masukkan frasa itu supaya ia menyertai semula.",
      needsPhraseChange:
        "Frasa sandaran ini tidak dimasukkan. Tanpanya tiada peranti lain dapat menyertai, dan jika peranti ini hilang, tiada sesiapa dapat membuka sandaran itu. Jika anda tidak mempunyai frasa itu, tetapkan frasa lain sekarang. Peranti ini tidak memerlukan sebarang frasa untuk itu.",
    },
    working: "Aplikasi sedang mengusahakan sandaran. Biarkan ia terbuka.",
    result: {
      title: "Tentang sandaran anda",
      done: {
        put_back: "Pelayan mempunyai senarai penuh peranti akaun ini semula.",
        whole_list:
          "Senarai peranti daripada peranti ini telah mengambil tempat senarai pada pelayan. Peranti yang tiada di dalamnya perlu menyertai semula dengan frasa pemulihan.",
        start_over:
          "Anda telah bermula semula. Akaun ini mempunyai senarai baharu dengan peranti ini sahaja. Pada setiap peranti lain, log masuk dan masukkan frasa pemulihan baharu supaya ia menyertai semula.",
      },
      ownBackup: "Sandaran pada pelayan kini datang daripada diari pada peranti ini.",
      newPhrase:
        "Frasa pemulihan baharu sedang digunakan dan membuka sandaran. Tiada frasa terdahulu yang membukanya.",
      keptPhrase:
        "Tiada frasa pemulihan baharu dibuat. Yang digunakan ialah frasa terbaharu yang diketahui oleh peranti ini.",
      needsPhraseChange:
        "Frasa baharu bagi permulaan semula ini tidak dimasukkan. Tanpanya tiada peranti lain boleh menyertai, dan jika peranti ini hilang, tiada sesiapa boleh membuka sandaran. Jika anda tidak mempunyai frasa itu, tetapkan frasa lain sekarang. Peranti ini tidak memerlukan frasa untuk itu.",
      sessionsEnded:
        "Pelayan telah menamatkan log masuk yang diketahuinya bagi peranti yang tiada dalam senarai. Log masuk yang tidak dikaitkannya dengan mana-mana peranti mungkin masih terbuka.",
      sessionsNeedCredentials:
        "Pelayan meminta kata laluan anda dan kod sebelum menamatkan log masuk peranti yang tiada dalam senarai. Sehingga itu, peranti tersebut mungkin kekal log masuk, tetapi tidak dapat membuka sandaran baharu.",
      sessionsUnknown:
        "Pelayan tidak menyatakan sama ada peranti yang tiada dalam senarai masih log masuk. Aplikasi bertanya semula dengan sandaran seterusnya.",
      stepUpExplanation:
        "Masukkan kata laluan akaun anda dan kod semasa untuk menamatkan log masuk peranti yang tiada dalam senarai.",
    },
    failure: {
      notNeeded:
        "Senarai peranti pada pelayan teratur, dan peranti ini ada di dalamnya. Tiada apa-apa digantikan. Teruskan dengan “%s” pada skrin segerak.",
      nothingThere:
        "Pelayan tidak menyimpan apa-apa untuk akaun ini, dan peranti ini tidak mengetahui sebarang sandaran yang pernah ada di sana. Tiada apa-apa digantikan. Buat sandaran pertama dengan “%s”.",
      onlyCopy:
        "Tiada apa-apa digantikan. Sandaran pada pelayan dibuat oleh versi aplikasi yang lebih lama, dan peranti ini tidak mempunyai rekod sendiri, jadi sandaran itu mungkin satu-satunya salinan. Buka dengan versi lama itu dan eksport rekod ke dalam fail. Kemudian anda boleh mengimport fail itu di sini.",
      noAnswer:
        "Pelayan tidak menjawab, jadi tidak pasti sama ada senarai dan sandaran telah sampai. Cuba lagi apabila anda dalam talian. Aplikasi melihat dahulu apa yang ada di sana.",
      failed:
        "Itu tidak berjaya. Sila cuba lagi. Aplikasi melihat dahulu apa yang ada di sana.",
    },
    news: {
      undecided:
        "Belum dipastikan sama ada permulaan semula itu sampai ke pelayan. Simpan kedua-dua frasa: yang terdahulu dan yang baharu yang dipaparkan pada peranti ini.",
      arrived:
        "Permulaan semula itu telah sampai, dan akaun ini mempunyai sandaran baharu. Yang digunakan ialah frasa yang dipaparkan untuknya pada peranti ini. Setiap peranti lain perlu menyertai semula dengan frasa itu.",
      arrivedBefore:
        "Permulaan semula yang terdahulu telah sampai, dan akaun ini mempunyai sandaran baharu. Yang digunakan ialah frasa yang dipaparkan pada peranti ini sebelum yang terakhir. Frasa yang dipaparkan terakhir tidak membuka apa-apa.",
      nothingChanged: "Tiada apa-apa berubah pada pelayan.",
    },
    waiting: {
      title: "Permulaan semula belum selesai",
      howToEnd:
        "Untuk menyelesaikannya, anda memerlukan kata laluan akaun anda dan, jika anda masih mempunyainya, frasa baharu yang dipaparkan untuknya. Jika sandaran terdahulu ada semula di sana dan anda mahu mengekalkannya, tekan “%s” pada skrin segerak: aplikasi kemudian bertanya sama ada anda membatalkan permulaan semula itu.",
      finishLabel: "Selesaikan permulaan semula",
    },
    giveUp: {
      prompt:
        "Permulaan semula belum selesai. Jika anda memuat naik sekarang, anda membatalkannya: peranti dalam senarai dan frasa terdahulu terus digunakan, dan frasa baharu yang dipaparkan tidak membuka apa-apa. Selepas itu aplikasi memberitahu sama ada anda masih perlu menyimpan frasa baharu itu.",
      question: "Batalkan permulaan semula dan muat naik?",
    },
    lostDiaryPrompt:
      "Rekod yang ada pada aplikasi di peranti ini telah hilang atau ditetapkan semula. Sandaran pada pelayan mungkin mengandungi rekod yang tiada lagi di sini. Memuat naik sekarang akan menggantikan sandaran itu, dan rekod tersebut akan hilang. Untuk mendapatkannya semula, batalkan dan pulihkan sandaran itu. Gantikan?",
  },
};

export function getRestartCopy(language: InterfaceLanguage): RestartCopy {
  return STRINGS[language];
}
