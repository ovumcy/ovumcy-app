import type { InterfaceLanguage } from "../models/profile";

export type TOTPCopy = {
  section: {
    title: string;
    hint: string;
    enableTab: string;
    disableTab: string;
    statusEnabled: string;
    statusDisabled: string;
  };

  enroll: {
    currentPasswordLabel: string;
    startLabel: string;
    secretTitle: string;
    secretHint: string;
    secretManualLabel: string;
    provisioningUriLabel: string;
    openAuthenticatorLabel: string;
    openAuthenticatorFailed: string;
    codeLabel: string;
    verifyLabel: string;
    successMessage: string;
    cancelLabel: string;
    recoveryCodeReplacedHint: string;
  };

  disable: {
    currentPasswordLabel: string;
    codeLabel: string;
    submitLabel: string;
    successMessage: string;
  };

  challenge: {
    title: string;
    hint: string;
    codeLabel: string;
    submitLabel: string;
    cancelLabel: string;
    expiredHint: string;
  };

  errors: {
    currentPasswordRequired: string;
    invalidCurrentPassword: string;
    totpNotConfigured: string;
    totpAlreadyEnabled: string;
    totpInvalidCode: string;
    totpReplayed: string;
    totpChallengeInvalid: string;
    totpSecretFailed: string;
    challengeIDRequired: string;
    notConnected: string;
    rateLimited: string;
    networkFailed: string;
    unauthorized: string;
    totpEnrollInvalidCode: string;
    totpEnrollmentNotStarted: string;
    totpAlreadyDisabled: string;
    totpRecoveryCodeLost: string;
    generic: string;
  };
};

const totpCopyEn: TOTPCopy = {
  section: {
    title: "Two-factor authentication",
    hint: "Add a 6-digit code from an authenticator app on top of your password.",
    enableTab: "Enable",
    disableTab: "Disable",
    statusEnabled: "Two-factor authentication is on.",
    statusDisabled: "Two-factor authentication is off.",
  },
  enroll: {
    currentPasswordLabel: "Current password",
    startLabel: "Start setup",
    secretTitle: "Scan or enter this code",
    secretHint:
      "Add it to Google Authenticator, 1Password, Authy, or any RFC 6238 app, then enter the 6-digit code below.",
    secretManualLabel: "Manual setup code",
    provisioningUriLabel: "QR code URI",
    openAuthenticatorLabel: "Open in authenticator app",
    openAuthenticatorFailed:
      "No authenticator app opened the setup link. Enter the manual setup code in your authenticator app instead.",
    codeLabel: "6-digit code",
    verifyLabel: "Verify and enable",
    successMessage:
      "Two-factor is on. Other devices were signed out; sign in again to keep using sync.",
    cancelLabel: "Cancel",
    recoveryCodeReplacedHint:
      "Turning on two-factor replaced your recovery code. The code from registration or your last regeneration no longer works. Save this one — it is shown only once.",
  },
  disable: {
    currentPasswordLabel: "Current password",
    codeLabel: "6-digit code",
    submitLabel: "Disable two-factor",
    successMessage:
      "Two-factor is off. Every session was signed out, this device included. Sign in again to keep syncing here.",
  },
  challenge: {
    title: "Enter your 6-digit code",
    hint: "Open your authenticator app and enter the current code for this account.",
    codeLabel: "6-digit code",
    submitLabel: "Verify",
    cancelLabel: "Cancel",
    expiredHint: "Challenge expired. Sign in again.",
  },
  errors: {
    currentPasswordRequired: "Enter your current password.",
    invalidCurrentPassword: "Current password is incorrect.",
    totpNotConfigured: "Two-factor is not configured on this server.",
    totpAlreadyEnabled: "Two-factor is already enabled. Disable it first.",
    totpInvalidCode: "Code is incorrect. Try the latest one from your app.",
    totpReplayed: "That code was already used. Wait for a new one.",
    totpChallengeInvalid: "Login challenge expired. Sign in again.",
    totpSecretFailed: "Something went wrong with the secret. Try again.",
    challengeIDRequired: "Missing challenge. Sign in again.",
    notConnected: "Connect a sync account before changing two-factor.",
    rateLimited: "Too many attempts. Try again later.",
    networkFailed: "Network error. Try again.",
    unauthorized: "Session expired. Sign in again.",
    totpEnrollInvalidCode:
      "Code is incorrect. If setup was also started on another device, only the newest setup counts: finish it there, or cancel and start again here.",
    totpEnrollmentNotStarted:
      "This setup is no longer pending. Enter your password to start again.",
    totpAlreadyDisabled:
      "Two-factor is already off for this account.",
    totpRecoveryCodeLost:
      "Two-factor is now on, but the new recovery code did not reach this device, and your previous code no longer works. Use “Regenerate recovery code” to get a new one.",
    generic: "Something went wrong. Try again.",
  },
};

