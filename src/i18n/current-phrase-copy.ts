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

export function getCurrentPhraseCopy(language: InterfaceLanguage): CurrentPhraseCopy {
  return STRINGS[language] ?? STRINGS.en;
}
