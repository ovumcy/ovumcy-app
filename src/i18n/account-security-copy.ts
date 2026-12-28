import type { InterfaceLanguage } from "../models/profile";

export type AccountSecurityCopy = {
  title: string;
  subtitle: string;
  backLabel: string;
  loading: string;
  sessionChangedMessage: string;

  accountId: {
    title: string;
    hint: string;
  };

  changePassword: {
    title: string;
    hint: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    submitLabel: string;
    successMessage: string;
  };

  forgotPassword: {
    title: string;
    hint: string;
    loginLabel: string;
    managedLoginLabel: string;
    recoveryCodeLabel: string;
    submitLabel: string;
    stageTwoTitle: string;
    stageTwoHint: string;
    newPasswordLabel: string;
    submitResetLabel: string;
    cancelLabel: string;
    completedMessage: string;
    signedOutMessage: string;
  };

  regenerate: {
    title: string;
    hint: string;
    currentPasswordLabel: string;
    codeLabel: string;
    submitLabel: string;
    signedOutMessage: string;
  };

  reveal: {
    title: string;
    hint: string;
    passwordChangedHint: string;
    confirmLabel: string;
  };

  errors: {
    currentPasswordRequired: string;
    newPasswordRequired: string;
    passwordTooShort: string;
    passwordTooLong: string;
    invalidCurrentPassword: string;
    newPasswordMustDiffer: string;
    weakNewPassword: string;
    invalidRecoveryCredentials: string;
    invalidResetToken: string;
    notConnected: string;
    rateLimitedRetry: string;
    networkFailed: string;
    loginRequired: string;
    accountIdInvalid: string;
    recoveryCodeRequired: string;
    resetTokenRequired: string;
    unauthorized: string;
    totpCodeRequired: string;
    regenerateResponseLost: string;
    recoveryCodeChanged: string;
    changePasswordResponseLost: string;
    managedChangePasswordResponseLost: string;
    resetPasswordResponseLost: string;
    generic: string;
  };
};

const accountSecurityCopyEn: AccountSecurityCopy = {
  title: "Account security",
  subtitle: "Manage your sync account password and recovery code.",
  backLabel: "Back to backup & sync",
  loading: "Loading account…",
  sessionChangedMessage:
    "Somebody signed in on this device since this screen opened, so nothing was sent. It now shows the account signed in; check it and enter the details again.",

  accountId: {
    title: "Account ID",
    hint: "You sign in on other devices with this Account ID and your password. It is not a secret, but keep it with your recovery code.",
  },

  changePassword: {
    title: "Change password",
    hint: "Other devices will be signed out. This device stays connected.",
    currentPasswordLabel: "Current password",
    newPasswordLabel: "New password",
    submitLabel: "Change password",
    successMessage: "Password changed. Other devices have been signed out.",
  },

  forgotPassword: {
    title: "Forgot password",
    hint: "Use your account-level recovery code to reset the password.",
    loginLabel: "Login or email",
    managedLoginLabel: "Account ID",
    recoveryCodeLabel: "Recovery code",
    submitLabel: "Request password reset",
    stageTwoTitle: "Set a new password",
    stageTwoHint:
      "Reset will sign you out everywhere, disable two-factor authentication if it was on, and issue a new recovery code.",
    newPasswordLabel: "New password",
    submitResetLabel: "Reset password",
    cancelLabel: "Cancel",
    completedMessage:
      "Password reset. Save the new recovery code shown above, then sign in again.",
    signedOutMessage:
      "You've been signed out on this device. Reconnect with your new password.",
  },

  regenerate: {
    title: "Regenerate recovery code",
    hint: "Confirm with your current password. The new code replaces the old one.",
    currentPasswordLabel: "Current password",
    codeLabel: "Two-factor code from your authenticator app",
    submitLabel: "Generate new recovery code",
    signedOutMessage:
      "Your new recovery code signed you out on all devices. Sign in again to keep using sync.",
  },

  reveal: {
    title: "Save this recovery code",
    hint: "Shown only once. Use it if you ever forget the account password.",
    passwordChangedHint:
      "Changing the password replaced your recovery code, and the old one no longer works. Shown only once.",
    confirmLabel: "I have saved it",
  },

  errors: {
    currentPasswordRequired: "Enter your current password.",
    newPasswordRequired: "Enter a new password.",
    passwordTooShort: "Password must be at least 12 characters.",
    passwordTooLong:
      "Password is too long: use at most 72 characters, fewer with non-Latin letters or emoji.",
    invalidCurrentPassword: "Current password is incorrect.",
    newPasswordMustDiffer:
      "New password must be different from the current one.",
    weakNewPassword:
      "This password is too easy to guess: it is a common one, or it contains the app's name, your login or your Account ID. Choose another.",
    invalidRecoveryCredentials: "Login or recovery code is incorrect.",
    invalidResetToken: "Reset token expired or is invalid. Start over.",
    notConnected: "Connect a sync account before changing its password.",
    rateLimitedRetry:
      "Too many attempts. Please wait a moment before trying again.",
    networkFailed: "Network error. Try again.",
    loginRequired: "Enter your login or email.",
    accountIdInvalid: "Enter the 16-character Account ID (letters a-f and digits).",
    recoveryCodeRequired: "Enter the recovery code.",
    resetTokenRequired: "Reset token is missing.",
    unauthorized: "Session expired. Sign in again.",
    totpCodeRequired:
      "Two-factor is on. Enter the current 6-digit code from your authenticator app.",
    regenerateResponseLost:
      "The answer did not reach this device, so your recovery code may already have been replaced and the old one may no longer work. Use “Generate new recovery code” again.",
    recoveryCodeChanged:
      "No new code was created here: another sign-in or change to this account came first. If a new code was just shown somewhere else, that one is valid. Otherwise, use “Generate new recovery code” again.",
    changePasswordResponseLost:
      "The answer did not reach this device, so the password may already have changed and the old recovery code may no longer work. Use “Generate new recovery code” with the password that works.",
    managedChangePasswordResponseLost:
      "The answer did not reach this device, so the password may already have changed. If your current password is refused, the new one is in effect.",
    resetPasswordResponseLost:
      "The answer did not reach this device, so the password may already have changed and the old recovery code may no longer work. Sign in with the new password and use “Generate new recovery code”. If the new password is refused, start over.",
    generic: "Something went wrong. Try again.",
  },
};