const totpCopyDe: TOTPCopy = {
  section: {
    title: "Zwei-Faktor-Authentifizierung",
    hint: "Ergänzen Sie Ihr Passwort um einen 6-stelligen Code aus einer Authenticator-App.",
    enableTab: "Aktivieren",
    disableTab: "Deaktivieren",
    statusEnabled: "Die Zwei-Faktor-Authentifizierung ist aktiviert.",
    statusDisabled: "Die Zwei-Faktor-Authentifizierung ist deaktiviert.",
  },
  enroll: {
    currentPasswordLabel: "Aktuelles Passwort",
    startLabel: "Einrichtung starten",
    secretTitle: "Diesen Code scannen oder eingeben",
    secretHint:
      "Fügen Sie ihn in Google Authenticator, 1Password, Authy oder einer beliebigen RFC-6238-App hinzu und geben Sie dann den 6-stelligen Code ein.",
    secretManualLabel: "Manueller Einrichtungscode",
    provisioningUriLabel: "QR-Code-URI",
    openAuthenticatorLabel: "In Authenticator-App öffnen",
    openAuthenticatorFailed:
      "Keine Authenticator-App hat den Einrichtungslink geöffnet. Geben Sie stattdessen den manuellen Einrichtungscode in Ihrer Authenticator-App ein.",
    codeLabel: "6-stelliger Code",
    verifyLabel: "Verifizieren und aktivieren",
    successMessage:
      "Zwei-Faktor ist aktiv. Andere Geräte wurden abgemeldet; melden Sie sich neu an, um Sync weiter zu nutzen.",
    cancelLabel: "Abbrechen",
    recoveryCodeReplacedHint:
      "Durch das Aktivieren der Zwei-Faktor-Authentifizierung wurde Ihr Wiederherstellungscode ersetzt. Der Code aus der Registrierung oder der letzten Neuerstellung funktioniert nicht mehr. Speichern Sie diesen – er wird nur einmal angezeigt.",
  },
  disable: {
    currentPasswordLabel: "Aktuelles Passwort",
    codeLabel: "6-stelliger Code",
    submitLabel: "Zwei-Faktor deaktivieren",
    successMessage:
      "Zwei-Faktor ist aus. Alle Sitzungen wurden beendet, auch auf diesem Gerät. Melden Sie sich erneut an, um hier weiter zu synchronisieren.",
  },
  challenge: {
    title: "Geben Sie Ihren 6-stelligen Code ein",
    hint: "Öffnen Sie Ihre Authenticator-App und geben Sie den aktuellen Code für dieses Konto ein.",
    codeLabel: "6-stelliger Code",
    submitLabel: "Verifizieren",
    cancelLabel: "Abbrechen",
    expiredHint: "Anmelde-Challenge abgelaufen. Bitte erneut anmelden.",
  },
  errors: {
    currentPasswordRequired: "Geben Sie Ihr aktuelles Passwort ein.",
    invalidCurrentPassword: "Aktuelles Passwort ist falsch.",
    totpNotConfigured:
      "Zwei-Faktor ist auf diesem Server nicht konfiguriert.",
    totpAlreadyEnabled: "Zwei-Faktor ist bereits aktiv. Deaktivieren Sie ihn zuerst.",
    totpInvalidCode:
      "Code ist falsch. Probieren Sie den aktuellen Code aus Ihrer App.",
    totpReplayed: "Dieser Code wurde schon verwendet. Warten Sie auf einen neuen.",
    totpChallengeInvalid: "Anmelde-Challenge abgelaufen. Bitte erneut anmelden.",
    totpSecretFailed:
      "Mit dem Secret ist etwas schiefgegangen. Bitte erneut versuchen.",
    challengeIDRequired: "Challenge fehlt. Bitte erneut anmelden.",
    notConnected:
      "Verbinden Sie ein Sync-Konto, bevor Sie Zwei-Faktor ändern.",
    rateLimited: "Zu viele Versuche. Bitte später erneut versuchen.",
    networkFailed: "Netzwerkfehler. Bitte erneut versuchen.",
    unauthorized: "Sitzung abgelaufen. Bitte erneut anmelden.",
    totpEnrollInvalidCode:
      "Der Code ist falsch. Wurde die Einrichtung auch auf einem anderen Gerät gestartet, gilt nur die neueste: Schließen Sie sie dort ab oder brechen Sie ab und starten Sie hier neu.",
    totpEnrollmentNotStarted:
      "Diese Einrichtung ist nicht mehr offen. Geben Sie Ihr Passwort ein, um neu zu starten.",
    totpAlreadyDisabled:
      "Zwei-Faktor ist für dieses Konto bereits deaktiviert.",
    totpRecoveryCodeLost:
      "Die Zwei-Faktor-Authentifizierung ist jetzt aktiv, aber der neue Wiederherstellungscode hat dieses Gerät nicht erreicht, und Ihr bisheriger Code funktioniert nicht mehr. Holen Sie sich über „Wiederherstellungscode erneuern“ einen neuen.",
    generic: "Etwas ist schiefgegangen. Bitte erneut versuchen.",
  },
};

