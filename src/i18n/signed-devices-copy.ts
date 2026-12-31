import type { InterfaceLanguage } from "../models/profile";
import type { RemovalProblem } from "../sync/sync-state-removal-question";

/**
 * What the app says about the devices of an account under protocol v2 and about the
 * removal of one. `%d` is the number of a device on the screen. How a device and its name
 * are written comes from `join-account-copy.ts`, so that both screens name them alike.
 * No text promises that a removed device is signed out.
 */
export type SignedDevicesCopy = {
  // Quoted by the messages in `sync-state-run-copy.ts` that lead here.
  openLabel: string;
  // Goes with the question of the other list, the one of sign-ins.
  signInOnly: string;
  openHint: string;
  list: {
    intro: string;
    reading: string;
    earlierList: string;
    thisDevice: string;
    firstPhrase: string;
    addedBy: string;
    addedByThis: string;
    addedByGone: string;
    phraseBy: string;
    phraseByThis: string;
    phraseByGone: string;
    wrongKey: string;
    ownEarlierEntry: string;
    // In the place of the two notes about other devices.
    onlyThisDevice: string;
    // Above the button that shows the code of this device.
    addTitle: string;
    addBody: string;
    // In the place of `addBody` where the list takes no further change. The button leads
    // to what a start-over would mean.
    addFull: string;
    addFullLabel: string;
    removeLabel: string;
    // For a screen reader, where every button would sound the same.
    removeNumberedLabel: string;
    refreshLabel: string;
    closeLabel: string;
    failed: string;
  };
  waiting: {
    title: string;
    // The names of the devices follow.
    body: string;
    finishLabel: string;
  };
  openPhrase: {
    title: string;
    body: string;
    question: string;
    yes: string;
    no: string;
    submitLabel: string;
    deviceAuthPrompt: string;
    settled: string;
    failed: string;
  };
  question: {
    title: string;
    readFirst: string;
    effect: string;
    signIn: string;
    partners: string;
    deviceTitle: string;
    letInTitle: string;
    letInHint: string;
    stays: string;
    goes: string;
    phraseTitle: string;
    phraseSetBy: string;
    phraseSetByGone: string;
    phraseRisk: string;
    phraseQuestion: string;
    phraseOwnNow: string;
    phraseOwnLater: string;
    phraseNotOwn: string;
    phraseLabel: string;
    phraseLater: string;
    phraseNoPlace: string;
    problems: Record<RemovalProblem, string>;
    openAnswers: string;
    continueLabel: string;
    working: string;
  };
  confirm: {
    // The names of the devices follow.
    removes: string;
    phraseStays: string;
    question: string;
    accept: string;
    deviceAuthPrompt: string;
    failed: string;
  };
  copy: {
    title: string;
    noEntries: string;
    isLost: string;
    unusable: string;
    // The name of the device follows.
    wrongKeyFrom: string;
    earlierRemoval: string;
    takesPlace: string;
    kept: string;
    dropsKept: string;
    cancelKeeps: string;
    cancelWaits: string;
    acceptLabel: string;
    confirm: string;
    confirmNoEntries: string;
    deviceAuthPrompt: string;
  };
  result: {
    title: string;
    // The names of the devices follow.
    removed: string;
    alreadyGone: string;
    kept: string;
    sessionsEnded: string;
    sessionsNeedCredentials: string;
    sessionsUnknown: string;
    // On the sync screen, where the list was closed before the end. It has no "ask again".
    sessionsLeftOpen: string;
    askAgainLabel: string;
    stepUpExplanation: string;
    openPhrase: string;
    usedOwnDiary: string;
    openEverywhere: string;
    phraseKnown: string;
  };
  failure: {
    notConfirmed: string;
    changedMeanwhile: string;
    copyDeclined: string;
    copyDeclinedWaiting: string;
    thisDevice: string;
    listFull: string;
    failed: string;
  };
  // The key at the server by which the recovery phrase opens the backup.
  phraseKey: {
    title: string;
    body: string;
    returnedTitle: string;
    returnedBody: string;
    sendLabel: string;
    sent: string;
    notSupported: string;
    failed: string;
    // On the sync screen, above the button that opens the list.
    notice: string;
  };
  // Under the devices that a join has left in the list.
  afterJoin: string;
};

