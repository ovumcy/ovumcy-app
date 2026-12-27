import type { InterfaceLanguage } from "../models/profile";

export type CurrentPhraseCopy = {
  hint: string;
  submitLabel: string;
  inProgressLabel: string;
  acceptedStatus: string;
  replaceKeyPrompt: string;
  replaceKeyAccept: string;
  replaceKeyDeviceAuthPrompt: string;
  errors: {
    wrongPhrase: string;
    superseded: string;
    failed: string;
  };
};

const STRINGS: Record<InterfaceLanguage, CurrentPhraseCopy> = {
  en: {
    hint: "The phrase is checked on this device. It is not sent or saved.",
    submitLabel: "Use this phrase",
    inProgressLabel: "Checking the phrase...",
    acceptedStatus:
      "This device now uses the account's current recovery phrase. You can upload your backup again.",
    replaceKeyPrompt:
      "This phrase belongs to another backup key. The key on this device will be replaced, and the recovery phrase created with it will stop working here. The diary stays. Continue?",
    replaceKeyAccept: "Replace key",
    replaceKeyDeviceAuthPrompt: "Confirm it's you to replace the backup key",
    errors: {
      wrongPhrase:
        "This phrase does not open this account's backup key. Check all 12 words and use the phrase shown at the latest change. Nothing was changed.",
      superseded:
        "The key or sign-in on this device changed in the meantime, so nothing was replaced. Upload your backup again.",
      failed: "The phrase could not be checked, and nothing was changed. Please try again.",
    },
  },
  ru: {
    hint: "Фраза проверяется на этом устройстве. Она не отправляется и не сохраняется.",
    submitLabel: "Применить фразу",
    inProgressLabel: "Проверка фразы...",
    acceptedStatus:
      "Теперь на этом устройстве текущая фраза восстановления аккаунта. Можно снова отправить резервную копию.",
    replaceKeyPrompt:
      "Эта фраза относится к другому ключу резервной копии. Ключ на этом устройстве будет заменён, и созданная вместе с ним фраза восстановления перестанет здесь работать. Дневник останется. Продолжить?",
    replaceKeyAccept: "Заменить ключ",
    replaceKeyDeviceAuthPrompt: "Подтвердите, что это Вы, чтобы заменить ключ резервной копии",
    errors: {
      wrongPhrase:
        "Эта фраза не открывает ключ резервной копии этого аккаунта. Проверьте все 12 слов и возьмите фразу, показанную при последней смене. Ничего не изменено.",
      superseded:
        "Ключ или вход на этом устройстве тем временем изменились, поэтому ничего не заменено. Отправьте резервную копию ещё раз.",
      failed: "Не удалось проверить фразу, ничего не изменено. Попробуйте ещё раз.",
    },
  },
  es: {
    hint: "La frase se comprueba en este dispositivo. No se envía ni se guarda.",
    submitLabel: "Usar esta frase",
    inProgressLabel: "Comprobando la frase...",
    acceptedStatus:
      "Este dispositivo ya usa la frase de recuperación actual de la cuenta. Puedes volver a subir tu copia de respaldo.",
    replaceKeyPrompt:
      "Esta frase pertenece a otra clave de copia. Se reemplazará la clave de este dispositivo y la frase de recuperación creada con ella dejará de servir aquí. El diario se conserva. ¿Continuar?",
    replaceKeyAccept: "Reemplazar clave",
    replaceKeyDeviceAuthPrompt: "Confirma que eres tú para reemplazar la clave de la copia",
    errors: {
      wrongPhrase:
        "Esta frase no abre la clave de la copia de esta cuenta. Revisa las 12 palabras y usa la frase que se mostró en el último cambio. No se cambió nada.",
      superseded:
        "La clave o la sesión de este dispositivo cambió mientras tanto, así que no se reemplazó nada. Vuelve a subir tu copia de respaldo.",
      failed: "No se pudo comprobar la frase y no se cambió nada. Inténtalo de nuevo.",
    },
  },
  de: {
    hint: "Die Phrase wird auf diesem Gerät geprüft. Sie wird weder gesendet noch gespeichert.",
    submitLabel: "Diese Phrase verwenden",
    inProgressLabel: "Phrase wird geprüft...",
    acceptedStatus:
      "Dieses Gerät verwendet jetzt die aktuelle Wiederherstellungsphrase des Kontos. Sie können Ihre Sicherung wieder hochladen.",
    replaceKeyPrompt:
      "Diese Phrase gehört zu einem anderen Sicherungsschlüssel. Der Schlüssel auf diesem Gerät wird ersetzt, und die damit erstellte Wiederherstellungsphrase funktioniert hier nicht mehr. Das Tagebuch bleibt erhalten. Fortfahren?",
    replaceKeyAccept: "Schlüssel ersetzen",
    replaceKeyDeviceAuthPrompt: "Bestätigen Sie, dass Sie es sind, um den Sicherungsschlüssel zu ersetzen",
    errors: {
      wrongPhrase:
        "Diese Phrase öffnet den Sicherungsschlüssel dieses Kontos nicht. Prüfen Sie alle 12 Wörter und verwenden Sie die Phrase, die bei der letzten Änderung angezeigt wurde. Es wurde nichts geändert.",
      superseded:
        "Der Schlüssel oder die Anmeldung auf diesem Gerät hat sich inzwischen geändert, daher wurde nichts ersetzt. Laden Sie Ihre Sicherung erneut hoch.",
      failed:
        "Die Phrase konnte nicht geprüft werden, und es wurde nichts geändert. Bitte versuchen Sie es erneut.",
    },
  },
  fr: {
    hint: "La phrase est vérifiée sur cet appareil. Elle n'est ni envoyée ni enregistrée.",
    submitLabel: "Utiliser cette phrase",
    inProgressLabel: "Vérification de la phrase...",
    acceptedStatus:
      "Cet appareil utilise maintenant la phrase de récupération actuelle du compte. Vous pouvez de nouveau envoyer votre sauvegarde.",
    replaceKeyPrompt:
      "Cette phrase correspond à une autre clé de sauvegarde. La clé de cet appareil sera remplacée et la phrase de récupération créée avec elle ne fonctionnera plus ici. Le journal est conservé. Continuer ?",
    replaceKeyAccept: "Remplacer la clé",
    replaceKeyDeviceAuthPrompt: "Confirmez qu'il s'agit bien de vous pour remplacer la clé de sauvegarde",
    errors: {
      wrongPhrase:
        "Cette phrase n'ouvre pas la clé de sauvegarde de ce compte. Vérifiez les 12 mots et utilisez la phrase affichée lors du dernier changement. Rien n'a été modifié.",
      superseded:
        "La clé ou la connexion de cet appareil a changé entre-temps, donc rien n'a été remplacé. Envoyez de nouveau votre sauvegarde.",
      failed: "La phrase n'a pas pu être vérifiée et rien n'a été modifié. Veuillez réessayer.",
    },
  },
  it: {
    hint: "La frase viene controllata su questo dispositivo. Non viene inviata né salvata.",
    submitLabel: "Usa questa frase",
    inProgressLabel: "Controllo della frase...",
    acceptedStatus:
      "Questo dispositivo ora usa la frase di recupero attuale dell'account. Puoi caricare di nuovo il backup.",
    replaceKeyPrompt:
      "Questa frase appartiene a un'altra chiave di backup. La chiave su questo dispositivo verrà sostituita e la frase di recupero creata con essa non funzionerà più qui. Il diario resta. Continuare?",
    replaceKeyAccept: "Sostituisci chiave",
    replaceKeyDeviceAuthPrompt: "Conferma che sei tu per sostituire la chiave di backup",
    errors: {
      wrongPhrase:
        "Questa frase non apre la chiave di backup di questo account. Controlla tutte le 12 parole e usa la frase mostrata all'ultima modifica. Non è stato cambiato nulla.",
      superseded:
        "Nel frattempo la chiave o l'accesso su questo dispositivo è cambiato, quindi non è stato sostituito nulla. Carica di nuovo il backup.",
      failed: "Impossibile controllare la frase; non è stato cambiato nulla. Riprova.",
    },
  },
  da: {
    hint: "Frasen kontrolleres på denne enhed. Den bliver hverken sendt eller gemt.",
    submitLabel: "Brug denne frase",
    inProgressLabel: "Kontrollerer frasen...",
    acceptedStatus:
      "Denne enhed bruger nu kontoens nuværende gendannelsesfrase. Du kan uploade din backup igen.",
    replaceKeyPrompt:
      "Denne frase hører til en anden backupnøgle. Nøglen på denne enhed bliver udskiftet, og gendannelsesfrasen, der blev oprettet sammen med den, virker ikke længere her. Dagbogen bevares. Fortsæt?",
    replaceKeyAccept: "Udskift nøgle",
    replaceKeyDeviceAuthPrompt: "Bekræft, at det er dig, for at udskifte backupnøglen",
    errors: {
      wrongPhrase:
        "Denne frase åbner ikke kontoens backupnøgle. Kontrollér alle 12 ord, og brug frasen, der blev vist ved den seneste ændring. Intet blev ændret.",
      superseded:
        "Nøglen eller login på denne enhed er ændret i mellemtiden, så intet blev udskiftet. Upload din backup igen.",
      failed: "Frasen kunne ikke kontrolleres, og intet blev ændret. Prøv igen.",
    },
  },
  ms: {
    hint: "Frasa disemak pada peranti ini. Ia tidak dihantar atau disimpan.",
    submitLabel: "Guna frasa ini",
    inProgressLabel: "Menyemak frasa...",
    acceptedStatus:
      "Peranti ini kini menggunakan frasa pemulihan semasa akaun. Anda boleh memuat naik sandaran semula.",
    replaceKeyPrompt:
      "Frasa ini milik kunci sandaran yang lain. Kunci pada peranti ini akan digantikan, dan frasa pemulihan yang dicipta bersamanya tidak lagi berfungsi di sini. Diari kekal. Teruskan?",
    replaceKeyAccept: "Gantikan kunci",
    replaceKeyDeviceAuthPrompt: "Sahkan ini anda untuk menggantikan kunci sandaran",
    errors: {
      wrongPhrase:
        "Frasa ini tidak membuka kunci sandaran akaun ini. Semak kesemua 12 perkataan dan gunakan frasa yang dipaparkan semasa perubahan terakhir. Tiada apa-apa diubah.",
      superseded:
        "Kunci atau log masuk pada peranti ini telah berubah sementara itu, jadi tiada apa-apa digantikan. Muat naik sandaran anda sekali lagi.",
      failed: "Frasa tidak dapat disemak dan tiada apa-apa diubah. Sila cuba lagi.",
    },
  },
};

