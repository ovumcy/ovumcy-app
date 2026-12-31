import type { InterfaceLanguage } from "../models/profile";
import type { SyncStateRunErrorCode } from "../sync/sync-client-service";

/** What the sync screen says about backup and restore under protocol v2. */
export type SyncStateRunCopy = {
  // The second one refuses keys of its own to a device that follows a list. The third one
  // is a sign-in that the server ended while its device was still to be added.
  errors: Record<
    SyncStateRunErrorCode | "phrase_set_by_device_list" | "signed_out_before_join",
    string
  >;
  // The backup on the server is not the one the diary here is based on.
  otherPhonePrompt: string;
  // The first backup, not confirmed yet, opens with another phrase than this device has now.
  earlierPhrasePrompt: string;
  earlierPhraseAccept: string;
  // The phrase is checked against the key on this device, not the account's.
  phraseAccepted: string;
  phraseWrong: string;
  phraseSuperseded: string;
};

const STRINGS: Record<InterfaceLanguage, SyncStateRunCopy> = {
  en: {
    errors: {
      sync_server_update_required:
        "Your sync server does not know the kind of backup this version of the app makes. Nothing was changed, and the diary on this device works without the server. If you run the server yourself, install its newest version, then try again. If someone else runs it, ask them to do that.",
      sync_not_available_yet:
        "Ovumcy Cloud does not offer this kind of backup for your account yet. Nothing was changed. Please try again later.",
      sync_data_from_newer_app:
        "The sync data of this account was saved by a newer version of the app. Update the app, then try again. Nothing was changed.",
      backup_from_earlier_version:
        "The backup on the server was made by an earlier version of the app, and this version cannot open it. Nothing was changed. The diary on this device stays. To get the records out of that backup, use a device that still has the earlier version: restore the backup there, export all records as JSON, then import the file here.",
      start_over_waiting:
        "A start-over that was begun on this device is not finished, and nothing else is changed before that is decided. Until then keep both phrases: the earlier one and the new one. To finish it, press “Finish the start-over”. To give it up, upload again and confirm that.",
      signed_out_before_join:
        "The server no longer accepts this sign-in. That can happen once when another device changes the list of devices before this one is added. Nothing is broken: sign in again, then enter the recovery phrase again.",
      recovery_phrase_needed:
        "Enter the recovery phrase you saved for this device below. The new backup will open with it. Nothing has been uploaded yet.",
      other_recovery_phrase_valid:
        "An earlier attempt already started this backup with another recovery phrase. That earlier phrase is the one that opens the backup, so keep it. Then upload again.",
      device_not_joined:
        "This device has not been added to this account's backup, so it cannot open or replace it. Nothing was changed. The diary on this device stays.",
      device_removed:
        "Another device removed this one from the account's backup, so it can no longer open or replace it. The diary on this device stays.",
      device_key_missing:
        "This device did not receive a key that opens the account's newest backup. Nothing was changed. The diary on this device stays. Please try again later.",
      device_key_wrong:
        "Another device of this account sent this one a wrong key for the newest backup, so it cannot be opened or replaced here. Nothing was changed. The diary on this device stays.",
      device_key_wrong_named:
        "The device named “%s” sent this one a wrong key for the newest backup, so it cannot be opened or replaced here. Nothing was changed. The diary on this device stays.",
      device_list_shortened:
        "The server showed an older state of this account than this device already knows, or none at all, so nothing was changed. Try again later. If it happens again, contact whoever runs the server.",
      device_list_refused:
        "The list of this account's devices on the server could not be verified, so nothing was changed. Try again later. If it happens again, contact whoever runs the server.",
      backup_refused:
        "The backup on the server could not be verified, so it was neither opened nor replaced. The diary on this device stays.",
      sync_state_changed:
        "The backup or the account's devices changed in the meantime. Please try again.",
      device_state_unavailable:
        "The sync data on this device could not be read or saved. Unlock the device, restart the app, then try again.",
      out_of_memory:
        "This device does not have enough free memory for the backup. Close other apps, then try again.",
      phrase_of_other_account:
        "This recovery phrase does not open this account's backup. Check all 12 words, and that it is the phrase of this account. Nothing was changed. The diary on this device stays.",
      phrase_replaced:
        "This recovery phrase was replaced by a newer one, so it no longer opens the backup. Enter the newest phrase of this account. Nothing was changed. The diary on this device stays.",
      other_list_shown:
        "The server showed other devices for this account than this device knows, and your phrase does not open what it showed. The phrase may still be right. Nothing was changed. Try again later. If it happens again, contact whoever runs the server.",
      recovery_key_refused:
        "The phrase is right, but the server holds no key that opens the backup with it. Nothing was changed. The diary on this device stays. This can help: on a device that is still in the account, open “Devices in this account” and remove a device you no longer use. That makes a new key for the phrase. Then enter the phrase here again.",
      recovery_key_refused_named:
        "The phrase is right, but the device named “%s” stored a wrong key for it, so the backup does not open. Nothing was changed. The diary on this device stays. On another device that is still in the account, open “Devices in this account” and remove that device. This makes a new key for the phrase. Then enter the phrase here again.",
      recovery_key_refused_numbered:
        "The phrase is right, but device %s in the account's list stored a wrong key for it, so the backup does not open. Nothing was changed. The diary on this device stays. On another device that is still in the account, open “Devices in this account” and remove the device with that number. This makes a new key for the phrase. Then enter the phrase here again. If the list changes before that, the numbers can change too: enter the phrase here first, and the app names the present number.",
      removal_waiting:
        "A removal that you confirmed earlier is not finished, and no backup is uploaded before it is. Open “Devices in this account” on this screen and finish the removal there.",
      phrase_change_waiting:
        "A change of the recovery phrase that was started on this device is not finished, and no backup is uploaded before that is decided. Until then keep both phrases: the earlier one and the new one. To finish the change, open “Devices in this account”. To give it up, upload again and confirm that.",
      phrase_changed_elsewhere:
        "Another device of this account has set a new recovery phrase first. The backup opens with that one. If a new phrase was shown on this device, it is not in use.",
      first_backup_needed:
        "The account has no backup yet, so there is no phrase to change and no list of devices. Upload the first backup, then both are there. Nothing was changed.",
      phrase_set_by_device_list:
        "The recovery phrase of this account is changed under “Devices in this account”. Nothing was changed.",
      phrase_needs_removal:
        "The list of this account's devices is almost full. From now on the recovery phrase can only be changed together with the removal of a device. Nothing was changed.",
      device_list_full:
        "The list of this account's devices has taken as many changes as it can hold, so no device can be added any more. Nothing was changed. The diary on this device stays. The devices in the list keep their backup. If you still have one of them, open “Devices in this account” there: under “Add another device” you see what can be done. If you have none of them any more, press “Sync now” on this device: nothing is replaced without a question, and the app then shows the way that is left. If that button is not there, first choose “Create recovery phrase” and sign in to the account.",
      join_declined:
        "This device was not added to the account. Nothing was changed. The diary on this device stays.",
      join_unfinished:
        "This device is signed in, but it is not yet in the account's list of devices. The diary here is still the earlier one. Enter the recovery phrase again to finish.",
      join_unfinished_diary_taken:
        "The diary from the backup is on this device now, but the device is not yet in the account's list of devices. Enter the recovery phrase again to finish.",
      join_backup_not_taken:
        "This device is signed in, but it is not yet in the account's list of devices. The diary here is still the earlier one. Leaving a device out needs a new backup, and this account cannot take one now, as a rule because the server accepts none of this size. Enter the recovery phrase again, and this time the codes of all devices in the list: then no new backup is needed. If that is not possible, ask whoever runs the server to allow larger backups.",
      join_backup_not_taken_diary_taken:
        "The diary from the backup is on this device now, but the device is not yet in the account's list of devices. Leaving a device out needs a new backup, and this account cannot take one now, as a rule because the server accepts none of this size. Enter the recovery phrase again, and this time the codes of all devices in the list: then no new backup is needed. If that is not possible, ask whoever runs the server to allow larger backups.",
      join_list_full:
        "This device is signed in, but it cannot join the account's list of devices: another change has just taken the last place in it. The diary here is still the earlier one. The devices in the list keep their backup. If you still have one of them, open “Devices in this account” there: under “Add another device” you see what can be done. If you have none of them any more, press “Sync now” on this device: nothing is replaced without a question, and the app then shows the way that is left.",
      join_list_full_diary_taken:
        "The diary from the backup is on this device now, but the device cannot join the account's list of devices: another change has just taken the last place in it. The devices in the list keep their backup. If you still have one of them, open “Devices in this account” there: under “Add another device” you see what can be done. If you have none of them any more, press “Sync now” on this device: nothing is replaced without a question, and the app then shows the way that is left.",
    },
    otherPhonePrompt:
      "The backup on the server may hold records that another device saved and this device does not have. Uploading now replaces that backup, and those records are lost. Replace it?",
    earlierPhrasePrompt:
      "This backup was started with an earlier recovery phrase, before the phrase on this device changed. Only that earlier phrase will open it. The current phrase will not. If you no longer have the earlier phrase, cancel: nothing is sent. Do you have it and want to upload the backup?",
    earlierPhraseAccept: "Upload with the earlier phrase",
    phraseAccepted: "The phrase is right. You can upload your backup now.",
    phraseWrong:
      "This phrase does not belong to the backup key on this device. Check all 12 words and use the phrase that was last shown or entered on this device.",
    phraseSuperseded:
      "The key or sign-in on this device changed in the meantime. Upload your backup again.",
  },
  ru: {
    errors: {
      sync_server_update_required:
        "Ваш сервер синхронизации не знает резервных копий, которые делает эта версия приложения. Ничего не изменено, и дневник на этом устройстве работает без сервера. Если сервер ведёте вы сами, установите его новейшую версию и попробуйте снова. Если сервер ведёт кто-то другой, попросите об этом его владельца.",
      sync_not_available_yet:
        "Ovumcy Cloud пока не поддерживает такую резервную копию для вашего аккаунта. Ничего не изменено. Попробуйте позже.",
      sync_data_from_newer_app:
        "Данные синхронизации этого аккаунта сохранены более новой версией приложения. Обновите приложение и попробуйте снова. Ничего не изменено.",
      backup_from_earlier_version:
        "Резервная копия на сервере сделана более ранней версией приложения, и эта версия не может её открыть. Ничего не изменено. Дневник на этом устройстве остаётся. Чтобы достать записи из той копии, возьмите устройство, где ещё стоит ранняя версия: восстановите на нём копию, экспортируйте все записи в JSON и импортируйте файл здесь.",
      start_over_waiting:
        "Начало заново, запущенное на этом устройстве, не закончено, и до этого ничего другого не меняется. Пока храните обе фразы: прежнюю и новую. Чтобы закончить, нажмите «Закончить начало заново». Чтобы отказаться, отправьте копию ещё раз и подтвердите это.",
      signed_out_before_join:
        "Сервер больше не принимает этот вход. Так бывает один раз, когда другое устройство меняет список устройств раньше, чем это в него попало. Ничего не сломалось: войдите снова и ещё раз введите фразу восстановления.",
      recovery_phrase_needed:
        "Введите ниже фразу восстановления, которую вы сохранили для этого устройства. Новая резервная копия будет открываться ею. Пока ничего не отправлено.",
      other_recovery_phrase_valid:
        "Более ранняя попытка уже начала эту резервную копию с другой фразой восстановления. Копию открывает именно та, более ранняя фраза, поэтому сохраните её. Затем отправьте копию снова.",
      device_not_joined:
        "Это устройство не добавлено к резервной копии аккаунта, поэтому не может её ни открыть, ни заменить. Ничего не изменено. Дневник на этом устройстве остаётся.",
      device_removed:
        "Другое устройство убрало это из резервной копии аккаунта, поэтому оно больше не может её ни открыть, ни заменить. Дневник на этом устройстве остаётся.",
      device_key_missing:
        "Это устройство не получило ключ, который открывает новейшую резервную копию аккаунта. Ничего не изменено. Дневник на этом устройстве остаётся. Попробуйте позже.",
      device_key_wrong:
        "Другое устройство аккаунта передало этому неверный ключ к новейшей резервной копии, поэтому здесь её нельзя ни открыть, ни заменить. Ничего не изменено. Дневник на этом устройстве остаётся.",
      device_key_wrong_named:
        "Устройство с именем «%s» передало этому неверный ключ к новейшей резервной копии, поэтому здесь её нельзя ни открыть, ни заменить. Ничего не изменено. Дневник на этом устройстве остаётся.",
      device_list_shortened:
        "Сервер показал более старое состояние аккаунта, чем уже известно этому устройству, или вообще никакого, поэтому ничего не изменено. Попробуйте позже. Если это повторится, обратитесь к тому, кто ведёт сервер.",
      device_list_refused:
        "Список устройств аккаунта на сервере не удалось проверить, поэтому ничего не изменено. Попробуйте позже. Если это повторится, обратитесь к тому, кто ведёт сервер.",
      backup_refused:
        "Резервную копию на сервере не удалось проверить, поэтому она не открыта и не заменена. Дневник на этом устройстве остаётся.",
      sync_state_changed:
        "Резервная копия или устройства аккаунта тем временем изменились. Попробуйте снова.",
      device_state_unavailable:
        "Данные синхронизации на этом устройстве не удалось прочитать или сохранить. Разблокируйте устройство, перезапустите приложение и попробуйте снова.",
      out_of_memory:
        "На устройстве не хватает свободной памяти для резервной копии. Закройте другие приложения и попробуйте снова.",
      phrase_of_other_account:
        "Эта фраза восстановления не открывает резервную копию этого аккаунта. Проверьте все 12 слов и то, что фраза именно от этого аккаунта. Ничего не изменено. Дневник на этом устройстве остаётся.",
      phrase_replaced:
        "Эту фразу восстановления заменили более новой, поэтому копию она больше не открывает. Введите новейшую фразу этого аккаунта. Ничего не изменено. Дневник на этом устройстве остаётся.",
      other_list_shown:
        "Сервер показал для этого аккаунта не те устройства, которые известны этому, и ваша фраза не открывает показанное. Сама фраза может быть верной. Ничего не изменено. Попробуйте позже. Если это повторится, обратитесь к тому, кто ведёт сервер.",
      recovery_key_refused:
        "Фраза верна, но на сервере нет ключа, который открыл бы ею резервную копию. Ничего не изменено. Дневник на этом устройстве остаётся. Может помочь вот что: на устройстве, которое ещё есть в аккаунте, откройте «Устройства этого аккаунта» и уберите устройство, которым больше не пользуетесь. Тогда для фразы появится новый ключ. Затем введите фразу здесь ещё раз.",
      recovery_key_refused_named:
        "Фраза верна, но устройство с именем «%s» сохранило для неё неверный ключ, поэтому резервная копия не открывается. Ничего не изменено. Дневник на этом устройстве остаётся. На другом устройстве, которое ещё есть в аккаунте, откройте «Устройства этого аккаунта» и уберите то устройство. Тогда для фразы появится новый ключ. Затем введите фразу здесь ещё раз.",
      recovery_key_refused_numbered:
        "Фраза верна, но устройство %s из списка аккаунта сохранило для неё неверный ключ, поэтому резервная копия не открывается. Ничего не изменено. Дневник на этом устройстве остаётся. На другом устройстве, которое ещё есть в аккаунте, откройте «Устройства этого аккаунта» и уберите устройство с этим номером. Тогда для фразы появится новый ключ. Затем введите фразу здесь ещё раз. Если до этого список изменится, могут измениться и номера: сначала введите фразу здесь, и приложение назовёт нынешний номер.",
      removal_waiting:
        "Удаление устройства, которое вы подтвердили раньше, не закончено, и до этого резервная копия не отправляется. Откройте на этом экране «Устройства этого аккаунта» и закончите удаление там.",
      phrase_change_waiting:
        "Смена фразы восстановления, начатая на этом устройстве, не закончена, и пока это не решено, резервная копия не отправляется. До тех пор храните обе фразы: прежнюю и новую. Чтобы закончить смену, откройте «Устройства этого аккаунта». Чтобы отказаться от неё, отправьте копию снова и подтвердите это.",
      phrase_changed_elsewhere:
        "Другое устройство этого аккаунта раньше задало новую фразу восстановления. Резервную копию открывает она. Если новая фраза была показана на этом устройстве, она не действует.",
      first_backup_needed:
        "У аккаунта ещё нет резервной копии, поэтому нет ни фразы, которую можно сменить, ни списка устройств. Отправьте первую копию, и они появятся. Ничего не изменено.",
      phrase_set_by_device_list:
        "Фразу восстановления этого аккаунта меняют в разделе «Устройства этого аккаунта». Ничего не изменено.",
      phrase_needs_removal:
        "Список устройств этого аккаунта почти заполнен. Теперь фразу восстановления можно сменить только вместе с удалением устройства. Ничего не изменилось.",
      device_list_full:
        "Список устройств этого аккаунта больше не вмещает изменений, поэтому добавить ещё одно устройство уже нельзя. Ничего не изменено. Дневник на этом устройстве остаётся. У устройств из списка резервная копия сохраняется. Если хотя бы одно из них ещё у вас, откройте на нём «Устройства этого аккаунта»: там, под заголовком «Добавить другое устройство», видно, что можно сделать. Если ни одного уже нет, нажмите на этом устройстве «Синхронизировать сейчас»: без вопроса ничего не заменится, а приложение покажет оставшийся путь. Если этой кнопки нет, сначала выберите «Создать фразу восстановления» и войдите в аккаунт.",
      join_declined:
        "Это устройство не добавлено к аккаунту. Ничего не изменено. Дневник на этом устройстве остаётся.",
      join_unfinished:
        "Вход на этом устройстве выполнен, но в списке устройств аккаунта его ещё нет. Дневник здесь пока прежний. Чтобы закончить, введите фразу восстановления ещё раз.",
      join_unfinished_diary_taken:
        "Дневник из резервной копии уже на этом устройстве, но в списке устройств аккаунта его ещё нет. Чтобы закончить, введите фразу восстановления ещё раз.",
      join_backup_not_taken:
        "Вход на этом устройстве выполнен, но в списке устройств аккаунта его ещё нет. Дневник здесь пока прежний. Чтобы не оставить какое-то устройство, нужна новая резервная копия, а этот аккаунт её сейчас не принимает: обычно потому, что для сервера она слишком велика. Введите фразу восстановления ещё раз и на этот раз укажите коды всех устройств из списка: тогда новая копия не нужна. Если это невозможно, попросите владельца сервера разрешить копии большего размера.",
      join_backup_not_taken_diary_taken:
        "Дневник из резервной копии уже на этом устройстве, но в списке устройств аккаунта его ещё нет. Чтобы не оставить какое-то устройство, нужна новая резервная копия, а этот аккаунт её сейчас не принимает: обычно потому, что для сервера она слишком велика. Введите фразу восстановления ещё раз и на этот раз укажите коды всех устройств из списка: тогда новая копия не нужна. Если это невозможно, попросите владельца сервера разрешить копии большего размера.",
      join_list_full:
        "Вход на этом устройстве выполнен, но попасть в список устройств аккаунта оно не может: последнее место в нём только что заняло другое изменение. Дневник здесь пока прежний. У устройств из списка резервная копия сохраняется. Если хотя бы одно из них ещё у вас, откройте на нём «Устройства этого аккаунта»: там, под заголовком «Добавить другое устройство», видно, что можно сделать. Если ни одного уже нет, нажмите на этом устройстве «Синхронизировать сейчас»: без вопроса ничего не заменится, а приложение покажет оставшийся путь.",
      join_list_full_diary_taken:
        "Дневник из резервной копии уже на этом устройстве, но попасть в список устройств аккаунта оно не может: последнее место в нём только что заняло другое изменение. У устройств из списка резервная копия сохраняется. Если хотя бы одно из них ещё у вас, откройте на нём «Устройства этого аккаунта»: там, под заголовком «Добавить другое устройство», видно, что можно сделать. Если ни одного уже нет, нажмите на этом устройстве «Синхронизировать сейчас»: без вопроса ничего не заменится, а приложение покажет оставшийся путь.",
    },
    otherPhonePrompt:
      "В резервной копии на сервере могут быть записи, которые сохранило другое устройство и которых нет на этом. Если отправить копию сейчас, она заменит ту, и эти записи пропадут. Заменить?",
    earlierPhrasePrompt:
      "Эта резервная копия начата с более ранней фразой восстановления, до того как фраза на этом устройстве изменилась. Откроет её только та, более ранняя фраза. Нынешняя фраза её не откроет. Если более ранней фразы у вас уже нет, нажмите «Отмена»: ничего не будет отправлено. Она у вас есть, и вы хотите отправить копию?",
    earlierPhraseAccept: "Отправить с более ранней фразой",
    phraseAccepted: "Фраза верна. Теперь можно отправить резервную копию.",
    phraseWrong:
      "Эта фраза не подходит к ключу резервной копии на этом устройстве. Проверьте все 12 слов и возьмите ту фразу, которую на этом устройстве показывали или вводили последней.",
    phraseSuperseded:
      "Ключ или вход на этом устройстве тем временем изменился. Отправьте резервную копию снова.",
  },
  es: {
    errors: {
      sync_server_update_required:
        "Tu servidor de sincronización no conoce el tipo de copia que hace esta versión de la aplicación. No se ha cambiado nada, y el diario de este dispositivo funciona sin el servidor. Si el servidor es tuyo, instala su versión más reciente e inténtalo de nuevo. Si lo lleva otra persona, pídeselo.",
      sync_not_available_yet:
        "Ovumcy Cloud todavía no ofrece este tipo de copia para tu cuenta. No se ha cambiado nada. Inténtalo más tarde.",
      sync_data_from_newer_app:
        "Los datos de sincronización de esta cuenta los guardó una versión más nueva de la aplicación. Actualiza la aplicación e inténtalo de nuevo. No se ha cambiado nada.",
      backup_from_earlier_version:
        "La copia del servidor se hizo con una versión anterior de la aplicación, y esta versión no puede abrirla. No se ha cambiado nada. El diario de este dispositivo se conserva. Para sacar los registros de esa copia, usa un dispositivo que aún tenga la versión anterior: restaura allí la copia, exporta todos los registros como JSON e importa el archivo aquí.",
      start_over_waiting:
        "Un nuevo comienzo que se inició en este dispositivo no ha terminado, y hasta que se decida no se cambia nada más. Hasta entonces guarda las dos frases: la anterior y la nueva. Para terminarlo, pulsa «Terminar el nuevo comienzo». Para renunciar a él, sube la copia otra vez y confírmalo.",
      signed_out_before_join:
        "El servidor ya no acepta este inicio de sesión. Puede pasar una vez, cuando otro dispositivo cambia la lista de dispositivos antes de que se añada este. No hay nada estropeado: inicia sesión de nuevo y vuelve a escribir la frase de recuperación.",
      recovery_phrase_needed:
        "Introduce abajo la frase de recuperación que guardaste para este dispositivo. La nueva copia se abrirá con ella. Todavía no se ha subido nada.",
      other_recovery_phrase_valid:
        "Un intento anterior ya empezó esta copia con otra frase de recuperación. Esa frase anterior es la que abre la copia, así que consérvala. Después sube la copia de nuevo.",
      device_not_joined:
        "Este dispositivo no se ha añadido a la copia de esta cuenta, así que no puede abrirla ni sustituirla. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      device_removed:
        "Otro dispositivo quitó este de la copia de la cuenta, así que ya no puede abrirla ni sustituirla. El diario de este dispositivo se conserva.",
      device_key_missing:
        "Este dispositivo no ha recibido una clave que abra la copia más reciente de la cuenta. No se ha cambiado nada. El diario de este dispositivo se conserva. Inténtalo más tarde.",
      device_key_wrong:
        "Otro dispositivo de esta cuenta envió a este una clave incorrecta para la copia más reciente, así que aquí no se puede abrir ni sustituir. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      device_key_wrong_named:
        "El dispositivo llamado «%s» envió a este una clave incorrecta para la copia más reciente, así que aquí no se puede abrir ni sustituir. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      device_list_shortened:
        "El servidor mostró un estado de esta cuenta más antiguo que el que este dispositivo ya conoce, o ninguno, así que no se ha cambiado nada. Inténtalo más tarde. Si se repite, contacta con quien administra el servidor.",
      device_list_refused:
        "No se pudo verificar la lista de dispositivos de esta cuenta en el servidor, así que no se ha cambiado nada. Inténtalo más tarde. Si se repite, contacta con quien administra el servidor.",
      backup_refused:
        "No se pudo verificar la copia del servidor, así que no se ha abierto ni sustituido. El diario de este dispositivo se conserva.",
      sync_state_changed:
        "La copia o los dispositivos de la cuenta han cambiado mientras tanto. Inténtalo de nuevo.",
      device_state_unavailable:
        "No se pudieron leer o guardar los datos de sincronización de este dispositivo. Desbloquea el dispositivo, reinicia la aplicación e inténtalo de nuevo.",
      out_of_memory:
        "Este dispositivo no tiene suficiente memoria libre para la copia. Cierra otras aplicaciones e inténtalo de nuevo.",
      phrase_of_other_account:
        "Esta frase de recuperación no abre la copia de esta cuenta. Comprueba las 12 palabras y que la frase sea la de esta cuenta. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      phrase_replaced:
        "Esta frase de recuperación se sustituyó por otra más reciente, así que ya no abre la copia. Introduce la frase más reciente de esta cuenta. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      other_list_shown:
        "El servidor mostró para esta cuenta otros dispositivos que los que este conoce, y tu frase no abre lo que mostró. Aun así, la frase puede ser correcta. No se ha cambiado nada. Inténtalo más tarde. Si se repite, contacta con quien administra el servidor.",
      recovery_key_refused:
        "La frase es correcta, pero el servidor no tiene ninguna clave que abra la copia con ella. No se ha cambiado nada. El diario de este dispositivo se conserva. Esto puede ayudar: en un dispositivo que siga en la cuenta, abre «Dispositivos de esta cuenta» y quita un dispositivo que ya no uses. Así se crea una clave nueva para la frase. Después vuelve a introducir la frase aquí.",
      recovery_key_refused_named:
        "La frase es correcta, pero el dispositivo llamado «%s» guardó una clave incorrecta para ella, así que la copia no se abre. No se ha cambiado nada. El diario de este dispositivo se conserva. En otro dispositivo que siga en la cuenta, abre «Dispositivos de esta cuenta» y quita ese dispositivo. Así se crea una clave nueva para la frase. Después vuelve a introducir la frase aquí.",
      recovery_key_refused_numbered:
        "La frase es correcta, pero el dispositivo %s de la lista de la cuenta guardó una clave incorrecta para ella, así que la copia no se abre. No se ha cambiado nada. El diario de este dispositivo se conserva. En otro dispositivo que siga en la cuenta, abre «Dispositivos de esta cuenta» y quita el dispositivo con ese número. Así se crea una clave nueva para la frase. Después vuelve a introducir la frase aquí. Si la lista cambia antes, los números también pueden cambiar: introduce primero la frase aquí y la aplicación te dirá el número actual.",
      removal_waiting:
        "La retirada de un dispositivo que confirmaste antes no ha terminado, y hasta entonces no se sube ninguna copia. Abre «Dispositivos de esta cuenta» en esta pantalla y termina allí la retirada.",
      phrase_change_waiting:
        "Un cambio de la frase de recuperación iniciado en este dispositivo no ha terminado, y no se sube ninguna copia hasta que se decida. Hasta entonces conserva las dos frases: la anterior y la nueva. Para terminar el cambio, abre «Dispositivos de esta cuenta». Para renunciar a él, sube la copia otra vez y confírmalo.",
      phrase_changed_elsewhere:
        "Otro dispositivo de esta cuenta ha puesto antes una nueva frase de recuperación. La copia se abre con esa. Si en este dispositivo se mostró una frase nueva, no está en uso.",
      first_backup_needed:
        "La cuenta todavía no tiene ninguna copia, así que no hay frase que cambiar ni lista de dispositivos. Sube la primera copia y las dos estarán ahí. No se ha cambiado nada.",
      phrase_set_by_device_list:
        "La frase de recuperación de esta cuenta se cambia en «Dispositivos de esta cuenta». No se ha cambiado nada.",
      phrase_needs_removal:
        "La lista de dispositivos de esta cuenta está casi llena. A partir de ahora la frase de recuperación solo se puede cambiar junto con la retirada de un dispositivo. No se ha cambiado nada.",
      device_list_full:
        "La lista de dispositivos de esta cuenta ya no admite más cambios, así que no se puede añadir ningún otro dispositivo. No se ha cambiado nada. El diario de este dispositivo se conserva. Los dispositivos de la lista conservan su copia. Si aún tienes alguno de ellos, abre en él «Dispositivos de esta cuenta»: en «Añadir otro dispositivo» verás qué se puede hacer. Si ya no tienes ninguno, pulsa «Sincronizar ahora» en este dispositivo: no se sustituye nada sin preguntar, y la aplicación te muestra entonces el camino que queda. Si ese botón no aparece, elige primero «Crear frase de recuperación» e inicia sesión en la cuenta.",
      join_declined:
        "Este dispositivo no se ha añadido a la cuenta. No se ha cambiado nada. El diario de este dispositivo se conserva.",
      join_unfinished:
        "La sesión está iniciada en este dispositivo, pero todavía no está en la lista de dispositivos de la cuenta. El diario que hay aquí sigue siendo el anterior. Vuelve a introducir la frase de recuperación para terminar.",
      join_unfinished_diary_taken:
        "El diario de la copia ya está en este dispositivo, pero el dispositivo todavía no está en la lista de dispositivos de la cuenta. Vuelve a introducir la frase de recuperación para terminar.",
      join_backup_not_taken:
        "La sesión está iniciada en este dispositivo, pero todavía no está en la lista de dispositivos de la cuenta. El diario que hay aquí sigue siendo el anterior. Para dejar fuera un dispositivo hace falta una copia nueva, y esta cuenta no puede recibirla ahora, normalmente porque el servidor no acepta ninguna de este tamaño. Vuelve a introducir la frase de recuperación y, esta vez, los códigos de todos los dispositivos de la lista: así no hace falta una copia nueva. Si no es posible, pide a quien lleva el servidor que permita copias más grandes.",
      join_backup_not_taken_diary_taken:
        "El diario de la copia ya está en este dispositivo, pero el dispositivo todavía no está en la lista de dispositivos de la cuenta. Para dejar fuera un dispositivo hace falta una copia nueva, y esta cuenta no puede recibirla ahora, normalmente porque el servidor no acepta ninguna de este tamaño. Vuelve a introducir la frase de recuperación y, esta vez, los códigos de todos los dispositivos de la lista: así no hace falta una copia nueva. Si no es posible, pide a quien lleva el servidor que permita copias más grandes.",
      join_list_full:
        "La sesión está iniciada en este dispositivo, pero no puede entrar en la lista de dispositivos de la cuenta: otro cambio acaba de ocupar el último sitio. El diario que hay aquí sigue siendo el anterior. Los dispositivos de la lista conservan su copia. Si aún tienes alguno de ellos, abre en él «Dispositivos de esta cuenta»: en «Añadir otro dispositivo» verás qué se puede hacer. Si ya no tienes ninguno, pulsa «Sincronizar ahora» en este dispositivo: no se sustituye nada sin preguntar, y la aplicación te muestra entonces el camino que queda.",
      join_list_full_diary_taken:
        "El diario de la copia ya está en este dispositivo, pero el dispositivo no puede entrar en la lista de dispositivos de la cuenta: otro cambio acaba de ocupar el último sitio. Los dispositivos de la lista conservan su copia. Si aún tienes alguno de ellos, abre en él «Dispositivos de esta cuenta»: en «Añadir otro dispositivo» verás qué se puede hacer. Si ya no tienes ninguno, pulsa «Sincronizar ahora» en este dispositivo: no se sustituye nada sin preguntar, y la aplicación te muestra entonces el camino que queda.",
    },
    otherPhonePrompt:
      "La copia del servidor puede contener registros que guardó otro dispositivo y que este no tiene. Si subes ahora, se sustituye esa copia y esos registros se pierden. ¿Sustituirla?",
    earlierPhrasePrompt:
      "Esta copia se empezó con una frase de recuperación anterior, antes de que cambiara la frase de este dispositivo. Solo esa frase anterior la abrirá. La frase actual no. Si ya no tienes la frase anterior, cancela: no se envía nada. ¿La tienes y quieres subir la copia?",
    earlierPhraseAccept: "Subir con la frase anterior",
    phraseAccepted: "La frase es correcta. Ya puedes subir la copia.",
    phraseWrong:
      "Esta frase no corresponde a la clave de la copia de este dispositivo. Comprueba las 12 palabras y usa la última frase que se mostró o se introdujo en este dispositivo.",
    phraseSuperseded:
      "Mientras tanto ha cambiado la clave o la sesión de este dispositivo. Sube la copia de nuevo.",
  },
  de: {
    errors: {
      sync_server_update_required:
        "Ihr Sync-Server kennt die Art von Sicherung nicht, die diese Version der App erstellt. Es wurde nichts geändert, und das Tagebuch auf diesem Gerät funktioniert ohne den Server. Wenn Sie den Server selbst betreiben, installieren Sie seine neueste Version und versuchen Sie es dann erneut. Wenn ihn jemand anderes betreibt, bitten Sie diese Person darum.",
      sync_not_available_yet:
        "Ovumcy Cloud bietet diese Art von Sicherung für Ihr Konto noch nicht an. Es wurde nichts geändert. Bitte versuchen Sie es später erneut.",
      sync_data_from_newer_app:
        "Die Sync-Daten dieses Kontos wurden mit einer neueren Version der App gespeichert. Aktualisieren Sie die App und versuchen Sie es dann erneut. Es wurde nichts geändert.",
      backup_from_earlier_version:
        "Die Sicherung auf dem Server wurde mit einer früheren Version der App erstellt, und diese Version kann sie nicht öffnen. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Um die Einträge aus dieser Sicherung zu holen, nehmen Sie ein Gerät, auf dem noch die frühere Version ist: Stellen Sie die Sicherung dort wieder her, exportieren Sie alle Einträge als JSON und importieren Sie die Datei hier.",
      start_over_waiting:
        "Ein Neubeginn, der auf diesem Gerät gestartet wurde, ist nicht abgeschlossen. Bis das entschieden ist, wird nichts anderes geändert. Bewahren Sie so lange beide Phrasen auf: die frühere und die neue. Um ihn abzuschließen, tippen Sie auf „Neubeginn abschließen“. Um ihn aufzugeben, laden Sie noch einmal hoch und bestätigen Sie das.",
      signed_out_before_join:
        "Der Server nimmt diese Anmeldung nicht mehr an. Das kann einmal passieren, wenn ein anderes Gerät die Geräteliste ändert, bevor dieses hinzugefügt ist. Es ist nichts kaputt: Melden Sie sich noch einmal an und geben Sie die Wiederherstellungsphrase noch einmal ein.",
      recovery_phrase_needed:
        "Geben Sie unten die Wiederherstellungsphrase ein, die Sie für dieses Gerät aufbewahrt haben. Die neue Sicherung lässt sich dann mit ihr öffnen. Es wurde noch nichts hochgeladen.",
      other_recovery_phrase_valid:
        "Ein früherer Versuch hat diese Sicherung bereits mit einer anderen Wiederherstellungsphrase begonnen. Diese frühere Phrase öffnet die Sicherung, bewahren Sie sie also auf. Laden Sie die Sicherung danach erneut hoch.",
      device_not_joined:
        "Dieses Gerät wurde nicht zur Sicherung dieses Kontos hinzugefügt und kann sie daher weder öffnen noch ersetzen. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      device_removed:
        "Ein anderes Gerät hat dieses Gerät aus der Sicherung des Kontos entfernt. Es kann sie daher nicht mehr öffnen oder ersetzen. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      device_key_missing:
        "Dieses Gerät hat keinen Schlüssel erhalten, der die neueste Sicherung des Kontos öffnet. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Bitte versuchen Sie es später erneut.",
      device_key_wrong:
        "Ein anderes Gerät dieses Kontos hat diesem Gerät einen falschen Schlüssel für die neueste Sicherung geschickt. Sie kann hier daher weder geöffnet noch ersetzt werden. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      device_key_wrong_named:
        "Das Gerät mit dem Namen „%s“ hat diesem Gerät einen falschen Schlüssel für die neueste Sicherung geschickt. Sie kann hier daher weder geöffnet noch ersetzt werden. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      device_list_shortened:
        "Der Server zeigte einen älteren Stand dieses Kontos, als dieses Gerät schon kennt, oder gar keinen. Daher wurde nichts geändert. Versuchen Sie es später erneut. Wenn es wieder vorkommt, wenden Sie sich an die Person, die den Server betreibt.",
      device_list_refused:
        "Die Geräteliste dieses Kontos auf dem Server konnte nicht geprüft werden, daher wurde nichts geändert. Versuchen Sie es später erneut. Wenn es wieder vorkommt, wenden Sie sich an die Person, die den Server betreibt.",
      backup_refused:
        "Die Sicherung auf dem Server konnte nicht geprüft werden, daher wurde sie weder geöffnet noch ersetzt. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      sync_state_changed:
        "Die Sicherung oder die Geräte des Kontos haben sich inzwischen geändert. Bitte versuchen Sie es erneut.",
      device_state_unavailable:
        "Die Sync-Daten auf diesem Gerät konnten nicht gelesen oder gespeichert werden. Entsperren Sie das Gerät, starten Sie die App neu und versuchen Sie es dann erneut.",
      out_of_memory:
        "Dieses Gerät hat nicht genug freien Arbeitsspeicher für die Sicherung. Schließen Sie andere Apps und versuchen Sie es dann erneut.",
      phrase_of_other_account:
        "Diese Wiederherstellungsphrase öffnet die Sicherung dieses Kontos nicht. Prüfen Sie alle 12 Wörter und ob es die Phrase dieses Kontos ist. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      phrase_replaced:
        "Diese Wiederherstellungsphrase wurde durch eine neuere ersetzt und öffnet die Sicherung nicht mehr. Geben Sie die neueste Phrase dieses Kontos ein. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      other_list_shown:
        "Der Server zeigte für dieses Konto andere Geräte, als dieses Gerät kennt, und Ihre Phrase öffnet das Gezeigte nicht. Die Phrase kann trotzdem richtig sein. Es wurde nichts geändert. Versuchen Sie es später erneut. Wenn es wieder vorkommt, wenden Sie sich an die Person, die den Server betreibt.",
      recovery_key_refused:
        "Die Phrase ist richtig, aber auf dem Server liegt kein Schlüssel, der die Sicherung mit ihr öffnet. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Das kann helfen: Öffnen Sie auf einem Gerät, das noch zum Konto gehört, „Geräte dieses Kontos“ und entfernen Sie ein Gerät, das Sie nicht mehr verwenden. Dadurch entsteht ein neuer Schlüssel für die Phrase. Geben Sie die Phrase danach hier noch einmal ein.",
      recovery_key_refused_named:
        "Die Phrase ist richtig, aber das Gerät mit dem Namen „%s“ hat einen falschen Schlüssel dafür gespeichert. Daher lässt sich die Sicherung nicht öffnen. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Öffnen Sie auf einem anderen Gerät, das noch zum Konto gehört, „Geräte dieses Kontos“ und entfernen Sie jenes Gerät. Dadurch entsteht ein neuer Schlüssel für die Phrase. Geben Sie die Phrase danach hier noch einmal ein.",
      recovery_key_refused_numbered:
        "Die Phrase ist richtig, aber Gerät %s in der Liste des Kontos hat einen falschen Schlüssel dafür gespeichert. Daher lässt sich die Sicherung nicht öffnen. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Öffnen Sie auf einem anderen Gerät, das noch zum Konto gehört, „Geräte dieses Kontos“ und entfernen Sie das Gerät mit dieser Nummer. Dadurch entsteht ein neuer Schlüssel für die Phrase. Geben Sie die Phrase danach hier noch einmal ein. Ändert sich die Liste vorher, können sich auch die Nummern ändern: Geben Sie dann zuerst hier die Phrase ein, und die App nennt die jetzige Nummer.",
      removal_waiting:
        "Die Entfernung eines Geräts, die Sie früher bestätigt haben, ist nicht abgeschlossen. Bis dahin wird keine Sicherung hochgeladen. Öffnen Sie auf diesem Bildschirm „Geräte dieses Kontos“ und schließen Sie die Entfernung dort ab.",
      phrase_change_waiting:
        "Eine auf diesem Gerät begonnene Änderung der Wiederherstellungsphrase ist nicht abgeschlossen. Bis das entschieden ist, wird keine Sicherung hochgeladen. Bewahren Sie bis dahin beide Phrasen auf: die frühere und die neue. Um die Änderung abzuschließen, öffnen Sie „Geräte dieses Kontos“. Um sie aufzugeben, laden Sie die Sicherung noch einmal hoch und bestätigen Sie das.",
      phrase_changed_elsewhere:
        "Ein anderes Gerät dieses Kontos hat zuerst eine neue Wiederherstellungsphrase festgelegt. Mit dieser öffnet sich die Sicherung. Falls auf diesem Gerät eine neue Phrase angezeigt wurde, gilt sie nicht.",
      first_backup_needed:
        "Das Konto hat noch keine Sicherung, daher gibt es weder eine Phrase zum Ändern noch eine Geräteliste. Laden Sie die erste Sicherung hoch, dann ist beides da. Es wurde nichts geändert.",
      phrase_set_by_device_list:
        "Die Wiederherstellungsphrase dieses Kontos wird unter „Geräte dieses Kontos“ geändert. Es wurde nichts geändert.",
      phrase_needs_removal:
        "Die Geräteliste dieses Kontos ist fast voll. Ab jetzt lässt sich die Wiederherstellungsphrase nur noch zusammen mit der Entfernung eines Geräts ändern. Es wurde nichts geändert.",
      device_list_full:
        "Die Geräteliste dieses Kontos nimmt keine Änderung mehr auf, daher kann kein weiteres Gerät hinzugefügt werden. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten. Die Geräte in der Liste behalten ihre Sicherung. Wenn Sie noch eines davon haben, öffnen Sie dort „Geräte dieses Kontos“: Unter „Weiteres Gerät hinzufügen“ sehen Sie, was möglich ist. Wenn Sie keines mehr haben, tippen Sie auf diesem Gerät auf „Jetzt synchronisieren“: Ohne Rückfrage wird nichts ersetzt, und die App zeigt dann den Weg, der bleibt. Wenn diese Schaltfläche fehlt, wählen Sie zuerst „Wiederherstellungsphrase erstellen“ und melden Sie sich beim Konto an.",
      join_declined:
        "Dieses Gerät wurde nicht zum Konto hinzugefügt. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
      join_unfinished:
        "Dieses Gerät ist angemeldet, steht aber noch nicht in der Geräteliste des Kontos. Das Tagebuch hier ist noch das bisherige. Geben Sie die Wiederherstellungsphrase noch einmal ein, um den Vorgang abzuschließen.",
      join_unfinished_diary_taken:
        "Das Tagebuch aus der Sicherung ist jetzt auf diesem Gerät, das Gerät steht aber noch nicht in der Geräteliste des Kontos. Geben Sie die Wiederherstellungsphrase noch einmal ein, um den Vorgang abzuschließen.",
      join_backup_not_taken:
        "Dieses Gerät ist angemeldet, steht aber noch nicht in der Geräteliste des Kontos. Das Tagebuch hier ist noch das bisherige. Um ein Gerät wegzulassen, ist eine neue Sicherung nötig, und dieses Konto kann jetzt keine aufnehmen, in der Regel weil der Server keine in dieser Größe annimmt. Geben Sie die Wiederherstellungsphrase noch einmal ein und diesmal die Codes aller Geräte in der Liste: Dann ist keine neue Sicherung nötig. Wenn das nicht möglich ist, bitten Sie den Betreiber des Servers, größere Sicherungen zuzulassen.",
      join_backup_not_taken_diary_taken:
        "Das Tagebuch aus der Sicherung ist jetzt auf diesem Gerät, das Gerät steht aber noch nicht in der Geräteliste des Kontos. Um ein Gerät wegzulassen, ist eine neue Sicherung nötig, und dieses Konto kann jetzt keine aufnehmen, in der Regel weil der Server keine in dieser Größe annimmt. Geben Sie die Wiederherstellungsphrase noch einmal ein und diesmal die Codes aller Geräte in der Liste: Dann ist keine neue Sicherung nötig. Wenn das nicht möglich ist, bitten Sie den Betreiber des Servers, größere Sicherungen zuzulassen.",
      join_list_full:
        "Dieses Gerät ist angemeldet, kann aber nicht in die Geräteliste des Kontos kommen: Eine andere Änderung hat gerade den letzten Platz belegt. Das Tagebuch hier ist noch das bisherige. Die Geräte in der Liste behalten ihre Sicherung. Wenn Sie noch eines davon haben, öffnen Sie dort „Geräte dieses Kontos“: Unter „Weiteres Gerät hinzufügen“ sehen Sie, was möglich ist. Wenn Sie keines mehr haben, tippen Sie auf diesem Gerät auf „Jetzt synchronisieren“: Ohne Rückfrage wird nichts ersetzt, und die App zeigt dann den Weg, der bleibt.",
      join_list_full_diary_taken:
        "Das Tagebuch aus der Sicherung ist jetzt auf diesem Gerät, das Gerät kann aber nicht in die Geräteliste des Kontos kommen: Eine andere Änderung hat gerade den letzten Platz belegt. Die Geräte in der Liste behalten ihre Sicherung. Wenn Sie noch eines davon haben, öffnen Sie dort „Geräte dieses Kontos“: Unter „Weiteres Gerät hinzufügen“ sehen Sie, was möglich ist. Wenn Sie keines mehr haben, tippen Sie auf diesem Gerät auf „Jetzt synchronisieren“: Ohne Rückfrage wird nichts ersetzt, und die App zeigt dann den Weg, der bleibt.",
    },
    otherPhonePrompt:
      "Die Sicherung auf dem Server kann Einträge enthalten, die ein anderes Gerät gespeichert hat und die auf diesem Gerät fehlen. Wenn Sie jetzt hochladen, wird sie ersetzt, und diese Einträge gehen verloren. Ersetzen?",
    earlierPhrasePrompt:
      "Diese Sicherung wurde mit einer früheren Wiederherstellungsphrase begonnen, bevor sich die Phrase auf diesem Gerät geändert hat. Nur diese frühere Phrase öffnet sie. Die aktuelle Phrase öffnet sie nicht. Wenn Sie die frühere Phrase nicht mehr haben, brechen Sie ab: Es wird nichts gesendet. Haben Sie sie noch und möchten Sie die Sicherung hochladen?",
    earlierPhraseAccept: "Mit früherer Phrase hochladen",
    phraseAccepted: "Die Phrase stimmt. Sie können Ihre Sicherung jetzt hochladen.",
    phraseWrong:
      "Diese Phrase gehört nicht zum Sicherungsschlüssel auf diesem Gerät. Prüfen Sie alle 12 Wörter und verwenden Sie die Phrase, die auf diesem Gerät zuletzt angezeigt oder eingegeben wurde.",
    phraseSuperseded:
      "Der Schlüssel oder die Anmeldung auf diesem Gerät hat sich inzwischen geändert. Laden Sie Ihre Sicherung erneut hoch.",
  },
  fr: {
    errors: {
      sync_server_update_required:
        "Votre serveur de synchronisation ne connaît pas le type de sauvegarde que fait cette version de l'application. Rien n'a été modifié, et le journal de cet appareil fonctionne sans le serveur. Si vous gérez vous-même le serveur, installez sa version la plus récente, puis réessayez. Si quelqu'un d'autre le gère, demandez-lui de le faire.",
      sync_not_available_yet:
        "Ovumcy Cloud ne propose pas encore ce type de sauvegarde pour votre compte. Rien n'a été modifié. Réessayez plus tard.",
      sync_data_from_newer_app:
        "Les données de synchronisation de ce compte ont été enregistrées par une version plus récente de l'application. Mettez l'application à jour, puis réessayez. Rien n'a été modifié.",
      backup_from_earlier_version:
        "La sauvegarde du serveur a été faite par une version antérieure de l'application, et cette version-ci ne peut pas l'ouvrir. Rien n'a été modifié. Le journal de cet appareil est conservé. Pour récupérer les entrées de cette sauvegarde, prenez un appareil qui a encore la version antérieure : restaurez-y la sauvegarde, exportez toutes les entrées en JSON, puis importez le fichier ici.",
      start_over_waiting:
        "Un nouveau départ lancé sur cet appareil n'est pas terminé, et rien d'autre n'est modifié tant que ce n'est pas décidé. D'ici là, gardez les deux phrases : la précédente et la nouvelle. Pour le terminer, appuyez sur « Terminer le nouveau départ ». Pour y renoncer, envoyez à nouveau la sauvegarde et confirmez-le.",
      signed_out_before_join:
        "Le serveur n'accepte plus cette connexion. Cela peut arriver une fois, quand un autre appareil modifie la liste des appareils avant que celui-ci y soit ajouté. Rien n'est cassé : reconnectez-vous, puis saisissez à nouveau la phrase de récupération.",
      recovery_phrase_needed:
        "Saisissez ci-dessous la phrase de récupération que vous avez conservée pour cet appareil. La nouvelle sauvegarde s'ouvrira avec elle. Rien n'a encore été envoyé.",
      other_recovery_phrase_valid:
        "Une tentative précédente a déjà commencé cette sauvegarde avec une autre phrase de récupération. C'est cette phrase précédente qui ouvre la sauvegarde, donc conservez-la. Envoyez ensuite la sauvegarde de nouveau.",
      device_not_joined:
        "Cet appareil n'a pas été ajouté à la sauvegarde de ce compte, il ne peut donc ni l'ouvrir ni la remplacer. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      device_removed:
        "Un autre appareil a retiré celui-ci de la sauvegarde du compte, il ne peut donc plus l'ouvrir ni la remplacer. Le journal de cet appareil est conservé.",
      device_key_missing:
        "Cet appareil n'a pas reçu de clé qui ouvre la sauvegarde la plus récente du compte. Rien n'a été modifié. Le journal de cet appareil est conservé. Réessayez plus tard.",
      device_key_wrong:
        "Un autre appareil de ce compte a envoyé à celui-ci une mauvaise clé pour la sauvegarde la plus récente, elle ne peut donc être ni ouverte ni remplacée ici. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      device_key_wrong_named:
        "L'appareil nommé « %s » a envoyé à celui-ci une mauvaise clé pour la sauvegarde la plus récente, elle ne peut donc être ni ouverte ni remplacée ici. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      device_list_shortened:
        "Le serveur a présenté un état de ce compte plus ancien que celui que cet appareil connaît déjà, ou aucun, donc rien n'a été modifié. Réessayez plus tard. Si cela se reproduit, contactez la personne qui gère le serveur.",
      device_list_refused:
        "La liste des appareils de ce compte sur le serveur n'a pas pu être vérifiée, donc rien n'a été modifié. Réessayez plus tard. Si cela se reproduit, contactez la personne qui gère le serveur.",
      backup_refused:
        "La sauvegarde du serveur n'a pas pu être vérifiée, elle n'a donc été ni ouverte ni remplacée. Le journal de cet appareil est conservé.",
      sync_state_changed:
        "La sauvegarde ou les appareils du compte ont changé entre-temps. Réessayez.",
      device_state_unavailable:
        "Les données de synchronisation de cet appareil n'ont pas pu être lues ou enregistrées. Déverrouillez l'appareil, redémarrez l'application, puis réessayez.",
      out_of_memory:
        "Cet appareil n'a pas assez de mémoire libre pour la sauvegarde. Fermez d'autres applications, puis réessayez.",
      phrase_of_other_account:
        "Cette phrase de récupération n'ouvre pas la sauvegarde de ce compte. Vérifiez les 12 mots et assurez-vous que c'est bien la phrase de ce compte. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      phrase_replaced:
        "Cette phrase de récupération a été remplacée par une plus récente, elle n'ouvre donc plus la sauvegarde. Saisissez la phrase la plus récente de ce compte. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      other_list_shown:
        "Le serveur a présenté pour ce compte d'autres appareils que ceux que celui-ci connaît, et votre phrase n'ouvre pas ce qu'il a présenté. La phrase peut malgré tout être correcte. Rien n'a été modifié. Réessayez plus tard. Si cela se reproduit, contactez la personne qui gère le serveur.",
      recovery_key_refused:
        "La phrase est correcte, mais le serveur n'a aucune clé qui ouvre la sauvegarde avec elle. Rien n'a été modifié. Le journal de cet appareil est conservé. Ceci peut aider : sur un appareil qui fait encore partie du compte, ouvrez « Appareils de ce compte » et retirez un appareil que vous n'utilisez plus. Une nouvelle clé est alors créée pour la phrase. Saisissez ensuite de nouveau la phrase ici.",
      recovery_key_refused_named:
        "La phrase est correcte, mais l'appareil nommé « %s » a enregistré une mauvaise clé pour elle, la sauvegarde ne s'ouvre donc pas. Rien n'a été modifié. Le journal de cet appareil est conservé. Sur un autre appareil qui fait encore partie du compte, ouvrez « Appareils de ce compte » et retirez cet appareil-là. Une nouvelle clé est alors créée pour la phrase. Saisissez ensuite de nouveau la phrase ici.",
      recovery_key_refused_numbered:
        "La phrase est correcte, mais l'appareil %s de la liste du compte a enregistré une mauvaise clé pour elle, la sauvegarde ne s'ouvre donc pas. Rien n'a été modifié. Le journal de cet appareil est conservé. Sur un autre appareil qui fait encore partie du compte, ouvrez « Appareils de ce compte » et retirez l'appareil qui porte ce numéro. Une nouvelle clé est alors créée pour la phrase. Saisissez ensuite de nouveau la phrase ici. Si la liste change avant cela, les numéros peuvent changer aussi : saisissez d'abord la phrase ici, et l'application vous donnera le numéro actuel.",
      removal_waiting:
        "Le retrait d'un appareil que vous avez confirmé plus tôt n'est pas terminé, et aucune sauvegarde n'est envoyée d'ici là. Ouvrez « Appareils de ce compte » sur cet écran et terminez-y le retrait.",
      phrase_change_waiting:
        "Un changement de la phrase de récupération commencé sur cet appareil n'est pas terminé, et aucune sauvegarde n'est envoyée tant que ce n'est pas décidé. D'ici là, conservez les deux phrases : la précédente et la nouvelle. Pour terminer le changement, ouvrez « Appareils de ce compte ». Pour y renoncer, envoyez à nouveau la sauvegarde et confirmez-le.",
      phrase_changed_elsewhere:
        "Un autre appareil de ce compte a défini le premier une nouvelle phrase de récupération. C'est elle qui ouvre la sauvegarde. Si une nouvelle phrase a été affichée sur cet appareil, elle n'est pas en vigueur.",
      first_backup_needed:
        "Le compte n'a pas encore de sauvegarde : il n'y a donc ni phrase à changer ni liste d'appareils. Envoyez la première sauvegarde, et les deux seront là. Rien n'a été modifié.",
      phrase_set_by_device_list:
        "La phrase de récupération de ce compte se change sous « Appareils de ce compte ». Rien n'a été modifié.",
      phrase_needs_removal:
        "La liste des appareils de ce compte est presque pleine. Désormais, la phrase de récupération ne peut être changée qu'en retirant un appareil en même temps. Rien n'a été modifié.",
      device_list_full:
        "La liste des appareils de ce compte n'accepte plus aucun changement, aucun appareil ne peut donc plus y être ajouté. Rien n'a été modifié. Le journal de cet appareil est conservé. Les appareils de la liste gardent leur sauvegarde. Si vous avez encore l'un d'eux, ouvrez-y « Appareils de ce compte » : sous « Ajouter un autre appareil », vous verrez ce qu'il est possible de faire. Si vous n'en avez plus aucun, touchez « Synchroniser maintenant » sur cet appareil : rien n'est remplacé sans question, et l'application indique alors la solution qui reste. Si ce bouton n'apparaît pas, choisissez d'abord « Créer la phrase de récupération » et connectez-vous au compte.",
      join_declined:
        "Cet appareil n'a pas été ajouté au compte. Rien n'a été modifié. Le journal de cet appareil est conservé.",
      join_unfinished:
        "Cet appareil est connecté, mais il n'est pas encore dans la liste des appareils du compte. Le journal présent ici est toujours le précédent. Saisissez de nouveau la phrase de récupération pour terminer.",
      join_unfinished_diary_taken:
        "Le journal de la sauvegarde est maintenant sur cet appareil, mais l'appareil n'est pas encore dans la liste des appareils du compte. Saisissez de nouveau la phrase de récupération pour terminer.",
      join_backup_not_taken:
        "Cet appareil est connecté, mais il n'est pas encore dans la liste des appareils du compte. Le journal présent ici est toujours le précédent. Pour laisser un appareil de côté, il faut une nouvelle sauvegarde, et ce compte ne peut pas en recevoir pour l'instant, en général parce que le serveur n'en accepte aucune de cette taille. Saisissez de nouveau la phrase de récupération et, cette fois, les codes de tous les appareils de la liste : aucune nouvelle sauvegarde n'est alors nécessaire. Si ce n'est pas possible, demandez à la personne qui gère le serveur d'autoriser des sauvegardes plus grandes.",
      join_backup_not_taken_diary_taken:
        "Le journal de la sauvegarde est maintenant sur cet appareil, mais l'appareil n'est pas encore dans la liste des appareils du compte. Pour laisser un appareil de côté, il faut une nouvelle sauvegarde, et ce compte ne peut pas en recevoir pour l'instant, en général parce que le serveur n'en accepte aucune de cette taille. Saisissez de nouveau la phrase de récupération et, cette fois, les codes de tous les appareils de la liste : aucune nouvelle sauvegarde n'est alors nécessaire. Si ce n'est pas possible, demandez à la personne qui gère le serveur d'autoriser des sauvegardes plus grandes.",
      join_list_full:
        "Cet appareil est connecté, mais il ne peut pas entrer dans la liste des appareils du compte : un autre changement vient d'y prendre la dernière place. Le journal présent ici est toujours le précédent. Les appareils de la liste gardent leur sauvegarde. Si vous avez encore l'un d'eux, ouvrez-y « Appareils de ce compte » : sous « Ajouter un autre appareil », vous verrez ce qu'il est possible de faire. Si vous n'en avez plus aucun, touchez « Synchroniser maintenant » sur cet appareil : rien n'est remplacé sans question, et l'application indique alors la solution qui reste.",
      join_list_full_diary_taken:
        "Le journal de la sauvegarde est maintenant sur cet appareil, mais l'appareil ne peut pas entrer dans la liste des appareils du compte : un autre changement vient d'y prendre la dernière place. Les appareils de la liste gardent leur sauvegarde. Si vous avez encore l'un d'eux, ouvrez-y « Appareils de ce compte » : sous « Ajouter un autre appareil », vous verrez ce qu'il est possible de faire. Si vous n'en avez plus aucun, touchez « Synchroniser maintenant » sur cet appareil : rien n'est remplacé sans question, et l'application indique alors la solution qui reste.",
    },
    otherPhonePrompt:
      "La sauvegarde du serveur peut contenir des entrées enregistrées par un autre appareil et absentes de celui-ci. Un envoi maintenant la remplace, et ces entrées sont perdues. La remplacer ?",
    earlierPhrasePrompt:
      "Cette sauvegarde a été commencée avec une phrase de récupération précédente, avant que la phrase de cet appareil ne change. Seule cette phrase précédente l'ouvrira. La phrase actuelle ne l'ouvrira pas. Si vous n'avez plus la phrase précédente, annulez : rien n'est envoyé. L'avez-vous et voulez-vous envoyer la sauvegarde ?",
    earlierPhraseAccept: "Envoyer avec la phrase précédente",
    phraseAccepted: "La phrase est correcte. Vous pouvez maintenant envoyer votre sauvegarde.",
    phraseWrong:
      "Cette phrase ne correspond pas à la clé de sauvegarde de cet appareil. Vérifiez les 12 mots et utilisez la dernière phrase affichée ou saisie sur cet appareil.",
    phraseSuperseded:
      "La clé ou la connexion de cet appareil a changé entre-temps. Envoyez de nouveau votre sauvegarde.",
  },
  it: {
    errors: {
      sync_server_update_required:
        "Il tuo server di sincronizzazione non conosce il tipo di backup creato da questa versione dell'app. Non è stato cambiato nulla, e il diario su questo dispositivo funziona senza il server. Se il server lo gestisci tu, installa la sua versione più recente, poi riprova. Se lo gestisce qualcun altro, chiedi a quella persona di farlo.",
      sync_not_available_yet:
        "Ovumcy Cloud non offre ancora questo tipo di backup per il tuo account. Non è stato cambiato nulla. Riprova più tardi.",
      sync_data_from_newer_app:
        "I dati di sincronizzazione di questo account sono stati salvati da una versione più recente dell'app. Aggiorna l'app, poi riprova. Non è stato cambiato nulla.",
      backup_from_earlier_version:
        "Il backup sul server è stato creato da una versione precedente dell'app e questa versione non può aprirlo. Non è stato cambiato nulla. Il diario su questo dispositivo resta. Per recuperare le voci di quel backup, usa un dispositivo che ha ancora la versione precedente: ripristina lì il backup, esporta tutte le voci come JSON e importa il file qui.",
      start_over_waiting:
        "Un nuovo inizio avviato su questo dispositivo non è completo, e finché non si decide non viene cambiato nient'altro. Fino ad allora conserva entrambe le frasi: la precedente e la nuova. Per completarlo, premi «Completa il nuovo inizio». Per rinunciarvi, carica di nuovo il backup e confermalo.",
      signed_out_before_join:
        "Il server non accetta più questo accesso. Può succedere una volta, quando un altro dispositivo cambia l'elenco dei dispositivi prima che questo venga aggiunto. Non c'è nulla di rotto: accedi di nuovo e inserisci ancora la frase di recupero.",
      recovery_phrase_needed:
        "Inserisci qui sotto la frase di recupero che hai conservato per questo dispositivo. Il nuovo backup si aprirà con quella frase. Non è stato ancora caricato nulla.",
      other_recovery_phrase_valid:
        "Un tentativo precedente ha già iniziato questo backup con un'altra frase di recupero. È quella frase precedente ad aprire il backup, quindi conservala. Poi carica di nuovo il backup.",
      device_not_joined:
        "Questo dispositivo non è stato aggiunto al backup di questo account, quindi non può aprirlo né sostituirlo. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      device_removed:
        "Un altro dispositivo ha rimosso questo dal backup dell'account, quindi non può più aprirlo né sostituirlo. Il diario su questo dispositivo resta.",
      device_key_missing:
        "Questo dispositivo non ha ricevuto una chiave che apra il backup più recente dell'account. Non è stato cambiato nulla. Il diario su questo dispositivo resta. Riprova più tardi.",
      device_key_wrong:
        "Un altro dispositivo di questo account ha inviato a questo una chiave sbagliata per il backup più recente, quindi qui non è possibile aprirlo né sostituirlo. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      device_key_wrong_named:
        "Il dispositivo chiamato «%s» ha inviato a questo una chiave sbagliata per il backup più recente, quindi qui non è possibile aprirlo né sostituirlo. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      device_list_shortened:
        "Il server ha mostrato uno stato di questo account più vecchio di quello che questo dispositivo già conosce, oppure nessuno, quindi non è stato cambiato nulla. Riprova più tardi. Se succede di nuovo, contatta chi gestisce il server.",
      device_list_refused:
        "Non è stato possibile verificare l'elenco dei dispositivi di questo account sul server, quindi non è stato cambiato nulla. Riprova più tardi. Se succede di nuovo, contatta chi gestisce il server.",
      backup_refused:
        "Non è stato possibile verificare il backup sul server, quindi non è stato aperto né sostituito. Il diario su questo dispositivo resta.",
      sync_state_changed:
        "Nel frattempo il backup o i dispositivi dell'account sono cambiati. Riprova.",
      device_state_unavailable:
        "Non è stato possibile leggere o salvare i dati di sincronizzazione su questo dispositivo. Sblocca il dispositivo, riavvia l'app, poi riprova.",
      out_of_memory:
        "Questo dispositivo non ha abbastanza memoria libera per il backup. Chiudi altre app, poi riprova.",
      phrase_of_other_account:
        "Questa frase di recupero non apre il backup di questo account. Controlla tutte le 12 parole e che la frase sia quella di questo account. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      phrase_replaced:
        "Questa frase di recupero è stata sostituita da una più recente, quindi non apre più il backup. Inserisci la frase più recente di questo account. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      other_list_shown:
        "Il server ha mostrato per questo account dispositivi diversi da quelli che questo conosce, e la tua frase non apre ciò che ha mostrato. La frase può comunque essere giusta. Non è stato cambiato nulla. Riprova più tardi. Se succede di nuovo, contatta chi gestisce il server.",
      recovery_key_refused:
        "La frase è giusta, ma sul server non c'è una chiave che apra il backup con quella frase. Non è stato cambiato nulla. Il diario su questo dispositivo resta. Questo può aiutare: su un dispositivo ancora presente nell'account, apri «Dispositivi di questo account» e rimuovi un dispositivo che non usi più. Così si crea una nuova chiave per la frase. Poi inserisci di nuovo la frase qui.",
      recovery_key_refused_named:
        "La frase è giusta, ma il dispositivo chiamato «%s» ha salvato una chiave sbagliata per quella frase, quindi il backup non si apre. Non è stato cambiato nulla. Il diario su questo dispositivo resta. Su un altro dispositivo ancora presente nell'account, apri «Dispositivi di questo account» e rimuovi quel dispositivo. Così si crea una nuova chiave per la frase. Poi inserisci di nuovo la frase qui.",
      recovery_key_refused_numbered:
        "La frase è giusta, ma il dispositivo %s nell'elenco dell'account ha salvato una chiave sbagliata per quella frase, quindi il backup non si apre. Non è stato cambiato nulla. Il diario su questo dispositivo resta. Su un altro dispositivo ancora presente nell'account, apri «Dispositivi di questo account» e rimuovi il dispositivo con quel numero. Così si crea una nuova chiave per la frase. Poi inserisci di nuovo la frase qui. Se prima di allora l'elenco cambia, possono cambiare anche i numeri: inserisci prima la frase qui e l'app ti dirà il numero attuale.",
      removal_waiting:
        "La rimozione di un dispositivo che hai confermato prima non è finita, e fino ad allora non viene caricato alcun backup. Apri «Dispositivi di questo account» in questa schermata e finisci lì la rimozione.",
      phrase_change_waiting:
        "Un cambio della frase di recupero iniziato su questo dispositivo non è finito, e finché non è deciso non viene caricato alcun backup. Fino ad allora conserva entrambe le frasi: quella precedente e quella nuova. Per finire il cambio, apri «Dispositivi di questo account». Per rinunciarci, carica di nuovo il backup e confermalo.",
      phrase_changed_elsewhere:
        "Un altro dispositivo di questo account ha impostato per primo una nuova frase di recupero. È quella ad aprire il backup. Se su questo dispositivo è stata mostrata una nuova frase, non è in uso.",
      first_backup_needed:
        "L'account non ha ancora un backup, quindi non ci sono né una frase da cambiare né un elenco dei dispositivi. Carica il primo backup e ci saranno entrambi. Non è stato modificato nulla.",
      phrase_set_by_device_list:
        "La frase di recupero di questo account si cambia in «Dispositivi di questo account». Non è stato modificato nulla.",
      phrase_needs_removal:
        "L'elenco dei dispositivi di questo account è quasi pieno. D'ora in poi la frase di recupero si può cambiare solo insieme alla rimozione di un dispositivo. Non è stato modificato nulla.",
      device_list_full:
        "L'elenco dei dispositivi di questo account non accetta più modifiche, quindi non si può aggiungere nessun altro dispositivo. Non è stato cambiato nulla. Il diario su questo dispositivo resta. I dispositivi nell'elenco mantengono il loro backup. Se ne hai ancora uno, apri lì «Dispositivi di questo account»: in «Aggiungi un altro dispositivo» vedrai che cosa si può fare. Se non ne hai più nessuno, tocca «Sincronizza ora» su questo dispositivo: nulla viene sostituito senza chiedere, e l'app mostra poi la strada che resta. Se il pulsante non c'è, scegli prima «Crea frase di recupero» e accedi all'account.",
      join_declined:
        "Questo dispositivo non è stato aggiunto all'account. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
      join_unfinished:
        "Su questo dispositivo l'accesso è stato eseguito, ma il dispositivo non è ancora nell'elenco dei dispositivi dell'account. Il diario qui è ancora quello di prima. Inserisci di nuovo la frase di recupero per finire.",
      join_unfinished_diary_taken:
        "Il diario del backup è ora su questo dispositivo, ma il dispositivo non è ancora nell'elenco dei dispositivi dell'account. Inserisci di nuovo la frase di recupero per finire.",
      join_backup_not_taken:
        "Su questo dispositivo l'accesso è stato eseguito, ma il dispositivo non è ancora nell'elenco dei dispositivi dell'account. Il diario qui è ancora quello di prima. Per lasciare fuori un dispositivo serve un nuovo backup, e questo account ora non può riceverne uno, di solito perché il server non ne accetta di queste dimensioni. Inserisci di nuovo la frase di recupero e, questa volta, i codici di tutti i dispositivi nell'elenco: così non serve un nuovo backup. Se non è possibile, chiedi a chi gestisce il server di consentire backup più grandi.",
      join_backup_not_taken_diary_taken:
        "Il diario del backup è ora su questo dispositivo, ma il dispositivo non è ancora nell'elenco dei dispositivi dell'account. Per lasciare fuori un dispositivo serve un nuovo backup, e questo account ora non può riceverne uno, di solito perché il server non ne accetta di queste dimensioni. Inserisci di nuovo la frase di recupero e, questa volta, i codici di tutti i dispositivi nell'elenco: così non serve un nuovo backup. Se non è possibile, chiedi a chi gestisce il server di consentire backup più grandi.",
      join_list_full:
        "Su questo dispositivo l'accesso è stato eseguito, ma il dispositivo non può entrare nell'elenco dei dispositivi dell'account: un'altra modifica ha appena occupato l'ultimo posto. Il diario qui è ancora quello di prima. I dispositivi nell'elenco mantengono il loro backup. Se ne hai ancora uno, apri lì «Dispositivi di questo account»: in «Aggiungi un altro dispositivo» vedrai che cosa si può fare. Se non ne hai più nessuno, tocca «Sincronizza ora» su questo dispositivo: nulla viene sostituito senza chiedere, e l'app mostra poi la strada che resta.",
      join_list_full_diary_taken:
        "Il diario del backup è ora su questo dispositivo, ma il dispositivo non può entrare nell'elenco dei dispositivi dell'account: un'altra modifica ha appena occupato l'ultimo posto. I dispositivi nell'elenco mantengono il loro backup. Se ne hai ancora uno, apri lì «Dispositivi di questo account»: in «Aggiungi un altro dispositivo» vedrai che cosa si può fare. Se non ne hai più nessuno, tocca «Sincronizza ora» su questo dispositivo: nulla viene sostituito senza chiedere, e l'app mostra poi la strada che resta.",
    },
    otherPhonePrompt:
      "Il backup sul server può contenere voci salvate da un altro dispositivo che questo non ha. Se carichi ora, quel backup viene sostituito e quelle voci vanno perse. Sostituirlo?",
    earlierPhrasePrompt:
      "Questo backup è stato iniziato con una frase di recupero precedente, prima che la frase su questo dispositivo cambiasse. Solo quella frase precedente lo aprirà. La frase attuale no. Se non hai più la frase precedente, annulla: non viene inviato nulla. Ce l'hai e vuoi caricare il backup?",
    earlierPhraseAccept: "Carica con la frase precedente",
    phraseAccepted: "La frase è corretta. Ora puoi caricare il backup.",
    phraseWrong:
      "Questa frase non corrisponde alla chiave di backup di questo dispositivo. Controlla tutte le 12 parole e usa l'ultima frase mostrata o inserita su questo dispositivo.",
    phraseSuperseded:
      "Nel frattempo la chiave o l'accesso su questo dispositivo è cambiato. Carica di nuovo il backup.",
  },
  da: {
    errors: {
      sync_server_update_required:
        "Din synkroniseringsserver kender ikke den slags backup, som denne version af appen laver. Intet blev ændret, og dagbogen på denne enhed virker uden serveren. Hvis du selv driver serveren, så installér dens nyeste version, og prøv igen. Hvis en anden driver den, så bed vedkommende om det.",
      sync_not_available_yet:
        "Ovumcy Cloud tilbyder endnu ikke denne slags backup til din konto. Intet blev ændret. Prøv igen senere.",
      sync_data_from_newer_app:
        "Kontoens synkroniseringsdata er gemt af en nyere version af appen. Opdater appen, og prøv igen. Intet blev ændret.",
      backup_from_earlier_version:
        "Backuppen på serveren er lavet af en tidligere version af appen, og denne version kan ikke åbne den. Intet blev ændret. Dagbogen på denne enhed bevares. Vil du have registreringerne ud af den backup, så brug en enhed, der stadig har den tidligere version: Gendan backuppen dér, eksportér alle registreringer som JSON, og importér filen her.",
      start_over_waiting:
        "En ny start, der blev begyndt på denne enhed, er ikke afsluttet, og intet andet ændres, før det er afgjort. Behold indtil da begge fraser: den tidligere og den nye. Tryk på “Afslut den nye start” for at afslutte den. Hvis du vil opgive den, så upload igen, og bekræft det.",
      signed_out_before_join:
        "Serveren accepterer ikke længere dette login. Det kan ske én gang, når en anden enhed ændrer listen over enheder, før denne er tilføjet. Intet er i stykker: Log ind igen, og indtast gendannelsesfrasen igen.",
      recovery_phrase_needed:
        "Indtast nedenfor den gendannelsesfrase, du har gemt til denne enhed. Den nye backup kan åbnes med den. Der er ikke uploadet noget endnu.",
      other_recovery_phrase_valid:
        "Et tidligere forsøg har allerede påbegyndt denne backup med en anden gendannelsesfrase. Det er den tidligere frase, der åbner backuppen, så gem den. Upload derefter igen.",
      device_not_joined:
        "Denne enhed er ikke føjet til kontoens backup, så den kan hverken åbne eller erstatte den. Intet blev ændret. Dagbogen på denne enhed bevares.",
      device_removed:
        "En anden enhed har fjernet denne fra kontoens backup, så den kan ikke længere åbne eller erstatte den. Dagbogen på denne enhed bevares.",
      device_key_missing:
        "Denne enhed har ikke modtaget en nøgle, der åbner kontoens nyeste backup. Intet blev ændret. Dagbogen på denne enhed bevares. Prøv igen senere.",
      device_key_wrong:
        "En anden enhed på denne konto har sendt denne enhed en forkert nøgle til den nyeste backup, så den kan hverken åbnes eller erstattes her. Intet blev ændret. Dagbogen på denne enhed bevares.",
      device_key_wrong_named:
        "Enheden med navnet “%s” har sendt denne enhed en forkert nøgle til den nyeste backup, så den kan hverken åbnes eller erstattes her. Intet blev ændret. Dagbogen på denne enhed bevares.",
      device_list_shortened:
        "Serveren viste en ældre tilstand for kontoen, end denne enhed allerede kender, eller slet ingen, så intet blev ændret. Prøv igen senere. Hvis det sker igen, så kontakt den, der driver serveren.",
      device_list_refused:
        "Listen over kontoens enheder på serveren kunne ikke kontrolleres, så intet blev ændret. Prøv igen senere. Hvis det sker igen, så kontakt den, der driver serveren.",
      backup_refused:
        "Backuppen på serveren kunne ikke kontrolleres, så den blev hverken åbnet eller erstattet. Dagbogen på denne enhed bevares.",
      sync_state_changed:
        "Backuppen eller kontoens enheder er ændret i mellemtiden. Prøv igen.",
      device_state_unavailable:
        "Synkroniseringsdata på denne enhed kunne ikke læses eller gemmes. Lås enheden op, genstart appen, og prøv igen.",
      out_of_memory:
        "Enheden har ikke nok ledig hukommelse til backuppen. Luk andre apps, og prøv igen.",
      phrase_of_other_account:
        "Denne gendannelsesfrase åbner ikke kontoens backup. Kontrollér alle 12 ord, og at frasen hører til denne konto. Intet blev ændret. Dagbogen på denne enhed bevares.",
      phrase_replaced:
        "Denne gendannelsesfrase er erstattet af en nyere, så den åbner ikke længere backuppen. Indtast kontoens nyeste frase. Intet blev ændret. Dagbogen på denne enhed bevares.",
      other_list_shown:
        "Serveren viste andre enheder for kontoen, end denne enhed kender, og din frase åbner ikke det, den viste. Frasen kan alligevel være rigtig. Intet blev ændret. Prøv igen senere. Hvis det sker igen, så kontakt den, der driver serveren.",
      recovery_key_refused:
        "Frasen er rigtig, men serveren har ingen nøgle, der åbner backuppen med den. Intet blev ændret. Dagbogen på denne enhed bevares. Dette kan hjælpe: Åbn “Enheder på denne konto” på en enhed, der stadig er på kontoen, og fjern en enhed, du ikke bruger længere. Så laves der en ny nøgle til frasen. Indtast derefter frasen her igen.",
      recovery_key_refused_named:
        "Frasen er rigtig, men enheden med navnet “%s” har gemt en forkert nøgle til den, så backuppen kan ikke åbnes. Intet blev ændret. Dagbogen på denne enhed bevares. Åbn “Enheder på denne konto” på en anden enhed, der stadig er på kontoen, og fjern den enhed. Så laves der en ny nøgle til frasen. Indtast derefter frasen her igen.",
      recovery_key_refused_numbered:
        "Frasen er rigtig, men enhed %s på kontoens liste har gemt en forkert nøgle til den, så backuppen kan ikke åbnes. Intet blev ændret. Dagbogen på denne enhed bevares. Åbn “Enheder på denne konto” på en anden enhed, der stadig er på kontoen, og fjern enheden med det nummer. Så laves der en ny nøgle til frasen. Indtast derefter frasen her igen. Hvis listen ændres inden da, kan numrene også ændre sig: Indtast først frasen her, så siger appen det nuværende nummer.",
      removal_waiting:
        "Fjernelsen af en enhed, som du har bekræftet tidligere, er ikke færdig, og indtil da uploades ingen backup. Åbn “Enheder på denne konto” på denne skærm, og gør fjernelsen færdig der.",
      phrase_change_waiting:
        "En ændring af gendannelsesfrasen, som blev påbegyndt på denne enhed, er ikke færdig, og der uploades ingen backup, før det er afgjort. Gem begge fraser indtil da: den tidligere og den nye. Åbn “Enheder på denne konto” for at gøre ændringen færdig. Hvis du vil opgive den, så upload backuppen igen, og bekræft det.",
      phrase_changed_elsewhere:
        "En anden enhed på denne konto har først angivet en ny gendannelsesfrase. Det er den, der åbner backuppen. Hvis der blev vist en ny frase på denne enhed, gælder den ikke.",
      first_backup_needed:
        "Kontoen har ingen backup endnu, så der er hverken en frase at skifte eller en liste over enheder. Upload den første backup, så er begge dele der. Intet blev ændret.",
      phrase_set_by_device_list:
        "Gendannelsesfrasen til denne konto skiftes under “Enheder på denne konto”. Intet blev ændret.",
      phrase_needs_removal:
        "Listen over enheder på denne konto er næsten fuld. Fra nu af kan gendannelsesfrasen kun ændres sammen med fjernelsen af en enhed. Intet blev ændret.",
      device_list_full:
        "Listen over kontoens enheder tager ikke imod flere ændringer, så der kan ikke tilføjes flere enheder. Intet blev ændret. Dagbogen på denne enhed bevares. Enhederne på listen beholder deres backup. Hvis du stadig har en af dem, så åbn “Enheder på denne konto” på den: Under “Tilføj en anden enhed” kan du se, hvad der kan gøres. Hvis du ikke har nogen af dem længere, så tryk på “Synkronisér nu” på denne enhed: Intet erstattes uden et spørgsmål, og appen viser derefter den vej, der er tilbage. Hvis knappen ikke er der, så vælg først “Opret gendannelsesfrase”, og log ind på kontoen.",
      join_declined:
        "Denne enhed blev ikke føjet til kontoen. Intet blev ændret. Dagbogen på denne enhed bevares.",
      join_unfinished:
        "Enheden er logget ind, men står endnu ikke på listen over kontoens enheder. Dagbogen her er stadig den tidligere. Indtast gendannelsesfrasen igen for at blive færdig.",
      join_unfinished_diary_taken:
        "Dagbogen fra backuppen er nu på denne enhed, men enheden står endnu ikke på listen over kontoens enheder. Indtast gendannelsesfrasen igen for at blive færdig.",
      join_backup_not_taken:
        "Enheden er logget ind, men står endnu ikke på listen over kontoens enheder. Dagbogen her er stadig den tidligere. Når en enhed skal udelades, kræver det en ny backup, og den kan kontoen ikke tage imod nu, som regel fordi serveren ikke accepterer nogen i den størrelse. Indtast gendannelsesfrasen igen og denne gang koderne for alle enheder på listen: Så er en ny backup ikke nødvendig. Hvis det ikke er muligt, så bed den, der driver serveren, om at tillade større backupper.",
      join_backup_not_taken_diary_taken:
        "Dagbogen fra backuppen er nu på denne enhed, men enheden står endnu ikke på listen over kontoens enheder. Når en enhed skal udelades, kræver det en ny backup, og den kan kontoen ikke tage imod nu, som regel fordi serveren ikke accepterer nogen i den størrelse. Indtast gendannelsesfrasen igen og denne gang koderne for alle enheder på listen: Så er en ny backup ikke nødvendig. Hvis det ikke er muligt, så bed den, der driver serveren, om at tillade større backupper.",
      join_list_full:
        "Enheden er logget ind, men kan ikke komme på listen over kontoens enheder: En anden ændring har lige taget den sidste plads. Dagbogen her er stadig den tidligere. Enhederne på listen beholder deres backup. Hvis du stadig har en af dem, så åbn “Enheder på denne konto” på den: Under “Tilføj en anden enhed” kan du se, hvad der kan gøres. Hvis du ikke har nogen af dem længere, så tryk på “Synkronisér nu” på denne enhed: Intet erstattes uden et spørgsmål, og appen viser derefter den vej, der er tilbage.",
      join_list_full_diary_taken:
        "Dagbogen fra backuppen er nu på denne enhed, men enheden kan ikke komme på listen over kontoens enheder: En anden ændring har lige taget den sidste plads. Enhederne på listen beholder deres backup. Hvis du stadig har en af dem, så åbn “Enheder på denne konto” på den: Under “Tilføj en anden enhed” kan du se, hvad der kan gøres. Hvis du ikke har nogen af dem længere, så tryk på “Synkronisér nu” på denne enhed: Intet erstattes uden et spørgsmål, og appen viser derefter den vej, der er tilbage.",
    },
    otherPhonePrompt:
      "Backuppen på serveren kan indeholde registreringer, som en anden enhed har gemt, og som denne enhed ikke har. Hvis du uploader nu, erstattes den, og de registreringer går tabt. Vil du erstatte den?",
    earlierPhrasePrompt:
      "Denne backup blev påbegyndt med en tidligere gendannelsesfrase, før frasen på denne enhed blev ændret. Kun den tidligere frase kan åbne den. Den nuværende frase kan ikke. Hvis du ikke længere har den tidligere frase, så annuller: Der sendes ikke noget. Har du den, og vil du uploade backuppen?",
    earlierPhraseAccept: "Upload med den tidligere frase",
    phraseAccepted: "Frasen er rigtig. Du kan uploade din backup nu.",
    phraseWrong:
      "Denne frase hører ikke til backupnøglen på denne enhed. Kontrollér alle 12 ord, og brug den frase, der sidst blev vist eller indtastet på denne enhed.",
    phraseSuperseded:
      "Nøglen eller login på denne enhed er ændret i mellemtiden. Upload din backup igen.",
  },
  ms: {
    errors: {
      sync_server_update_required:
        "Pelayan segerak anda tidak mengenali jenis sandaran yang dibuat oleh versi aplikasi ini. Tiada apa-apa diubah, dan diari pada peranti ini berfungsi tanpa pelayan. Jika anda sendiri mengendalikan pelayan itu, pasang versi terbaharunya, kemudian cuba lagi. Jika orang lain mengendalikannya, minta mereka melakukannya.",
      sync_not_available_yet:
        "Ovumcy Cloud belum menawarkan jenis sandaran ini untuk akaun anda. Tiada apa-apa diubah. Sila cuba lagi kemudian.",
      sync_data_from_newer_app:
        "Data segerak akaun ini disimpan oleh versi aplikasi yang lebih baharu. Kemas kini aplikasi, kemudian cuba lagi. Tiada apa-apa diubah.",
      backup_from_earlier_version:
        "Sandaran pada pelayan dibuat oleh versi aplikasi yang lebih lama, dan versi ini tidak boleh membukanya. Tiada apa-apa diubah. Diari pada peranti ini kekal. Untuk mendapatkan rekod daripada sandaran itu, gunakan peranti yang masih mempunyai versi lama: pulihkan sandaran di sana, eksport semua rekod sebagai JSON, kemudian import fail itu di sini.",
      start_over_waiting:
        "Permulaan semula yang dimulakan pada peranti ini belum selesai, dan tiada apa-apa lain diubah sebelum itu diputuskan. Sehingga itu simpan kedua-dua frasa: yang terdahulu dan yang baharu. Untuk menyelesaikannya, tekan “Selesaikan permulaan semula”. Untuk membatalkannya, muat naik semula dan sahkannya.",
      signed_out_before_join:
        "Pelayan tidak lagi menerima log masuk ini. Ini boleh berlaku sekali apabila peranti lain mengubah senarai peranti sebelum peranti ini ditambah. Tiada apa-apa yang rosak: log masuk semula, kemudian masukkan frasa pemulihan sekali lagi.",
      recovery_phrase_needed:
        "Masukkan di bawah frasa pemulihan yang anda simpan untuk peranti ini. Sandaran baharu akan dibuka dengannya. Belum ada apa-apa dimuat naik.",
      other_recovery_phrase_valid:
        "Percubaan terdahulu telah memulakan sandaran ini dengan frasa pemulihan yang lain. Frasa terdahulu itulah yang membuka sandaran, jadi simpanlah. Kemudian muat naik sekali lagi.",
      device_not_joined:
        "Peranti ini belum ditambahkan pada sandaran akaun ini, jadi ia tidak boleh membuka atau menggantikannya. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      device_removed:
        "Peranti lain telah membuang peranti ini daripada sandaran akaun, jadi ia tidak lagi boleh membuka atau menggantikannya. Diari pada peranti ini kekal.",
      device_key_missing:
        "Peranti ini tidak menerima kunci yang membuka sandaran terbaharu akaun ini. Tiada apa-apa diubah. Diari pada peranti ini kekal. Sila cuba lagi kemudian.",
      device_key_wrong:
        "Peranti lain dalam akaun ini telah menghantar kunci yang salah untuk sandaran terbaharu kepada peranti ini, jadi sandaran itu tidak dapat dibuka atau digantikan di sini. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      device_key_wrong_named:
        "Peranti bernama “%s” telah menghantar kunci yang salah untuk sandaran terbaharu kepada peranti ini, jadi sandaran itu tidak dapat dibuka atau digantikan di sini. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      device_list_shortened:
        "Pelayan menunjukkan keadaan akaun ini yang lebih lama daripada yang sudah diketahui oleh peranti ini, atau tiada langsung, jadi tiada apa-apa diubah. Cuba lagi kemudian. Jika ia berulang, hubungi pihak yang mengendalikan pelayan.",
      device_list_refused:
        "Senarai peranti akaun ini pada pelayan tidak dapat disahkan, jadi tiada apa-apa diubah. Cuba lagi kemudian. Jika ia berulang, hubungi pihak yang mengendalikan pelayan.",
      backup_refused:
        "Sandaran pada pelayan tidak dapat disahkan, jadi ia tidak dibuka dan tidak digantikan. Diari pada peranti ini kekal.",
      sync_state_changed:
        "Sandaran atau peranti akaun telah berubah sementara itu. Sila cuba lagi.",
      device_state_unavailable:
        "Data segerak pada peranti ini tidak dapat dibaca atau disimpan. Buka kunci peranti, mulakan semula aplikasi, kemudian cuba lagi.",
      out_of_memory:
        "Peranti ini tidak mempunyai memori kosong yang mencukupi untuk sandaran. Tutup aplikasi lain, kemudian cuba lagi.",
      phrase_of_other_account:
        "Frasa pemulihan ini tidak membuka sandaran akaun ini. Semak kesemua 12 perkataan dan pastikan ia frasa akaun ini. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      phrase_replaced:
        "Frasa pemulihan ini telah digantikan dengan yang lebih baharu, jadi ia tidak lagi membuka sandaran. Masukkan frasa terbaharu akaun ini. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      other_list_shown:
        "Pelayan menunjukkan peranti lain untuk akaun ini daripada yang diketahui oleh peranti ini, dan frasa anda tidak membuka apa yang ditunjukkannya. Frasa itu mungkin masih betul. Tiada apa-apa diubah. Cuba lagi kemudian. Jika ia berulang, hubungi pihak yang mengendalikan pelayan.",
      recovery_key_refused:
        "Frasa itu betul, tetapi pelayan tidak mempunyai kunci yang membuka sandaran dengannya. Tiada apa-apa diubah. Diari pada peranti ini kekal. Ini mungkin membantu: pada peranti yang masih ada dalam akaun, buka “Peranti dalam akaun ini” dan buang peranti yang tidak lagi anda gunakan. Kunci baharu untuk frasa itu akan dibuat. Kemudian masukkan frasa itu di sini sekali lagi.",
      recovery_key_refused_named:
        "Frasa itu betul, tetapi peranti bernama “%s” menyimpan kunci yang salah untuknya, jadi sandaran tidak dapat dibuka. Tiada apa-apa diubah. Diari pada peranti ini kekal. Pada peranti lain yang masih ada dalam akaun, buka “Peranti dalam akaun ini” dan buang peranti tersebut. Kunci baharu untuk frasa itu akan dibuat. Kemudian masukkan frasa itu di sini sekali lagi.",
      recovery_key_refused_numbered:
        "Frasa itu betul, tetapi peranti %s dalam senarai akaun menyimpan kunci yang salah untuknya, jadi sandaran tidak dapat dibuka. Tiada apa-apa diubah. Diari pada peranti ini kekal. Pada peranti lain yang masih ada dalam akaun, buka “Peranti dalam akaun ini” dan buang peranti dengan nombor itu. Kunci baharu untuk frasa itu akan dibuat. Kemudian masukkan frasa itu di sini sekali lagi. Jika senarai berubah sebelum itu, nombornya juga boleh berubah: masukkan frasa itu di sini dahulu, dan aplikasi akan menyebut nombor yang terkini.",
      removal_waiting:
        "Pembuangan peranti yang anda sahkan sebelum ini belum selesai, dan sandaran tidak dimuat naik sehingga ia selesai. Buka “Peranti dalam akaun ini” pada skrin ini dan selesaikan pembuangan di sana.",
      phrase_change_waiting:
        "Penukaran frasa pemulihan yang dimulakan pada peranti ini belum selesai, dan tiada sandaran dimuat naik sehingga perkara itu diputuskan. Sehingga itu simpan kedua-dua frasa: yang terdahulu dan yang baharu. Untuk menyelesaikan penukaran itu, buka “Peranti dalam akaun ini”. Untuk membatalkannya, muat naik sekali lagi dan sahkannya.",
      phrase_changed_elsewhere:
        "Peranti lain dalam akaun ini telah menetapkan frasa pemulihan baharu terlebih dahulu. Frasa itulah yang membuka sandaran. Jika frasa baharu dipaparkan pada peranti ini, ia tidak digunakan.",
      first_backup_needed:
        "Akaun belum mempunyai sandaran, jadi tiada frasa untuk ditukar dan tiada senarai peranti. Muat naik sandaran pertama, kemudian kedua-duanya akan ada. Tiada apa-apa yang diubah.",
      phrase_set_by_device_list:
        "Frasa pemulihan akaun ini ditukar di bawah “Peranti dalam akaun ini”. Tiada apa-apa yang diubah.",
      phrase_needs_removal:
        "Senarai peranti akaun ini hampir penuh. Mulai sekarang frasa pemulihan hanya boleh ditukar bersama pembuangan sebuah peranti. Tiada apa-apa yang diubah.",
      device_list_full:
        "Senarai peranti akaun ini tidak menerima perubahan lagi, jadi tiada peranti lain boleh ditambahkan. Tiada apa-apa diubah. Diari pada peranti ini kekal. Peranti dalam senarai mengekalkan sandarannya. Jika anda masih mempunyai salah satu peranti itu, buka “Peranti dalam akaun ini” padanya: di bawah “Tambah peranti lain”, anda akan melihat apa yang boleh dilakukan. Jika tiada satu pun lagi, tekan “Segerak sekarang” pada peranti ini: tiada apa-apa diganti tanpa soalan, dan aplikasi kemudian menunjukkan jalan yang masih ada. Jika butang itu tiada, pilih “Cipta frasa pemulihan” dahulu dan log masuk ke akaun.",
      join_declined:
        "Peranti ini tidak ditambahkan pada akaun. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
      join_unfinished:
        "Peranti ini sudah dilog masuk, tetapi belum berada dalam senarai peranti akaun. Diari di sini masih yang terdahulu. Masukkan frasa pemulihan sekali lagi untuk menyelesaikannya.",
      join_unfinished_diary_taken:
        "Diari daripada sandaran kini ada pada peranti ini, tetapi peranti ini belum berada dalam senarai peranti akaun. Masukkan frasa pemulihan sekali lagi untuk menyelesaikannya.",
      join_backup_not_taken:
        "Peranti ini sudah dilog masuk, tetapi belum berada dalam senarai peranti akaun. Diari di sini masih yang terdahulu. Untuk meninggalkan sesuatu peranti, sandaran baharu diperlukan, dan akaun ini tidak dapat menerimanya sekarang, biasanya kerana pelayan tidak menerima sandaran sebesar ini. Masukkan frasa pemulihan sekali lagi dan kali ini kod semua peranti dalam senarai: sandaran baharu tidak diperlukan lagi. Jika itu tidak mungkin, minta orang yang mengendalikan pelayan membenarkan sandaran yang lebih besar.",
      join_backup_not_taken_diary_taken:
        "Diari daripada sandaran kini ada pada peranti ini, tetapi peranti ini belum berada dalam senarai peranti akaun. Untuk meninggalkan sesuatu peranti, sandaran baharu diperlukan, dan akaun ini tidak dapat menerimanya sekarang, biasanya kerana pelayan tidak menerima sandaran sebesar ini. Masukkan frasa pemulihan sekali lagi dan kali ini kod semua peranti dalam senarai: sandaran baharu tidak diperlukan lagi. Jika itu tidak mungkin, minta orang yang mengendalikan pelayan membenarkan sandaran yang lebih besar.",
      join_list_full:
        "Peranti ini sudah dilog masuk, tetapi tidak dapat masuk ke dalam senarai peranti akaun: perubahan lain baru sahaja mengambil tempat terakhir. Diari di sini masih yang terdahulu. Peranti dalam senarai mengekalkan sandarannya. Jika anda masih mempunyai salah satu peranti itu, buka “Peranti dalam akaun ini” padanya: di bawah “Tambah peranti lain”, anda akan melihat apa yang boleh dilakukan. Jika tiada satu pun lagi, tekan “Segerak sekarang” pada peranti ini: tiada apa-apa diganti tanpa soalan, dan aplikasi kemudian menunjukkan jalan yang masih ada.",
      join_list_full_diary_taken:
        "Diari daripada sandaran kini ada pada peranti ini, tetapi peranti ini tidak dapat masuk ke dalam senarai peranti akaun: perubahan lain baru sahaja mengambil tempat terakhir. Peranti dalam senarai mengekalkan sandarannya. Jika anda masih mempunyai salah satu peranti itu, buka “Peranti dalam akaun ini” padanya: di bawah “Tambah peranti lain”, anda akan melihat apa yang boleh dilakukan. Jika tiada satu pun lagi, tekan “Segerak sekarang” pada peranti ini: tiada apa-apa diganti tanpa soalan, dan aplikasi kemudian menunjukkan jalan yang masih ada.",
    },
    otherPhonePrompt:
      "Sandaran pada pelayan mungkin mengandungi rekod yang disimpan oleh peranti lain dan tiada pada peranti ini. Memuat naik sekarang akan menggantikan sandaran itu, dan rekod tersebut akan hilang. Gantikan?",
    earlierPhrasePrompt:
      "Sandaran ini dimulakan dengan frasa pemulihan yang terdahulu, sebelum frasa pada peranti ini berubah. Hanya frasa terdahulu itu akan membukanya. Frasa semasa tidak akan membukanya. Jika anda tidak lagi mempunyai frasa terdahulu, batalkan: tiada apa-apa dihantar. Adakah anda mempunyainya dan mahu memuat naik sandaran?",
    earlierPhraseAccept: "Muat naik dengan frasa terdahulu",
    phraseAccepted: "Frasa itu betul. Anda boleh memuat naik sandaran sekarang.",
    phraseWrong:
      "Frasa ini bukan milik kunci sandaran pada peranti ini. Semak kesemua 12 perkataan dan gunakan frasa yang terakhir dipaparkan atau dimasukkan pada peranti ini.",
    phraseSuperseded:
      "Kunci atau log masuk pada peranti ini telah berubah sementara itu. Muat naik sandaran anda sekali lagi.",
  },
};

export function getSyncStateRunCopy(language: InterfaceLanguage): SyncStateRunCopy {
  return STRINGS[language];
}