const accountSecurityCopyDe: AccountSecurityCopy = {
  title: "Konto-Sicherheit",
  subtitle: "Verwalten Sie das Passwort und den Wiederherstellungscode Ihres Sync-Kontos.",
  backLabel: "Zurück zu Backup & Sync",
  loading: "Konto wird geladen…",
  sessionChangedMessage:
    "Seit dem Öffnen dieser Ansicht hat sich auf diesem Gerät jemand angemeldet, deshalb wurde nichts gesendet. Jetzt wird das angemeldete Konto angezeigt; prüfen Sie es und geben Sie die Daten erneut ein.",

  accountId: {
    title: "Account-ID",
    hint: "Mit dieser Account-ID und Ihrem Passwort melden Sie sich auf anderen Geräten an. Sie ist kein Geheimnis, bewahren Sie sie aber zusammen mit Ihrem Wiederherstellungscode auf.",
  },

  changePassword: {
    title: "Passwort ändern",
    hint: "Andere Geräte werden abgemeldet. Dieses Gerät bleibt verbunden.",
    currentPasswordLabel: "Aktuelles Passwort",
    newPasswordLabel: "Neues Passwort",
    submitLabel: "Passwort ändern",
    successMessage: "Passwort geändert. Andere Geräte wurden abgemeldet.",
  },

  forgotPassword: {
    title: "Passwort vergessen",
    hint: "Verwenden Sie den Konto-Wiederherstellungscode, um das Passwort zurückzusetzen.",
    loginLabel: "Login oder E-Mail",
    managedLoginLabel: "Account-ID",
    recoveryCodeLabel: "Wiederherstellungscode",
    submitLabel: "Zurücksetzung anfordern",
    stageTwoTitle: "Neues Passwort setzen",
    stageTwoHint:
      "Das Zurücksetzen meldet Sie überall ab, deaktiviert die Zwei-Faktor-Authentifizierung (falls aktiv) und gibt einen neuen Wiederherstellungscode aus.",
    newPasswordLabel: "Neues Passwort",
    submitResetLabel: "Passwort zurücksetzen",
    cancelLabel: "Abbrechen",
    completedMessage:
      "Passwort zurückgesetzt. Speichern Sie den neuen Wiederherstellungscode oben und melden Sie sich erneut an.",
    signedOutMessage:
      "Sie wurden auf diesem Gerät abgemeldet. Verbinden Sie sich erneut mit Ihrem neuen Passwort.",
  },

  regenerate: {
    title: "Wiederherstellungscode erneuern",
    hint: "Bestätigen Sie mit Ihrem aktuellen Passwort. Der neue Code ersetzt den alten.",
    currentPasswordLabel: "Aktuelles Passwort",
    codeLabel: "Zwei-Faktor-Code aus Ihrer Authenticator-App",
    submitLabel: "Neuen Wiederherstellungscode erzeugen",
    signedOutMessage:
      "Der neue Wiederherstellungscode hat Sie auf allen Geräten abgemeldet. Melden Sie sich erneut an, um die Synchronisierung weiter zu nutzen.",
  },

  reveal: {
    title: "Diesen Wiederherstellungscode speichern",
    hint: "Wird nur einmal angezeigt. Verwenden Sie ihn, falls Sie das Konto-Passwort vergessen.",
    passwordChangedHint:
      "Die Passwortänderung hat Ihren Wiederherstellungscode ersetzt; der alte funktioniert nicht mehr. Wird nur einmal angezeigt.",
    confirmLabel: "Ich habe ihn gespeichert",
  },

  errors: {
    currentPasswordRequired: "Geben Sie Ihr aktuelles Passwort ein.",
    newPasswordRequired: "Geben Sie ein neues Passwort ein.",
    passwordTooShort: "Das Passwort muss mindestens 12 Zeichen lang sein.",
    passwordTooLong:
      "Das Passwort ist zu lang: höchstens 72 Zeichen, mit nicht-lateinischen Buchstaben oder Emoji weniger.",
    invalidCurrentPassword: "Aktuelles Passwort ist falsch.",
    newPasswordMustDiffer:
      "Das neue Passwort muss sich vom aktuellen unterscheiden.",
    weakNewPassword:
      "Dieses Passwort ist zu leicht zu erraten: Es ist weit verbreitet oder enthält den Namen der App, Ihren Login oder Ihre Account-ID. Wählen Sie ein anderes.",
    invalidRecoveryCredentials: "Login oder Wiederherstellungscode ist falsch.",
    invalidResetToken:
      "Zurücksetzungs-Token abgelaufen oder ungültig. Starten Sie erneut.",
    notConnected:
      "Verbinden Sie ein Sync-Konto, bevor Sie dessen Passwort ändern.",
    rateLimitedRetry:
      "Zu viele Versuche. Bitte warten Sie einen Moment, bevor Sie es erneut versuchen.",
    networkFailed: "Netzwerkfehler. Versuchen Sie es erneut.",
    loginRequired: "Geben Sie Ihren Login oder Ihre E-Mail ein.",
    accountIdInvalid: "Geben Sie die 16-stellige Account-ID ein (Buchstaben a-f und Ziffern).",
    recoveryCodeRequired: "Geben Sie den Wiederherstellungscode ein.",
    resetTokenRequired: "Zurücksetzungs-Token fehlt.",
    unauthorized: "Sitzung abgelaufen. Melden Sie sich erneut an.",
    totpCodeRequired:
      "Zwei-Faktor ist aktiv. Geben Sie den aktuellen 6-stelligen Code aus Ihrer Authenticator-App ein.",
    regenerateResponseLost:
      "Die Antwort hat dieses Gerät nicht erreicht. Ihr Wiederherstellungscode wurde möglicherweise schon ersetzt, und der bisherige funktioniert dann nicht mehr. Tippen Sie erneut auf „Neuen Wiederherstellungscode erzeugen“.",
    recoveryCodeChanged:
      "Hier wurde kein neuer Code erstellt: Eine andere Anmeldung oder Änderung an diesem Konto kam zuvor. Wurde Ihnen gerade an anderer Stelle ein neuer Code angezeigt, gilt dieser. Tippen Sie sonst erneut auf „Neuen Wiederherstellungscode erzeugen“.",
    changePasswordResponseLost:
      "Die Antwort hat dieses Gerät nicht erreicht. Das Passwort wurde möglicherweise schon geändert, und der alte Wiederherstellungscode funktioniert dann nicht mehr. Erzeugen Sie mit dem funktionierenden Passwort einen neuen Wiederherstellungscode.",
    managedChangePasswordResponseLost:
      "Die Antwort hat dieses Gerät nicht erreicht. Das Passwort wurde möglicherweise schon geändert. Wird Ihr aktuelles Passwort abgelehnt, gilt bereits das neue.",
    resetPasswordResponseLost:
      "Die Antwort hat dieses Gerät nicht erreicht. Das Passwort wurde möglicherweise schon geändert, und der alte Wiederherstellungscode funktioniert dann nicht mehr. Melden Sie sich mit dem neuen Passwort an und erzeugen Sie einen neuen Wiederherstellungscode. Wird das neue Passwort abgelehnt, beginnen Sie von vorn.",
    generic: "Etwas ist schiefgelaufen. Versuchen Sie es erneut.",
  },
};