const totpCopyFr: TOTPCopy = {
  section: {
    title: "Authentification à deux facteurs",
    hint: "Ajoutez un code à 6 chiffres depuis une appli d'authentification en plus de votre mot de passe.",
    enableTab: "Activer",
    disableTab: "Désactiver",
    statusEnabled: "L'authentification à deux facteurs est activée.",
    statusDisabled: "L'authentification à deux facteurs est désactivée.",
  },
  enroll: {
    currentPasswordLabel: "Mot de passe actuel",
    startLabel: "Démarrer la configuration",
    secretTitle: "Scannez ou saisissez ce code",
    secretHint:
      "Ajoutez-le à Google Authenticator, 1Password, Authy, ou toute appli RFC 6238, puis entrez le code à 6 chiffres ci-dessous.",
    secretManualLabel: "Code de configuration manuelle",
    provisioningUriLabel: "URI du QR code",
    openAuthenticatorLabel: "Ouvrir dans l'appli d'authentification",
    openAuthenticatorFailed:
      "Aucune appli d'authentification n'a ouvert le lien de configuration. Saisissez plutôt le code de configuration manuelle dans votre appli.",
    codeLabel: "Code à 6 chiffres",
    verifyLabel: "Vérifier et activer",
    successMessage:
      "Le deuxième facteur est actif. Les autres appareils ont été déconnectés ; reconnectez-vous pour continuer à utiliser sync.",
    cancelLabel: "Annuler",
    recoveryCodeReplacedHint:
      "L'activation du deuxième facteur a remplacé votre code de récupération. Le code reçu à l'inscription ou lors de la dernière régénération ne fonctionne plus. Sauvegardez celui-ci : il n'est affiché qu'une seule fois.",
  },
  disable: {
    currentPasswordLabel: "Mot de passe actuel",
    codeLabel: "Code à 6 chiffres",
    submitLabel: "Désactiver le deuxième facteur",
    successMessage:
      "Le deuxième facteur est désactivé. Toutes les sessions ont été déconnectées, y compris sur cet appareil. Reconnectez-vous pour continuer à synchroniser ici.",
  },
  challenge: {
    title: "Saisissez votre code à 6 chiffres",
    hint: "Ouvrez votre appli d'authentification et saisissez le code actuel pour ce compte.",
    codeLabel: "Code à 6 chiffres",
    submitLabel: "Vérifier",
    cancelLabel: "Annuler",
    expiredHint: "Défi de connexion expiré. Reconnectez-vous.",
  },
  errors: {
    currentPasswordRequired: "Saisissez votre mot de passe actuel.",
    invalidCurrentPassword: "Le mot de passe actuel est incorrect.",
    totpNotConfigured:
      "Le deuxième facteur n'est pas configuré sur ce serveur.",
    totpAlreadyEnabled:
      "Le deuxième facteur est déjà activé. Désactivez-le d'abord.",
    totpInvalidCode:
      "Code incorrect. Essayez le dernier code de votre appli.",
    totpReplayed: "Ce code a déjà été utilisé. Attendez-en un nouveau.",
    totpChallengeInvalid: "Défi de connexion expiré. Reconnectez-vous.",
    totpSecretFailed:
      "Problème avec le secret. Réessayez.",
    challengeIDRequired: "Défi manquant. Reconnectez-vous.",
    notConnected:
      "Connectez un compte sync avant de modifier le deuxième facteur.",
    rateLimited: "Trop d'essais. Réessayez plus tard.",
    networkFailed: "Erreur réseau. Réessayez.",
    unauthorized: "Session expirée. Reconnectez-vous.",
    totpEnrollInvalidCode:
      "Code incorrect. Si la configuration a aussi été lancée sur un autre appareil, seule la plus récente compte : terminez-la là-bas, ou annulez et recommencez ici.",
    totpEnrollmentNotStarted:
      "Cette configuration n'est plus en attente. Entrez votre mot de passe pour recommencer.",
    totpAlreadyDisabled:
      "Le deuxième facteur est déjà désactivé pour ce compte.",
    totpRecoveryCodeLost:
      "Le deuxième facteur est maintenant activé, mais le nouveau code de récupération n'est pas parvenu à cet appareil et votre ancien code ne fonctionne plus. Utilisez « Régénérer le code de récupération » pour en obtenir un nouveau.",
    generic: "Quelque chose a échoué. Réessayez.",
  },
};