// Below a refused restore the next step is another restore, never an upload:
// an upload would replace the backup the phrase was entered for.
type RestorePhraseCopy = Pick<CurrentPhraseCopy, "acceptedStatus" | "replaceKeyPrompt"> &
  Pick<CurrentPhraseCopy["errors"], "wrongPhrase" | "superseded">;

const RESTORE_STRINGS: Record<InterfaceLanguage, RestorePhraseCopy> = {
  en: {
    acceptedStatus:
      "This device now uses the account's current recovery phrase. Nothing is restored yet: choose restore again.",
    replaceKeyPrompt:
      "This phrase belongs to this account's backup key. The key on this device will be replaced, and the recovery phrase created on this device will stop working. The diary on this device stays until you confirm the restore. Continue?",
    wrongPhrase:
      "This phrase does not open this account's backup key. Check all 12 words and use the phrase you saved for that backup; if you changed it later, use the latest one. Nothing was changed.",
    superseded:
      "The key or sign-in on this device changed in the meantime, so nothing was replaced. Restore the backup again.",
  },
  ru: {
    acceptedStatus:
      "Теперь на этом устройстве текущая фраза восстановления аккаунта. Ничего ещё не восстановлено: запустите восстановление ещё раз.",
    replaceKeyPrompt:
      "Эта фраза относится к ключу резервной копии этого аккаунта. Ключ на этом устройстве будет заменён, и фраза восстановления, созданная на этом устройстве, перестанет работать. Дневник на этом устройстве останется, пока Вы не подтвердите восстановление. Продолжить?",
    wrongPhrase:
      "Эта фраза не открывает ключ резервной копии этого аккаунта. Проверьте все 12 слов и возьмите фразу, которую Вы сохранили для этой копии; если меняли её позже, возьмите последнюю. Ничего не изменено.",
    superseded:
      "Ключ или вход на этом устройстве тем временем изменились, поэтому ничего не заменено. Восстановите резервную копию ещё раз.",
  },
  es: {
    acceptedStatus:
      "Este dispositivo ya usa la frase de recuperación actual de la cuenta. Todavía no se ha restaurado nada: vuelve a restaurar.",
    replaceKeyPrompt:
      "Esta frase pertenece a la clave de la copia de esta cuenta. Se reemplazará la clave de este dispositivo y la frase de recuperación creada en este dispositivo dejará de servir. El diario de este dispositivo se conserva hasta que confirmes la restauración. ¿Continuar?",
    wrongPhrase:
      "Esta frase no abre la clave de la copia de esta cuenta. Revisa las 12 palabras y usa la frase que guardaste para esa copia; si la cambiaste después, usa la última. No se cambió nada.",
    superseded:
      "La clave o la sesión de este dispositivo cambió mientras tanto, así que no se reemplazó nada. Vuelve a restaurar la copia.",
  },
  de: {
    acceptedStatus:
      "Dieses Gerät verwendet jetzt die aktuelle Wiederherstellungsphrase des Kontos. Es wurde noch nichts wiederhergestellt: Starten Sie die Wiederherstellung erneut.",
    replaceKeyPrompt:
      "Diese Phrase gehört zum Sicherungsschlüssel dieses Kontos. Der Schlüssel auf diesem Gerät wird ersetzt, und die auf diesem Gerät erstellte Wiederherstellungsphrase funktioniert nicht mehr. Das Tagebuch auf diesem Gerät bleibt erhalten, bis Sie die Wiederherstellung bestätigen. Fortfahren?",
    wrongPhrase:
      "Diese Phrase öffnet den Sicherungsschlüssel dieses Kontos nicht. Prüfen Sie alle 12 Wörter und verwenden Sie die Phrase, die Sie für diese Sicherung aufbewahrt haben; wurde sie später geändert, die neueste. Es wurde nichts geändert.",
    superseded:
      "Der Schlüssel oder die Anmeldung auf diesem Gerät hat sich inzwischen geändert, daher wurde nichts ersetzt. Stellen Sie die Sicherung erneut wieder her.",
  },
  fr: {
    acceptedStatus:
      "Cet appareil utilise maintenant la phrase de récupération actuelle du compte. Rien n'est encore restauré : relancez la restauration.",
    replaceKeyPrompt:
      "Cette phrase correspond à la clé de sauvegarde de ce compte. La clé de cet appareil sera remplacée et la phrase de récupération créée sur cet appareil ne fonctionnera plus. Le journal de cet appareil est conservé jusqu'à ce que vous confirmiez la restauration. Continuer ?",
    wrongPhrase:
      "Cette phrase n'ouvre pas la clé de sauvegarde de ce compte. Vérifiez les 12 mots et utilisez la phrase que vous avez conservée pour cette sauvegarde ; si vous l'avez changée depuis, prenez la dernière. Rien n'a été modifié.",
    superseded:
      "La clé ou la connexion de cet appareil a changé entre-temps, donc rien n'a été remplacé. Restaurez de nouveau la sauvegarde.",
  },
  it: {
    acceptedStatus:
      "Questo dispositivo ora usa la frase di recupero attuale dell'account. Non è stato ancora ripristinato nulla: avvia di nuovo il ripristino.",
    replaceKeyPrompt:
      "Questa frase appartiene alla chiave di backup di questo account. La chiave su questo dispositivo verrà sostituita e la frase di recupero creata su questo dispositivo non funzionerà più. Il diario su questo dispositivo resta finché non confermi il ripristino. Continuare?",
    wrongPhrase:
      "Questa frase non apre la chiave di backup di questo account. Controlla tutte le 12 parole e usa la frase che hai conservato per quel backup; se l'hai cambiata in seguito, usa l'ultima. Non è stato cambiato nulla.",
    superseded:
      "Nel frattempo la chiave o l'accesso su questo dispositivo è cambiato, quindi non è stato sostituito nulla. Ripristina di nuovo il backup.",
  },
  da: {
    acceptedStatus:
      "Denne enhed bruger nu kontoens nuværende gendannelsesfrase. Intet er gendannet endnu: Start gendannelsen igen.",
    replaceKeyPrompt:
      "Denne frase hører til kontoens backupnøgle. Nøglen på denne enhed bliver udskiftet, og gendannelsesfrasen, der blev oprettet på denne enhed, holder op med at virke. Dagbogen på denne enhed bevares, indtil du bekræfter gendannelsen. Fortsæt?",
    wrongPhrase:
      "Denne frase åbner ikke kontoens backupnøgle. Kontrollér alle 12 ord, og brug den frase, du gemte til den backup; hvis du har ændret den senere, så brug den nyeste. Intet blev ændret.",
    superseded:
      "Nøglen eller login på denne enhed er ændret i mellemtiden, så intet blev udskiftet. Gendan din backup igen.",
  },
  ms: {
    acceptedStatus:
      "Peranti ini kini menggunakan frasa pemulihan semasa akaun. Belum ada apa-apa dipulihkan: mulakan pemulihan sekali lagi.",
    replaceKeyPrompt:
      "Frasa ini milik kunci sandaran akaun ini. Kunci pada peranti ini akan digantikan, dan frasa pemulihan yang dicipta pada peranti ini tidak lagi berfungsi. Diari pada peranti ini kekal sehingga anda mengesahkan pemulihan. Teruskan?",
    wrongPhrase:
      "Frasa ini tidak membuka kunci sandaran akaun ini. Semak kesemua 12 perkataan dan gunakan frasa yang anda simpan untuk sandaran itu; jika anda menukarnya kemudian, gunakan yang terbaharu. Tiada apa-apa diubah.",
    superseded:
      "Kunci atau log masuk pada peranti ini telah berubah sementara itu, jadi tiada apa-apa digantikan. Pulihkan sandaran sekali lagi.",
  },
};

export function getCurrentPhraseCopy(language: InterfaceLanguage): CurrentPhraseCopy {
  return STRINGS[language];
}

export function getRestorePhraseCopy(language: InterfaceLanguage): CurrentPhraseCopy {
  const { acceptedStatus, replaceKeyPrompt, ...errors } = RESTORE_STRINGS[language];
  const copy = STRINGS[language];
  return { ...copy, acceptedStatus, replaceKeyPrompt, errors: { ...copy.errors, ...errors } };
}