const accountSecurityCopyFr: AccountSecurityCopy = {
  title: "Sécurité du compte",
  subtitle:
    "Gérez le mot de passe et le code de récupération de votre compte de sync.",
  backLabel: "Retour à Sauvegarde et sync",
  loading: "Chargement du compte…",
  sessionChangedMessage:
    "Une connexion a eu lieu sur cet appareil depuis l'ouverture de cet écran : rien n'a été envoyé. Il affiche maintenant le compte connecté ; vérifiez-le et saisissez à nouveau les informations.",

  accountId: {
    title: "ID de compte",
    hint: "Vous vous connectez sur d'autres appareils avec cet ID de compte et votre mot de passe. Ce n'est pas un secret, mais conservez-le avec votre code de récupération.",
  },

  changePassword: {
    title: "Changer le mot de passe",
    hint: "Les autres appareils seront déconnectés. Cet appareil reste connecté.",
    currentPasswordLabel: "Mot de passe actuel",
    newPasswordLabel: "Nouveau mot de passe",
    submitLabel: "Changer le mot de passe",
    successMessage:
      "Mot de passe changé. Les autres appareils ont été déconnectés.",
  },

  forgotPassword: {
    title: "Mot de passe oublié",
    hint: "Utilisez votre code de récupération du compte pour réinitialiser le mot de passe.",
    loginLabel: "Login ou e-mail",
    managedLoginLabel: "ID de compte",
    recoveryCodeLabel: "Code de récupération",
    submitLabel: "Demander la réinitialisation",
    stageTwoTitle: "Définir un nouveau mot de passe",
    stageTwoHint:
      "La réinitialisation vous déconnecte partout, désactive l'authentification à deux facteurs si elle était active, et émet un nouveau code de récupération.",
    newPasswordLabel: "Nouveau mot de passe",
    submitResetLabel: "Réinitialiser le mot de passe",
    cancelLabel: "Annuler",
    completedMessage:
      "Mot de passe réinitialisé. Sauvegardez le nouveau code de récupération affiché ci-dessus, puis reconnectez-vous.",
    signedOutMessage:
      "Vous avez été déconnecté(e) sur cet appareil. Reconnectez-vous avec votre nouveau mot de passe.",
  },

  regenerate: {
    title: "Régénérer le code de récupération",
    hint: "Confirmez avec votre mot de passe actuel. Le nouveau code remplace l'ancien.",
    currentPasswordLabel: "Mot de passe actuel",
    codeLabel: "Code de double authentification de votre application",
    submitLabel: "Générer un nouveau code de récupération",
    signedOutMessage:
      "Le nouveau code de récupération vous a déconnecté de tous vos appareils. Reconnectez-vous pour continuer à utiliser la synchronisation.",
  },

  reveal: {
    title: "Sauvegardez ce code de récupération",
    hint: "Affiché une seule fois. Utilisez-le si vous oubliez le mot de passe du compte.",
    passwordChangedHint:
      "Le changement de mot de passe a remplacé votre code de récupération ; l'ancien ne fonctionne plus. Affiché une seule fois.",
    confirmLabel: "Je l'ai sauvegardé",
  },

  errors: {
    currentPasswordRequired: "Entrez votre mot de passe actuel.",
    newPasswordRequired: "Entrez un nouveau mot de passe.",
    passwordTooShort: "Le mot de passe doit comporter au moins 12 caractères.",
    passwordTooLong:
      "Le mot de passe est trop long : 72 caractères au maximum, moins avec des lettres non latines ou des emoji.",
    invalidCurrentPassword: "Mot de passe actuel incorrect.",
    newPasswordMustDiffer:
      "Le nouveau mot de passe doit être différent de l'actuel.",
    weakNewPassword:
      "Ce mot de passe est trop facile à deviner : il est très courant, ou contient le nom de l'application, votre login ou votre ID de compte. Choisissez-en un autre.",
    invalidRecoveryCredentials: "Login ou code de récupération incorrect.",
    invalidResetToken:
      "Token de réinitialisation expiré ou invalide. Recommencez.",
    notConnected:
      "Connectez un compte de sync avant de changer son mot de passe.",
    rateLimitedRetry:
      "Trop de tentatives. Veuillez patienter un instant avant de réessayer.",
    networkFailed: "Erreur réseau. Réessayez.",
    loginRequired: "Entrez votre login ou votre e-mail.",
    accountIdInvalid: "Saisissez l'ID de compte à 16 caractères (lettres a-f et chiffres).",
    recoveryCodeRequired: "Entrez le code de récupération.",
    resetTokenRequired: "Token de réinitialisation manquant.",
    unauthorized: "Session expirée. Reconnectez-vous.",
    totpCodeRequired:
      "La double authentification est activée. Saisissez le code à 6 chiffres actuel de votre application.",
    regenerateResponseLost:
      "La réponse n'est pas parvenue à cet appareil : votre code de récupération a peut-être déjà été remplacé, et l'ancien ne fonctionne alors plus. Utilisez à nouveau « Générer un nouveau code de récupération ».",
    recoveryCodeChanged:
      "Aucun nouveau code n'a été créé ici : une autre connexion ou modification de ce compte est passée avant. Si un nouveau code vient de s'afficher ailleurs, c'est celui-là qui est valable. Sinon, utilisez à nouveau « Générer un nouveau code de récupération ».",
    changePasswordResponseLost:
      "La réponse n'est pas parvenue à cet appareil : le mot de passe a peut-être déjà changé et l'ancien code de récupération ne fonctionne peut-être plus. Générez un nouveau code de récupération avec le mot de passe qui fonctionne.",
    managedChangePasswordResponseLost:
      "La réponse n'est pas parvenue à cet appareil : le mot de passe a peut-être déjà changé. Si votre mot de passe actuel est refusé, le nouveau est en vigueur.",
    resetPasswordResponseLost:
      "La réponse n'est pas parvenue à cet appareil : le mot de passe a peut-être déjà changé et l'ancien code de récupération ne fonctionne peut-être plus. Connectez-vous avec le nouveau mot de passe et générez un nouveau code de récupération. Si le nouveau mot de passe est refusé, recommencez.",
    generic: "Quelque chose s'est mal passé. Réessayez.",
  },
};