const totpCopyRu: TOTPCopy = {
  section: {
    title: "Двухфакторная аутентификация",
    hint: "Дополните пароль шестизначным кодом из приложения-аутентификатора.",
    enableTab: "Включить",
    disableTab: "Выключить",
    statusEnabled: "Двухфакторная аутентификация включена.",
    statusDisabled: "Двухфакторная аутентификация выключена.",
  },
  enroll: {
    currentPasswordLabel: "Текущий пароль",
    startLabel: "Начать настройку",
    secretTitle: "Отсканируйте или введите этот код",
    secretHint:
      "Добавьте его в Google Authenticator, 1Password, Authy или любое приложение по RFC 6238, затем введите шестизначный код ниже.",
    secretManualLabel: "Код для ручного ввода",
    provisioningUriLabel: "URI QR-кода",
    openAuthenticatorLabel: "Открыть в приложении-аутентификаторе",
    openAuthenticatorFailed:
      "Ни одно приложение-аутентификатор не открыло ссылку настройки. Введите код для ручного ввода в приложении-аутентификаторе.",
    codeLabel: "Шестизначный код",
    verifyLabel: "Проверить и включить",
    successMessage:
      "Двухфакторная аутентификация включена. Остальные устройства были отключены; войдите заново, чтобы продолжить пользоваться синхронизацией.",
    cancelLabel: "Отмена",
    recoveryCodeReplacedHint:
      "Включение двухфакторной аутентификации заменило код восстановления. Код, полученный при регистрации или последнем обновлении, больше не работает. Сохраните этот — он показывается только один раз.",
  },
  disable: {
    currentPasswordLabel: "Текущий пароль",
    codeLabel: "Шестизначный код",
    submitLabel: "Отключить двухфакторную аутентификацию",
    successMessage:
      "Двухфакторная аутентификация отключена. Все сессии завершены, включая это устройство. Чтобы продолжить синхронизацию здесь, войдите снова.",
  },
  challenge: {
    title: "Введите свой шестизначный код",
    hint: "Откройте приложение-аутентификатор и введите текущий код для этого аккаунта.",
    codeLabel: "Шестизначный код",
    submitLabel: "Проверить",
    cancelLabel: "Отмена",
    expiredHint: "Срок запроса истёк. Войдите заново.",
  },
  errors: {
    currentPasswordRequired: "Введите текущий пароль.",
    invalidCurrentPassword: "Текущий пароль неверный.",
    totpNotConfigured: "Двухфакторная аутентификация не настроена на этом сервере.",
    totpAlreadyEnabled:
      "Двухфакторная аутентификация уже включена. Сначала выключите её.",
    totpInvalidCode: "Код неверный. Попробуйте последний код из приложения.",
    totpReplayed: "Этот код уже использовался. Подождите следующий.",
    totpChallengeInvalid: "Срок запроса на вход истёк. Войдите заново.",
    totpSecretFailed: "Что-то с секретом пошло не так. Повторите попытку.",
    challengeIDRequired: "Запрос отсутствует. Войдите заново.",
    notConnected:
      "Сначала подключите аккаунт синхронизации, чтобы управлять двухфакторной аутентификацией.",
    rateLimited: "Слишком много попыток. Повторите позже.",
    networkFailed: "Сетевая ошибка. Повторите попытку.",
    unauthorized: "Сессия истекла. Войдите заново.",
    totpEnrollInvalidCode:
      "Код неверный. Если настройку начали и на другом устройстве, действует только самая новая: завершите её там или отмените и начните заново здесь.",
    totpEnrollmentNotStarted:
      "Эта настройка больше не активна. Введите пароль, чтобы начать заново.",
    totpAlreadyDisabled:
      "Двухфакторная аутентификация для этого аккаунта уже отключена.",
    totpRecoveryCodeLost:
      "Двухфакторная аутентификация включена, но новый код восстановления не дошёл до этого устройства, а прежний код больше не работает. Получите новый через «Перегенерировать код восстановления».",
    generic: "Что-то пошло не так. Повторите попытку.",
  },
};

