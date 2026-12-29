import type { InterfaceLanguage } from "../models/profile";
import type { SyncStateRunErrorCode } from "../sync/sync-client-service";

/** What the sync screen says about backup and restore under protocol v2. */
export type SyncStateRunCopy = {
  errors: Record<SyncStateRunErrorCode, string>;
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
        "Your sync server does not know the kind of backup this version of the app makes. Update the server, then try again. Nothing was changed.",
      sync_not_available_yet:
        "Ovumcy Cloud does not offer this kind of backup for your account yet. Nothing was changed. Please try again later.",
      sync_data_from_newer_app:
        "The sync data of this account was saved by a newer version of the app. Update the app, then try again. Nothing was changed.",
      backup_from_earlier_version:
        "The backup on the server was made by an earlier version of the app, and this version cannot open or replace it yet. Nothing was changed. The diary on this device stays.",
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
        "Ваш сервер синхронизации не знает резервных копий, которые делает эта версия приложения. Обновите сервер и попробуйте снова. Ничего не изменено.",
      sync_not_available_yet:
        "Ovumcy Cloud пока не поддерживает такую резервную копию для вашего аккаунта. Ничего не изменено. Попробуйте позже.",
      sync_data_from_newer_app:
        "Данные синхронизации этого аккаунта сохранены более новой версией приложения. Обновите приложение и попробуйте снова. Ничего не изменено.",
      backup_from_earlier_version:
        "Резервная копия на сервере сделана более ранней версией приложения, и эта версия пока не может её ни открыть, ни заменить. Ничего не изменено. Дневник на этом устройстве остаётся.",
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
        "Tu servidor de sincronización no conoce el tipo de copia que hace esta versión de la aplicación. Actualiza el servidor e inténtalo de nuevo. No se ha cambiado nada.",
      sync_not_available_yet:
        "Ovumcy Cloud todavía no ofrece este tipo de copia para tu cuenta. No se ha cambiado nada. Inténtalo más tarde.",
      sync_data_from_newer_app:
        "Los datos de sincronización de esta cuenta los guardó una versión más nueva de la aplicación. Actualiza la aplicación e inténtalo de nuevo. No se ha cambiado nada.",
      backup_from_earlier_version:
        "La copia del servidor se hizo con una versión anterior de la aplicación, y esta versión aún no puede abrirla ni sustituirla. No se ha cambiado nada. El diario de este dispositivo se conserva.",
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
        "Ihr Sync-Server kennt die Art von Sicherung nicht, die diese Version der App erstellt. Aktualisieren Sie den Server und versuchen Sie es dann erneut. Es wurde nichts geändert.",
      sync_not_available_yet:
        "Ovumcy Cloud bietet diese Art von Sicherung für Ihr Konto noch nicht an. Es wurde nichts geändert. Bitte versuchen Sie es später erneut.",
      sync_data_from_newer_app:
        "Die Sync-Daten dieses Kontos wurden mit einer neueren Version der App gespeichert. Aktualisieren Sie die App und versuchen Sie es dann erneut. Es wurde nichts geändert.",
      backup_from_earlier_version:
        "Die Sicherung auf dem Server wurde mit einer früheren Version der App erstellt, und diese Version kann sie noch nicht öffnen oder ersetzen. Es wurde nichts geändert. Das Tagebuch auf diesem Gerät bleibt erhalten.",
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
        "Votre serveur de synchronisation ne connaît pas le type de sauvegarde que fait cette version de l'application. Mettez le serveur à jour, puis réessayez. Rien n'a été modifié.",
      sync_not_available_yet:
        "Ovumcy Cloud ne propose pas encore ce type de sauvegarde pour votre compte. Rien n'a été modifié. Réessayez plus tard.",
      sync_data_from_newer_app:
        "Les données de synchronisation de ce compte ont été enregistrées par une version plus récente de l'application. Mettez l'application à jour, puis réessayez. Rien n'a été modifié.",
      backup_from_earlier_version:
        "La sauvegarde du serveur a été faite par une version antérieure de l'application, et cette version ne peut pas encore l'ouvrir ni la remplacer. Rien n'a été modifié. Le journal de cet appareil est conservé.",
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
        "Il tuo server di sincronizzazione non conosce il tipo di backup creato da questa versione dell'app. Aggiorna il server, poi riprova. Non è stato cambiato nulla.",
      sync_not_available_yet:
        "Ovumcy Cloud non offre ancora questo tipo di backup per il tuo account. Non è stato cambiato nulla. Riprova più tardi.",
      sync_data_from_newer_app:
        "I dati di sincronizzazione di questo account sono stati salvati da una versione più recente dell'app. Aggiorna l'app, poi riprova. Non è stato cambiato nulla.",
      backup_from_earlier_version:
        "Il backup sul server è stato creato da una versione precedente dell'app e questa versione non può ancora aprirlo né sostituirlo. Non è stato cambiato nulla. Il diario su questo dispositivo resta.",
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
        "Din synkroniseringsserver kender ikke den slags backup, som denne version af appen laver. Opdater serveren, og prøv igen. Intet blev ændret.",
      sync_not_available_yet:
        "Ovumcy Cloud tilbyder endnu ikke denne slags backup til din konto. Intet blev ændret. Prøv igen senere.",
      sync_data_from_newer_app:
        "Kontoens synkroniseringsdata er gemt af en nyere version af appen. Opdater appen, og prøv igen. Intet blev ændret.",
      backup_from_earlier_version:
        "Backuppen på serveren er lavet af en tidligere version af appen, og denne version kan endnu ikke åbne eller erstatte den. Intet blev ændret. Dagbogen på denne enhed bevares.",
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
        "Pelayan segerak anda tidak mengenali jenis sandaran yang dibuat oleh versi aplikasi ini. Kemas kini pelayan, kemudian cuba lagi. Tiada apa-apa diubah.",
      sync_not_available_yet:
        "Ovumcy Cloud belum menawarkan jenis sandaran ini untuk akaun anda. Tiada apa-apa diubah. Sila cuba lagi kemudian.",
      sync_data_from_newer_app:
        "Data segerak akaun ini disimpan oleh versi aplikasi yang lebih baharu. Kemas kini aplikasi, kemudian cuba lagi. Tiada apa-apa diubah.",
      backup_from_earlier_version:
        "Sandaran pada pelayan dibuat oleh versi aplikasi yang lebih lama, dan versi ini belum boleh membuka atau menggantikannya. Tiada apa-apa diubah. Diari pada peranti ini kekal.",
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