const accountSecurityCopyRu: AccountSecurityCopy = {
  title: "Безопасность аккаунта",
  subtitle:
    "Управляйте паролем и кодом восстановления Вашего аккаунта синхронизации.",
  backLabel: "Назад к резервной копии и синхронизации",
  loading: "Загрузка аккаунта…",
  sessionChangedMessage:
    "После открытия этого экрана на устройстве вошли в аккаунт заново, поэтому ничего не отправлено. Теперь здесь показан текущий аккаунт: проверьте его и введите данные ещё раз.",

  accountId: {
    title: "ID аккаунта",
    hint: "На других устройствах Вы входите по этому ID аккаунта и паролю. Это не секрет, но храните его вместе с кодом восстановления.",
  },

  changePassword: {
    title: "Сменить пароль",
    hint: "Другие устройства будут отключены. Это устройство останется подключённым.",
    currentPasswordLabel: "Текущий пароль",
    newPasswordLabel: "Новый пароль",
    submitLabel: "Сменить пароль",
    successMessage: "Пароль изменён. Другие устройства отключены.",
  },

  forgotPassword: {
    title: "Забыли пароль",
    hint: "Используйте код восстановления аккаунта, чтобы сбросить пароль.",
    loginLabel: "Email или имя для входа",
    managedLoginLabel: "ID аккаунта",
    recoveryCodeLabel: "Код восстановления",
    submitLabel: "Запросить сброс пароля",
    stageTwoTitle: "Задать новый пароль",
    stageTwoHint:
      "Сброс выйдет из всех устройств, отключит двухфакторную аутентификацию (если была включена) и выдаст новый код восстановления.",
    newPasswordLabel: "Новый пароль",
    submitResetLabel: "Сбросить пароль",
    cancelLabel: "Отмена",
    completedMessage:
      "Пароль сброшен. Сохраните новый код восстановления выше и войдите снова.",
    signedOutMessage:
      "Вы вышли из аккаунта на этом устройстве. Подключитесь заново с новым паролем.",
  },

  regenerate: {
    title: "Код восстановления",
    hint: "Подтвердите текущим паролем. Новый код заменяет старый.",
    currentPasswordLabel: "Текущий пароль",
    codeLabel: "Код из приложения-аутентификатора",
    submitLabel: "Перегенерировать код восстановления",
    signedOutMessage:
      "Новый код восстановления завершил сеансы на всех устройствах. Войдите снова, чтобы продолжить пользоваться синхронизацией.",
  },

  reveal: {
    title: "Сохраните этот код восстановления",
    hint: "Показывается только один раз. Понадобится, если забудете пароль аккаунта.",
    passwordChangedHint:
      "Смена пароля заменила код восстановления, старый больше не работает. Показывается только один раз.",
    confirmLabel: "Я сохранил(а)",
  },

  errors: {
    currentPasswordRequired: "Введите текущий пароль.",
    newPasswordRequired: "Введите новый пароль.",
    passwordTooShort: "Пароль должен содержать не менее 12 символов.",
    passwordTooLong:
      "Пароль слишком длинный: не более 72 латинских символов; кириллица и эмодзи занимают больше места.",
    invalidCurrentPassword: "Неверный текущий пароль.",
    newPasswordMustDiffer:
      "Новый пароль должен отличаться от текущего.",
    weakNewPassword:
      "Этот пароль слишком легко угадать: он распространённый либо содержит название приложения, имя для входа или ID аккаунта. Выберите другой.",
    invalidRecoveryCredentials: "Неверное имя для входа или код восстановления.",
    invalidResetToken:
      "Токен сброса истёк или недействителен. Начните заново.",
    notConnected:
      "Сначала подключите аккаунт синхронизации, чтобы сменить его пароль.",
    rateLimitedRetry:
      "Слишком много попыток. Пожалуйста, подождите немного, прежде чем повторить.",
    networkFailed: "Ошибка сети. Попробуйте снова.",
    loginRequired: "Введите email или имя для входа.",
    accountIdInvalid: "Введите 16-символьный ID аккаунта (буквы a-f и цифры).",
    recoveryCodeRequired: "Введите код восстановления.",
    resetTokenRequired: "Отсутствует токен сброса.",
    unauthorized: "Сессия истекла. Войдите снова.",
    totpCodeRequired:
      "Двухфакторная аутентификация включена. Введите текущий шестизначный код из приложения-аутентификатора.",
    regenerateResponseLost:
      "Ответ не дошёл до этого устройства: код восстановления, возможно, уже заменён, и прежний тогда больше не работает. Нажмите «Перегенерировать код восстановления» ещё раз.",
    recoveryCodeChanged:
      "Новый код здесь не создан: другой вход или изменение в этом аккаунте произошли раньше. Если Вам только что показали новый код в другом месте, действует он. Если нет, нажмите «Перегенерировать код восстановления» ещё раз.",
    changePasswordResponseLost:
      "Ответ не дошёл до устройства: пароль, возможно, уже изменён, и старый код восстановления может не работать. Создайте новый код восстановления с тем паролем, который подходит.",
    managedChangePasswordResponseLost:
      "Ответ не дошёл до устройства: пароль, возможно, уже изменён. Если текущий пароль не подходит, действует новый.",
    resetPasswordResponseLost:
      "Ответ не дошёл до устройства: пароль, возможно, уже изменён, и старый код восстановления может не работать. Войдите с новым паролем и создайте новый код восстановления. Если новый пароль не подходит, начните сброс заново.",
    generic: "Что-то пошло не так. Попробуйте снова.",
  },
};