const totpCopyEs: TOTPCopy = {
  section: {
    title: "Autenticación en dos pasos",
    hint: "Añade un código de 6 dígitos de una app de autenticación además de tu contraseña.",
    enableTab: "Activar",
    disableTab: "Desactivar",
    statusEnabled: "La autenticación de dos factores está activada.",
    statusDisabled: "La autenticación de dos factores está desactivada.",
  },
  enroll: {
    currentPasswordLabel: "Contraseña actual",
    startLabel: "Empezar configuración",
    secretTitle: "Escanea o introduce este código",
    secretHint:
      "Añádelo a Google Authenticator, 1Password, Authy o cualquier app RFC 6238, luego introduce el código de 6 dígitos abajo.",
    secretManualLabel: "Código de configuración manual",
    provisioningUriLabel: "URI del código QR",
    openAuthenticatorLabel: "Abrir en la app de autenticación",
    openAuthenticatorFailed:
      "Ninguna app de autenticación abrió el enlace de configuración. Introduce el código de configuración manual en tu app de autenticación.",
    codeLabel: "Código de 6 dígitos",
    verifyLabel: "Verificar y activar",
    successMessage:
      "Dos pasos activo. Otros dispositivos fueron desconectados; vuelve a iniciar sesión para seguir usando sync.",
    cancelLabel: "Cancelar",
    recoveryCodeReplacedHint:
      "Al activar la verificación en dos pasos se reemplazó tu código de recuperación. El código del registro o de la última regeneración ya no funciona. Guarda este: se muestra solo una vez.",
  },
  disable: {
    currentPasswordLabel: "Contraseña actual",
    codeLabel: "Código de 6 dígitos",
    submitLabel: "Desactivar dos pasos",
    successMessage:
      "Dos pasos desactivado. Todas las sesiones fueron cerradas, también la de este dispositivo. Vuelve a iniciar sesión para seguir sincronizando aquí.",
  },
  challenge: {
    title: "Introduce tu código de 6 dígitos",
    hint: "Abre tu app de autenticación e introduce el código actual de esta cuenta.",
    codeLabel: "Código de 6 dígitos",
    submitLabel: "Verificar",
    cancelLabel: "Cancelar",
    expiredHint: "El desafío de inicio de sesión expiró. Vuelve a iniciar sesión.",
  },
  errors: {
    currentPasswordRequired: "Introduce tu contraseña actual.",
    invalidCurrentPassword: "La contraseña actual es incorrecta.",
    totpNotConfigured:
      "El segundo factor no está configurado en este servidor.",
    totpAlreadyEnabled:
      "El segundo factor ya está activo. Desactívalo primero.",
    totpInvalidCode:
      "Código incorrecto. Prueba el último código de tu app.",
    totpReplayed: "Ese código ya se usó. Espera uno nuevo.",
    totpChallengeInvalid:
      "El desafío de inicio de sesión expiró. Vuelve a iniciar sesión.",
    totpSecretFailed: "Hubo un problema con el secreto. Inténtalo de nuevo.",
    challengeIDRequired: "Falta el desafío. Vuelve a iniciar sesión.",
    notConnected:
      "Conecta una cuenta de sync antes de cambiar el segundo factor.",
    rateLimited: "Demasiados intentos. Inténtalo más tarde.",
    networkFailed: "Error de red. Inténtalo de nuevo.",
    unauthorized: "La sesión ha caducado. Vuelve a iniciar sesión.",
    totpEnrollInvalidCode:
      "Código incorrecto. Si también iniciaste la configuración en otro dispositivo, solo cuenta la más reciente: termínala allí o cancela y empieza de nuevo aquí.",
    totpEnrollmentNotStarted:
      "Esta configuración ya no está pendiente. Introduce tu contraseña para empezar de nuevo.",
    totpAlreadyDisabled:
      "El segundo factor ya está desactivado en esta cuenta.",
    totpRecoveryCodeLost:
      "La verificación en dos pasos ya está activada, pero el nuevo código de recuperación no llegó a este dispositivo y tu código anterior ya no funciona. Usa «Regenerar código de recuperación» para obtener uno nuevo.",
    generic: "Algo salió mal. Inténtalo de nuevo.",
  },
};