const STRINGS: Record<InterfaceLanguage, SignedDevicesCopy> = {
  en: {
    openLabel: "Devices in this account",
    signInOnly:
      "This does not take the device out of “Devices in this account”. If it is listed there, it can still open the backup until you remove it there.",
    openHint: "See which devices can open the backup, and remove one you lost or no longer use.",
    list: {
      intro: "Every device in this list can open the account's backup.",
      reading: "Reading the list...",
      earlierList:
        "The server did not answer. This is the list as this device last saw it, and it can be out of date.",
      thisDevice: "This device",
      firstPhrase: "Set up the account, or joined with its first recovery phrase.",
      addedBy: "Added by device %d.",
      addedByThis: "Added by this device.",
      addedByGone: "Added by a device that is no longer in the list.",
      phraseBy: "Joined with a recovery phrase that was set on device %d.",
      phraseByThis: "Joined with a recovery phrase that was set on this device.",
      phraseByGone:
        "Joined with a recovery phrase that was set on a device that is no longer in the list.",
      wrongKey:
        "It sent this device a wrong key, so the newest backup does not open here. Remove it if you do not trust it.",
      ownEarlierEntry:
        "This device can also be in the list a second time, from before it was added again. If you remove that earlier entry, you may have to sign in here again.",
      onlyThisDevice:
        "No other device is in the list. If you lose this one, only the recovery phrase can still open the backup. Keep it where you can find it.",
      addTitle: "Add another device",
      addBody:
        "On the other device, open “Backup & sync”, sign in to this account and enter the recovery phrase. That device then asks for the codes of the devices that stay. One whose code is not entered there is left out, this one too. The button shows the code of this device.",
      addFull:
        "The list has taken as many changes as it can hold, so no device can be added. The devices in it keep their backup.",
      addFullLabel: "See what can be done",
      removeLabel: "Remove",
      removeNumberedLabel: "Remove device %d",
      refreshLabel: "Read the list again",
      closeLabel: "Close",
      failed: "The list could not be read. Please try again.",
    },
    waiting: {
      title: "A removal is not finished",
      body: "You confirmed it earlier, and the server has not accepted it yet. This device uploads no backup before it is finished. It removes:",
      finishLabel: "Finish the removal",
    },
    openPhrase: {
      title: "Is the recovery phrase really yours?",
      body: "The recovery phrase in use was set on a device that is no longer in the list. Whoever set it can still open the backup and join the account again. This stays here until the phrase is changed, or until you type it and say that you set it yourself.",
      question: "Did you set this phrase yourself on that device?",
      yes: "Yes",
      no: "No, or I am not sure",
      submitLabel: "Check the phrase",
      settled: "The phrase is right, and you set it yourself. It stays in use.",
      deviceAuthPrompt: "Confirm it's you to keep this recovery phrase",
      failed: "The phrase could not be checked. Please try again.",
    },
    question: {
      title: "Remove this device?",
      readFirst: "Read this first. Nothing is removed before you confirm.",
      effect:
        "The account gets a new key, and the removed device cannot open backups made with it. This device uses the new key from now on, and each other device as soon as it has received it. The diary on the removed device stays there, and so does everything it has already opened.",
      signIn:
        "Removing a device does not always sign it out of the account. Afterwards you see what the server answered.",
      partners:
        "Removing a device does not end what you share with a partner. You end that separately, under “Partner access”.",
      deviceTitle: "Device to remove",
      letInTitle: "Do these devices stay?",
      letInHint:
        "They came into the account through the device you are removing, or through one that is no longer in the list. If you did not add a device yourself, it can belong to someone else. Answer for each one.",
      stays: "It is mine and stays",
      goes: "Remove it too",
      phraseTitle: "The recovery phrase",
      phraseSetBy: "The recovery phrase in use was set on device %d.",
      phraseSetByGone:
        "The recovery phrase in use was set on a device that is no longer in the list.",
      phraseRisk:
        "Whoever set it knows it. With it they can open the backup and join the account again, even after this removal.",
      phraseQuestion: "Did you set this phrase yourself on that device?",
      phraseOwnNow: "Yes, and I can type it now",
      phraseOwnLater: "Yes, but I do not have it here",
      phraseNotOwn: "No, or I am not sure",
      phraseLabel: "Recovery phrase",
      phraseLater:
        "The device is removed now, and the phrase stays in use for the time being. Until it is changed, whoever knows it can still open the backup and join again. The list of devices keeps reminding you, and you can change the phrase there.",
      phraseNoPlace:
        "The list of devices is almost full, so the phrase could not be changed after this removal. The removal can only go on if the phrase is changed together with it, or if you set the phrase yourself and type it now.",
      problems: {
        list_changed:
          "The list of devices changed in the meantime. Look at the new list and answer again.",
        devices_unanswered: "Your answer was not sent. Say for each device whether it stays.",
        phrase_unanswered:
          "Your answer was not sent. Answer the question about the recovery phrase.",
        phrase_wrong:
          "Your answer was not sent. This is not the recovery phrase in use. Check all 12 words.",
        phrase_not_own:
          "Your answer was not sent. The phrase is right, but if you did not set it yourself, someone else knows it too, and it has to be changed.",
        no_place_to_change_later:
          "Your answer was not sent. The list of devices is almost full, so the phrase cannot be changed later. Change it now, or type the phrase if you set it yourself.",
      },
      openAnswers: "To go on, answer every question above.",
      continueLabel: "Continue",
      working: "Removing the device. Keep the app open.",
    },
    confirm: {
      removes: "These devices will not open backups made with the account's new key:",
      phraseStays:
        "The recovery phrase stays in use. Whoever knows it can still open the backup and join again.",
      question: "Remove from the account?",
      accept: "Remove",
      deviceAuthPrompt: "Confirm it's you to remove a device from the account",
      failed: "That did not work, and nothing was confirmed. Please try again.",
    },
    copy: {
      title: "Use the diary on this device as the backup?",
      noEntries:
        "There are no entries in the diary on this device. If you go on, the account's backup will be empty. If another device still has the diary, cancel and do this there.",
      isLost: "The server no longer has a backup of this account, although there was one.",
      unusable: "The backup on the server does not open on this device.",
      wrongKeyFrom: "The following device sent a wrong key for it:",
      earlierRemoval: "This belongs to a removal that you confirmed earlier.",
      takesPlace:
        "That backup can hold more entries than this device. If you go on, the diary on this device takes its place, and entries that were only in the backup are lost.",
      kept: "This device keeps the old backup for 14 days. It stays locked, and the app has no way to open it.",
      dropsKept:
        "This device still keeps another old backup, and there is room for only one. If you go on, that earlier one is deleted for good.",
      cancelKeeps: "If you cancel, no device is removed and nothing is replaced.",
      cancelWaits:
        "If you cancel, the removal goes on waiting, and this device uploads no backup until it is finished.",
      acceptLabel: "Use this diary",
      confirm:
        "The diary on this device becomes the account's backup. Entries that were only in the old backup are lost. Go on?",
      confirmNoEntries:
        "There are no entries in the diary on this device, so the account's backup will be empty. Go on?",
      deviceAuthPrompt: "Confirm it's you to replace the account's backup",
    },
    result: {
      title: "The removal is done",
      removed: "Removed from the list:",
      alreadyGone: "The device you chose was no longer in the list. Another device had removed it.",
      kept: "The device you chose stays in the list. A removal that you confirmed earlier has now been finished.",
      sessionsEnded:
        "The server ended the sign-ins it knew for the removed devices. A sign-in that it does not link to a device can still be open. If someone else may know your password, change it.",
      sessionsNeedCredentials:
        "The server asks for your password and a code before it ends the sign-in of a removed device. Until then that device can stay signed in.",
      sessionsUnknown:
        "The server did not say whether a removed device is still signed in. Ask again when you are online.",
      sessionsLeftOpen:
        "A removed device may still be signed in. Under “Devices” on this screen you can see which devices have signed in, and remove one.",
      askAgainLabel: "Ask the server again",
      stepUpExplanation:
        "Enter your account password and a current code to end the sign-in of the removed device.",
      openPhrase:
        "The recovery phrase in use was set on a device that is no longer in the list. Whoever knows it can still open the backup and join again, so it has to be changed.",
      usedOwnDiary: "The diary on this device is now the account's backup.",
      openEverywhere:
        "Now open the app on every device that stays, so that it receives the new key. Until then, a dishonest server could hide this change from such a device, and anyone you have shut out could still open the backups it makes.",
      phraseKnown:
        "If your recovery phrase was ever shown or typed on a device while someone else had it, that person knows the phrase.",
    },
    failure: {
      notConfirmed:
        "The server did not answer. If the removal was already on its way, it may still arrive. It is finished the next time you remove a device or upload a backup.",
      changedMeanwhile:
        "The backup or the list changed in the meantime. If the removal was already on its way, it may still arrive. It is finished the next time you remove a device or upload a backup.",
      copyDeclined: "The backup was not replaced, and no device was removed.",
      copyDeclinedWaiting:
        "The backup was not replaced. The earlier removal goes on waiting, and this device uploads no backup until it is finished.",
      thisDevice: "This device cannot remove itself. Remove it from another device in the list.",
      listFull:
        "The list of devices is full and takes no further change, so no device can be removed from it any more.",
      failed:
        "That did not work. Read the list again to see whether the device was removed.",
    },
    phraseKey: {
      title: "The key for your recovery phrase",
      body: "Your recovery phrase opens the backup with a key that one of these devices has sent to the server. If you do not trust the device that sent it, send the key from this device. The phrase stays the same.",
      returnedTitle: "An earlier key is back on the server",
      returnedBody:
        "Your recovery phrase opens the backup with a key on the server. This device had replaced that key, and now the server shows the earlier one again. The server may have been restored from an old copy, or someone may have put the old key back. The phrase may then not open the backup. This device can send its key again. Your diary, the backup and the phrase stay as they are.",
      sendLabel: "Send the key from this device",
      sent: "The key from this device is on the server. Your recovery phrase opens the backup with it.",
      notSupported: "The server does not support this yet. Nothing was changed.",
      failed: "The key could not be sent. Please try again.",
      notice:
        "The server shows an earlier key for your recovery phrase again. Open “Devices in this account” to see what you can do.",
    },
    afterJoin: "Look at the list and remove them",
  },
  ru: {
    openLabel: "Устройства этого аккаунта",
    signInOnly:
      "Из списка «Устройства этого аккаунта» устройство при этом не убирается. Если оно там есть, оно может открывать резервную копию, пока вы не уберёте его там.",
    openHint:
      "Посмотрите, какие устройства могут открыть резервную копию, и уберите то, которое потеряли или больше не используете.",
    list: {
      intro: "Каждое устройство из этого списка может открыть резервную копию аккаунта.",
      reading: "Читаем список...",
      earlierList:
        "Сервер не ответил. Это список, каким это устройство видело его в последний раз, и он мог устареть.",
      thisDevice: "Это устройство",
      firstPhrase:
        "С него создан аккаунт, или оно добавлено первой фразой восстановления этого аккаунта.",
      addedBy: "Добавлено устройством %d.",
      addedByThis: "Добавлено этим устройством.",
      addedByGone: "Добавлено устройством, которого уже нет в списке.",
      phraseBy: "Добавлено фразой восстановления, которую задали на устройстве %d.",
      phraseByThis: "Добавлено фразой восстановления, которую задали на этом устройстве.",
      phraseByGone:
        "Добавлено фразой восстановления, которую задали на устройстве, которого уже нет в списке.",
      wrongKey:
        "Оно передало этому устройству неверный ключ, поэтому новейшая резервная копия здесь не открывается. Уберите его, если не доверяете ему.",
      ownEarlierEntry:
        "Это устройство может быть в списке и второй раз: с того времени, когда его ещё не добавили заново. Если убрать ту, более раннюю запись, здесь, возможно, придётся снова войти.",
      onlyThisDevice:
        "Других устройств в списке нет. Если это потеряется, открыть резервную копию сможет только фраза восстановления. Храните её там, где сможете найти.",
      addTitle: "Добавить другое устройство",
      addBody:
        "На другом устройстве откройте «Резервная копия и синхронизация», войдите в этот аккаунт и введите фразу восстановления. Затем то устройство спросит коды устройств, которые остаются. То, чей код там не введут, в аккаунте не останется, в том числе и это. Кнопка показывает код этого устройства.",
      addFull:
        "Список больше не вмещает изменений, поэтому добавить устройство нельзя. У устройств из списка резервная копия сохраняется.",
      addFullLabel: "Что можно сделать",
      removeLabel: "Убрать",
      removeNumberedLabel: "Убрать устройство %d",
      refreshLabel: "Прочитать список снова",
      closeLabel: "Закрыть",
      failed: "Список не удалось прочитать. Попробуйте снова.",
    },
    waiting: {
      title: "Удаление не закончено",
      body: "Вы подтвердили его раньше, но сервер его ещё не принял. Пока оно не закончено, это устройство не отправляет резервных копий. Будут убраны:",
      finishLabel: "Закончить удаление",
    },
    openPhrase: {
      title: "Фраза восстановления точно ваша?",
      body: "Действующую фразу восстановления задали на устройстве, которого уже нет в списке. Тот, кто её задал, по-прежнему может открыть резервную копию и снова войти в аккаунт. Это сообщение останется здесь, пока фразу не сменят или пока вы не введёте её и не подтвердите, что задали её сами.",
      question: "Вы сами задали эту фразу на том устройстве?",
      yes: "Да",
      no: "Нет, или я не помню",
      submitLabel: "Проверить фразу",
      settled: "Фраза верна, и задали её вы. Она продолжает действовать.",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы оставить эту фразу восстановления",
      failed: "Фразу не удалось проверить. Попробуйте снова.",
    },
    question: {
      title: "Убрать это устройство?",
      readFirst: "Сначала прочитайте. Пока вы не подтвердите, ничего не будет убрано.",
      effect:
        "У аккаунта появится новый ключ, и копии, сделанные с ним, убранное устройство не откроет. Это устройство перейдёт на новый ключ сразу, а каждое другое — как только его получит. Дневник на убранном устройстве останется, как и всё, что оно уже открыло.",
      signIn:
        "Когда устройство убирают, оно не всегда выходит из аккаунта. После удаления вы увидите, что ответил сервер.",
      partners:
        "Удаление устройства не прекращает то, чем вы делитесь с партнёром. Это прекращают отдельно, в разделе «Доступ партнёра».",
      deviceTitle: "Какое устройство убрать",
      letInTitle: "Эти устройства остаются?",
      letInHint:
        "Они попали в аккаунт через устройство, которое вы убираете, или через то, которого уже нет в списке. Если вы не добавляли какое-то из них сами, оно может быть чужим. Ответьте про каждое.",
      stays: "Оно моё и остаётся",
      goes: "Убрать и его",
      phraseTitle: "Фраза восстановления",
      phraseSetBy: "Действующую фразу восстановления задали на устройстве %d.",
      phraseSetByGone:
        "Действующую фразу восстановления задали на устройстве, которого уже нет в списке.",
      phraseRisk:
        "Тот, кто её задал, знает её. С ней можно открыть резервную копию и снова войти в аккаунт даже после этого удаления.",
      phraseQuestion: "Вы сами задали эту фразу на том устройстве?",
      phraseOwnNow: "Да, и я могу ввести её сейчас",
      phraseOwnLater: "Да, но её сейчас нет под рукой",
      phraseNotOwn: "Нет, или я не помню",
      phraseLabel: "Фраза восстановления",
      phraseLater:
        "Устройство будет убрано сейчас, а фраза пока продолжит действовать. Пока её не сменят, тот, кто её знает, может открыть резервную копию и снова войти. Список устройств будет об этом напоминать, там же можно сменить фразу.",
      phraseNoPlace:
        "Список устройств почти заполнен, и сменить фразу после этого удаления уже не получится. Продолжить можно, только если сменить фразу вместе с ним или если вы задали её сами и введёте сейчас.",
      problems: {
        list_changed:
          "Список устройств тем временем изменился. Посмотрите новый список и ответьте ещё раз.",
        devices_unanswered:
          "Ваш ответ не отправлен. Укажите для каждого устройства, остаётся ли оно.",
        phrase_unanswered: "Ваш ответ не отправлен. Ответьте на вопрос о фразе восстановления.",
        phrase_wrong:
          "Ваш ответ не отправлен. Это не та фраза восстановления, которая действует сейчас. Проверьте все 12 слов.",
        phrase_not_own:
          "Ваш ответ не отправлен. Фраза верна, но если задали её не вы, её знает кто-то ещё, и её нужно сменить.",
        no_place_to_change_later:
          "Ваш ответ не отправлен. Список устройств почти заполнен, поэтому сменить фразу позже нельзя. Смените её сейчас или введите, если вы задали её сами.",
      },
      openAnswers: "Чтобы продолжить, ответьте на все вопросы выше.",
      continueLabel: "Продолжить",
      working: "Убираем устройство. Не закрывайте приложение.",
    },
    confirm: {
      removes: "Эти устройства не откроют копии, для которых взят новый ключ аккаунта:",
      phraseStays:
        "Фраза восстановления продолжит действовать. Тот, кто её знает, по-прежнему может открыть резервную копию и снова войти.",
      question: "Убрать из аккаунта?",
      accept: "Убрать",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы убрать устройство из аккаунта",
      failed: "Не получилось, и ничего не подтверждено. Попробуйте снова.",
    },
    copy: {
      title: "Сделать дневник на этом устройстве резервной копией?",
      noEntries:
        "В дневнике на этом устройстве нет записей. Если продолжить, резервная копия аккаунта станет пустой. Если дневник есть на другом устройстве, отмените и сделайте это там.",
      isLost: "Резервной копии этого аккаунта на сервере больше нет, хотя раньше она была.",
      unusable: "Резервная копия на сервере не открывается на этом устройстве.",
      wrongKeyFrom: "Неверный ключ к ней передало вот это устройство:",
      earlierRemoval: "Это относится к удалению, которое вы подтвердили раньше.",
      takesPlace:
        "В той копии может быть больше записей, чем на этом устройстве. Если продолжить, её место займёт дневник с этого устройства, а записи, которые были только в копии, пропадут.",
      kept: "Это устройство хранит старую копию 14 дней. Она остаётся закрытой, и открыть её приложение не может.",
      dropsKept:
        "На этом устройстве уже хранится другая старая копия, а место есть только для одной. Если продолжить, та, более ранняя, будет удалена навсегда.",
      cancelKeeps: "Если отменить, ни одно устройство не будет убрано и ничего не заменится.",
      cancelWaits:
        "Если отменить, удаление останется незаконченным, и до его завершения это устройство не будет отправлять резервные копии.",
      acceptLabel: "Взять этот дневник",
      confirm:
        "Дневник на этом устройстве станет резервной копией аккаунта. Записи, которые были только в старой копии, пропадут. Продолжить?",
      confirmNoEntries:
        "В дневнике на этом устройстве нет записей, поэтому резервная копия аккаунта станет пустой. Продолжить?",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы заменить резервную копию аккаунта",
    },
    result: {
      title: "Удаление закончено",
      removed: "Убраны из списка:",
      alreadyGone:
        "Выбранного устройства в списке уже не было. Его убрало другое устройство.",
      kept: "Выбранное устройство остаётся в списке. Сейчас закончено удаление, которое вы подтвердили раньше.",
      sessionsEnded:
        "Сервер завершил входы убранных устройств, о которых знал. Вход, который он не связывает с устройством, может оставаться открытым. Если ваш пароль может знать кто-то ещё, смените его.",
      sessionsNeedCredentials:
        "Чтобы завершить вход убранного устройства, сервер просит ваш пароль и код. До этого оно может оставаться в аккаунте.",
      sessionsUnknown:
        "Сервер не сообщил, выполнен ли ещё вход на убранном устройстве. Спросите снова, когда будет связь.",
      sessionsLeftOpen:
        "На убранном устройстве вход, возможно, ещё выполнен. На этом экране, в разделе «Устройства», видно, с каких устройств входили, и любое из них можно убрать.",
      askAgainLabel: "Спросить сервер снова",
      stepUpExplanation:
        "Введите пароль аккаунта и текущий код, чтобы завершить вход убранного устройства.",
      openPhrase:
        "Действующую фразу восстановления задали на устройстве, которого уже нет в списке. Тот, кто её знает, по-прежнему может открыть резервную копию и снова войти, поэтому её нужно сменить.",
      usedOwnDiary: "Дневник на этом устройстве теперь стал резервной копией аккаунта.",
      openEverywhere:
        "Теперь откройте приложение на каждом устройстве, которое остаётся, чтобы оно получило новый ключ. До этого нечестный сервер может скрыть от такого устройства это изменение, и тогда его резервные копии по-прежнему смогут открыть те, кому вы закрыли доступ.",
      phraseKnown:
        "Если фразу восстановления когда-либо показывали или вводили на устройстве, пока оно было у другого человека, этот человек её знает.",
    },
    failure: {
      notConfirmed:
        "Сервер не ответил. Если удаление уже было отправлено, оно ещё может дойти. Оно закончится, когда вы в следующий раз уберёте устройство или отправите резервную копию.",
      changedMeanwhile:
        "Резервная копия или список тем временем изменились. Если удаление уже было отправлено, оно ещё может дойти. Оно закончится, когда вы в следующий раз уберёте устройство или отправите резервную копию.",
      copyDeclined: "Резервная копия не заменена, и ни одно устройство не убрано.",
      copyDeclinedWaiting:
        "Резервная копия не заменена. Более раннее удаление остаётся незаконченным, и до его завершения это устройство не отправляет резервных копий.",
      thisDevice:
        "Это устройство не может убрать само себя. Уберите его с другого устройства из списка.",
      listFull:
        "Список устройств заполнен и больше не принимает изменений, поэтому убрать из него устройство уже нельзя.",
      failed:
        "Не получилось. Прочитайте список снова, чтобы увидеть, убрано ли устройство.",
    },
    phraseKey: {
      title: "Ключ для фразы восстановления",
      body: "Фраза восстановления открывает резервную копию с помощью ключа, который одно из этих устройств передало на сервер. Если вы не доверяете устройству, которое его передало, отправьте ключ с этого устройства. Фраза останется прежней.",
      returnedTitle: "На сервер вернулся прежний ключ",
      returnedBody:
        "Фраза восстановления открывает резервную копию с помощью ключа на сервере. Это устройство уже заменило тот ключ, а теперь сервер снова показывает прежний. Возможно, сервер восстановили из старой копии или кто-то вернул старый ключ. Тогда фраза может не открыть резервную копию. Это устройство может отправить свой ключ ещё раз. Дневник, резервная копия и фраза останутся прежними.",
      sendLabel: "Отправить ключ с этого устройства",
      sent: "Ключ с этого устройства на сервере. С ним фраза восстановления открывает резервную копию.",
      notSupported: "Сервер пока этого не поддерживает. Ничего не изменилось.",
      failed: "Ключ не удалось отправить. Попробуйте снова.",
      notice:
        "Сервер снова показывает прежний ключ для фразы восстановления. Откройте «Устройства этого аккаунта», чтобы узнать, что можно сделать.",
    },
    afterJoin: "Посмотреть список и убрать их",
  },
  es: {
    openLabel: "Dispositivos de esta cuenta",
    signInOnly:
      "Esto no quita el dispositivo de «Dispositivos de esta cuenta». Si figura allí, puede seguir abriendo la copia hasta que lo quites allí.",
    openHint:
      "Mira qué dispositivos pueden abrir la copia y quita el que hayas perdido o ya no uses.",
    list: {
      intro: "Todos los dispositivos de esta lista pueden abrir la copia de la cuenta.",
      reading: "Leyendo la lista...",
      earlierList:
        "El servidor no respondió. Esta es la lista tal como este dispositivo la vio por última vez y puede estar desactualizada.",
      thisDevice: "Este dispositivo",
      firstPhrase: "Creó la cuenta o se añadió con su primera frase de recuperación.",
      addedBy: "Añadido por el dispositivo %d.",
      addedByThis: "Añadido por este dispositivo.",
      addedByGone: "Añadido por un dispositivo que ya no está en la lista.",
      phraseBy: "Añadido con una frase de recuperación que se estableció en el dispositivo %d.",
      phraseByThis: "Añadido con una frase de recuperación que se estableció en este dispositivo.",
      phraseByGone:
        "Añadido con una frase de recuperación que se estableció en un dispositivo que ya no está en la lista.",
      wrongKey:
        "Envió a este dispositivo una clave incorrecta, así que la copia más reciente no se abre aquí. Quítalo si no te fías de él.",
      ownEarlierEntry:
        "Este dispositivo también puede estar en la lista una segunda vez, de antes de que se añadiera de nuevo. Si quitas esa entrada anterior, puede que tengas que volver a iniciar sesión aquí.",
      onlyThisDevice:
        "No hay ningún otro dispositivo en la lista. Si pierdes este, solo la frase de recuperación podrá abrir la copia. Guárdala donde puedas encontrarla.",
      addTitle: "Añadir otro dispositivo",
      addBody:
        "En el otro dispositivo, abre «Copia y sync», inicia sesión en esta cuenta e introduce la frase de recuperación. Ese dispositivo pide entonces los códigos de los dispositivos que se quedan. El dispositivo cuyo código no se introduzca allí queda fuera, también este. El botón muestra el código de este dispositivo.",
      addFull:
        "La lista ya no admite más cambios, así que no se puede añadir ningún dispositivo. Los dispositivos de la lista conservan su copia.",
      addFullLabel: "Ver qué se puede hacer",
      removeLabel: "Quitar",
      removeNumberedLabel: "Quitar el dispositivo %d",
      refreshLabel: "Leer la lista de nuevo",
      closeLabel: "Cerrar",
      failed: "No se pudo leer la lista. Inténtalo de nuevo.",
    },
    waiting: {
      title: "Hay una retirada sin terminar",
      body: "La confirmaste antes y el servidor todavía no la ha aceptado. Este dispositivo no sube ninguna copia hasta que se termine. Quita:",
      finishLabel: "Terminar la retirada",
    },
    openPhrase: {
      title: "¿Seguro que la frase de recuperación es tuya?",
      body: "La frase de recuperación en uso se estableció en un dispositivo que ya no está en la lista. Quien la estableció todavía puede abrir la copia y volver a entrar en la cuenta. Este aviso sigue aquí hasta que se cambie la frase, o hasta que la escribas y digas que la estableciste tú.",
      question: "¿Estableciste tú esta frase en ese dispositivo?",
      yes: "Sí",
      no: "No, o no lo sé con seguridad",
      submitLabel: "Comprobar la frase",
      settled: "La frase es correcta y la estableciste tú. Sigue en uso.",
      deviceAuthPrompt: "Confirma que eres tú para mantener esta frase de recuperación",
      failed: "No se pudo comprobar la frase. Inténtalo de nuevo.",
    },
    question: {
      title: "¿Quitar este dispositivo?",
      readFirst: "Lee esto primero. No se quita nada antes de que confirmes.",
      effect:
        "La cuenta recibe una clave nueva, y el dispositivo quitado no puede abrir las copias hechas con ella. Este dispositivo usa la clave nueva desde ahora, y cada uno de los demás en cuanto la recibe. El diario del dispositivo quitado se queda en él, igual que todo lo que ya haya abierto.",
      signIn:
        "Quitar un dispositivo no siempre cierra su sesión en la cuenta. Después verás qué respondió el servidor.",
      partners:
        "Quitar un dispositivo no pone fin a lo que compartes con tu pareja. Eso se termina aparte, en «Acceso de pareja».",
      deviceTitle: "Dispositivo que se quita",
      letInTitle: "¿Se quedan estos dispositivos?",
      letInHint:
        "Entraron en la cuenta a través del dispositivo que vas a quitar, o de uno que ya no está en la lista. Si no añadiste tú alguno de ellos, puede ser de otra persona. Responde para cada uno.",
      stays: "Es mío y se queda",
      goes: "Quitarlo también",
      phraseTitle: "La frase de recuperación",
      phraseSetBy: "La frase de recuperación en uso se estableció en el dispositivo %d.",
      phraseSetByGone:
        "La frase de recuperación en uso se estableció en un dispositivo que ya no está en la lista.",
      phraseRisk:
        "Quien la estableció la conoce. Con ella puede abrir la copia y volver a entrar en la cuenta, incluso después de esta retirada.",
      phraseQuestion: "¿Estableciste tú esta frase en ese dispositivo?",
      phraseOwnNow: "Sí, y puedo escribirla ahora",
      phraseOwnLater: "Sí, pero no la tengo aquí",
      phraseNotOwn: "No, o no lo sé con seguridad",
      phraseLabel: "Frase de recuperación",
      phraseLater:
        "El dispositivo se quita ahora y la frase sigue en uso por el momento. Hasta que se cambie, quien la conozca todavía puede abrir la copia y volver a entrar. La lista de dispositivos te lo seguirá recordando, y allí puedes cambiar la frase.",
      phraseNoPlace:
        "La lista de dispositivos está casi llena, así que la frase no se podría cambiar después de esta retirada. Solo puedes seguir si la frase se cambia junto con ella, o si la estableciste tú y la escribes ahora.",
      problems: {
        list_changed:
          "La lista de dispositivos ha cambiado mientras tanto. Mira la lista nueva y responde otra vez.",
        devices_unanswered:
          "Tu respuesta no se ha enviado. Indica para cada dispositivo si se queda.",
        phrase_unanswered:
          "Tu respuesta no se ha enviado. Responde a la pregunta sobre la frase de recuperación.",
        phrase_wrong:
          "Tu respuesta no se ha enviado. Esta no es la frase de recuperación en uso. Comprueba las 12 palabras.",
        phrase_not_own:
          "Tu respuesta no se ha enviado. La frase es correcta, pero si no la estableciste tú, otra persona también la conoce y hay que cambiarla.",
        no_place_to_change_later:
          "Tu respuesta no se ha enviado. La lista de dispositivos está casi llena, así que la frase no se puede cambiar más tarde. Cámbiala ahora, o escríbela si la estableciste tú.",
      },
      openAnswers: "Para seguir, responde a todas las preguntas de arriba.",
      continueLabel: "Continuar",
      working: "Quitando el dispositivo. No cierres la aplicación.",
    },
    confirm: {
      removes: "Estos dispositivos no abrirán las copias hechas con la clave nueva de la cuenta:",
      phraseStays:
        "La frase de recuperación sigue en uso. Quien la conozca todavía puede abrir la copia y volver a entrar.",
      question: "¿Quitar de la cuenta?",
      accept: "Quitar",
      deviceAuthPrompt: "Confirma que eres tú para quitar un dispositivo de la cuenta",
      failed: "No ha funcionado y no se ha confirmado nada. Inténtalo de nuevo.",
    },
    copy: {
      title: "¿Usar el diario de este dispositivo como copia?",
      noEntries:
        "El diario de este dispositivo no tiene registros. Si sigues, la copia de la cuenta quedará vacía. Si otro dispositivo todavía tiene el diario, cancela y hazlo allí.",
      isLost: "El servidor ya no tiene ninguna copia de esta cuenta, aunque antes había una.",
      unusable: "La copia del servidor no se abre en este dispositivo.",
      wrongKeyFrom: "El siguiente dispositivo envió una clave incorrecta para ella:",
      earlierRemoval: "Esto pertenece a una retirada que confirmaste antes.",
      takesPlace:
        "Esa copia puede tener más registros que este dispositivo. Si sigues, el diario de este dispositivo ocupa su lugar y se pierden los registros que solo estaban en la copia.",
      kept: "Este dispositivo guarda la copia antigua durante 14 días. Sigue cerrada y la aplicación no tiene forma de abrirla.",
      dropsKept:
        "Este dispositivo ya guarda otra copia antigua y solo hay sitio para una. Si sigues, esa copia anterior se borra para siempre.",
      cancelKeeps: "Si cancelas, no se quita ningún dispositivo y no se sustituye nada.",
      cancelWaits:
        "Si cancelas, la retirada sigue pendiente y este dispositivo no sube ninguna copia hasta que se termine.",
      acceptLabel: "Usar este diario",
      confirm:
        "El diario de este dispositivo pasa a ser la copia de la cuenta. Los registros que solo estaban en la copia antigua se pierden. ¿Seguir?",
      confirmNoEntries:
        "El diario de este dispositivo no tiene registros, así que la copia de la cuenta quedará vacía. ¿Seguir?",
      deviceAuthPrompt: "Confirma que eres tú para sustituir la copia de la cuenta",
    },
    result: {
      title: "La retirada ha terminado",
      removed: "Quitados de la lista:",
      alreadyGone:
        "El dispositivo que elegiste ya no estaba en la lista. Otro dispositivo lo había quitado.",
      kept: "El dispositivo que elegiste sigue en la lista. Ahora ha terminado una retirada que confirmaste antes.",
      sessionsEnded:
        "El servidor cerró las sesiones que conocía de los dispositivos quitados. Una sesión que no relacione con ningún dispositivo puede seguir abierta. Si otra persona puede conocer tu contraseña, cámbiala.",
      sessionsNeedCredentials:
        "El servidor pide tu contraseña y un código antes de cerrar la sesión de un dispositivo quitado. Hasta entonces ese dispositivo puede seguir con la sesión iniciada.",
      sessionsUnknown:
        "El servidor no indicó si un dispositivo quitado sigue con la sesión iniciada. Vuelve a preguntar cuando tengas conexión.",
      sessionsLeftOpen:
        "Un dispositivo quitado puede seguir con la sesión iniciada. En «Dispositivos», en esta pantalla, puedes ver qué dispositivos han iniciado sesión y quitar uno.",
      askAgainLabel: "Preguntar otra vez al servidor",
      stepUpExplanation:
        "Introduce la contraseña de tu cuenta y un código actual para cerrar la sesión del dispositivo quitado.",
      openPhrase:
        "La frase de recuperación en uso se estableció en un dispositivo que ya no está en la lista. Quien la conozca todavía puede abrir la copia y volver a entrar, así que hay que cambiarla.",
      usedOwnDiary: "El diario de este dispositivo es ahora la copia de la cuenta.",
      openEverywhere:
        "Ahora abre la aplicación en cada dispositivo que se queda, para que reciba la clave nueva. Hasta entonces, un servidor deshonesto podría ocultarle este cambio, y las personas a las que quitaste el acceso todavía podrían abrir las copias que haga ese dispositivo.",
      phraseKnown:
        "Si tu frase de recuperación se mostró o se escribió alguna vez en un dispositivo mientras lo tenía otra persona, esa persona la conoce.",
    },
    failure: {
      notConfirmed:
        "El servidor no respondió. Si la retirada ya estaba en camino, todavía puede llegar. Se terminará la próxima vez que quites un dispositivo o subas una copia.",
      changedMeanwhile:
        "La copia o la lista han cambiado mientras tanto. Si la retirada ya estaba en camino, todavía puede llegar. Se terminará la próxima vez que quites un dispositivo o subas una copia.",
      copyDeclined: "La copia no se ha sustituido y no se ha quitado ningún dispositivo.",
      copyDeclinedWaiting:
        "La copia no se ha sustituido. La retirada anterior sigue pendiente y este dispositivo no sube ninguna copia hasta que se termine.",
      thisDevice:
        "Este dispositivo no puede quitarse a sí mismo. Quítalo desde otro dispositivo de la lista.",
      listFull:
        "La lista de dispositivos está llena y ya no admite cambios, así que no se puede quitar ningún dispositivo de ella.",
      failed: "No ha funcionado. Lee la lista de nuevo para ver si se quitó el dispositivo.",
    },
    phraseKey: {
      title: "La clave de tu frase de recuperación",
      body: "Tu frase de recuperación abre la copia con una clave que uno de estos dispositivos envió al servidor. Si no te fías del dispositivo que la envió, envía la clave desde este. La frase sigue siendo la misma.",
      returnedTitle: "Una clave anterior ha vuelto al servidor",
      returnedBody:
        "Tu frase de recuperación abre la copia con una clave que está en el servidor. Este dispositivo ya había reemplazado esa clave, y ahora el servidor muestra otra vez la anterior. Puede que el servidor se haya restaurado desde una copia antigua, o que alguien haya vuelto a poner la clave antigua. En ese caso, la frase podría no abrir la copia. Este dispositivo puede enviar su clave otra vez. Tu diario, la copia y la frase quedan como están.",
      sendLabel: "Enviar la clave desde este dispositivo",
      sent: "La clave de este dispositivo está en el servidor. Tu frase de recuperación abre la copia con ella.",
      notSupported: "El servidor todavía no admite esto. No se cambió nada.",
      failed: "No se pudo enviar la clave. Inténtalo de nuevo.",
      notice:
        "El servidor muestra otra vez una clave anterior para tu frase de recuperación. Abre «Dispositivos de esta cuenta» para ver qué puedes hacer.",
    },
    afterJoin: "Ver la lista y quitarlos",
  },
  de: {
    openLabel: "Geräte dieses Kontos",
    signInOnly:
      "Aus „Geräte dieses Kontos“ wird das Gerät damit nicht entfernt. Steht es dort, kann es die Sicherung weiter öffnen, bis Sie es dort entfernen.",
    openHint:
      "Sehen Sie nach, welche Geräte die Sicherung öffnen können, und entfernen Sie eines, das Sie verloren haben oder nicht mehr verwenden.",
    list: {
      intro: "Jedes Gerät in dieser Liste kann die Sicherung des Kontos öffnen.",
      reading: "Die Liste wird gelesen...",
      earlierList:
        "Der Server hat nicht geantwortet. Das ist die Liste, wie dieses Gerät sie zuletzt gesehen hat. Sie kann veraltet sein.",
      thisDevice: "Dieses Gerät",
      firstPhrase:
        "Hat das Konto eingerichtet oder kam mit dessen erster Wiederherstellungsphrase hinzu.",
      addedBy: "Von Gerät %d hinzugefügt.",
      addedByThis: "Von diesem Gerät hinzugefügt.",
      addedByGone: "Von einem Gerät hinzugefügt, das nicht mehr in der Liste steht.",
      phraseBy: "Mit einer Wiederherstellungsphrase hinzugekommen, die auf Gerät %d festgelegt wurde.",
      phraseByThis:
        "Mit einer Wiederherstellungsphrase hinzugekommen, die auf diesem Gerät festgelegt wurde.",
      phraseByGone:
        "Mit einer Wiederherstellungsphrase hinzugekommen, die auf einem Gerät festgelegt wurde, das nicht mehr in der Liste steht.",
      wrongKey:
        "Es hat diesem Gerät einen falschen Schlüssel geschickt, daher lässt sich die neueste Sicherung hier nicht öffnen. Entfernen Sie es, wenn Sie ihm nicht vertrauen.",
      ownEarlierEntry:
        "Dieses Gerät kann auch ein zweites Mal in der Liste stehen, aus der Zeit, bevor es erneut hinzugefügt wurde. Wenn Sie diesen früheren Eintrag entfernen, müssen Sie sich hier möglicherweise neu anmelden.",
      onlyThisDevice:
        "Es steht kein anderes Gerät in der Liste. Wenn Sie dieses verlieren, lässt sich die Sicherung nur noch mit der Wiederherstellungsphrase öffnen. Bewahren Sie sie so auf, dass Sie sie wiederfinden.",
      addTitle: "Weiteres Gerät hinzufügen",
      addBody:
        "Öffnen Sie auf dem anderen Gerät „Backup & Sync“, melden Sie sich bei diesem Konto an und geben Sie die Wiederherstellungsphrase ein. Das Gerät fragt dann nach den Codes der Geräte, die bleiben. Ein Gerät, dessen Code dort nicht eingegeben wird, fällt weg, auch dieses hier. Die Schaltfläche zeigt den Code dieses Geräts.",
      addFull:
        "Die Liste nimmt keine Änderung mehr auf, daher kann kein Gerät hinzugefügt werden. Die Geräte in der Liste behalten ihre Sicherung.",
      addFullLabel: "Was möglich ist",
      removeLabel: "Entfernen",
      removeNumberedLabel: "Gerät %d entfernen",
      refreshLabel: "Liste erneut lesen",
      closeLabel: "Schließen",
      failed: "Die Liste konnte nicht gelesen werden. Bitte versuchen Sie es erneut.",
    },
    waiting: {
      title: "Eine Entfernung ist nicht abgeschlossen",
      body: "Sie haben sie früher bestätigt, und der Server hat sie noch nicht angenommen. Bis sie abgeschlossen ist, lädt dieses Gerät keine Sicherung hoch. Entfernt wird:",
      finishLabel: "Entfernung abschließen",
    },
    openPhrase: {
      title: "Ist die Wiederherstellungsphrase wirklich Ihre?",
      body: "Die geltende Wiederherstellungsphrase wurde auf einem Gerät festgelegt, das nicht mehr in der Liste steht. Wer sie festgelegt hat, kann die Sicherung weiterhin öffnen und dem Konto erneut beitreten. Dieser Hinweis bleibt hier, bis die Phrase geändert ist oder bis Sie sie eingeben und bestätigen, dass Sie sie selbst festgelegt haben.",
      question: "Haben Sie diese Phrase selbst auf jenem Gerät festgelegt?",
      yes: "Ja",
      no: "Nein, oder ich bin nicht sicher",
      submitLabel: "Phrase prüfen",
      settled: "Die Phrase stimmt, und Sie haben sie selbst festgelegt. Sie gilt weiter.",
      deviceAuthPrompt:
        "Bestätigen Sie Ihre Identität, um diese Wiederherstellungsphrase beizubehalten",
      failed: "Die Phrase konnte nicht geprüft werden. Bitte versuchen Sie es erneut.",
    },
    question: {
      title: "Dieses Gerät entfernen?",
      readFirst: "Lesen Sie das zuerst. Vor Ihrer Bestätigung wird nichts entfernt.",
      effect:
        "Das Konto bekommt einen neuen Schlüssel, und Sicherungen, die damit erstellt werden, kann das entfernte Gerät nicht öffnen. Dieses Gerät verwendet den neuen Schlüssel ab jetzt, jedes andere, sobald es ihn erhalten hat. Das Tagebuch auf dem entfernten Gerät bleibt dort, ebenso alles, was es schon geöffnet hat.",
      signIn:
        "Ein entferntes Gerät wird nicht immer vom Konto abgemeldet. Danach sehen Sie, was der Server geantwortet hat.",
      partners:
        "Das Entfernen eines Geräts beendet nicht, was Sie mit einem Partner teilen. Das beenden Sie getrennt davon unter „Partnerzugriff“.",
      deviceTitle: "Zu entfernendes Gerät",
      letInTitle: "Bleiben diese Geräte?",
      letInHint:
        "Sie kamen über das Gerät ins Konto, das Sie entfernen, oder über eines, das nicht mehr in der Liste steht. Wenn Sie ein Gerät nicht selbst hinzugefügt haben, kann es jemand anderem gehören. Antworten Sie für jedes einzeln.",
      stays: "Es gehört mir und bleibt",
      goes: "Auch entfernen",
      phraseTitle: "Die Wiederherstellungsphrase",
      phraseSetBy: "Die geltende Wiederherstellungsphrase wurde auf Gerät %d festgelegt.",
      phraseSetByGone:
        "Die geltende Wiederherstellungsphrase wurde auf einem Gerät festgelegt, das nicht mehr in der Liste steht.",
      phraseRisk:
        "Wer sie festgelegt hat, kennt sie. Damit lässt sich die Sicherung öffnen und dem Konto erneut beitreten, auch nach dieser Entfernung.",
      phraseQuestion: "Haben Sie diese Phrase selbst auf jenem Gerät festgelegt?",
      phraseOwnNow: "Ja, und ich kann sie jetzt eingeben",
      phraseOwnLater: "Ja, aber ich habe sie nicht hier",
      phraseNotOwn: "Nein, oder ich bin nicht sicher",
      phraseLabel: "Wiederherstellungsphrase",
      phraseLater:
        "Das Gerät wird jetzt entfernt, und die Phrase gilt vorerst weiter. Bis sie geändert ist, kann jeder, der sie kennt, die Sicherung öffnen und erneut beitreten. Die Geräteliste erinnert Sie weiter daran, und dort können Sie die Phrase ändern.",
      phraseNoPlace:
        "Die Geräteliste ist fast voll, daher ließe sich die Phrase nach dieser Entfernung nicht mehr ändern. Es geht nur weiter, wenn die Phrase zusammen mit ihr geändert wird, oder wenn Sie sie selbst festgelegt haben und jetzt eingeben.",
      problems: {
        list_changed:
          "Die Geräteliste hat sich inzwischen geändert. Sehen Sie sich die neue Liste an und antworten Sie noch einmal.",
        devices_unanswered:
          "Ihre Antwort wurde nicht gesendet. Geben Sie für jedes Gerät an, ob es bleibt.",
        phrase_unanswered:
          "Ihre Antwort wurde nicht gesendet. Beantworten Sie die Frage zur Wiederherstellungsphrase.",
        phrase_wrong:
          "Ihre Antwort wurde nicht gesendet. Das ist nicht die geltende Wiederherstellungsphrase. Prüfen Sie alle 12 Wörter.",
        phrase_not_own:
          "Ihre Antwort wurde nicht gesendet. Die Phrase stimmt, aber wenn Sie sie nicht selbst festgelegt haben, kennt sie noch jemand, und sie muss geändert werden.",
        no_place_to_change_later:
          "Ihre Antwort wurde nicht gesendet. Die Geräteliste ist fast voll, daher lässt sich die Phrase später nicht ändern. Ändern Sie sie jetzt, oder geben Sie sie ein, wenn Sie sie selbst festgelegt haben.",
      },
      openAnswers: "Beantworten Sie alle Fragen oben, um fortzufahren.",
      continueLabel: "Weiter",
      working: "Das Gerät wird entfernt. Lassen Sie die App geöffnet.",
    },
    confirm: {
      removes: "Diese Geräte können Sicherungen mit dem neuen Schlüssel des Kontos nicht öffnen:",
      phraseStays:
        "Die Wiederherstellungsphrase gilt weiter. Wer sie kennt, kann die Sicherung weiterhin öffnen und erneut beitreten.",
      question: "Aus dem Konto entfernen?",
      accept: "Entfernen",
      deviceAuthPrompt:
        "Bestätigen Sie Ihre Identität, um ein Gerät aus dem Konto zu entfernen",
      failed:
        "Das hat nicht geklappt, und es wurde nichts bestätigt. Bitte versuchen Sie es erneut.",
    },
    copy: {
      title: "Das Tagebuch auf diesem Gerät als Sicherung verwenden?",
      noEntries:
        "Das Tagebuch auf diesem Gerät enthält keine Einträge. Wenn Sie fortfahren, ist die Sicherung des Kontos leer. Wenn ein anderes Gerät das Tagebuch noch hat, brechen Sie ab und machen Sie es dort.",
      isLost:
        "Der Server hat keine Sicherung dieses Kontos mehr, obwohl es eine gab.",
      unusable: "Die Sicherung auf dem Server lässt sich auf diesem Gerät nicht öffnen.",
      wrongKeyFrom: "Das folgende Gerät hat einen falschen Schlüssel dafür geschickt:",
      earlierRemoval: "Das gehört zu einer Entfernung, die Sie früher bestätigt haben.",
      takesPlace:
        "Diese Sicherung kann mehr Einträge enthalten als dieses Gerät. Wenn Sie fortfahren, tritt das Tagebuch auf diesem Gerät an ihre Stelle, und Einträge, die nur in der Sicherung waren, gehen verloren.",
      kept: "Dieses Gerät bewahrt die alte Sicherung 14 Tage auf. Sie bleibt verschlossen, und die App kann sie nicht öffnen.",
      dropsKept:
        "Dieses Gerät bewahrt schon eine andere alte Sicherung auf, und es ist nur Platz für eine. Wenn Sie fortfahren, wird jene frühere endgültig gelöscht.",
      cancelKeeps: "Wenn Sie abbrechen, wird kein Gerät entfernt und nichts ersetzt.",
      cancelWaits:
        "Wenn Sie abbrechen, bleibt die Entfernung offen, und dieses Gerät lädt keine Sicherung hoch, bis sie abgeschlossen ist.",
      acceptLabel: "Dieses Tagebuch verwenden",
      confirm:
        "Das Tagebuch auf diesem Gerät wird zur Sicherung des Kontos. Einträge, die nur in der alten Sicherung waren, gehen verloren. Fortfahren?",
      confirmNoEntries:
        "Das Tagebuch auf diesem Gerät enthält keine Einträge, daher ist die Sicherung des Kontos dann leer. Fortfahren?",
      deviceAuthPrompt:
        "Bestätigen Sie Ihre Identität, um die Sicherung des Kontos zu ersetzen",
    },
    result: {
      title: "Die Entfernung ist abgeschlossen",
      removed: "Aus der Liste entfernt:",
      alreadyGone:
        "Das gewählte Gerät stand nicht mehr in der Liste. Ein anderes Gerät hatte es entfernt.",
      kept: "Das gewählte Gerät bleibt in der Liste. Abgeschlossen wurde jetzt eine Entfernung, die Sie früher bestätigt haben.",
      sessionsEnded:
        "Der Server hat die Anmeldungen beendet, die er zu den entfernten Geräten kannte. Eine Anmeldung, die er keinem Gerät zuordnet, kann noch offen sein. Wenn jemand anders Ihr Passwort kennen könnte, ändern Sie es.",
      sessionsNeedCredentials:
        "Der Server verlangt Ihr Passwort und einen Code, bevor er die Anmeldung eines entfernten Geräts beendet. Bis dahin kann das Gerät angemeldet bleiben.",
      sessionsUnknown:
        "Der Server hat nicht mitgeteilt, ob ein entferntes Gerät noch angemeldet ist. Fragen Sie erneut, wenn Sie online sind.",
      sessionsLeftOpen:
        "Ein entferntes Gerät ist möglicherweise noch angemeldet. Unter „Geräte“ auf diesem Bildschirm sehen Sie, welche Geräte sich angemeldet haben, und können eines entfernen.",
      askAgainLabel: "Server erneut fragen",
      stepUpExplanation:
        "Geben Sie das Passwort Ihres Kontos und einen aktuellen Code ein, um die Anmeldung des entfernten Geräts zu beenden.",
      openPhrase:
        "Die geltende Wiederherstellungsphrase wurde auf einem Gerät festgelegt, das nicht mehr in der Liste steht. Wer sie kennt, kann die Sicherung weiterhin öffnen und erneut beitreten. Daher muss sie geändert werden.",
      usedOwnDiary: "Das Tagebuch auf diesem Gerät ist jetzt die Sicherung des Kontos.",
      openEverywhere:
        "Öffnen Sie jetzt die App auf jedem Gerät, das bleibt, damit es den neuen Schlüssel erhält. Bis dahin könnte ein unehrlicher Server einem solchen Gerät diese Änderung verschweigen. Personen, denen Sie den Zugang genommen haben, könnten seine Sicherungen dann weiterhin öffnen.",
      phraseKnown:
        "Wenn Ihre Wiederherstellungsphrase je auf einem Gerät angezeigt oder eingegeben wurde, während jemand anders es hatte, kennt diese Person die Phrase.",
    },
    failure: {
      notConfirmed:
        "Der Server hat nicht geantwortet. Wenn die Entfernung schon unterwegs war, kann sie noch ankommen. Sie wird abgeschlossen, wenn Sie das nächste Mal ein Gerät entfernen oder eine Sicherung hochladen.",
      changedMeanwhile:
        "Die Sicherung oder die Liste hat sich inzwischen geändert. Wenn die Entfernung schon unterwegs war, kann sie noch ankommen. Sie wird abgeschlossen, wenn Sie das nächste Mal ein Gerät entfernen oder eine Sicherung hochladen.",
      copyDeclined: "Die Sicherung wurde nicht ersetzt, und kein Gerät wurde entfernt.",
      copyDeclinedWaiting:
        "Die Sicherung wurde nicht ersetzt. Die frühere Entfernung bleibt offen, und dieses Gerät lädt keine Sicherung hoch, bis sie abgeschlossen ist.",
      thisDevice:
        "Dieses Gerät kann sich nicht selbst entfernen. Entfernen Sie es von einem anderen Gerät in der Liste aus.",
      listFull:
        "Die Geräteliste ist voll und nimmt keine Änderung mehr an. Daher lässt sich kein Gerät mehr daraus entfernen.",
      failed:
        "Das hat nicht geklappt. Lesen Sie die Liste erneut, um zu sehen, ob das Gerät entfernt wurde.",
    },
    phraseKey: {
      title: "Der Schlüssel für Ihre Wiederherstellungsphrase",
      body: "Ihre Wiederherstellungsphrase öffnet die Sicherung mit einem Schlüssel, den eines dieser Geräte an den Server geschickt hat. Wenn Sie dem Gerät, das ihn geschickt hat, nicht vertrauen, senden Sie den Schlüssel von diesem hier. Die Phrase bleibt gleich.",
      returnedTitle: "Ein früherer Schlüssel ist wieder auf dem Server",
      returnedBody:
        "Ihre Wiederherstellungsphrase öffnet die Sicherung mit einem Schlüssel auf dem Server. Dieses Gerät hatte den Schlüssel ersetzt, und jetzt zeigt der Server wieder den früheren. Vielleicht wurde der Server aus einer alten Kopie wiederhergestellt, oder jemand hat den alten Schlüssel zurückgelegt. Dann öffnet die Phrase die Sicherung möglicherweise nicht. Dieses Gerät kann seinen Schlüssel noch einmal senden. Ihr Tagebuch, die Sicherung und die Phrase bleiben, wie sie sind.",
      sendLabel: "Schlüssel von diesem Gerät senden",
      sent: "Der Schlüssel von diesem Gerät ist auf dem Server. Ihre Wiederherstellungsphrase öffnet die Sicherung damit.",
      notSupported: "Der Server unterstützt das noch nicht. Es wurde nichts geändert.",
      failed: "Der Schlüssel konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
      notice:
        "Der Server zeigt wieder einen früheren Schlüssel für Ihre Wiederherstellungsphrase. Öffnen Sie „Geräte dieses Kontos“, um zu sehen, was Sie tun können.",
    },
    afterJoin: "Liste ansehen und sie entfernen",
  },
  fr: {
    openLabel: "Appareils de ce compte",
    signInOnly:
      "Cela ne retire pas l'appareil de « Appareils de ce compte ». S'il y figure, il peut encore ouvrir la sauvegarde tant que vous ne l'y avez pas retiré.",
    openHint:
      "Voyez quels appareils peuvent ouvrir la sauvegarde et retirez celui que vous avez perdu ou que vous n'utilisez plus.",
    list: {
      intro: "Chaque appareil de cette liste peut ouvrir la sauvegarde du compte.",
      reading: "Lecture de la liste...",
      earlierList:
        "Le serveur n'a pas répondu. Voici la liste telle que cet appareil l'a vue la dernière fois, elle peut être dépassée.",
      thisDevice: "Cet appareil",
      firstPhrase: "A créé le compte, ou a été ajouté avec sa première phrase de récupération.",
      addedBy: "Ajouté par l'appareil %d.",
      addedByThis: "Ajouté par cet appareil.",
      addedByGone: "Ajouté par un appareil qui n'est plus dans la liste.",
      phraseBy: "Ajouté avec une phrase de récupération définie sur l'appareil %d.",
      phraseByThis: "Ajouté avec une phrase de récupération définie sur cet appareil.",
      phraseByGone:
        "Ajouté avec une phrase de récupération définie sur un appareil qui n'est plus dans la liste.",
      wrongKey:
        "Il a envoyé une mauvaise clé à cet appareil, la sauvegarde la plus récente ne s'ouvre donc pas ici. Retirez-le si vous ne lui faites pas confiance.",
      ownEarlierEntry:
        "Cet appareil peut aussi figurer une deuxième fois dans la liste, depuis l'époque où il n'avait pas encore été ajouté de nouveau. Si vous retirez cette entrée précédente, vous devrez peut-être vous reconnecter ici.",
      onlyThisDevice:
        "Aucun autre appareil n'est dans la liste. Si vous perdez celui-ci, seule la phrase de récupération pourra encore ouvrir la sauvegarde. Gardez-la à un endroit où vous la retrouverez.",
      addTitle: "Ajouter un autre appareil",
      addBody:
        "Sur l'autre appareil, ouvrez « Sauvegarde et sync », connectez-vous à ce compte et saisissez la phrase de récupération. Cet autre appareil demande alors les codes des appareils qui restent. Un appareil dont le code n'y est pas saisi est laissé de côté, celui-ci aussi. Le bouton affiche le code de cet appareil.",
      addFull:
        "La liste n'accepte plus aucun changement, aucun appareil ne peut donc y être ajouté. Les appareils de la liste gardent leur sauvegarde.",
      addFullLabel: "Voir ce qui est possible",
      removeLabel: "Retirer",
      removeNumberedLabel: "Retirer l'appareil %d",
      refreshLabel: "Relire la liste",
      closeLabel: "Fermer",
      failed: "La liste n'a pas pu être lue. Réessayez.",
    },
    waiting: {
      title: "Un retrait n'est pas terminé",
      body: "Vous l'avez confirmé plus tôt, et le serveur ne l'a pas encore accepté. Cet appareil n'envoie aucune sauvegarde tant qu'il n'est pas terminé. Il retire :",
      finishLabel: "Terminer le retrait",
    },
    openPhrase: {
      title: "La phrase de récupération est-elle bien la vôtre ?",
      body: "La phrase de récupération en vigueur a été définie sur un appareil qui n'est plus dans la liste. La personne qui l'a définie peut encore ouvrir la sauvegarde et rejoindre de nouveau le compte. Ce message reste ici jusqu'à ce que la phrase soit changée, ou jusqu'à ce que vous la saisissiez en confirmant l'avoir définie vous-même.",
      question: "Avez-vous défini cette phrase vous-même sur cet appareil-là ?",
      yes: "Oui",
      no: "Non, ou je ne sais plus",
      submitLabel: "Vérifier la phrase",
      settled: "La phrase est correcte et vous l'avez définie vous-même. Elle reste en vigueur.",
      deviceAuthPrompt: "Confirmez votre identité pour garder cette phrase de récupération",
      failed: "La phrase n'a pas pu être vérifiée. Réessayez.",
    },
    question: {
      title: "Retirer cet appareil ?",
      readFirst: "Lisez d'abord ceci. Rien n'est retiré avant votre confirmation.",
      effect:
        "Le compte reçoit une nouvelle clé, et l'appareil retiré ne peut pas ouvrir les sauvegardes faites avec elle. Cet appareil utilise la nouvelle clé dès maintenant, et chacun des autres dès qu'il l'a reçue. Le journal de l'appareil retiré y reste, tout comme ce qu'il a déjà ouvert.",
      signIn:
        "Retirer un appareil ne le déconnecte pas toujours du compte. Vous verrez ensuite ce que le serveur a répondu.",
      partners:
        "Retirer un appareil ne met pas fin à ce que vous partagez avec un partenaire. Cela s'arrête séparément, dans « Accès partenaire ».",
      deviceTitle: "Appareil à retirer",
      letInTitle: "Ces appareils restent-ils ?",
      letInHint:
        "Ils sont entrés dans le compte par l'appareil que vous retirez, ou par un appareil qui n'est plus dans la liste. Si vous n'avez pas ajouté l'un d'eux vous-même, il peut être à quelqu'un d'autre. Répondez pour chacun.",
      stays: "Il est à moi et reste",
      goes: "Le retirer aussi",
      phraseTitle: "La phrase de récupération",
      phraseSetBy: "La phrase de récupération en vigueur a été définie sur l'appareil %d.",
      phraseSetByGone:
        "La phrase de récupération en vigueur a été définie sur un appareil qui n'est plus dans la liste.",
      phraseRisk:
        "La personne qui l'a définie la connaît. Avec elle, on peut ouvrir la sauvegarde et rejoindre de nouveau le compte, même après ce retrait.",
      phraseQuestion: "Avez-vous défini cette phrase vous-même sur cet appareil-là ?",
      phraseOwnNow: "Oui, et je peux la saisir maintenant",
      phraseOwnLater: "Oui, mais je ne l'ai pas ici",
      phraseNotOwn: "Non, ou je ne sais plus",
      phraseLabel: "Phrase de récupération",
      phraseLater:
        "L'appareil est retiré maintenant et la phrase reste en vigueur pour l'instant. Tant qu'elle n'est pas changée, toute personne qui la connaît peut ouvrir la sauvegarde et rejoindre de nouveau le compte. La liste des appareils continue de vous le rappeler, et vous pouvez y changer la phrase.",
      phraseNoPlace:
        "La liste des appareils est presque pleine, la phrase ne pourrait donc plus être changée après ce retrait. Vous ne pouvez continuer que si la phrase est changée en même temps, ou si vous l'avez définie vous-même et la saisissez maintenant.",
      problems: {
        list_changed:
          "La liste des appareils a changé entre-temps. Regardez la nouvelle liste et répondez de nouveau.",
        devices_unanswered:
          "Votre réponse n'a pas été envoyée. Indiquez pour chaque appareil s'il reste.",
        phrase_unanswered:
          "Votre réponse n'a pas été envoyée. Répondez à la question sur la phrase de récupération.",
        phrase_wrong:
          "Votre réponse n'a pas été envoyée. Ce n'est pas la phrase de récupération en vigueur. Vérifiez les 12 mots.",
        phrase_not_own:
          "Votre réponse n'a pas été envoyée. La phrase est correcte, mais si vous ne l'avez pas définie vous-même, quelqu'un d'autre la connaît aussi, et il faut la changer.",
        no_place_to_change_later:
          "Votre réponse n'a pas été envoyée. La liste des appareils est presque pleine, la phrase ne peut donc pas être changée plus tard. Changez-la maintenant, ou saisissez-la si vous l'avez définie vous-même.",
      },
      openAnswers: "Pour continuer, répondez à toutes les questions ci-dessus.",
      continueLabel: "Continuer",
      working: "Retrait de l'appareil. Gardez l'application ouverte.",
    },
    confirm: {
      removes:
        "Ces appareils n'ouvriront pas les sauvegardes faites avec la nouvelle clé du compte :",
      phraseStays:
        "La phrase de récupération reste en vigueur. Toute personne qui la connaît peut encore ouvrir la sauvegarde et rejoindre de nouveau le compte.",
      question: "Retirer du compte ?",
      accept: "Retirer",
      deviceAuthPrompt: "Confirmez votre identité pour retirer un appareil du compte",
      failed: "Cela n'a pas fonctionné et rien n'a été confirmé. Réessayez.",
    },
    copy: {
      title: "Utiliser le journal de cet appareil comme sauvegarde ?",
      noEntries:
        "Le journal de cet appareil ne contient aucune entrée. Si vous continuez, la sauvegarde du compte sera vide. Si un autre appareil a encore le journal, annulez et faites-le là-bas.",
      isLost: "Le serveur n'a plus de sauvegarde de ce compte, alors qu'il y en avait une.",
      unusable: "La sauvegarde du serveur ne s'ouvre pas sur cet appareil.",
      wrongKeyFrom: "L'appareil suivant a envoyé une mauvaise clé pour elle :",
      earlierRemoval: "Cela concerne un retrait que vous avez confirmé plus tôt.",
      takesPlace:
        "Cette sauvegarde peut contenir plus d'entrées que cet appareil. Si vous continuez, le journal de cet appareil prend sa place, et les entrées présentes seulement dans la sauvegarde sont perdues.",
      kept: "Cet appareil garde l'ancienne sauvegarde pendant 14 jours. Elle reste verrouillée, et l'application n'a aucun moyen de l'ouvrir.",
      dropsKept:
        "Cet appareil garde déjà une autre ancienne sauvegarde, et il n'y a de place que pour une seule. Si vous continuez, celle-là est supprimée définitivement.",
      cancelKeeps: "Si vous annulez, aucun appareil n'est retiré et rien n'est remplacé.",
      cancelWaits:
        "Si vous annulez, le retrait reste en attente, et cet appareil n'envoie aucune sauvegarde tant qu'il n'est pas terminé.",
      acceptLabel: "Utiliser ce journal",
      confirm:
        "Le journal de cet appareil devient la sauvegarde du compte. Les entrées présentes seulement dans l'ancienne sauvegarde sont perdues. Continuer ?",
      confirmNoEntries:
        "Le journal de cet appareil ne contient aucune entrée, la sauvegarde du compte sera donc vide. Continuer ?",
      deviceAuthPrompt: "Confirmez votre identité pour remplacer la sauvegarde du compte",
    },
    result: {
      title: "Le retrait est terminé",
      removed: "Retirés de la liste :",
      alreadyGone:
        "L'appareil choisi n'était plus dans la liste. Un autre appareil l'avait retiré.",
      kept: "L'appareil choisi reste dans la liste. Un retrait que vous aviez confirmé plus tôt vient de se terminer.",
      sessionsEnded:
        "Le serveur a mis fin aux connexions qu'il connaissait pour les appareils retirés. Une connexion qu'il ne relie à aucun appareil peut être encore ouverte. Si quelqu'un d'autre peut connaître votre mot de passe, changez-le.",
      sessionsNeedCredentials:
        "Le serveur demande votre mot de passe et un code avant de mettre fin à la connexion d'un appareil retiré. D'ici là, cet appareil peut rester connecté.",
      sessionsUnknown:
        "Le serveur n'a pas indiqué si un appareil retiré est encore connecté. Redemandez quand vous serez en ligne.",
      sessionsLeftOpen:
        "Un appareil retiré est peut-être encore connecté. Sous « Appareils », sur cet écran, vous pouvez voir quels appareils se sont connectés et en retirer un.",
      askAgainLabel: "Redemander au serveur",
      stepUpExplanation:
        "Saisissez le mot de passe de votre compte et un code actuel pour mettre fin à la connexion de l'appareil retiré.",
      openPhrase:
        "La phrase de récupération en vigueur a été définie sur un appareil qui n'est plus dans la liste. Toute personne qui la connaît peut encore ouvrir la sauvegarde et rejoindre de nouveau le compte, il faut donc la changer.",
      usedOwnDiary: "Le journal de cet appareil est maintenant la sauvegarde du compte.",
      openEverywhere:
        "Ouvrez maintenant l'application sur chaque appareil qui reste, pour qu'il reçoive la nouvelle clé. D'ici là, un serveur malhonnête pourrait cacher ce changement à un tel appareil, et les personnes à qui vous avez retiré l'accès pourraient encore ouvrir les sauvegardes qu'il crée.",
      phraseKnown:
        "Si votre phrase de récupération a un jour été affichée ou saisie sur un appareil alors que quelqu'un d'autre l'avait, cette personne connaît la phrase.",
    },
    failure: {
      notConfirmed:
        "Le serveur n'a pas répondu. Si le retrait était déjà parti, il peut encore arriver. Il se terminera la prochaine fois que vous retirerez un appareil ou enverrez une sauvegarde.",
      changedMeanwhile:
        "La sauvegarde ou la liste a changé entre-temps. Si le retrait était déjà parti, il peut encore arriver. Il se terminera la prochaine fois que vous retirerez un appareil ou enverrez une sauvegarde.",
      copyDeclined: "La sauvegarde n'a pas été remplacée, et aucun appareil n'a été retiré.",
      copyDeclinedWaiting:
        "La sauvegarde n'a pas été remplacée. Le retrait précédent reste en attente, et cet appareil n'envoie aucune sauvegarde tant qu'il n'est pas terminé.",
      thisDevice:
        "Cet appareil ne peut pas se retirer lui-même. Retirez-le depuis un autre appareil de la liste.",
      listFull:
        "La liste des appareils est pleine et n'accepte plus de changement, aucun appareil ne peut donc plus en être retiré.",
      failed:
        "Cela n'a pas fonctionné. Relisez la liste pour voir si l'appareil a été retiré.",
    },
    phraseKey: {
      title: "La clé de votre phrase de récupération",
      body: "Votre phrase de récupération ouvre la sauvegarde avec une clé que l'un de ces appareils a envoyée au serveur. Si vous ne faites pas confiance à l'appareil qui l'a envoyée, envoyez la clé depuis celui-ci. La phrase reste la même.",
      returnedTitle: "Une ancienne clé est revenue sur le serveur",
      returnedBody:
        "Votre phrase de récupération ouvre la sauvegarde avec une clé qui se trouve sur le serveur. Cet appareil avait remplacé cette clé, et le serveur montre de nouveau l'ancienne. Le serveur a peut-être été restauré à partir d'une ancienne copie, ou quelqu'un a remis l'ancienne clé. La phrase pourrait alors ne pas ouvrir la sauvegarde. Cet appareil peut envoyer sa clé une nouvelle fois. Votre journal, la sauvegarde et la phrase restent tels quels.",
      sendLabel: "Envoyer la clé depuis cet appareil",
      sent: "La clé de cet appareil est sur le serveur. Votre phrase de récupération ouvre la sauvegarde avec elle.",
      notSupported: "Le serveur ne permet pas encore cela. Rien n'a été modifié.",
      failed: "La clé n'a pas pu être envoyée. Réessayez.",
      notice:
        "Le serveur montre de nouveau une ancienne clé pour votre phrase de récupération. Ouvrez « Appareils de ce compte » pour voir ce que vous pouvez faire.",
    },
    afterJoin: "Voir la liste et les retirer",
  },
  it: {
    openLabel: "Dispositivi di questo account",
    signInOnly:
      "Così il dispositivo non viene tolto da «Dispositivi di questo account». Se è in quell'elenco, può ancora aprire il backup finché non lo rimuovi lì.",
    openHint:
      "Guarda quali dispositivi possono aprire il backup e rimuovi quello che hai perso o che non usi più.",
    list: {
      intro: "Ogni dispositivo di questo elenco può aprire il backup dell'account.",
      reading: "Lettura dell'elenco...",
      earlierList:
        "Il server non ha risposto. Questo è l'elenco come questo dispositivo l'ha visto l'ultima volta e può non essere aggiornato.",
      thisDevice: "Questo dispositivo",
      firstPhrase:
        "Ha creato l'account o è stato aggiunto con la sua prima frase di recupero.",
      addedBy: "Aggiunto dal dispositivo %d.",
      addedByThis: "Aggiunto da questo dispositivo.",
      addedByGone: "Aggiunto da un dispositivo che non è più nell'elenco.",
      phraseBy: "Aggiunto con una frase di recupero impostata sul dispositivo %d.",
      phraseByThis: "Aggiunto con una frase di recupero impostata su questo dispositivo.",
      phraseByGone:
        "Aggiunto con una frase di recupero impostata su un dispositivo che non è più nell'elenco.",
      wrongKey:
        "Ha inviato a questo dispositivo una chiave sbagliata, quindi il backup più recente qui non si apre. Rimuovilo se non ti fidi.",
      ownEarlierEntry:
        "Questo dispositivo può comparire nell'elenco anche una seconda volta, da prima che venisse aggiunto di nuovo. Se rimuovi quella voce precedente, potresti dover accedere di nuovo qui.",
      onlyThisDevice:
        "Nell'elenco non c'è nessun altro dispositivo. Se perdi questo, solo la frase di recupero potrà ancora aprire il backup. Conservala dove puoi ritrovarla.",
      addTitle: "Aggiungi un altro dispositivo",
      addBody:
        "Sull'altro dispositivo apri «Backup & sync», accedi a questo account e inserisci la frase di recupero. Quel dispositivo chiede poi i codici dei dispositivi che restano. Un dispositivo il cui codice non viene inserito lì resta fuori, anche questo. Il pulsante mostra il codice di questo dispositivo.",
      addFull:
        "L'elenco non accetta più modifiche, quindi non si può aggiungere nessun dispositivo. I dispositivi nell'elenco mantengono il loro backup.",
      addFullLabel: "Vedi che cosa si può fare",
      removeLabel: "Rimuovi",
      removeNumberedLabel: "Rimuovi il dispositivo %d",
      refreshLabel: "Leggi di nuovo l'elenco",
      closeLabel: "Chiudi",
      failed: "Non è stato possibile leggere l'elenco. Riprova.",
    },
    waiting: {
      title: "Una rimozione non è finita",
      body: "L'hai confermata prima e il server non l'ha ancora accettata. Finché non è finita, questo dispositivo non carica alcun backup. Rimuove:",
      finishLabel: "Finisci la rimozione",
    },
    openPhrase: {
      title: "La frase di recupero è davvero tua?",
      body: "La frase di recupero in uso è stata impostata su un dispositivo che non è più nell'elenco. Chi l'ha impostata può ancora aprire il backup ed entrare di nuovo nell'account. Questo avviso resta qui finché la frase non viene cambiata, o finché non la scrivi e dici che l'hai impostata tu.",
      question: "Hai impostato tu questa frase su quel dispositivo?",
      yes: "Sì",
      no: "No, o non ne ho la certezza",
      submitLabel: "Controlla la frase",
      settled: "La frase è giusta e l'hai impostata tu. Resta in uso.",
      deviceAuthPrompt: "Conferma la tua identità per mantenere questa frase di recupero",
      failed: "Non è stato possibile controllare la frase. Riprova.",
    },
    question: {
      title: "Rimuovere questo dispositivo?",
      readFirst: "Leggi prima questo. Non viene rimosso nulla prima della tua conferma.",
      effect:
        "L'account riceve una nuova chiave, e il dispositivo rimosso non può aprire i backup creati con quella. Questo dispositivo usa la nuova chiave da subito, e ciascuno degli altri appena l'ha ricevuta. Il diario sul dispositivo rimosso resta lì, e così tutto ciò che ha già aperto.",
      signIn:
        "Rimuovere un dispositivo non sempre lo disconnette dall'account. Dopo vedrai che cosa ha risposto il server.",
      partners:
        "Rimuovere un dispositivo non mette fine a ciò che condividi con un partner. Quello si termina a parte, in «Accesso partner».",
      deviceTitle: "Dispositivo da rimuovere",
      letInTitle: "Questi dispositivi restano?",
      letInHint:
        "Sono entrati nell'account tramite il dispositivo che stai rimuovendo, o tramite uno che non è più nell'elenco. Se non hai aggiunto tu uno di essi, può essere di qualcun altro. Rispondi per ciascuno.",
      stays: "È mio e resta",
      goes: "Rimuovi anche questo",
      phraseTitle: "La frase di recupero",
      phraseSetBy: "La frase di recupero in uso è stata impostata sul dispositivo %d.",
      phraseSetByGone:
        "La frase di recupero in uso è stata impostata su un dispositivo che non è più nell'elenco.",
      phraseRisk:
        "Chi l'ha impostata la conosce. Con quella può aprire il backup ed entrare di nuovo nell'account, anche dopo questa rimozione.",
      phraseQuestion: "Hai impostato tu questa frase su quel dispositivo?",
      phraseOwnNow: "Sì, e posso scriverla ora",
      phraseOwnLater: "Sì, ma non ce l'ho qui",
      phraseNotOwn: "No, o non ne ho la certezza",
      phraseLabel: "Frase di recupero",
      phraseLater:
        "Il dispositivo viene rimosso ora e la frase per il momento resta in uso. Finché non viene cambiata, chi la conosce può ancora aprire il backup ed entrare di nuovo. L'elenco dei dispositivi continuerà a ricordartelo, e lì puoi cambiare la frase.",
      phraseNoPlace:
        "L'elenco dei dispositivi è quasi pieno, quindi dopo questa rimozione la frase non si potrebbe più cambiare. Puoi continuare solo se la frase viene cambiata insieme alla rimozione, o se l'hai impostata tu e la scrivi ora.",
      problems: {
        list_changed:
          "Nel frattempo l'elenco dei dispositivi è cambiato. Guarda il nuovo elenco e rispondi di nuovo.",
        devices_unanswered:
          "La tua risposta non è stata inviata. Indica per ogni dispositivo se resta.",
        phrase_unanswered:
          "La tua risposta non è stata inviata. Rispondi alla domanda sulla frase di recupero.",
        phrase_wrong:
          "La tua risposta non è stata inviata. Questa non è la frase di recupero in uso. Controlla tutte le 12 parole.",
        phrase_not_own:
          "La tua risposta non è stata inviata. La frase è giusta, ma se non l'hai impostata tu la conosce anche qualcun altro, e va cambiata.",
        no_place_to_change_later:
          "La tua risposta non è stata inviata. L'elenco dei dispositivi è quasi pieno, quindi la frase non si può cambiare più tardi. Cambiala ora, o scrivila se l'hai impostata tu.",
      },
      openAnswers: "Per continuare, rispondi a tutte le domande qui sopra.",
      continueLabel: "Continua",
      working: "Rimozione del dispositivo. Tieni aperta l'app.",
    },
    confirm: {
      removes: "Questi dispositivi non apriranno i backup creati con la nuova chiave dell'account:",
      phraseStays:
        "La frase di recupero resta in uso. Chi la conosce può ancora aprire il backup ed entrare di nuovo.",
      question: "Rimuovere dall'account?",
      accept: "Rimuovi",
      deviceAuthPrompt: "Conferma la tua identità per rimuovere un dispositivo dall'account",
      failed: "Non ha funzionato e non è stato confermato nulla. Riprova.",
    },
    copy: {
      title: "Usare il diario di questo dispositivo come backup?",
      noEntries:
        "Il diario su questo dispositivo non contiene voci. Se continui, il backup dell'account sarà vuoto. Se un altro dispositivo ha ancora il diario, annulla e fallo da lì.",
      isLost: "Il server non ha più un backup di questo account, anche se prima c'era.",
      unusable: "Il backup sul server non si apre su questo dispositivo.",
      wrongKeyFrom: "Il dispositivo seguente ha inviato una chiave sbagliata per il backup:",
      earlierRemoval: "Questo riguarda una rimozione che hai confermato prima.",
      takesPlace:
        "Quel backup può contenere più voci di questo dispositivo. Se continui, il diario su questo dispositivo ne prende il posto e le voci che erano solo nel backup vanno perse.",
      kept: "Questo dispositivo conserva il vecchio backup per 14 giorni. Resta chiuso e l'app non ha modo di aprirlo.",
      dropsKept:
        "Questo dispositivo conserva già un altro vecchio backup e c'è posto per uno solo. Se continui, quello precedente viene eliminato per sempre.",
      cancelKeeps: "Se annulli, nessun dispositivo viene rimosso e non viene sostituito nulla.",
      cancelWaits:
        "Se annulli, la rimozione resta in sospeso e questo dispositivo non carica alcun backup finché non è finita.",
      acceptLabel: "Usa questo diario",
      confirm:
        "Il diario su questo dispositivo diventa il backup dell'account. Le voci che erano solo nel vecchio backup vanno perse. Continuare?",
      confirmNoEntries:
        "Il diario su questo dispositivo non contiene voci, quindi il backup dell'account sarà vuoto. Continuare?",
      deviceAuthPrompt: "Conferma la tua identità per sostituire il backup dell'account",
    },
    result: {
      title: "La rimozione è finita",
      removed: "Rimossi dall'elenco:",
      alreadyGone:
        "Il dispositivo scelto non era più nell'elenco. Lo aveva rimosso un altro dispositivo.",
      kept: "Il dispositivo scelto resta nell'elenco. Ora è finita una rimozione che avevi confermato prima.",
      sessionsEnded:
        "Il server ha chiuso gli accessi che conosceva per i dispositivi rimossi. Un accesso che non collega a un dispositivo può essere ancora aperto. Se qualcun altro può conoscere la tua password, cambiala.",
      sessionsNeedCredentials:
        "Il server chiede la tua password e un codice prima di chiudere l'accesso di un dispositivo rimosso. Fino ad allora quel dispositivo può restare connesso.",
      sessionsUnknown:
        "Il server non ha detto se un dispositivo rimosso è ancora connesso. Chiedi di nuovo quando hai la connessione.",
      sessionsLeftOpen:
        "Un dispositivo rimosso potrebbe essere ancora connesso. In «Dispositivi», in questa schermata, puoi vedere quali dispositivi hanno eseguito l'accesso e rimuoverne uno.",
      askAgainLabel: "Chiedi di nuovo al server",
      stepUpExplanation:
        "Inserisci la password del tuo account e un codice attuale per chiudere l'accesso del dispositivo rimosso.",
      openPhrase:
        "La frase di recupero in uso è stata impostata su un dispositivo che non è più nell'elenco. Chi la conosce può ancora aprire il backup ed entrare di nuovo, quindi va cambiata.",
      usedOwnDiary: "Il diario su questo dispositivo è ora il backup dell'account.",
      openEverywhere:
        "Ora apri l'app su ogni dispositivo che resta, così riceve la nuova chiave. Fino ad allora un server disonesto potrebbe nascondere questa modifica a uno di questi dispositivi, e le persone a cui hai tolto l'accesso potrebbero ancora aprire i backup che crea.",
      phraseKnown:
        "Se la tua frase di recupero è mai stata mostrata o scritta su un dispositivo mentre lo aveva un'altra persona, quella persona la conosce.",
    },
    failure: {
      notConfirmed:
        "Il server non ha risposto. Se la rimozione era già partita, può ancora arrivare. Verrà completata la prossima volta che rimuovi un dispositivo o carichi un backup.",
      changedMeanwhile:
        "Nel frattempo il backup o l'elenco è cambiato. Se la rimozione era già partita, può ancora arrivare. Verrà completata la prossima volta che rimuovi un dispositivo o carichi un backup.",
      copyDeclined: "Il backup non è stato sostituito e nessun dispositivo è stato rimosso.",
      copyDeclinedWaiting:
        "Il backup non è stato sostituito. La rimozione precedente resta in sospeso e questo dispositivo non carica alcun backup finché non è finita.",
      thisDevice:
        "Questo dispositivo non può rimuovere se stesso. Rimuovilo da un altro dispositivo dell'elenco.",
      listFull:
        "L'elenco dei dispositivi è pieno e non accetta altre modifiche, quindi non è più possibile rimuovere un dispositivo.",
      failed:
        "Non ha funzionato. Leggi di nuovo l'elenco per vedere se il dispositivo è stato rimosso.",
    },
    phraseKey: {
      title: "La chiave per la tua frase di recupero",
      body: "La tua frase di recupero apre il backup con una chiave che uno di questi dispositivi ha inviato al server. Se non ti fidi del dispositivo che l'ha inviata, invia la chiave da questo. La frase resta la stessa.",
      returnedTitle: "Sul server è tornata una chiave precedente",
      returnedBody:
        "La tua frase di recupero apre il backup con una chiave che si trova sul server. Questo dispositivo aveva sostituito quella chiave, e ora il server mostra di nuovo la precedente. Forse il server è stato ripristinato da una vecchia copia, oppure qualcuno ha rimesso la vecchia chiave. In quel caso la frase potrebbe non aprire il backup. Questo dispositivo può inviare di nuovo la sua chiave. Il diario, il backup e la frase restano come sono.",
      sendLabel: "Invia la chiave da questo dispositivo",
      sent: "La chiave di questo dispositivo è sul server. La tua frase di recupero apre il backup con questa chiave.",
      notSupported: "Il server non lo supporta ancora. Non è stato modificato nulla.",
      failed: "Non è stato possibile inviare la chiave. Riprova.",
      notice:
        "Il server mostra di nuovo una chiave precedente per la tua frase di recupero. Apri «Dispositivi di questo account» per vedere che cosa puoi fare.",
    },
    afterJoin: "Guarda l'elenco e rimuovili",
  },
  da: {
    openLabel: "Enheder på denne konto",
    signInOnly:
      "Det fjerner ikke enheden fra “Enheder på denne konto”. Står den der, kan den stadig åbne backuppen, indtil du fjerner den der.",
    openHint:
      "Se, hvilke enheder der kan åbne backuppen, og fjern en, du har mistet eller ikke bruger længere.",
    list: {
      intro: "Alle enheder på denne liste kan åbne kontoens backup.",
      reading: "Læser listen...",
      earlierList:
        "Serveren svarede ikke. Dette er listen, som denne enhed sidst så den, og den kan være forældet.",
      thisDevice: "Denne enhed",
      firstPhrase:
        "Oprettede kontoen eller blev føjet til med kontoens første gendannelsesfrase.",
      addedBy: "Tilføjet af enhed %d.",
      addedByThis: "Tilføjet af denne enhed.",
      addedByGone: "Tilføjet af en enhed, der ikke længere er på listen.",
      phraseBy: "Tilføjet med en gendannelsesfrase, der blev valgt på enhed %d.",
      phraseByThis: "Tilføjet med en gendannelsesfrase, der blev valgt på denne enhed.",
      phraseByGone:
        "Tilføjet med en gendannelsesfrase, der blev valgt på en enhed, som ikke længere er på listen.",
      wrongKey:
        "Den har sendt denne enhed en forkert nøgle, så den nyeste backup kan ikke åbnes her. Fjern den, hvis du ikke stoler på den.",
      ownEarlierEntry:
        "Denne enhed kan også stå på listen en gang til, fra før den blev tilføjet igen. Hvis du fjerner den tidligere post, skal du måske logge ind igen her.",
      onlyThisDevice:
        "Der er ingen andre enheder på listen. Hvis du mister denne, kan kun gendannelsesfrasen stadig åbne backuppen. Opbevar den, hvor du kan finde den igen.",
      addTitle: "Tilføj en anden enhed",
      addBody:
        "Åbn “Backup og synkronisering” på den anden enhed, log ind på denne konto, og indtast gendannelsesfrasen. Den enhed beder så om koderne for de enheder, der bliver. En enhed, hvis kode ikke indtastes dér, bliver udeladt, også denne. Knappen viser denne enheds kode.",
      addFull:
        "Listen tager ikke imod flere ændringer, så der kan ikke tilføjes nogen enhed. Enhederne på listen beholder deres backup.",
      addFullLabel: "Se, hvad der kan gøres",
      removeLabel: "Fjern",
      removeNumberedLabel: "Fjern enhed %d",
      refreshLabel: "Læs listen igen",
      closeLabel: "Luk",
      failed: "Listen kunne ikke læses. Prøv igen.",
    },
    waiting: {
      title: "En fjernelse er ikke færdig",
      body: "Du har bekræftet den tidligere, og serveren har ikke accepteret den endnu. Denne enhed uploader ingen backup, før den er færdig. Den fjerner:",
      finishLabel: "Gør fjernelsen færdig",
    },
    openPhrase: {
      title: "Er gendannelsesfrasen virkelig din?",
      body: "Den gældende gendannelsesfrase blev valgt på en enhed, der ikke længere er på listen. Den, der valgte den, kan stadig åbne backuppen og komme ind på kontoen igen. Dette bliver stående, indtil frasen er ændret, eller indtil du indtaster den og siger, at du selv har valgt den.",
      question: "Har du selv valgt denne frase på den enhed?",
      yes: "Ja",
      no: "Nej, eller jeg er ikke sikker",
      submitLabel: "Kontrollér frasen",
      settled: "Frasen er rigtig, og du har selv valgt den. Den gælder fortsat.",
      deviceAuthPrompt: "Bekræft, at det er dig, for at beholde denne gendannelsesfrase",
      failed: "Frasen kunne ikke kontrolleres. Prøv igen.",
    },
    question: {
      title: "Fjern denne enhed?",
      readFirst: "Læs dette først. Intet fjernes, før du bekræfter.",
      effect:
        "Kontoen får en ny nøgle, og den fjernede enhed kan ikke åbne backupper, der laves med den. Denne enhed bruger den nye nøgle fra nu af, og hver af de andre, så snart den har fået den. Dagbogen på den fjernede enhed bliver liggende, og det gør alt, den allerede har åbnet, også.",
      signIn:
        "En enhed bliver ikke altid logget ud af kontoen, når den fjernes. Bagefter ser du, hvad serveren svarede.",
      partners:
        "At fjerne en enhed stopper ikke det, du deler med en partner. Det stopper du for sig under “Partneradgang”.",
      deviceTitle: "Enhed, der skal fjernes",
      letInTitle: "Skal disse enheder blive?",
      letInHint:
        "De kom ind på kontoen gennem den enhed, du fjerner, eller gennem en, der ikke længere er på listen. Hvis du ikke selv har tilføjet en enhed, kan den tilhøre en anden. Svar for hver enkelt.",
      stays: "Den er min og bliver",
      goes: "Fjern den også",
      phraseTitle: "Gendannelsesfrasen",
      phraseSetBy: "Den gældende gendannelsesfrase blev valgt på enhed %d.",
      phraseSetByGone:
        "Den gældende gendannelsesfrase blev valgt på en enhed, der ikke længere er på listen.",
      phraseRisk:
        "Den, der valgte den, kender den. Med den kan man åbne backuppen og komme ind på kontoen igen, også efter denne fjernelse.",
      phraseQuestion: "Har du selv valgt denne frase på den enhed?",
      phraseOwnNow: "Ja, og jeg kan indtaste den nu",
      phraseOwnLater: "Ja, men jeg har den ikke her",
      phraseNotOwn: "Nej, eller jeg er ikke sikker",
      phraseLabel: "Gendannelsesfrase",
      phraseLater:
        "Enheden fjernes nu, og frasen gælder indtil videre. Indtil den er ændret, kan den, der kender den, stadig åbne backuppen og komme ind igen. Listen over enheder bliver ved med at minde dig om det, og der kan du skifte frasen.",
      phraseNoPlace:
        "Listen over enheder er næsten fuld, så frasen kunne ikke ændres efter denne fjernelse. Du kan kun gå videre, hvis frasen skiftes sammen med den, eller hvis du selv har valgt frasen og indtaster den nu.",
      problems: {
        list_changed:
          "Listen over enheder er ændret i mellemtiden. Se den nye liste, og svar igen.",
        devices_unanswered: "Dit svar blev ikke sendt. Angiv for hver enhed, om den bliver.",
        phrase_unanswered:
          "Dit svar blev ikke sendt. Svar på spørgsmålet om gendannelsesfrasen.",
        phrase_wrong:
          "Dit svar blev ikke sendt. Det er ikke den gældende gendannelsesfrase. Kontrollér alle 12 ord.",
        phrase_not_own:
          "Dit svar blev ikke sendt. Frasen er rigtig, men hvis du ikke selv har valgt den, kender en anden den også, og så skal den ændres.",
        no_place_to_change_later:
          "Dit svar blev ikke sendt. Listen over enheder er næsten fuld, så frasen kan ikke ændres senere. Skift den nu, eller indtast den, hvis du selv har valgt den.",
      },
      openAnswers: "Svar på alle spørgsmål ovenfor for at gå videre.",
      continueLabel: "Fortsæt",
      working: "Fjerner enheden. Hold appen åben.",
    },
    confirm: {
      removes: "Disse enheder kan ikke åbne backupper, der laves med kontoens nye nøgle:",
      phraseStays:
        "Gendannelsesfrasen gælder fortsat. Den, der kender den, kan stadig åbne backuppen og komme ind igen.",
      question: "Fjern fra kontoen?",
      accept: "Fjern",
      deviceAuthPrompt: "Bekræft, at det er dig, for at fjerne en enhed fra kontoen",
      failed: "Det lykkedes ikke, og intet blev bekræftet. Prøv igen.",
    },
    copy: {
      title: "Brug dagbogen på denne enhed som backup?",
      noEntries:
        "Der er ingen registreringer i dagbogen på denne enhed. Hvis du går videre, bliver kontoens backup tom. Hvis en anden enhed stadig har dagbogen, så annuller, og gør det der.",
      isLost: "Serveren har ikke længere en backup af denne konto, selv om der var en.",
      unusable: "Backuppen på serveren kan ikke åbnes på denne enhed.",
      wrongKeyFrom: "Følgende enhed har sendt en forkert nøgle til den:",
      earlierRemoval: "Dette hører til en fjernelse, du har bekræftet tidligere.",
      takesPlace:
        "Den backup kan have flere registreringer end denne enhed. Hvis du går videre, tager dagbogen på denne enhed dens plads, og registreringer, der kun var i backuppen, går tabt.",
      kept: "Denne enhed gemmer den gamle backup i 14 dage. Den forbliver låst, og appen har ingen måde at åbne den på.",
      dropsKept:
        "Denne enhed gemmer allerede en anden gammel backup, og der er kun plads til én. Hvis du går videre, slettes den tidligere for altid.",
      cancelKeeps: "Hvis du annullerer, fjernes ingen enhed, og intet erstattes.",
      cancelWaits:
        "Hvis du annullerer, venter fjernelsen fortsat, og denne enhed uploader ingen backup, før den er færdig.",
      acceptLabel: "Brug denne dagbog",
      confirm:
        "Dagbogen på denne enhed bliver kontoens backup. Registreringer, der kun var i den gamle backup, går tabt. Vil du fortsætte?",
      confirmNoEntries:
        "Der er ingen registreringer i dagbogen på denne enhed, så kontoens backup bliver tom. Vil du fortsætte?",
      deviceAuthPrompt: "Bekræft, at det er dig, for at erstatte kontoens backup",
    },
    result: {
      title: "Fjernelsen er færdig",
      removed: "Fjernet fra listen:",
      alreadyGone:
        "Den valgte enhed var ikke længere på listen. En anden enhed havde fjernet den.",
      kept: "Den valgte enhed bliver på listen. En fjernelse, som du har bekræftet tidligere, er nu færdig.",
      sessionsEnded:
        "Serveren har afsluttet de login, den kendte for de fjernede enheder. Et login, som den ikke knytter til en enhed, kan stadig være åbent. Hvis en anden kan kende din adgangskode, så skift den.",
      sessionsNeedCredentials:
        "Serveren beder om din adgangskode og en kode, før den afslutter en fjernet enheds login. Indtil da kan enheden forblive logget ind.",
      sessionsUnknown:
        "Serveren sagde ikke, om en fjernet enhed stadig er logget ind. Spørg igen, når du er online.",
      sessionsLeftOpen:
        "En fjernet enhed er måske stadig logget ind. Under “Enheder” på denne skærm kan du se, hvilke enheder der har logget ind, og fjerne en af dem.",
      askAgainLabel: "Spørg serveren igen",
      stepUpExplanation:
        "Indtast adgangskoden til din konto og en aktuel kode for at afslutte den fjernede enheds login.",
      openPhrase:
        "Den gældende gendannelsesfrase blev valgt på en enhed, der ikke længere er på listen. Den, der kender den, kan stadig åbne backuppen og komme ind igen, så den skal ændres.",
      usedOwnDiary: "Dagbogen på denne enhed er nu kontoens backup.",
      openEverywhere:
        "Åbn nu appen på hver enhed, der bliver, så den får den nye nøgle. Indtil da kan en uærlig server skjule denne ændring for sådan en enhed, og dem, du har lukket ude, kan så stadig åbne de backupper, den laver.",
      phraseKnown:
        "Hvis din gendannelsesfrase nogensinde er blevet vist eller indtastet på en enhed, mens en anden havde den, kender den person frasen.",
    },
    failure: {
      notConfirmed:
        "Serveren svarede ikke. Hvis fjernelsen allerede var på vej, kan den stadig nå frem. Den gøres færdig, næste gang du fjerner en enhed eller uploader en backup.",
      changedMeanwhile:
        "Backuppen eller listen er ændret i mellemtiden. Hvis fjernelsen allerede var på vej, kan den stadig nå frem. Den gøres færdig, næste gang du fjerner en enhed eller uploader en backup.",
      copyDeclined: "Backuppen blev ikke erstattet, og ingen enhed blev fjernet.",
      copyDeclinedWaiting:
        "Backuppen blev ikke erstattet. Den tidligere fjernelse venter fortsat, og denne enhed uploader ingen backup, før den er færdig.",
      thisDevice:
        "Denne enhed kan ikke fjerne sig selv. Fjern den fra en anden enhed på listen.",
      listFull:
        "Listen over enheder er fuld og tager ikke imod flere ændringer, så ingen enhed kan fjernes fra den længere.",
      failed: "Det lykkedes ikke. Læs listen igen for at se, om enheden blev fjernet.",
    },
    phraseKey: {
      title: "Nøglen til din gendannelsesfrase",
      body: "Din gendannelsesfrase åbner backuppen med en nøgle, som en af disse enheder har sendt til serveren. Hvis du ikke stoler på den enhed, der sendte den, kan du sende nøglen fra denne enhed. Frasen forbliver den samme.",
      returnedTitle: "En tidligere nøgle er tilbage på serveren",
      returnedBody:
        "Din gendannelsesfrase åbner backuppen med en nøgle på serveren. Denne enhed havde udskiftet nøglen, og nu viser serveren den tidligere igen. Serveren kan være gendannet fra en gammel kopi, eller nogen kan have lagt den gamle nøgle tilbage. Så kan frasen måske ikke åbne backuppen. Denne enhed kan sende sin nøgle igen. Din dagbog, backuppen og frasen forbliver, som de er.",
      sendLabel: "Send nøglen fra denne enhed",
      sent: "Nøglen fra denne enhed er på serveren. Din gendannelsesfrase åbner backuppen med den.",
      notSupported: "Serveren understøtter ikke dette endnu. Intet blev ændret.",
      failed: "Nøglen kunne ikke sendes. Prøv igen.",
      notice:
        "Serveren viser igen en tidligere nøgle til din gendannelsesfrase. Åbn “Enheder på denne konto” for at se, hvad du kan gøre.",
    },
    afterJoin: "Se listen, og fjern dem",
  },
  ms: {
    openLabel: "Peranti dalam akaun ini",
    signInOnly:
      "Ini tidak membuang peranti daripada “Peranti dalam akaun ini”. Jika ia tersenarai di sana, ia masih boleh membuka sandaran sehingga anda membuangnya di sana.",
    openHint:
      "Lihat peranti yang boleh membuka sandaran, dan buang peranti yang hilang atau tidak lagi anda gunakan.",
    list: {
      intro: "Setiap peranti dalam senarai ini boleh membuka sandaran akaun.",
      reading: "Membaca senarai...",
      earlierList:
        "Pelayan tidak menjawab. Ini senarai seperti yang terakhir dilihat oleh peranti ini, dan mungkin sudah lapuk.",
      thisDevice: "Peranti ini",
      firstPhrase:
        "Menyediakan akaun ini, atau ditambahkan dengan frasa pemulihan pertamanya.",
      addedBy: "Ditambahkan oleh peranti %d.",
      addedByThis: "Ditambahkan oleh peranti ini.",
      addedByGone: "Ditambahkan oleh peranti yang tiada lagi dalam senarai.",
      phraseBy: "Ditambahkan dengan frasa pemulihan yang ditetapkan pada peranti %d.",
      phraseByThis: "Ditambahkan dengan frasa pemulihan yang ditetapkan pada peranti ini.",
      phraseByGone:
        "Ditambahkan dengan frasa pemulihan yang ditetapkan pada peranti yang tiada lagi dalam senarai.",
      wrongKey:
        "Ia menghantar kunci yang salah kepada peranti ini, jadi sandaran terbaharu tidak dapat dibuka di sini. Buang peranti itu jika anda tidak mempercayainya.",
      ownEarlierEntry:
        "Peranti ini juga mungkin berada dalam senarai buat kali kedua, dari masa sebelum ia ditambahkan semula. Jika anda membuang entri terdahulu itu, anda mungkin perlu log masuk semula di sini.",
      onlyThisDevice:
        "Tiada peranti lain dalam senarai. Jika anda kehilangan peranti ini, hanya frasa pemulihan masih boleh membuka sandaran. Simpan frasa itu di tempat yang anda boleh temui.",
      addTitle: "Tambah peranti lain",
      addBody:
        "Pada peranti yang satu lagi, buka “Sandaran & segerak”, log masuk ke akaun ini dan masukkan frasa pemulihan. Peranti itu kemudian meminta kod peranti yang kekal. Peranti yang kodnya tidak dimasukkan di sana akan ditinggalkan, termasuk peranti ini. Butang ini menunjukkan kod peranti ini.",
      addFull:
        "Senarai itu tidak menerima perubahan lagi, jadi tiada peranti boleh ditambahkan. Peranti dalam senarai mengekalkan sandarannya.",
      addFullLabel: "Lihat apa yang boleh dilakukan",
      removeLabel: "Buang",
      removeNumberedLabel: "Buang peranti %d",
      refreshLabel: "Baca senarai sekali lagi",
      closeLabel: "Tutup",
      failed: "Senarai tidak dapat dibaca. Sila cuba lagi.",
    },
    waiting: {
      title: "Satu pembuangan belum selesai",
      body: "Anda mengesahkannya sebelum ini, dan pelayan belum menerimanya. Peranti ini tidak memuat naik sandaran selagi ia belum selesai. Ia membuang:",
      finishLabel: "Selesaikan pembuangan",
    },
    openPhrase: {
      title: "Adakah frasa pemulihan itu benar-benar milik anda?",
      body: "Frasa pemulihan yang digunakan sekarang ditetapkan pada peranti yang tiada lagi dalam senarai. Sesiapa yang menetapkannya masih boleh membuka sandaran dan menyertai akaun semula. Mesej ini kekal di sini sehingga frasa itu ditukar, atau sehingga anda menaipnya dan mengesahkan bahawa anda sendiri yang menetapkannya.",
      question: "Adakah anda sendiri yang menetapkan frasa ini pada peranti itu?",
      yes: "Ya",
      no: "Tidak, atau saya tidak pasti",
      submitLabel: "Semak frasa",
      settled:
        "Frasa itu betul, dan anda sendiri yang menetapkannya. Ia terus digunakan.",
      deviceAuthPrompt: "Sahkan identiti anda untuk mengekalkan frasa pemulihan ini",
      failed: "Frasa itu tidak dapat disemak. Sila cuba lagi.",
    },
    question: {
      title: "Buang peranti ini?",
      readFirst: "Baca ini dahulu. Tiada apa-apa dibuang sebelum anda mengesahkan.",
      effect:
        "Akaun mendapat kunci baharu, dan peranti yang dibuang tidak boleh membuka sandaran yang dibuat dengannya. Peranti ini menggunakan kunci baharu itu mulai sekarang, dan setiap peranti lain sebaik sahaja menerimanya. Diari pada peranti yang dibuang kekal di situ, begitu juga semua yang telah dibukanya.",
      signIn:
        "Membuang peranti tidak semestinya melog keluar peranti itu daripada akaun. Selepas itu anda akan melihat jawapan pelayan.",
      partners:
        "Membuang peranti tidak menamatkan perkara yang anda kongsi dengan pasangan. Anda menamatkannya secara berasingan di bawah “Akses pasangan”.",
      deviceTitle: "Peranti yang akan dibuang",
      letInTitle: "Adakah peranti ini kekal?",
      letInHint:
        "Peranti ini masuk ke dalam akaun melalui peranti yang anda buang, atau melalui peranti yang tiada lagi dalam senarai. Jika anda tidak menambahkannya sendiri, ia mungkin milik orang lain. Jawab untuk setiap satu.",
      stays: "Ini milik saya dan kekal",
      goes: "Buang juga",
      phraseTitle: "Frasa pemulihan",
      phraseSetBy: "Frasa pemulihan yang digunakan sekarang ditetapkan pada peranti %d.",
      phraseSetByGone:
        "Frasa pemulihan yang digunakan sekarang ditetapkan pada peranti yang tiada lagi dalam senarai.",
      phraseRisk:
        "Sesiapa yang menetapkannya mengetahuinya. Dengannya, sandaran boleh dibuka dan akaun boleh disertai semula, walaupun selepas pembuangan ini.",
      phraseQuestion: "Adakah anda sendiri yang menetapkan frasa ini pada peranti itu?",
      phraseOwnNow: "Ya, dan saya boleh menaipnya sekarang",
      phraseOwnLater: "Ya, tetapi frasa itu tiada pada saya sekarang",
      phraseNotOwn: "Tidak, atau saya tidak pasti",
      phraseLabel: "Frasa pemulihan",
      phraseLater:
        "Peranti dibuang sekarang, dan frasa itu terus digunakan buat masa ini. Selagi ia belum ditukar, sesiapa yang mengetahuinya masih boleh membuka sandaran dan menyertai semula. Senarai peranti akan terus mengingatkan anda, dan anda boleh menukar frasa itu di sana.",
      phraseNoPlace:
        "Senarai peranti hampir penuh, jadi frasa itu tidak dapat ditukar selepas pembuangan ini. Anda hanya boleh meneruskan jika frasa itu ditukar bersamanya, atau jika anda sendiri yang menetapkannya dan menaipnya sekarang.",
      problems: {
        list_changed:
          "Senarai peranti telah berubah sementara itu. Lihat senarai baharu dan jawab sekali lagi.",
        devices_unanswered:
          "Jawapan anda tidak dihantar. Nyatakan untuk setiap peranti sama ada ia kekal.",
        phrase_unanswered:
          "Jawapan anda tidak dihantar. Jawab soalan tentang frasa pemulihan.",
        phrase_wrong:
          "Jawapan anda tidak dihantar. Ini bukan frasa pemulihan yang digunakan sekarang. Semak kesemua 12 perkataan.",
        phrase_not_own:
          "Jawapan anda tidak dihantar. Frasa itu betul, tetapi jika bukan anda yang menetapkannya, orang lain juga mengetahuinya, dan ia perlu ditukar.",
        no_place_to_change_later:
          "Jawapan anda tidak dihantar. Senarai peranti hampir penuh, jadi frasa itu tidak dapat ditukar kemudian. Tukar sekarang, atau taip frasa itu jika anda sendiri yang menetapkannya.",
      },
      openAnswers: "Untuk meneruskan, jawab semua soalan di atas.",
      continueLabel: "Teruskan",
      working: "Membuang peranti. Biarkan aplikasi terbuka.",
    },
    confirm: {
      removes: "Peranti ini tidak boleh membuka sandaran yang dibuat dengan kunci baharu akaun:",
      phraseStays:
        "Frasa pemulihan terus digunakan. Sesiapa yang mengetahuinya masih boleh membuka sandaran dan menyertai semula.",
      question: "Buang daripada akaun?",
      accept: "Buang",
      deviceAuthPrompt: "Sahkan identiti anda untuk membuang peranti daripada akaun",
      failed: "Tidak berjaya, dan tiada apa-apa disahkan. Sila cuba lagi.",
    },
    copy: {
      title: "Gunakan diari pada peranti ini sebagai sandaran?",
      noEntries:
        "Tiada rekod dalam diari pada peranti ini. Jika anda teruskan, sandaran akaun akan kosong. Jika peranti lain masih mempunyai diari itu, batalkan dan lakukannya di sana.",
      isLost: "Pelayan tidak lagi mempunyai sandaran akaun ini, walaupun dahulu ada.",
      unusable: "Sandaran pada pelayan tidak dapat dibuka pada peranti ini.",
      wrongKeyFrom: "Peranti berikut menghantar kunci yang salah untuknya:",
      earlierRemoval: "Ini berkaitan dengan pembuangan yang anda sahkan sebelum ini.",
      takesPlace:
        "Sandaran itu mungkin mengandungi lebih banyak rekod daripada peranti ini. Jika anda teruskan, diari pada peranti ini mengambil tempatnya, dan rekod yang hanya ada dalam sandaran itu akan hilang.",
      kept: "Peranti ini menyimpan sandaran lama selama 14 hari. Ia kekal berkunci, dan aplikasi tidak mempunyai cara untuk membukanya.",
      dropsKept:
        "Peranti ini sudah menyimpan satu lagi sandaran lama, dan hanya ada tempat untuk satu. Jika anda teruskan, sandaran yang terdahulu itu dipadamkan selama-lamanya.",
      cancelKeeps:
        "Jika anda batalkan, tiada peranti dibuang dan tiada apa-apa digantikan.",
      cancelWaits:
        "Jika anda batalkan, pembuangan itu terus menunggu, dan peranti ini tidak memuat naik sandaran sehingga ia selesai.",
      acceptLabel: "Gunakan diari ini",
      confirm:
        "Diari pada peranti ini menjadi sandaran akaun. Rekod yang hanya ada dalam sandaran lama akan hilang. Teruskan?",
      confirmNoEntries:
        "Tiada rekod dalam diari pada peranti ini, jadi sandaran akaun akan kosong. Teruskan?",
      deviceAuthPrompt: "Sahkan identiti anda untuk menggantikan sandaran akaun",
    },
    result: {
      title: "Pembuangan selesai",
      removed: "Dibuang daripada senarai:",
      alreadyGone:
        "Peranti yang anda pilih tiada lagi dalam senarai. Peranti lain telah membuangnya.",
      kept: "Peranti yang anda pilih kekal dalam senarai. Pembuangan yang anda sahkan sebelum ini kini selesai.",
      sessionsEnded:
        "Pelayan telah menamatkan log masuk yang diketahuinya bagi peranti yang dibuang. Log masuk yang tidak dikaitkannya dengan mana-mana peranti mungkin masih terbuka. Jika orang lain mungkin mengetahui kata laluan anda, tukarkannya.",
      sessionsNeedCredentials:
        "Pelayan meminta kata laluan anda dan satu kod sebelum menamatkan log masuk peranti yang dibuang. Sehingga itu, peranti tersebut mungkin kekal dilog masuk.",
      sessionsUnknown:
        "Pelayan tidak menyatakan sama ada peranti yang dibuang masih dilog masuk. Tanya sekali lagi apabila anda dalam talian.",
      sessionsLeftOpen:
        "Peranti yang dibuang mungkin masih dilog masuk. Di bawah “Peranti” pada skrin ini, anda boleh melihat peranti yang pernah melog masuk dan membuang salah satunya.",
      askAgainLabel: "Tanya pelayan sekali lagi",
      stepUpExplanation:
        "Masukkan kata laluan akaun anda dan kod semasa untuk menamatkan log masuk peranti yang dibuang.",
      openPhrase:
        "Frasa pemulihan yang digunakan sekarang ditetapkan pada peranti yang tiada lagi dalam senarai. Sesiapa yang mengetahuinya masih boleh membuka sandaran dan menyertai semula, jadi ia perlu ditukar.",
      usedOwnDiary: "Diari pada peranti ini kini menjadi sandaran akaun.",
      openEverywhere:
        "Sekarang buka aplikasi pada setiap peranti yang kekal, supaya ia menerima kunci baharu. Sebelum itu, pelayan yang tidak jujur boleh menyembunyikan perubahan ini daripada peranti tersebut, dan orang yang telah anda sekat masih boleh membuka sandaran yang dibuatnya.",
      phraseKnown:
        "Jika frasa pemulihan anda pernah dipaparkan atau ditaip pada peranti semasa peranti itu berada pada orang lain, orang itu mengetahui frasa tersebut.",
    },
    failure: {
      notConfirmed:
        "Pelayan tidak menjawab. Jika pembuangan itu sudah dihantar, ia masih boleh sampai. Ia diselesaikan pada kali seterusnya anda membuang peranti atau memuat naik sandaran.",
      changedMeanwhile:
        "Sandaran atau senarai telah berubah sementara itu. Jika pembuangan itu sudah dihantar, ia masih boleh sampai. Ia diselesaikan pada kali seterusnya anda membuang peranti atau memuat naik sandaran.",
      copyDeclined: "Sandaran tidak digantikan, dan tiada peranti dibuang.",
      copyDeclinedWaiting:
        "Sandaran tidak digantikan. Pembuangan terdahulu terus menunggu, dan peranti ini tidak memuat naik sandaran sehingga ia selesai.",
      thisDevice:
        "Peranti ini tidak boleh membuang dirinya sendiri. Buang peranti ini daripada peranti lain dalam senarai.",
      listFull:
        "Senarai peranti sudah penuh dan tidak menerima perubahan lagi, jadi tiada peranti boleh dibuang daripadanya.",
      failed:
        "Tidak berjaya. Baca senarai sekali lagi untuk melihat sama ada peranti itu telah dibuang.",
    },
    phraseKey: {
      title: "Kunci untuk frasa pemulihan anda",
      body: "Frasa pemulihan anda membuka sandaran dengan kunci yang dihantar ke pelayan oleh salah satu peranti ini. Jika anda tidak mempercayai peranti yang menghantarnya, hantar kunci daripada peranti ini. Frasa itu kekal sama.",
      returnedTitle: "Kunci terdahulu kembali berada di pelayan",
      returnedBody:
        "Frasa pemulihan anda membuka sandaran dengan kunci yang ada di pelayan. Peranti ini telah menggantikan kunci itu, tetapi kini pelayan menunjukkan kunci terdahulu semula. Pelayan mungkin telah dipulihkan daripada salinan lama, atau seseorang mungkin telah meletakkan semula kunci lama. Frasa itu mungkin tidak dapat membuka sandaran. Peranti ini boleh menghantar kuncinya sekali lagi. Diari, sandaran dan frasa anda kekal seperti sedia ada.",
      sendLabel: "Hantar kunci daripada peranti ini",
      sent: "Kunci daripada peranti ini berada di pelayan. Frasa pemulihan anda membuka sandaran dengan kunci itu.",
      notSupported: "Pelayan belum menyokong perkara ini. Tiada apa-apa yang diubah.",
      failed: "Kunci itu tidak dapat dihantar. Sila cuba lagi.",
      notice:
        "Pelayan menunjukkan semula kunci terdahulu untuk frasa pemulihan anda. Buka “Peranti dalam akaun ini” untuk melihat apa yang boleh anda lakukan.",
    },
    afterJoin: "Lihat senarai dan buang peranti itu",
  },
};

export function getSignedDevicesCopy(language: InterfaceLanguage): SignedDevicesCopy {
  return STRINGS[language];
}