const accountSecurityCopyEs: AccountSecurityCopy = {
  title: "Seguridad de la cuenta",
  subtitle:
    "Administra la contraseña y el código de recuperación de tu cuenta de sync.",
  backLabel: "Volver a Copia y sync",
  loading: "Cargando cuenta…",
  sessionChangedMessage:
    "Alguien ha iniciado sesión en este dispositivo desde que se abrió esta pantalla, así que no se ha enviado nada. Ahora muestra la cuenta conectada; compruébala e introduce los datos de nuevo.",

  accountId: {
    title: "ID de cuenta",
    hint: "Inicias sesión en otros dispositivos con este ID de cuenta y tu contraseña. No es un secreto, pero guárdalo junto con tu código de recuperación.",
  },

  changePassword: {
    title: "Cambiar contraseña",
    hint: "Los otros dispositivos serán desconectados. Este dispositivo se mantiene conectado.",
    currentPasswordLabel: "Contraseña actual",
    newPasswordLabel: "Nueva contraseña",
    submitLabel: "Cambiar contraseña",
    successMessage:
      "Contraseña cambiada. Los otros dispositivos han sido desconectados.",
  },

  forgotPassword: {
    title: "Olvidé la contraseña",
    hint: "Usa el código de recuperación de la cuenta para restablecer la contraseña.",
    loginLabel: "Login o email",
    managedLoginLabel: "ID de cuenta",
    recoveryCodeLabel: "Código de recuperación",
    submitLabel: "Solicitar restablecimiento",
    stageTwoTitle: "Establecer una nueva contraseña",
    stageTwoHint:
      "El restablecimiento te desconecta en todas partes, desactiva la verificación en dos pasos si estaba activada y emite un nuevo código de recuperación.",
    newPasswordLabel: "Nueva contraseña",
    submitResetLabel: "Restablecer contraseña",
    cancelLabel: "Cancelar",
    completedMessage:
      "Contraseña restablecida. Guarda el nuevo código de recuperación mostrado arriba y vuelve a iniciar sesión.",
    signedOutMessage:
      "Has cerrado sesión en este dispositivo. Vuelve a conectarte con tu nueva contraseña.",
  },

  regenerate: {
    title: "Regenerar código de recuperación",
    hint: "Confirma con tu contraseña actual. El nuevo código reemplaza al anterior.",
    currentPasswordLabel: "Contraseña actual",
    codeLabel: "Código de doble factor de tu app de autenticación",
    submitLabel: "Generar nuevo código de recuperación",
    signedOutMessage:
      "El nuevo código de recuperación cerró tu sesión en todos los dispositivos. Inicia sesión de nuevo para seguir usando la sincronización.",
  },

  reveal: {
    title: "Guarda este código de recuperación",
    hint: "Se muestra solo una vez. Úsalo si olvidas la contraseña de la cuenta.",
    passwordChangedHint:
      "El cambio de contraseña reemplazó tu código de recuperación y el anterior ya no funciona. Se muestra solo una vez.",
    confirmLabel: "Lo he guardado",
  },

  errors: {
    currentPasswordRequired: "Introduce tu contraseña actual.",
    newPasswordRequired: "Introduce una nueva contraseña.",
    passwordTooShort: "La contraseña debe tener al menos 12 caracteres.",
    passwordTooLong:
      "La contraseña es demasiado larga: 72 caracteres como máximo, menos con letras no latinas o emoji.",
    invalidCurrentPassword: "La contraseña actual es incorrecta.",
    newPasswordMustDiffer:
      "La nueva contraseña debe ser distinta de la actual.",
    weakNewPassword:
      "Esta contraseña es demasiado fácil de adivinar: es muy común, o contiene el nombre de la aplicación, tu login o tu ID de cuenta. Elige otra.",
    invalidRecoveryCredentials:
      "Login o código de recuperación incorrecto.",
    invalidResetToken:
      "Token de restablecimiento caducado o inválido. Empieza de nuevo.",
    notConnected:
      "Conecta una cuenta de sync antes de cambiar su contraseña.",
    rateLimitedRetry:
      "Demasiados intentos. Espera un momento antes de volver a intentarlo.",
    networkFailed: "Error de red. Vuelve a intentarlo.",
    loginRequired: "Introduce tu login o email.",
    accountIdInvalid: "Introduce el ID de cuenta de 16 caracteres (letras a-f y dígitos).",
    recoveryCodeRequired: "Introduce el código de recuperación.",
    resetTokenRequired: "Falta el token de restablecimiento.",
    unauthorized: "La sesión ha caducado. Vuelve a iniciar sesión.",
    totpCodeRequired:
      "El doble factor está activado. Introduce el código actual de 6 dígitos de tu app de autenticación.",
    regenerateResponseLost:
      "La respuesta no llegó a este dispositivo: es posible que tu código de recuperación ya se haya reemplazado y que el anterior ya no funcione. Usa de nuevo «Generar nuevo código de recuperación».",
    recoveryCodeChanged:
      "Aquí no se ha creado ningún código nuevo: otro inicio de sesión o cambio en esta cuenta se adelantó. Si acaba de mostrarse un código nuevo en otro lugar, ese es el válido. Si no, usa de nuevo «Generar nuevo código de recuperación».",
    changePasswordResponseLost:
      "La respuesta no llegó a este dispositivo: puede que la contraseña ya haya cambiado y que el código de recuperación anterior ya no funcione. Genera un nuevo código de recuperación con la contraseña que funcione.",
    managedChangePasswordResponseLost:
      "La respuesta no llegó a este dispositivo: puede que la contraseña ya haya cambiado. Si tu contraseña actual no se acepta, la nueva ya está en vigor.",
    resetPasswordResponseLost:
      "La respuesta no llegó a este dispositivo: puede que la contraseña ya haya cambiado y que el código de recuperación anterior ya no funcione. Inicia sesión con la nueva contraseña y genera un nuevo código de recuperación. Si la nueva contraseña no se acepta, empieza de nuevo.",
    generic: "Algo salió mal. Vuelve a intentarlo.",
  },
};