const totpCopyIt: TOTPCopy = {
  section: {
    title: "Autenticazione a due fattori",
    hint: "Aggiungi un codice a 6 cifre da un'app di autenticazione oltre alla tua password.",
    enableTab: "Attiva",
    disableTab: "Disattiva",
    statusEnabled: "L'autenticazione a due fattori è attiva.",
    statusDisabled: "L'autenticazione a due fattori è disattivata.",
  },
  enroll: {
    currentPasswordLabel: "Password corrente",
    startLabel: "Avvia la configurazione",
    secretTitle: "Scansiona o inserisci questo codice",
    secretHint:
      "Aggiungilo a Google Authenticator, 1Password, Authy o a qualsiasi app RFC 6238, poi inserisci il codice a 6 cifre qui sotto.",
    secretManualLabel: "Codice di configurazione manuale",
    provisioningUriLabel: "URI del codice QR",
    openAuthenticatorLabel: "Apri nell'app di autenticazione",
    openAuthenticatorFailed:
      "Nessuna app di autenticazione ha aperto il link di configurazione. Inserisci il codice di configurazione manuale nella tua app di autenticazione.",
    codeLabel: "Codice a 6 cifre",
    verifyLabel: "Verifica e attiva",
    successMessage:
      "L'autenticazione a due fattori è attiva. Gli altri dispositivi sono stati disconnessi; accedi di nuovo per continuare a usare sync.",
    cancelLabel: "Annulla",
    recoveryCodeReplacedHint:
      "L'attivazione dell'autenticazione a due fattori ha sostituito il codice di recupero. Il codice della registrazione o dell'ultima rigenerazione non funziona più. Salva questo: viene mostrato una sola volta.",
  },
  disable: {
    currentPasswordLabel: "Password corrente",
    codeLabel: "Codice a 6 cifre",
    submitLabel: "Disattiva l'autenticazione a due fattori",
    successMessage:
      "L'autenticazione a due fattori è disattivata. Tutte le sessioni sono state disconnesse, anche su questo dispositivo. Accedi di nuovo per continuare a sincronizzare qui.",
  },
  challenge: {
    title: "Inserisci il tuo codice a 6 cifre",
    hint: "Apri la tua app di autenticazione e inserisci il codice corrente per questo account.",
    codeLabel: "Codice a 6 cifre",
    submitLabel: "Verifica",
    cancelLabel: "Annulla",
    expiredHint: "La verifica è scaduta. Accedi di nuovo.",
  },
  errors: {
    currentPasswordRequired: "Inserisci la tua password corrente.",
    invalidCurrentPassword: "La password corrente non è corretta.",
    totpNotConfigured: "L'autenticazione a due fattori non è configurata su questo server.",
    totpAlreadyEnabled: "L'autenticazione a due fattori è già attiva. Disattivala prima.",
    totpInvalidCode: "Codice non corretto. Prova l'ultimo generato dalla tua app.",
    totpReplayed: "Quel codice è già stato usato. Attendi quello nuovo.",
    totpChallengeInvalid: "La verifica di accesso è scaduta. Accedi di nuovo.",
    totpSecretFailed: "Qualcosa è andato storto con il segreto. Riprova.",
    challengeIDRequired: "Verifica mancante. Accedi di nuovo.",
    notConnected: "Collega un account sync prima di modificare l'autenticazione a due fattori.",
    rateLimited: "Troppi tentativi. Riprova più tardi.",
    networkFailed: "Errore di rete. Riprova.",
    unauthorized: "Sessione scaduta. Accedi di nuovo.",
    totpEnrollInvalidCode:
      "Codice non corretto. Se la configurazione è stata avviata anche su un altro dispositivo, vale solo la più recente: completala lì, oppure annulla e ricomincia qui.",
    totpEnrollmentNotStarted:
      "Questa configurazione non è più in attesa. Inserisci la password per ricominciare.",
    totpAlreadyDisabled:
      "L'autenticazione a due fattori è già disattivata per questo account.",
    totpRecoveryCodeLost:
      "L'autenticazione a due fattori è ora attiva, ma il nuovo codice di recupero non è arrivato su questo dispositivo e il codice precedente non funziona più. Usa «Rigenera codice di recupero» per ottenerne uno nuovo.",
    generic: "Qualcosa è andato storto. Riprova.",
  },
};