const accountSecurityCopyIt: AccountSecurityCopy = {
  title: "Sicurezza dell'account",
  subtitle:
    "Gestisci la password e il codice di recupero del tuo account sync.",
  backLabel: "Torna a Backup & sync",
  loading: "Caricamento dell'account…",
  sessionChangedMessage:
    "Dall'apertura di questa schermata è stato eseguito un accesso su questo dispositivo, quindi non è stato inviato nulla. Ora è mostrato l'account connesso: controllalo e inserisci di nuovo i dati.",

  accountId: {
    title: "ID account",
    hint: "Accedi dagli altri dispositivi con questo ID account e la tua password. Non è un segreto, ma conservalo insieme al codice di recupero.",
  },

  changePassword: {
    title: "Cambia password",
    hint: "Gli altri dispositivi verranno disconnessi. Questo dispositivo resta connesso.",
    currentPasswordLabel: "Password corrente",
    newPasswordLabel: "Nuova password",
    submitLabel: "Cambia password",
    successMessage: "Password modificata. Gli altri dispositivi sono stati disconnessi.",
  },

  forgotPassword: {
    title: "Password dimenticata",
    hint: "Usa il codice di recupero dell'account per reimpostare la password.",
    loginLabel: "Login o email",
    managedLoginLabel: "ID account",
    recoveryCodeLabel: "Codice di recupero",
    submitLabel: "Richiedi la reimpostazione della password",
    stageTwoTitle: "Imposta una nuova password",
    stageTwoHint:
      "La reimpostazione ti disconnette ovunque, disattiva l'autenticazione a due fattori se era attiva ed emette un nuovo codice di recupero.",
    newPasswordLabel: "Nuova password",
    submitResetLabel: "Reimposta password",
    cancelLabel: "Annulla",
    completedMessage:
      "Password reimpostata. Salva il nuovo codice di recupero mostrato sopra, poi accedi di nuovo.",
    signedOutMessage:
      "La sessione su questo dispositivo è stata chiusa. Riconnettiti con la tua nuova password.",
  },

  regenerate: {
    title: "Rigenera codice di recupero",
    hint: "Conferma con la tua password corrente. Il nuovo codice sostituisce quello precedente.",
    currentPasswordLabel: "Password corrente",
    codeLabel: "Codice a due fattori dalla tua app di autenticazione",
    submitLabel: "Genera nuovo codice di recupero",
    signedOutMessage:
      "Il nuovo codice di recupero ti ha disconnesso da tutti i dispositivi. Accedi di nuovo per continuare a usare la sincronizzazione.",
  },

  reveal: {
    title: "Salva questo codice di recupero",
    hint: "Mostrato solo una volta. Usalo se dovessi dimenticare la password dell'account.",
    passwordChangedHint:
      "La modifica della password ha sostituito il codice di recupero e quello precedente non funziona più. Mostrato solo una volta.",
    confirmLabel: "L'ho salvato",
  },

  errors: {
    currentPasswordRequired: "Inserisci la tua password corrente.",
    newPasswordRequired: "Inserisci una nuova password.",
    passwordTooShort: "La password deve contenere almeno 12 caratteri.",
    passwordTooLong:
      "La password è troppo lunga: al massimo 72 caratteri, meno con lettere non latine o emoji.",
    invalidCurrentPassword: "La password corrente non è corretta.",
    newPasswordMustDiffer:
      "La nuova password deve essere diversa da quella corrente.",
    weakNewPassword:
      "Questa password è troppo facile da indovinare: è molto comune, oppure contiene il nome dell'app, il tuo login o il tuo ID account. Scegline un'altra.",
    invalidRecoveryCredentials: "Login o codice di recupero non corretto.",
    invalidResetToken: "Token di reimpostazione scaduto o non valido. Ricomincia.",
    notConnected: "Collega un account sync prima di cambiarne la password.",
    rateLimitedRetry:
      "Troppi tentativi. Attendi un momento prima di riprovare.",
    networkFailed: "Errore di rete. Riprova.",
    loginRequired: "Inserisci il tuo login o la tua email.",
    accountIdInvalid: "Inserisci l'ID account di 16 caratteri (lettere a-f e cifre).",
    recoveryCodeRequired: "Inserisci il codice di recupero.",
    resetTokenRequired: "Token di reimpostazione mancante.",
    unauthorized: "Sessione scaduta. Accedi di nuovo.",
    totpCodeRequired:
      "L'autenticazione a due fattori è attiva. Inserisci il codice a 6 cifre attuale della tua app di autenticazione.",
    regenerateResponseLost:
      "La risposta non è arrivata su questo dispositivo: il codice di recupero potrebbe essere già stato sostituito e quello precedente non funzionare più. Usa di nuovo «Genera nuovo codice di recupero».",
    recoveryCodeChanged:
      "Qui non è stato creato alcun nuovo codice: un altro accesso o un'altra modifica di questo account è arrivata prima. Se un nuovo codice è appena apparso altrove, è quello valido. Altrimenti, usa di nuovo «Genera nuovo codice di recupero».",
    changePasswordResponseLost:
      "La risposta non è arrivata a questo dispositivo: la password potrebbe essere già cambiata e il vecchio codice di recupero potrebbe non funzionare più. Genera un nuovo codice di recupero con la password che funziona.",
    managedChangePasswordResponseLost:
      "La risposta non è arrivata a questo dispositivo: la password potrebbe essere già cambiata. Se la password attuale viene rifiutata, è già valida quella nuova.",
    resetPasswordResponseLost:
      "La risposta non è arrivata a questo dispositivo: la password potrebbe essere già cambiata e il vecchio codice di recupero potrebbe non funzionare più. Accedi con la nuova password e genera un nuovo codice di recupero. Se la nuova password viene rifiutata, ricomincia.",
    generic: "Qualcosa è andato storto. Riprova.",
  },
};

const accountSecurityCopyDa: AccountSecurityCopy = {
  title: "Kontosikkerhed",
  subtitle: "Administrer adgangskoden og gendannelseskoden til din synkroniseringskonto.",
  backLabel: "Tilbage til backup og synkronisering",
  loading: "Indlæser konto…",
  sessionChangedMessage:
    "Der er logget ind på denne enhed, siden skærmen blev åbnet, så intet er sendt. Nu vises den konto, der er logget ind; kontrollér den, og indtast oplysningerne igen.",

  accountId: {
    title: "Konto-ID",
    hint: "Du logger ind på andre enheder med dette konto-ID og din adgangskode. Det er ikke hemmeligt, men gem det sammen med din gendannelseskode.",
  },

  changePassword: {
    title: "Skift adgangskode",
    hint: "Andre enheder bliver logget ud. Denne enhed forbliver forbundet.",
    currentPasswordLabel: "Nuværende adgangskode",
    newPasswordLabel: "Ny adgangskode",
    submitLabel: "Skift adgangskode",
    successMessage: "Adgangskoden er skiftet. Andre enheder er blevet logget ud.",
  },

  forgotPassword: {
    title: "Glemt adgangskode",
    hint: "Brug kontoens gendannelseskode til at nulstille adgangskoden.",
    loginLabel: "Login eller e-mail",
    managedLoginLabel: "Konto-ID",
    recoveryCodeLabel: "Gendannelseskode",
    submitLabel: "Anmod om nulstilling af adgangskode",
    stageTwoTitle: "Vælg en ny adgangskode",
    stageTwoHint:
      "Nulstillingen logger dig ud overalt, slår totrinsbekræftelse fra, hvis den var slået til, og giver dig en ny gendannelseskode.",
    newPasswordLabel: "Ny adgangskode",
    submitResetLabel: "Nulstil adgangskode",
    cancelLabel: "Annullér",
    completedMessage:
      "Adgangskoden er nulstillet. Gem den nye gendannelseskode, der vises ovenfor, og log derefter ind igen.",
    signedOutMessage:
      "Du er blevet logget ud på denne enhed. Opret forbindelse igen med din nye adgangskode.",
  },

  regenerate: {
    title: "Opret ny gendannelseskode",
    hint: "Bekræft med din nuværende adgangskode. Den nye kode erstatter den gamle.",
    currentPasswordLabel: "Nuværende adgangskode",
    codeLabel: "Kode fra din godkendelsesapp",
    submitLabel: "Opret ny gendannelseskode",
    signedOutMessage:
      "Den nye gendannelseskode loggede dig ud på alle enheder. Log ind igen for at fortsætte med at bruge synkronisering.",
  },

  reveal: {
    title: "Gem denne gendannelseskode",
    hint: "Vises kun én gang. Brug den, hvis du glemmer kontoens adgangskode.",
    passwordChangedHint:
      "Skiftet af adgangskode erstattede din gendannelseskode, og den gamle virker ikke længere. Vises kun én gang.",
    confirmLabel: "Jeg har gemt den",
  },

  errors: {
    currentPasswordRequired: "Indtast din nuværende adgangskode.",
    newPasswordRequired: "Indtast en ny adgangskode.",
    passwordTooShort: "Adgangskoden skal være mindst 12 tegn.",
    passwordTooLong:
      "Adgangskoden er for lang: brug højst 72 tegn, færre med ikke-latinske bogstaver eller emojis.",
    invalidCurrentPassword: "Den nuværende adgangskode er forkert.",
    newPasswordMustDiffer:
      "Den nye adgangskode skal være en anden end den nuværende.",
    weakNewPassword:
      "Denne adgangskode er for let at gætte: Den er almindelig eller indeholder appens navn, dit login eller dit konto-ID. Vælg en anden.",
    invalidRecoveryCredentials: "Login eller gendannelseskode er forkert.",
    invalidResetToken:
      "Nulstillingstokenet er udløbet eller ugyldigt. Start forfra.",
    notConnected:
      "Opret forbindelse til en synkroniseringskonto, før du skifter dens adgangskode.",
    rateLimitedRetry:
      "For mange forsøg. Vent et øjeblik, før du prøver igen.",
    networkFailed: "Netværksfejl. Prøv igen.",
    loginRequired: "Indtast dit login eller din e-mail.",
    accountIdInvalid: "Indtast det 16-tegns konto-ID (bogstaverne a-f og cifre).",
    recoveryCodeRequired: "Indtast gendannelseskoden.",
    resetTokenRequired: "Nulstillingstokenet mangler.",
    unauthorized: "Sessionen er udløbet. Log ind igen.",
    totpCodeRequired:
      "Totrinsbekræftelse er slået til. Indtast den aktuelle 6-cifrede kode fra din godkendelsesapp.",
    regenerateResponseLost:
      "Svaret nåede ikke frem til denne enhed, så din gendannelseskode kan allerede være erstattet, og den gamle virker måske ikke længere. Brug „Opret ny gendannelseskode“ igen.",
    recoveryCodeChanged:
      "Der blev ikke oprettet en ny kode her: Et andet login eller en anden ændring på denne konto kom først. Hvis en ny kode lige er blevet vist et andet sted, er det den, der gælder. Ellers skal du bruge „Opret ny gendannelseskode“ igen.",
    changePasswordResponseLost:
      "Svaret nåede ikke frem til denne enhed, så adgangskoden kan allerede være skiftet, og den gamle gendannelseskode virker måske ikke længere. Brug „Opret ny gendannelseskode“ med den adgangskode, der virker.",
    managedChangePasswordResponseLost:
      "Svaret nåede ikke frem til denne enhed, så adgangskoden kan allerede være skiftet. Hvis din nuværende adgangskode afvises, gælder den nye.",
    resetPasswordResponseLost:
      "Svaret nåede ikke frem til denne enhed, så adgangskoden kan allerede være skiftet, og den gamle gendannelseskode virker måske ikke længere. Log ind med den nye adgangskode, og brug „Opret ny gendannelseskode“. Hvis den nye adgangskode afvises, så start forfra.",
    generic: "Noget gik galt. Prøv igen.",
  },
};