const totpCopyDa: TOTPCopy = {
  section: {
    title: "Totrinsbekræftelse",
    hint: "Tilføj en 6-cifret kode fra en godkendelsesapp oven i din adgangskode.",
    enableTab: "Slå til",
    disableTab: "Slå fra",
    statusEnabled: "Totrinsbekræftelse er slået til.",
    statusDisabled: "Totrinsbekræftelse er slået fra.",
  },
  enroll: {
    currentPasswordLabel: "Nuværende adgangskode",
    startLabel: "Start opsætning",
    secretTitle: "Scan eller skriv denne kode",
    secretHint:
      "Tilføj den i Google Authenticator, 1Password, Authy eller en anden RFC 6238-app, og skriv derefter den 6-cifrede kode nedenfor.",
    secretManualLabel: "Kode til manuel opsætning",
    provisioningUriLabel: "URI til QR-kode",
    openAuthenticatorLabel: "Åbn i godkendelsesapp",
    openAuthenticatorFailed:
      "Ingen godkendelsesapp åbnede opsætningslinket. Indtast i stedet koden til manuel opsætning i din godkendelsesapp.",
    codeLabel: "6-cifret kode",
    verifyLabel: "Bekræft og slå til",
    successMessage:
      "Totrinsbekræftelse er slået til. Andre enheder er blevet logget ud; log ind igen for at fortsætte med at bruge synkronisering.",
    cancelLabel: "Annullér",
    recoveryCodeReplacedHint:
      "Da du slog totrinsbekræftelse til, blev din gendannelseskode erstattet. Koden fra oprettelsen eller fra sidste gang, du lavede en ny, virker ikke længere. Gem denne – den vises kun én gang.",
  },
  disable: {
    currentPasswordLabel: "Nuværende adgangskode",
    codeLabel: "6-cifret kode",
    submitLabel: "Slå totrinsbekræftelse fra",
    successMessage:
      "Totrinsbekræftelse er slået fra. Alle sessioner er logget ud, også på denne enhed. Log ind igen for at fortsætte med at synkronisere her.",
  },
  challenge: {
    title: "Skriv din 6-cifrede kode",
    hint: "Åbn din godkendelsesapp, og skriv den aktuelle kode for denne konto.",
    codeLabel: "6-cifret kode",
    submitLabel: "Bekræft",
    cancelLabel: "Annullér",
    expiredHint: "Bekræftelsen er udløbet. Log ind igen.",
  },
  errors: {
    currentPasswordRequired: "Skriv din nuværende adgangskode.",
    invalidCurrentPassword: "Den nuværende adgangskode er forkert.",
    totpNotConfigured: "Totrinsbekræftelse er ikke sat op på denne server.",
    totpAlreadyEnabled: "Totrinsbekræftelse er allerede slået til. Slå den fra først.",
    totpInvalidCode: "Koden er forkert. Prøv den nyeste fra din app.",
    totpReplayed: "Den kode er allerede brugt. Vent på en ny.",
    totpChallengeInvalid: "Bekræftelsen ved login er udløbet. Log ind igen.",
    totpSecretFailed: "Der gik noget galt med hemmeligheden. Prøv igen.",
    challengeIDRequired: "Bekræftelsen mangler. Log ind igen.",
    notConnected: "Forbind en synkroniseringskonto, før du ændrer totrinsbekræftelse.",
    rateLimited: "For mange forsøg. Prøv igen senere.",
    networkFailed: "Netværksfejl. Prøv igen.",
    unauthorized: "Sessionen er udløbet. Log ind igen.",
    totpEnrollInvalidCode:
      "Koden er forkert. Hvis opsætningen også er startet på en anden enhed, tæller kun den nyeste: Afslut den dér, eller annullér og start forfra her.",
    totpEnrollmentNotStarted:
      "Denne opsætning afventer ikke længere. Skriv din adgangskode for at starte forfra.",
    totpAlreadyDisabled:
      "Totrinsbekræftelse er allerede slået fra for denne konto.",
    totpRecoveryCodeLost:
      "Totrinsbekræftelse er nu slået til, men den nye gendannelseskode nåede ikke frem til denne enhed, og din tidligere kode virker ikke længere. Brug “Lav ny gendannelseskode” for at få en ny.",
    generic: "Noget gik galt. Prøv igen.",
  },
};

const totpCopyMs: TOTPCopy = {
  section: {
    title: "Pengesahan dua faktor",
    hint: "Tambah kod 6 digit daripada aplikasi pengesah sebagai tambahan kepada kata laluan anda.",
    enableTab: "Hidupkan",
    disableTab: "Matikan",
    statusEnabled: "Pengesahan dua faktor dihidupkan.",
    statusDisabled: "Pengesahan dua faktor dimatikan.",
  },
  enroll: {
    currentPasswordLabel: "Kata laluan semasa",
    startLabel: "Mulakan persediaan",
    secretTitle: "Imbas atau masukkan kod ini",
    secretHint:
      "Tambahkannya ke Google Authenticator, 1Password, Authy atau mana-mana aplikasi RFC 6238, kemudian masukkan kod 6 digit di bawah.",
    secretManualLabel: "Kod persediaan manual",
    provisioningUriLabel: "URI kod QR",
    openAuthenticatorLabel: "Buka dalam aplikasi pengesah",
    openAuthenticatorFailed:
      "Tiada aplikasi pengesah membuka pautan persediaan. Masukkan kod persediaan manual dalam aplikasi pengesah anda.",
    codeLabel: "Kod 6 digit",
    verifyLabel: "Sahkan dan hidupkan",
    successMessage:
      "Pengesahan dua faktor dihidupkan. Peranti lain telah dilog keluar; log masuk semula untuk terus menggunakan penyegerakan.",
    cancelLabel: "Batal",
    recoveryCodeReplacedHint:
      "Menghidupkan pengesahan dua faktor telah menggantikan kod pemulihan anda. Kod daripada pendaftaran atau penjanaan semula terakhir anda tidak lagi berfungsi. Simpan kod ini - ia dipaparkan sekali sahaja.",
  },
  disable: {
    currentPasswordLabel: "Kata laluan semasa",
    codeLabel: "Kod 6 digit",
    submitLabel: "Matikan pengesahan dua faktor",
    successMessage:
      "Pengesahan dua faktor dimatikan. Setiap sesi telah dilog keluar, termasuk peranti ini. Log masuk semula untuk terus menyegerak di sini.",
  },
  challenge: {
    title: "Masukkan kod 6 digit anda",
    hint: "Buka aplikasi pengesah anda dan masukkan kod semasa untuk akaun ini.",
    codeLabel: "Kod 6 digit",
    submitLabel: "Sahkan",
    cancelLabel: "Batal",
    expiredHint: "Cabaran telah tamat tempoh. Log masuk semula.",
  },
  errors: {
    currentPasswordRequired: "Masukkan kata laluan semasa anda.",
    invalidCurrentPassword: "Kata laluan semasa tidak betul.",
    totpNotConfigured: "Pengesahan dua faktor tidak dikonfigurasikan pada pelayan ini.",
    totpAlreadyEnabled: "Pengesahan dua faktor sudah dihidupkan. Matikannya dahulu.",
    totpInvalidCode: "Kod tidak betul. Cuba kod terkini daripada aplikasi anda.",
    totpReplayed: "Kod itu sudah digunakan. Tunggu kod baharu.",
    totpChallengeInvalid: "Cabaran log masuk telah tamat tempoh. Log masuk semula.",
    totpSecretFailed: "Berlaku masalah dengan rahsia. Cuba lagi.",
    challengeIDRequired: "Cabaran tiada. Log masuk semula.",
    notConnected: "Sambungkan akaun penyegerakan sebelum menukar pengesahan dua faktor.",
    rateLimited: "Terlalu banyak percubaan. Cuba lagi nanti.",
    networkFailed: "Ralat rangkaian. Cuba lagi.",
    unauthorized: "Sesi telah tamat. Log masuk semula.",
    totpEnrollInvalidCode:
      "Kod tidak betul. Jika persediaan turut dimulakan pada peranti lain, hanya persediaan terbaharu dikira: selesaikannya di sana, atau batalkan dan mulakan semula di sini.",
    totpEnrollmentNotStarted:
      "Persediaan ini tidak lagi menunggu. Masukkan kata laluan anda untuk bermula semula.",
    totpAlreadyDisabled:
      "Pengesahan dua faktor sudah dimatikan untuk akaun ini.",
    totpRecoveryCodeLost:
      "Pengesahan dua faktor kini dihidupkan, tetapi kod pemulihan baharu tidak sampai ke peranti ini, dan kod anda yang sebelumnya tidak lagi berfungsi. Gunakan “Jana semula kod pemulihan” untuk mendapatkan yang baharu.",
    generic: "Berlaku masalah. Cuba lagi.",
  },
};

const TOTP_COPY: Record<InterfaceLanguage, TOTPCopy> = {
  en: totpCopyEn,
  de: totpCopyDe,
  fr: totpCopyFr,
  ru: totpCopyRu,
  es: totpCopyEs,
  it: totpCopyIt,
  da: totpCopyDa,
  ms: totpCopyMs,
};

export function selectTOTPCopy(language: InterfaceLanguage): TOTPCopy {
  return TOTP_COPY[language] ?? totpCopyEn;
}