const accountSecurityCopyMs: AccountSecurityCopy = {
  title: "Keselamatan akaun",
  subtitle: "Urus kata laluan dan kod pemulihan akaun penyegerakan anda.",
  backLabel: "Kembali ke sandaran & segerak",
  loading: "Memuatkan akaun…",
  sessionChangedMessage:
    "Seseorang telah log masuk pada peranti ini sejak skrin ini dibuka, jadi tiada apa-apa dihantar. Skrin kini memaparkan akaun yang log masuk; semak dan masukkan butiran sekali lagi.",

  accountId: {
    title: "ID akaun",
    hint: "Anda log masuk pada peranti lain dengan ID akaun ini dan kata laluan anda. Ia bukan rahsia, tetapi simpan bersama kod pemulihan anda.",
  },

  changePassword: {
    title: "Tukar kata laluan",
    hint: "Peranti lain akan dilog keluar. Peranti ini kekal bersambung.",
    currentPasswordLabel: "Kata laluan semasa",
    newPasswordLabel: "Kata laluan baharu",
    submitLabel: "Tukar kata laluan",
    successMessage: "Kata laluan ditukar. Peranti lain telah dilog keluar.",
  },

  forgotPassword: {
    title: "Lupa kata laluan",
    hint: "Gunakan kod pemulihan peringkat akaun anda untuk menetapkan semula kata laluan.",
    loginLabel: "Log masuk atau e-mel",
    managedLoginLabel: "ID akaun",
    recoveryCodeLabel: "Kod pemulihan",
    submitLabel: "Minta penetapan semula kata laluan",
    stageTwoTitle: "Tetapkan kata laluan baharu",
    stageTwoHint:
      "Penetapan semula akan melog keluar anda di mana-mana, mematikan pengesahan dua faktor jika ia dihidupkan, dan mengeluarkan kod pemulihan baharu.",
    newPasswordLabel: "Kata laluan baharu",
    submitResetLabel: "Tetapkan semula kata laluan",
    cancelLabel: "Batal",
    completedMessage:
      "Kata laluan ditetapkan semula. Simpan kod pemulihan baharu yang dipaparkan di atas, kemudian log masuk semula.",
    signedOutMessage:
      "Anda telah dilog keluar pada peranti ini. Sambung semula dengan kata laluan baharu anda.",
  },

  regenerate: {
    title: "Jana semula kod pemulihan",
    hint: "Sahkan dengan kata laluan semasa anda. Kod baharu menggantikan kod lama.",
    currentPasswordLabel: "Kata laluan semasa",
    codeLabel: "Kod dua faktor daripada aplikasi pengesah anda",
    submitLabel: "Jana kod pemulihan baharu",
    signedOutMessage:
      "Kod pemulihan baharu anda telah melog keluar anda pada semua peranti. Log masuk semula untuk terus menggunakan penyegerakan.",
  },

  reveal: {
    title: "Simpan kod pemulihan ini",
    hint: "Dipaparkan sekali sahaja. Gunakannya jika anda terlupa kata laluan akaun.",
    passwordChangedHint:
      "Menukar kata laluan telah menggantikan kod pemulihan anda, dan kod lama tidak lagi berfungsi. Dipaparkan sekali sahaja.",
    confirmLabel: "Saya sudah menyimpannya",
  },

  errors: {
    currentPasswordRequired: "Masukkan kata laluan semasa anda.",
    newPasswordRequired: "Masukkan kata laluan baharu.",
    passwordTooShort: "Kata laluan mestilah sekurang-kurangnya 12 aksara.",
    passwordTooLong:
      "Kata laluan terlalu panjang: gunakan paling banyak 72 aksara, lebih sedikit jika menggunakan huruf bukan Latin atau emoji.",
    invalidCurrentPassword: "Kata laluan semasa tidak betul.",
    newPasswordMustDiffer:
      "Kata laluan baharu mesti berbeza daripada kata laluan semasa.",
    weakNewPassword:
      "Kata laluan ini terlalu mudah diteka: ia biasa digunakan, atau mengandungi nama aplikasi, log masuk atau ID akaun anda. Pilih yang lain.",
    invalidRecoveryCredentials: "Log masuk atau kod pemulihan tidak betul.",
    invalidResetToken: "Token penetapan semula telah tamat tempoh atau tidak sah. Mulakan semula.",
    notConnected: "Sambungkan akaun penyegerakan sebelum menukar kata laluannya.",
    rateLimitedRetry:
      "Terlalu banyak percubaan. Tunggu sebentar sebelum mencuba lagi.",
    networkFailed: "Ralat rangkaian. Cuba lagi.",
    loginRequired: "Masukkan log masuk atau e-mel anda.",
    accountIdInvalid: "Masukkan ID akaun 16 aksara (huruf a-f dan digit).",
    recoveryCodeRequired: "Masukkan kod pemulihan.",
    resetTokenRequired: "Token penetapan semula tiada.",
    unauthorized: "Sesi telah tamat. Log masuk semula.",
    totpCodeRequired:
      "Pengesahan dua faktor dihidupkan. Masukkan kod 6 digit semasa daripada aplikasi pengesah anda.",
    regenerateResponseLost:
      "Jawapan tidak sampai ke peranti ini, jadi kod pemulihan anda mungkin sudah diganti dan kod lama mungkin tidak lagi berfungsi. Gunakan “Jana kod pemulihan baharu” sekali lagi.",
    recoveryCodeChanged:
      "Tiada kod baharu dicipta di sini: log masuk atau perubahan lain pada akaun ini berlaku lebih dahulu. Jika kod baharu baru sahaja dipaparkan di tempat lain, kod itulah yang sah. Jika tidak, gunakan “Jana kod pemulihan baharu” sekali lagi.",
    changePasswordResponseLost:
      "Jawapan tidak sampai ke peranti ini, jadi kata laluan mungkin sudah ditukar dan kod pemulihan lama mungkin tidak lagi berfungsi. Gunakan “Jana kod pemulihan baharu” dengan kata laluan yang berfungsi.",
    managedChangePasswordResponseLost:
      "Jawapan tidak sampai ke peranti ini, jadi kata laluan mungkin sudah ditukar. Jika kata laluan semasa anda ditolak, kata laluan baharu sudah berkuat kuasa.",
    resetPasswordResponseLost:
      "Jawapan tidak sampai ke peranti ini, jadi kata laluan mungkin sudah ditukar dan kod pemulihan lama mungkin tidak lagi berfungsi. Log masuk dengan kata laluan baharu dan gunakan “Jana kod pemulihan baharu”. Jika kata laluan baharu ditolak, mulakan semula.",
    generic: "Berlaku masalah. Cuba lagi.",
  },
};

const ACCOUNT_SECURITY_COPY: Record<InterfaceLanguage, AccountSecurityCopy> = {
  en: accountSecurityCopyEn,
  de: accountSecurityCopyDe,
  fr: accountSecurityCopyFr,
  ru: accountSecurityCopyRu,
  es: accountSecurityCopyEs,
  it: accountSecurityCopyIt,
  da: accountSecurityCopyDa,
  ms: accountSecurityCopyMs,
};

export function selectAccountSecurityCopy(
  language: InterfaceLanguage,
): AccountSecurityCopy {
  return ACCOUNT_SECURITY_COPY[language] ?? accountSecurityCopyEn;
}
