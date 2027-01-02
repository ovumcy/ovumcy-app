import type { InterfaceLanguage } from "../models/profile";

/**
 * Copy for a recovery-code password reset that the server holds back on an
 * account with two-factor on. `{time}` is the local date and time the reset
 * takes effect; `whenUnknown` stands in for it when the server's time is
 * missing or unreadable. The `newCode*` texts replace their namesakes for a
 * self-hosted server, whose cancel returns the new recovery code.
 */
export type PendingResetCopy = {
  whenUnknown: string;

  // Forgot-password flow
  codeChoiceHint: string;
  heldMessage: string;
  revealHint: string;

  // Warning on signed-in devices
  warningTitle: string;
  warningMessage: string;
  // The delay is over, but the server has not applied the reset yet.
  overdueWarningMessage: string;
  openSecurityLabel: string;
  cancelHint: string;
  newCodeCancelHint: string;
  newCodeConfirmMessage: string;
  newCodeCancelledMessage: string;
  cancelLabel: string;
  confirmMessage: string;
  keepLabel: string;
  // Another change ended the reset but left its recovery code valid.
  voidedOldCodeMessage: string;
  cancelledMessage: string;
  cancelledSignedOutMessage: string;
  nothingPendingMessage: string;
  responseLostMessage: string;
};

const en: PendingResetCopy = {
  whenUnknown: "a later time set by the server",
  codeChoiceHint:
    "Two-factor is on for this account. With a current code from your authenticator app, the password changes at once and two-factor stays on. Without a code, the reset waits for a safety delay (usually 48 hours) and then turns two-factor off. Either way you are signed out everywhere and get a new recovery code.",
  heldMessage:
    "The password has not changed yet. The reset takes effect at: {time}. Until then your old password and old recovery code keep working. After that the new password and the new recovery code apply, two-factor is off, and every device is signed out.",
  revealHint:
    "This code works only after the reset takes effect. Until then your old recovery code stays valid, so keep both. Shown only once.",
  warningTitle: "A password reset is waiting",
  warningMessage:
    "Someone used this account's recovery code to reset the password. The reset takes effect at: {time}. If you asked for it and were shown this same time, there is nothing to do. Otherwise cancel it before then.",
  overdueWarningMessage:
    "Someone used this account's recovery code to reset the password. The safety delay ended at: {time}, so the reset can take effect at any moment. If you asked for it and were shown this same time, sign in with the new password. Otherwise cancel it now.",
  openSecurityLabel: "Review the reset",
  cancelHint:
    "Cancelling signs you out on all devices, and the current recovery code stops working. After signing in again, generate a new recovery code.",
  newCodeCancelHint:
    "Cancelling signs you out on all devices and replaces the recovery code. The new code is shown once, right after the cancellation.",
  newCodeConfirmMessage:
    "Cancel the password reset? You will be signed out on all devices, and a new recovery code will replace the current one. To sign in again you need your current password and a code from your authenticator app.",
  newCodeCancelledMessage:
    "The reset was cancelled and you are signed out. Save the new recovery code, because the old one no longer works. Then sign in with your current password.",
  cancelLabel: "Cancel the reset",
  confirmMessage:
    "Cancel the password reset? You will be signed out on all devices, and the current recovery code will stop working. To sign in again you need your current password and a code from your authenticator app. Without the authenticator you will not be able to sign in.",
  keepLabel: "Go back",
  voidedOldCodeMessage:
    "The waiting password reset no longer applies, but the recovery code used for it still works. Generate a new recovery code. If you are signed out, sign in first.",
  cancelledMessage:
    "The reset was cancelled. Your password has not changed. Generate a new recovery code, because the old one no longer works.",
  cancelledSignedOutMessage:
    "The reset was cancelled and you are signed out. Sign in with your current password, then generate a new recovery code, because the old one no longer works.",
  nothingPendingMessage: "No password reset is waiting any more.",
  responseLostMessage:
    "The answer did not reach this device, so the reset may or may not have been cancelled. Try again. If you are asked to sign in, it was probably cancelled: sign in and generate a new recovery code.",
};

const de: PendingResetCopy = {
  whenUnknown: "ein späterer, vom Server festgelegter Zeitpunkt",
  codeChoiceHint:
    "Für dieses Konto ist die Zwei-Faktor-Authentifizierung aktiv. Mit einem aktuellen Code aus Ihrer Authenticator-App ändert sich das Passwort sofort, und die Zwei-Faktor-Authentifizierung bleibt aktiv. Ohne Code wartet das Zurücksetzen eine Sicherheitsfrist ab (in der Regel 48 Stunden) und deaktiviert dann die Zwei-Faktor-Authentifizierung. In beiden Fällen werden Sie überall abgemeldet und erhalten einen neuen Wiederherstellungscode.",
  heldMessage:
    "Das Passwort wurde noch nicht geändert. Das Zurücksetzen wird wirksam: {time}. Bis dahin gelten Ihr altes Passwort und Ihr alter Wiederherstellungscode. Danach gelten das neue Passwort und der neue Wiederherstellungscode, die Zwei-Faktor-Authentifizierung ist deaktiviert und alle Geräte sind abgemeldet.",
  revealHint:
    "Dieser Code funktioniert erst, wenn das Zurücksetzen wirksam ist. Bis dahin bleibt Ihr alter Wiederherstellungscode gültig, bewahren Sie also beide auf. Wird nur einmal angezeigt.",
  warningTitle: "Ein Zurücksetzen des Passworts steht aus",
  warningMessage:
    "Jemand hat mit dem Wiederherstellungscode dieses Kontos das Passwort zurückgesetzt. Das Zurücksetzen wird wirksam: {time}. Wenn Sie es angefordert haben und Ihnen derselbe Zeitpunkt angezeigt wurde, müssen Sie nichts tun. Andernfalls brechen Sie es vorher ab.",
  overdueWarningMessage:
    "Jemand hat mit dem Wiederherstellungscode dieses Kontos das Passwort zurückgesetzt. Die Sicherheitsfrist ist abgelaufen: {time}. Das Zurücksetzen kann jederzeit wirksam werden. Wenn Sie es angefordert haben und Ihnen derselbe Zeitpunkt angezeigt wurde, melden Sie sich mit dem neuen Passwort an. Andernfalls brechen Sie es jetzt ab.",
  openSecurityLabel: "Zurücksetzen prüfen",
  cancelHint:
    "Beim Abbrechen werden Sie auf allen Geräten abgemeldet, und der aktuelle Wiederherstellungscode wird ungültig. Erzeugen Sie nach der erneuten Anmeldung einen neuen Wiederherstellungscode.",
  newCodeCancelHint:
    "Beim Abbrechen werden Sie auf allen Geräten abgemeldet, und der Wiederherstellungscode wird ersetzt. Der neue Code wird einmal angezeigt, direkt nach dem Abbrechen.",
  newCodeConfirmMessage:
    "Zurücksetzen des Passworts abbrechen? Sie werden auf allen Geräten abgemeldet, und ein neuer Wiederherstellungscode ersetzt den aktuellen. Für die erneute Anmeldung brauchen Sie Ihr aktuelles Passwort und einen Code aus Ihrer Authenticator-App.",
  newCodeCancelledMessage:
    "Das Zurücksetzen wurde abgebrochen und Sie sind abgemeldet. Bewahren Sie den neuen Wiederherstellungscode auf, denn der alte funktioniert nicht mehr. Melden Sie sich dann mit Ihrem aktuellen Passwort an.",
  cancelLabel: "Zurücksetzen abbrechen",
  confirmMessage:
    "Zurücksetzen des Passworts abbrechen? Sie werden auf allen Geräten abgemeldet, und der aktuelle Wiederherstellungscode wird ungültig. Für die erneute Anmeldung brauchen Sie Ihr aktuelles Passwort und einen Code aus Ihrer Authenticator-App. Ohne den Authenticator können Sie sich nicht mehr anmelden.",
  keepLabel: "Zurück",
  voidedOldCodeMessage:
    "Das ausstehende Zurücksetzen des Passworts gilt nicht mehr, aber der dafür verwendete Wiederherstellungscode funktioniert weiterhin. Erzeugen Sie einen neuen Wiederherstellungscode. Wenn Sie abgemeldet sind, melden Sie sich zuerst an.",
  cancelledMessage:
    "Das Zurücksetzen wurde abgebrochen. Ihr Passwort ist unverändert. Erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
  cancelledSignedOutMessage:
    "Das Zurücksetzen wurde abgebrochen und Sie sind abgemeldet. Melden Sie sich mit Ihrem aktuellen Passwort an und erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
  nothingPendingMessage: "Es steht kein Zurücksetzen des Passworts mehr aus.",
  responseLostMessage:
    "Die Antwort hat dieses Gerät nicht erreicht. Das Zurücksetzen wurde möglicherweise abgebrochen, möglicherweise nicht. Versuchen Sie es erneut. Wenn Sie sich anmelden sollen, wurde es wahrscheinlich abgebrochen: Melden Sie sich an und erzeugen Sie einen neuen Wiederherstellungscode.",
};

const fr: PendingResetCopy = {
  whenUnknown: "plus tard, à un moment fixé par le serveur",
  codeChoiceHint:
    "La double authentification est active sur ce compte. Avec un code actuel de votre application d'authentification, le mot de passe change immédiatement et la double authentification reste active. Sans code, la réinitialisation attend un délai de sécurité (généralement 48 heures), puis désactive la double authentification. Dans les deux cas, vous êtes déconnecté(e) partout et recevez un nouveau code de récupération.",
  heldMessage:
    "Le mot de passe n'a pas encore changé. La réinitialisation prend effet : {time}. D'ici là, votre ancien mot de passe et votre ancien code de récupération restent valables. Ensuite, le nouveau mot de passe et le nouveau code de récupération s'appliquent, la double authentification est désactivée et tous les appareils sont déconnectés.",
  revealHint:
    "Ce code ne fonctionne qu'une fois la réinitialisation effective. D'ici là, votre ancien code de récupération reste valable : conservez les deux. Affiché une seule fois.",
  warningTitle: "Une réinitialisation du mot de passe est en attente",
  warningMessage:
    "Quelqu'un a utilisé le code de récupération de ce compte pour réinitialiser le mot de passe. La réinitialisation prend effet : {time}. Si vous l'avez demandée et que la même date vous a été indiquée, vous n'avez rien à faire. Sinon, annulez-la avant.",
  overdueWarningMessage:
    "Quelqu'un a utilisé le code de récupération de ce compte pour réinitialiser le mot de passe. Le délai de sécurité a pris fin : {time}. La réinitialisation peut prendre effet à tout moment. Si vous l'avez demandée et que la même date vous a été indiquée, connectez-vous avec le nouveau mot de passe. Sinon, annulez-la maintenant.",
  openSecurityLabel: "Vérifier la réinitialisation",
  cancelHint:
    "L'annulation vous déconnecte de tous les appareils et le code de récupération actuel cesse de fonctionner. Après vous être reconnecté(e), générez un nouveau code de récupération.",
  newCodeCancelHint:
    "L'annulation vous déconnecte de tous les appareils et remplace le code de récupération. Le nouveau code s'affiche une seule fois, juste après l'annulation.",
  newCodeConfirmMessage:
    "Annuler la réinitialisation du mot de passe ? Vous serez déconnecté(e) de tous les appareils et un nouveau code de récupération remplacera l'actuel. Pour vous reconnecter, il vous faut votre mot de passe actuel et un code de votre application d'authentification.",
  newCodeCancelledMessage:
    "La réinitialisation est annulée et vous êtes déconnecté(e). Conservez le nouveau code de récupération, car l'ancien ne fonctionne plus. Connectez-vous ensuite avec votre mot de passe actuel.",
  cancelLabel: "Annuler la réinitialisation",
  confirmMessage:
    "Annuler la réinitialisation du mot de passe ? Vous serez déconnecté(e) de tous les appareils et le code de récupération actuel cessera de fonctionner. Pour vous reconnecter, il vous faut votre mot de passe actuel et un code de votre application d'authentification. Sans cette application, vous ne pourrez plus vous connecter.",
  keepLabel: "Retour",
  voidedOldCodeMessage:
    "La réinitialisation en attente ne s'applique plus, mais le code de récupération utilisé pour la demander fonctionne toujours. Générez un nouveau code de récupération. Si vous êtes déconnecté(e), connectez-vous d'abord.",
  cancelledMessage:
    "La réinitialisation est annulée. Votre mot de passe n'a pas changé. Générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
  cancelledSignedOutMessage:
    "La réinitialisation est annulée et vous êtes déconnecté(e). Connectez-vous avec votre mot de passe actuel, puis générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
  nothingPendingMessage: "Aucune réinitialisation du mot de passe n'est plus en attente.",
  responseLostMessage:
    "La réponse n'est pas parvenue à cet appareil : la réinitialisation a peut-être été annulée, ou peut-être pas. Réessayez. Si l'on vous demande de vous connecter, elle a probablement été annulée : connectez-vous et générez un nouveau code de récupération.",
};

const ru: PendingResetCopy = {
  whenUnknown: "позже, в срок, заданный сервером",
  codeChoiceHint:
    "Для этого аккаунта включена двухфакторная аутентификация. С текущим кодом из приложения-аутентификатора пароль изменится сразу, а двухфакторная аутентификация останется включённой. Без кода сброс сработает после защитной паузы (обычно 48 часов) и отключит двухфакторную аутентификацию. В обоих случаях вы выйдете из аккаунта на всех устройствах и получите новый код восстановления.",
  heldMessage:
    "Пароль ещё не изменён. Сброс вступит в силу: {time}. До этого действуют старый пароль и старый код восстановления. После этого начнут действовать новый пароль и новый код восстановления, двухфакторная аутентификация отключится, а сеансы на всех устройствах завершатся.",
  revealHint:
    "Этот код заработает, только когда сброс вступит в силу. До этого действует старый код восстановления, поэтому сохраните оба. Показывается один раз.",
  warningTitle: "Ожидается сброс пароля",
  warningMessage:
    "Кто-то запросил сброс пароля с помощью кода восстановления этого аккаунта. Сброс вступит в силу: {time}. Если сброс запросили вы и вам показали это же время, ничего делать не нужно. Если нет, отмените сброс до этого времени.",
  overdueWarningMessage:
    "Кто-то запросил сброс пароля с помощью кода восстановления этого аккаунта. Срок ожидания истёк: {time}. Сброс может вступить в силу в любой момент. Если сброс запросили вы и вам показали это же время, войдите с новым паролем. Если нет, отмените сброс сейчас.",
  openSecurityLabel: "Проверить сброс",
  cancelHint:
    "После отмены вы выйдете из аккаунта на всех устройствах, а текущий код восстановления перестанет действовать. Войдите снова и создайте новый код восстановления.",
  newCodeCancelHint:
    "После отмены вы выйдете из аккаунта на всех устройствах, а код восстановления заменится новым. Новый код показывается один раз, сразу после отмены.",
  newCodeConfirmMessage:
    "Отменить сброс пароля? Вы выйдете из аккаунта на всех устройствах, а текущий код восстановления заменится новым. Чтобы войти снова, понадобятся текущий пароль и код из приложения-аутентификатора.",
  newCodeCancelledMessage:
    "Сброс отменён, вы вышли из аккаунта. Сохраните новый код восстановления: старый больше не действует. Затем войдите с текущим паролем.",
  cancelLabel: "Отменить сброс",
  confirmMessage:
    "Отменить сброс пароля? Вы выйдете из аккаунта на всех устройствах, а текущий код восстановления перестанет действовать. Чтобы войти снова, понадобятся текущий пароль и код из приложения-аутентификатора. Без аутентификатора войти не получится.",
  keepLabel: "Назад",
  voidedOldCodeMessage:
    "Ожидавшийся сброс пароля больше не сработает, но код восстановления, с которым его запросили, всё ещё действует. Создайте новый код восстановления. Если вы вышли из аккаунта, сначала войдите.",
  cancelledMessage:
    "Сброс отменён. Пароль не изменился. Создайте новый код восстановления: старый больше не действует.",
  cancelledSignedOutMessage:
    "Сброс отменён, вы вышли из аккаунта. Войдите с текущим паролем и создайте новый код восстановления: старый больше не действует.",
  nothingPendingMessage: "Сброс пароля больше не ожидается.",
  responseLostMessage:
    "Ответ не дошёл до этого устройства, поэтому неизвестно, отменён ли сброс. Попробуйте ещё раз. Если приложение попросит войти, сброс, скорее всего, отменён: войдите и создайте новый код восстановления.",
};

const es: PendingResetCopy = {
  whenUnknown: "más adelante, cuando lo fije el servidor",
  codeChoiceHint:
    "Esta cuenta tiene activada la verificación en dos pasos. Con un código actual de tu app de autenticación, la contraseña cambia al instante y la verificación en dos pasos sigue activada. Sin código, el restablecimiento espera un plazo de seguridad (normalmente 48 horas) y después desactiva la verificación en dos pasos. En ambos casos se cierra tu sesión en todas partes y recibes un nuevo código de recuperación.",
  heldMessage:
    "La contraseña todavía no ha cambiado. El restablecimiento tendrá efecto: {time}. Hasta entonces siguen valiendo tu contraseña y tu código de recuperación anteriores. Después se aplicarán la nueva contraseña y el nuevo código de recuperación, la verificación en dos pasos quedará desactivada y se cerrará la sesión en todos los dispositivos.",
  revealHint:
    "Este código solo funciona cuando el restablecimiento tenga efecto. Hasta entonces sigue valiendo tu código de recuperación anterior, así que guarda los dos. Se muestra una sola vez.",
  warningTitle: "Hay un restablecimiento de contraseña pendiente",
  warningMessage:
    "Alguien ha usado el código de recuperación de esta cuenta para restablecer la contraseña. El restablecimiento tendrá efecto: {time}. Si lo has pedido tú y se te mostró esta misma fecha, no tienes que hacer nada. Si no, cancélalo antes.",
  overdueWarningMessage:
    "Alguien ha usado el código de recuperación de esta cuenta para restablecer la contraseña. El plazo de seguridad terminó: {time}. El restablecimiento puede tener efecto en cualquier momento. Si lo has pedido tú y se te mostró esta misma fecha, inicia sesión con la nueva contraseña. Si no, cancélalo ahora.",
  openSecurityLabel: "Revisar el restablecimiento",
  cancelHint:
    "Al cancelar se cierra tu sesión en todos los dispositivos y el código de recuperación actual deja de funcionar. Cuando vuelvas a iniciar sesión, genera un nuevo código de recuperación.",
  newCodeCancelHint:
    "Al cancelar se cierra tu sesión en todos los dispositivos y se sustituye el código de recuperación. El nuevo código se muestra una sola vez, justo después de cancelar.",
  newCodeConfirmMessage:
    "¿Cancelar el restablecimiento de la contraseña? Se cerrará tu sesión en todos los dispositivos y un nuevo código de recuperación sustituirá al actual. Para volver a entrar necesitas tu contraseña actual y un código de tu app de autenticación.",
  newCodeCancelledMessage:
    "El restablecimiento se ha cancelado y se ha cerrado tu sesión. Guarda el nuevo código de recuperación, porque el anterior ya no funciona. Después inicia sesión con tu contraseña actual.",
  cancelLabel: "Cancelar el restablecimiento",
  confirmMessage:
    "¿Cancelar el restablecimiento de la contraseña? Se cerrará tu sesión en todos los dispositivos y el código de recuperación actual dejará de funcionar. Para volver a entrar necesitas tu contraseña actual y un código de tu app de autenticación. Sin la app de autenticación no podrás iniciar sesión.",
  keepLabel: "Volver",
  voidedOldCodeMessage:
    "El restablecimiento de contraseña pendiente ya no se aplicará, pero el código de recuperación con el que se pidió sigue funcionando. Genera un nuevo código de recuperación. Si se ha cerrado tu sesión, inicia sesión primero.",
  cancelledMessage:
    "El restablecimiento se ha cancelado. Tu contraseña no ha cambiado. Genera un nuevo código de recuperación, porque el anterior ya no funciona.",
  cancelledSignedOutMessage:
    "El restablecimiento se ha cancelado y se ha cerrado tu sesión. Inicia sesión con tu contraseña actual y genera un nuevo código de recuperación, porque el anterior ya no funciona.",
  nothingPendingMessage: "Ya no hay ningún restablecimiento de contraseña pendiente.",
  responseLostMessage:
    "La respuesta no llegó a este dispositivo, así que no se sabe si el restablecimiento se ha cancelado. Inténtalo de nuevo. Si se te pide iniciar sesión, probablemente se canceló: inicia sesión y genera un nuevo código de recuperación.",
};

const it: PendingResetCopy = {
  whenUnknown: "più avanti, in un momento stabilito dal server",
  codeChoiceHint:
    "Per questo account l'autenticazione a due fattori è attiva. Con un codice attuale della tua app di autenticazione la password cambia subito e l'autenticazione a due fattori resta attiva. Senza codice la reimpostazione attende un periodo di sicurezza (di solito 48 ore) e poi disattiva l'autenticazione a due fattori. In entrambi i casi vieni disconnesso ovunque e ricevi un nuovo codice di recupero.",
  heldMessage:
    "La password non è ancora cambiata. La reimpostazione avrà effetto: {time}. Fino ad allora restano validi la vecchia password e il vecchio codice di recupero. Dopo varranno la nuova password e il nuovo codice di recupero, l'autenticazione a due fattori sarà disattivata e tutti i dispositivi saranno disconnessi.",
  revealHint:
    "Questo codice funziona solo quando la reimpostazione avrà effetto. Fino ad allora resta valido il vecchio codice di recupero, quindi conservali entrambi. Viene mostrato una sola volta.",
  warningTitle: "C'è una reimpostazione della password in attesa",
  warningMessage:
    "Qualcuno ha usato il codice di recupero di questo account per reimpostare la password. La reimpostazione avrà effetto: {time}. Se l'hai richiesta tu e ti è stata mostrata questa stessa data, non devi fare nulla. Altrimenti annullala prima.",
  overdueWarningMessage:
    "Qualcuno ha usato il codice di recupero di questo account per reimpostare la password. Il periodo di sicurezza è terminato: {time}. La reimpostazione può avere effetto in qualsiasi momento. Se l'hai richiesta tu e ti è stata mostrata questa stessa data, accedi con la nuova password. Altrimenti annullala adesso.",
  openSecurityLabel: "Controlla la reimpostazione",
  cancelHint:
    "L'annullamento ti disconnette da tutti i dispositivi e il codice di recupero attuale smette di funzionare. Dopo aver effettuato di nuovo l'accesso, genera un nuovo codice di recupero.",
  newCodeCancelHint:
    "L'annullamento ti disconnette da tutti i dispositivi e sostituisce il codice di recupero. Il nuovo codice viene mostrato una sola volta, subito dopo l'annullamento.",
  newCodeConfirmMessage:
    "Annullare la reimpostazione della password? Verrai disconnesso da tutti i dispositivi e un nuovo codice di recupero sostituirà quello attuale. Per accedere di nuovo servono la password attuale e un codice della tua app di autenticazione.",
  newCodeCancelledMessage:
    "La reimpostazione è stata annullata e la sessione è chiusa. Conserva il nuovo codice di recupero, perché quello vecchio non funziona più. Poi accedi con la password attuale.",
  cancelLabel: "Annulla la reimpostazione",
  confirmMessage:
    "Annullare la reimpostazione della password? Verrai disconnesso da tutti i dispositivi e il codice di recupero attuale smetterà di funzionare. Per accedere di nuovo servono la password attuale e un codice della tua app di autenticazione. Senza l'app di autenticazione non potrai accedere.",
  keepLabel: "Indietro",
  voidedOldCodeMessage:
    "La reimpostazione della password in attesa non è più valida, ma il codice di recupero usato per richiederla funziona ancora. Genera un nuovo codice di recupero. Se la sessione è chiusa, prima accedi.",
  cancelledMessage:
    "La reimpostazione è stata annullata. La password non è cambiata. Genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
  cancelledSignedOutMessage:
    "La reimpostazione è stata annullata e la sessione è chiusa. Accedi con la password attuale e genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
  nothingPendingMessage: "Non c'è più alcuna reimpostazione della password in attesa.",
  responseLostMessage:
    "La risposta non è arrivata a questo dispositivo, quindi non si sa se la reimpostazione è stata annullata. Riprova. Se ti viene chiesto di accedere, probabilmente è stata annullata: accedi e genera un nuovo codice di recupero.",
};

const da: PendingResetCopy = {
  whenUnknown: "senere, på et tidspunkt fastsat af serveren",
  codeChoiceHint:
    "Totrinsbekræftelse er slået til for denne konto. Med en aktuel kode fra din godkendelsesapp ændres adgangskoden med det samme, og totrinsbekræftelse forbliver slået til. Uden en kode venter nulstillingen en sikkerhedsperiode (normalt 48 timer) og slår derefter totrinsbekræftelse fra. I begge tilfælde bliver du logget ud overalt og får en ny gendannelseskode.",
  heldMessage:
    "Adgangskoden er ikke ændret endnu. Nulstillingen træder i kraft: {time}. Indtil da gælder din gamle adgangskode og din gamle gendannelseskode. Derefter gælder den nye adgangskode og den nye gendannelseskode, totrinsbekræftelse er slået fra, og alle enheder er logget ud.",
  revealHint:
    "Denne kode virker først, når nulstillingen træder i kraft. Indtil da gælder din gamle gendannelseskode, så gem begge. Vises kun én gang.",
  warningTitle: "En nulstilling af adgangskoden venter",
  warningMessage:
    "Nogen har brugt kontoens gendannelseskode til at nulstille adgangskoden. Nulstillingen træder i kraft: {time}. Hvis du selv bad om den og fik vist samme tidspunkt, skal du ikke gøre noget. Hvis ikke, så annullér den inden da.",
  overdueWarningMessage:
    "Nogen har brugt kontoens gendannelseskode til at nulstille adgangskoden. Sikkerhedsperioden udløb: {time}. Nulstillingen kan træde i kraft når som helst. Hvis du selv bad om den og fik vist samme tidspunkt, så log ind med den nye adgangskode. Hvis ikke, så annullér den nu.",
  openSecurityLabel: "Gennemgå nulstillingen",
  cancelHint:
    "Når du annullerer, bliver du logget ud på alle enheder, og den nuværende gendannelseskode holder op med at virke. Opret en ny gendannelseskode, når du har logget ind igen.",
  newCodeCancelHint:
    "Når du annullerer, bliver du logget ud på alle enheder, og gendannelseskoden erstattes. Den nye kode vises én gang, lige efter annulleringen.",
  newCodeConfirmMessage:
    "Vil du annullere nulstillingen af adgangskoden? Du bliver logget ud på alle enheder, og en ny gendannelseskode erstatter den nuværende. For at logge ind igen skal du bruge din nuværende adgangskode og en kode fra din godkendelsesapp.",
  newCodeCancelledMessage:
    "Nulstillingen er annulleret, og du er logget ud. Gem den nye gendannelseskode, for den gamle virker ikke længere. Log derefter ind med din nuværende adgangskode.",
  cancelLabel: "Annullér nulstillingen",
  confirmMessage:
    "Vil du annullere nulstillingen af adgangskoden? Du bliver logget ud på alle enheder, og den nuværende gendannelseskode holder op med at virke. For at logge ind igen skal du bruge din nuværende adgangskode og en kode fra din godkendelsesapp. Uden godkendelsesappen kan du ikke logge ind.",
  keepLabel: "Tilbage",
  voidedOldCodeMessage:
    "Den ventende nulstilling af adgangskoden gælder ikke længere, men gendannelseskoden, der blev brugt til den, virker stadig. Opret en ny gendannelseskode. Hvis du er logget ud, skal du logge ind først.",
  cancelledMessage:
    "Nulstillingen er annulleret. Din adgangskode er ikke ændret. Opret en ny gendannelseskode, for den gamle virker ikke længere.",
  cancelledSignedOutMessage:
    "Nulstillingen er annulleret, og du er logget ud. Log ind med din nuværende adgangskode, og opret en ny gendannelseskode, for den gamle virker ikke længere.",
  nothingPendingMessage: "Der venter ikke længere en nulstilling af adgangskoden.",
  responseLostMessage:
    "Svaret nåede ikke frem til denne enhed, så det er uvist, om nulstillingen er annulleret. Prøv igen. Hvis du bliver bedt om at logge ind, er den sandsynligvis annulleret: log ind, og opret en ny gendannelseskode.",
};

const ms: PendingResetCopy = {
  whenUnknown: "kemudian, pada masa yang ditetapkan oleh pelayan",
  codeChoiceHint:
    "Pengesahan dua faktor dihidupkan untuk akaun ini. Dengan kod semasa daripada aplikasi pengesah anda, kata laluan bertukar serta-merta dan pengesahan dua faktor kekal dihidupkan. Tanpa kod, penetapan semula menunggu tempoh keselamatan (biasanya 48 jam) dan kemudian mematikan pengesahan dua faktor. Dalam kedua-dua keadaan, anda dilog keluar di mana-mana dan menerima kod pemulihan baharu.",
  heldMessage:
    "Kata laluan belum bertukar. Penetapan semula berkuat kuasa: {time}. Sehingga itu, kata laluan lama dan kod pemulihan lama anda masih berfungsi. Selepas itu, kata laluan baharu dan kod pemulihan baharu digunakan, pengesahan dua faktor dimatikan, dan semua peranti dilog keluar.",
  revealHint:
    "Kod ini hanya berfungsi selepas penetapan semula berkuat kuasa. Sehingga itu, kod pemulihan lama anda masih sah, jadi simpan kedua-duanya. Dipaparkan sekali sahaja.",
  warningTitle: "Penetapan semula kata laluan sedang menunggu",
  warningMessage:
    "Seseorang telah menggunakan kod pemulihan akaun ini untuk menetapkan semula kata laluan. Penetapan semula berkuat kuasa: {time}. Jika anda yang memintanya dan masa yang sama ditunjukkan kepada anda, anda tidak perlu berbuat apa-apa. Jika tidak, batalkannya sebelum masa itu.",
  overdueWarningMessage:
    "Seseorang telah menggunakan kod pemulihan akaun ini untuk menetapkan semula kata laluan. Tempoh keselamatan telah tamat: {time}. Penetapan semula boleh berkuat kuasa pada bila-bila masa. Jika anda yang memintanya dan masa yang sama ditunjukkan kepada anda, log masuk dengan kata laluan baharu. Jika tidak, batalkannya sekarang.",
  openSecurityLabel: "Semak penetapan semula",
  cancelHint:
    "Pembatalan melog keluar anda pada semua peranti, dan kod pemulihan semasa tidak lagi berfungsi. Selepas log masuk semula, jana kod pemulihan baharu.",
  newCodeCancelHint:
    "Pembatalan melog keluar anda pada semua peranti dan menggantikan kod pemulihan. Kod baharu dipaparkan sekali sahaja, sejurus selepas pembatalan.",
  newCodeConfirmMessage:
    "Batalkan penetapan semula kata laluan? Anda akan dilog keluar pada semua peranti, dan kod pemulihan baharu akan menggantikan kod semasa. Untuk log masuk semula, anda memerlukan kata laluan semasa dan kod daripada aplikasi pengesah anda.",
  newCodeCancelledMessage:
    "Penetapan semula telah dibatalkan dan anda telah dilog keluar. Simpan kod pemulihan baharu, kerana kod lama tidak lagi berfungsi. Kemudian log masuk dengan kata laluan semasa anda.",
  cancelLabel: "Batalkan penetapan semula",
  confirmMessage:
    "Batalkan penetapan semula kata laluan? Anda akan dilog keluar pada semua peranti, dan kod pemulihan semasa tidak akan berfungsi lagi. Untuk log masuk semula, anda memerlukan kata laluan semasa dan kod daripada aplikasi pengesah anda. Tanpa aplikasi pengesah, anda tidak akan dapat log masuk.",
  keepLabel: "Kembali",
  voidedOldCodeMessage:
    "Penetapan semula kata laluan yang menunggu tidak lagi terpakai, tetapi kod pemulihan yang digunakan untuknya masih berfungsi. Jana kod pemulihan baharu. Jika anda telah dilog keluar, log masuk dahulu.",
  cancelledMessage:
    "Penetapan semula telah dibatalkan. Kata laluan anda tidak berubah. Jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
  cancelledSignedOutMessage:
    "Penetapan semula telah dibatalkan dan anda telah dilog keluar. Log masuk dengan kata laluan semasa anda, kemudian jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
  nothingPendingMessage: "Tiada lagi penetapan semula kata laluan yang menunggu.",
  responseLostMessage:
    "Jawapan tidak sampai ke peranti ini, jadi tidak pasti sama ada penetapan semula telah dibatalkan. Cuba lagi. Jika anda diminta log masuk, ia mungkin telah dibatalkan: log masuk dan jana kod pemulihan baharu.",
};

const COPY: Record<InterfaceLanguage, PendingResetCopy> = {
  en,
  de,
  fr,
  ru,
  es,
  it,
  da,
  ms,
};

export function selectPendingResetCopy(
  language: InterfaceLanguage,
): PendingResetCopy {
  return COPY[language] ?? en;
}

/** Fills `{time}` with the reset's local date and time, or the unknown text. */
export function withPendingResetTime(
  message: string,
  copy: PendingResetCopy,
  effectiveAt: string | null,
  language: InterfaceLanguage,
): string {
  const time =
    effectiveAt === null
      ? copy.whenUnknown
      : new Intl.DateTimeFormat(language, {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(effectiveAt));
  return message.replace("{time}", () => time);
}

/**
 * The warning for a waiting reset. A self-hosted server applies a due reset
 * only at the next sign-in, so a session can still report one whose time has
 * passed, and it can still be cancelled.
 */
export function pendingResetWarning(
  copy: PendingResetCopy,
  effectiveAt: string | null,
  language: InterfaceLanguage,
  now: Date = new Date(),
): string {
  const isOverdue =
    effectiveAt !== null && new Date(effectiveAt).getTime() <= now.getTime();
  return withPendingResetTime(
    isOverdue ? copy.overdueWarningMessage : copy.warningMessage,
    copy,
    effectiveAt,
    language,
  );
}

/*
 * A deletion of the Ovumcy Cloud account asked for on the website with the
 * recovery code waits the same way, and one cancel ends it and a held reset
 * alike. When both wait, the one with the earlier date happens and the other
 * then does not, so no text for `both` says that the account will be deleted.
 * `{time}` is the deletion's date there, `{resetTime}` the reset's.
 * The texts below have not been proofread by native readers.
 */

export type WaitingKind = "reset" | "deletion" | "both";

// The texts that say what waits; each replaces its namesake above.
type WaitingTexts = Pick<
  PendingResetCopy,
  | "warningTitle"
  | "warningMessage"
  | "overdueWarningMessage"
  | "openSecurityLabel"
  | "cancelLabel"
  | "confirmMessage"
  | "voidedOldCodeMessage"
  | "cancelledMessage"
  | "cancelledSignedOutMessage"
  | "nothingPendingMessage"
  | "responseLostMessage"
>;

type DeletionCopy = {
  // Reads the account again after an answer that was lost.
  lookAgainLabel: string;
  deletion: WaitingTexts;
  both: WaitingTexts;
};

const DELETION_COPY: Record<InterfaceLanguage, DeletionCopy> = {
  en: {
    lookAgainLabel: "Check again",
    deletion: {
      warningTitle: "Account deletion is waiting",
      warningMessage:
        "Someone who has this account's recovery code asked on the website to delete the account. The Cloud account and its synced data will be deleted on: {time}. If it was not you, cancel it and then make a new recovery code. The data on this phone stays.",
      overdueWarningMessage:
        "Someone who has this account's recovery code asked on the website to delete the account. The waiting period ended at: {time}, so the Cloud account and its synced data may be deleted at any moment. If it was not you, cancel it now and then make a new recovery code. The data on this phone stays.",
      openSecurityLabel: "Review the deletion",
      cancelLabel: "Cancel the deletion",
      confirmMessage:
        "Cancel the account deletion? You will be signed out on all devices, and the current recovery code will stop working. To sign in again you need your current password and a code from your authenticator app. Without the authenticator you will not be able to sign in.",
      voidedOldCodeMessage:
        "The waiting account deletion no longer applies, but the recovery code used for it still works. Generate a new recovery code. If you are signed out, sign in first.",
      cancelledMessage:
        "The account deletion was cancelled. Generate a new recovery code, because the old one no longer works.",
      cancelledSignedOutMessage:
        "The account deletion was cancelled and you are signed out. Sign in with your current password, then generate a new recovery code, because the old one no longer works.",
      nothingPendingMessage: "No password reset or account deletion is waiting any more.",
      responseLostMessage:
        "The answer did not reach this device, so it is not known whether the deletion was cancelled. Check again or try again. If you are asked to sign in, it was probably cancelled: sign in and generate a new recovery code.",
    },
    both: {
      warningTitle: "Account deletion and a password reset are waiting",
      warningMessage:
        "Someone who has this account's recovery code asked on the website to delete the Cloud account and its synced data (date: {time}), and a password reset is also waiting (date: {resetTime}). Whichever comes first happens, and the other then does not. If it was not you, cancel: one cancel ends both. Then make a new recovery code. The data on this phone stays.",
      overdueWarningMessage:
        "Someone who has this account's recovery code asked on the website to delete the Cloud account and its synced data (date: {time}), and a password reset is also waiting (date: {resetTime}). A date has passed, so a change may happen at any moment: whichever came first happens, and the other then does not. If it was not you, cancel now: one cancel ends both. Then make a new recovery code. The data on this phone stays.",
      openSecurityLabel: "Review both",
      cancelLabel: "Cancel both",
      confirmMessage:
        "Cancel the account deletion and the password reset? You will be signed out on all devices, and the current recovery code will stop working. To sign in again you need your current password and a code from your authenticator app. Without the authenticator you will not be able to sign in.",
      voidedOldCodeMessage:
        "The waiting account deletion and password reset no longer apply, but the recovery code used for them still works. Generate a new recovery code. If you are signed out, sign in first.",
      cancelledMessage:
        "The account deletion and the password reset were cancelled. Your password has not changed. Generate a new recovery code, because the old one no longer works.",
      cancelledSignedOutMessage:
        "The account deletion and the password reset were cancelled and you are signed out. Sign in with your current password, then generate a new recovery code, because the old one no longer works.",
      nothingPendingMessage: "No password reset or account deletion is waiting any more.",
      responseLostMessage:
        "The answer did not reach this device, so it is not known whether the deletion and the reset were cancelled. Check again or try again. If you are asked to sign in, they were probably cancelled: sign in and generate a new recovery code.",
    },
  },
  de: {
    lookAgainLabel: "Erneut prüfen",
    deletion: {
      warningTitle: "Die Löschung des Kontos steht aus",
      warningMessage:
        "Jemand mit dem Wiederherstellungscode dieses Kontos hat auf der Website verlangt, das Konto zu löschen. Das Cloud-Konto und seine synchronisierten Daten werden gelöscht: {time}. Wenn Sie das nicht waren, brechen Sie die Löschung ab und erzeugen Sie dann einen neuen Wiederherstellungscode. Die Daten auf diesem Telefon bleiben erhalten.",
      overdueWarningMessage:
        "Jemand mit dem Wiederherstellungscode dieses Kontos hat auf der Website verlangt, das Konto zu löschen. Die Wartefrist ist abgelaufen: {time}. Das Cloud-Konto und seine synchronisierten Daten können jederzeit gelöscht werden. Wenn Sie das nicht waren, brechen Sie die Löschung jetzt ab und erzeugen Sie dann einen neuen Wiederherstellungscode. Die Daten auf diesem Telefon bleiben erhalten.",
      openSecurityLabel: "Löschung prüfen",
      cancelLabel: "Löschung abbrechen",
      confirmMessage:
        "Löschung des Kontos abbrechen? Sie werden auf allen Geräten abgemeldet, und der aktuelle Wiederherstellungscode wird ungültig. Für die erneute Anmeldung brauchen Sie Ihr aktuelles Passwort und einen Code aus Ihrer Authenticator-App. Ohne den Authenticator können Sie sich nicht mehr anmelden.",
      voidedOldCodeMessage:
        "Die ausstehende Löschung des Kontos gilt nicht mehr, aber der dafür verwendete Wiederherstellungscode funktioniert weiterhin. Erzeugen Sie einen neuen Wiederherstellungscode. Wenn Sie abgemeldet sind, melden Sie sich zuerst an.",
      cancelledMessage:
        "Die Löschung des Kontos wurde abgebrochen. Erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
      cancelledSignedOutMessage:
        "Die Löschung des Kontos wurde abgebrochen und Sie sind abgemeldet. Melden Sie sich mit Ihrem aktuellen Passwort an und erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
      nothingPendingMessage:
        "Es steht weder ein Zurücksetzen des Passworts noch eine Löschung des Kontos mehr aus.",
      responseLostMessage:
        "Die Antwort hat dieses Gerät nicht erreicht. Es ist nicht bekannt, ob die Löschung abgebrochen wurde. Prüfen Sie erneut oder versuchen Sie es erneut. Wenn Sie sich anmelden sollen, wurde sie wahrscheinlich abgebrochen: Melden Sie sich an und erzeugen Sie einen neuen Wiederherstellungscode.",
    },
    both: {
      warningTitle: "Kontolöschung und Passwort-Zurücksetzen stehen aus",
      warningMessage:
        "Jemand mit dem Wiederherstellungscode dieses Kontos hat auf der Website verlangt, das Cloud-Konto und seine synchronisierten Daten zu löschen (Termin: {time}), und ein Zurücksetzen des Passworts steht ebenfalls aus (Termin: {resetTime}). Was zuerst kommt, geschieht, und das andere dann nicht. Wenn Sie das nicht waren, brechen Sie ab: Ein Abbruch beendet beides. Erzeugen Sie dann einen neuen Wiederherstellungscode. Die Daten auf diesem Telefon bleiben erhalten.",
      overdueWarningMessage:
        "Jemand mit dem Wiederherstellungscode dieses Kontos hat auf der Website verlangt, das Cloud-Konto und seine synchronisierten Daten zu löschen (Termin: {time}), und ein Zurücksetzen des Passworts steht ebenfalls aus (Termin: {resetTime}). Ein Termin ist vorbei, eine Änderung kann jederzeit geschehen: Was zuerst kam, geschieht, und das andere dann nicht. Wenn Sie das nicht waren, brechen Sie jetzt ab: Ein Abbruch beendet beides. Erzeugen Sie dann einen neuen Wiederherstellungscode. Die Daten auf diesem Telefon bleiben erhalten.",
      openSecurityLabel: "Beides prüfen",
      cancelLabel: "Beides abbrechen",
      confirmMessage:
        "Löschung des Kontos und Zurücksetzen des Passworts abbrechen? Sie werden auf allen Geräten abgemeldet, und der aktuelle Wiederherstellungscode wird ungültig. Für die erneute Anmeldung brauchen Sie Ihr aktuelles Passwort und einen Code aus Ihrer Authenticator-App. Ohne den Authenticator können Sie sich nicht mehr anmelden.",
      voidedOldCodeMessage:
        "Die ausstehende Löschung und das Zurücksetzen gelten nicht mehr, aber der dafür verwendete Wiederherstellungscode funktioniert weiterhin. Erzeugen Sie einen neuen Wiederherstellungscode. Wenn Sie abgemeldet sind, melden Sie sich zuerst an.",
      cancelledMessage:
        "Die Löschung des Kontos und das Zurücksetzen wurden abgebrochen. Ihr Passwort ist unverändert. Erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
      cancelledSignedOutMessage:
        "Die Löschung des Kontos und das Zurücksetzen wurden abgebrochen und Sie sind abgemeldet. Melden Sie sich mit Ihrem aktuellen Passwort an und erzeugen Sie einen neuen Wiederherstellungscode, denn der alte funktioniert nicht mehr.",
      nothingPendingMessage:
        "Es steht weder ein Zurücksetzen des Passworts noch eine Löschung des Kontos mehr aus.",
      responseLostMessage:
        "Die Antwort hat dieses Gerät nicht erreicht. Es ist nicht bekannt, ob Löschung und Zurücksetzen abgebrochen wurden. Prüfen Sie erneut oder versuchen Sie es erneut. Wenn Sie sich anmelden sollen, wurden sie wahrscheinlich abgebrochen: Melden Sie sich an und erzeugen Sie einen neuen Wiederherstellungscode.",
    },
  },
  fr: {
    lookAgainLabel: "Vérifier à nouveau",
    deletion: {
      warningTitle: "La suppression du compte est en attente",
      warningMessage:
        "Quelqu'un qui possède le code de récupération de ce compte a demandé sur le site la suppression du compte. Le compte Cloud et ses données synchronisées seront supprimés : {time}. Si ce n'était pas vous, annulez la suppression, puis générez un nouveau code de récupération. Les données de ce téléphone sont conservées.",
      overdueWarningMessage:
        "Quelqu'un qui possède le code de récupération de ce compte a demandé sur le site la suppression du compte. Le délai d'attente a pris fin : {time}. Le compte Cloud et ses données synchronisées peuvent être supprimés à tout moment. Si ce n'était pas vous, annulez maintenant, puis générez un nouveau code de récupération. Les données de ce téléphone sont conservées.",
      openSecurityLabel: "Vérifier la suppression",
      cancelLabel: "Annuler la suppression",
      confirmMessage:
        "Annuler la suppression du compte ? Vous serez déconnecté(e) de tous les appareils et le code de récupération actuel cessera de fonctionner. Pour vous reconnecter, il vous faut votre mot de passe actuel et un code de votre application d'authentification. Sans cette application, vous ne pourrez plus vous connecter.",
      voidedOldCodeMessage:
        "La suppression en attente ne s'applique plus, mais le code de récupération utilisé pour la demander fonctionne toujours. Générez un nouveau code de récupération. Si vous êtes déconnecté(e), connectez-vous d'abord.",
      cancelledMessage:
        "La suppression du compte est annulée. Générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
      cancelledSignedOutMessage:
        "La suppression du compte est annulée et vous êtes déconnecté(e). Connectez-vous avec votre mot de passe actuel, puis générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
      nothingPendingMessage:
        "Aucune réinitialisation du mot de passe ni suppression du compte n'est plus en attente.",
      responseLostMessage:
        "La réponse n'est pas parvenue à cet appareil : on ne sait pas si la suppression a été annulée. Vérifiez à nouveau ou réessayez. Si l'on vous demande de vous connecter, elle a probablement été annulée : connectez-vous et générez un nouveau code de récupération.",
    },
    both: {
      warningTitle: "Une suppression du compte et une réinitialisation sont en attente",
      warningMessage:
        "Quelqu'un qui possède le code de récupération de ce compte a demandé sur le site la suppression du compte Cloud et de ses données synchronisées (date : {time}), et une réinitialisation du mot de passe est aussi en attente (date : {resetTime}). Ce qui arrive en premier se produit, et l'autre n'a alors pas lieu. Si ce n'était pas vous, annulez : une seule annulation met fin aux deux. Générez ensuite un nouveau code de récupération. Les données de ce téléphone sont conservées.",
      overdueWarningMessage:
        "Quelqu'un qui possède le code de récupération de ce compte a demandé sur le site la suppression du compte Cloud et de ses données synchronisées (date : {time}), et une réinitialisation du mot de passe est aussi en attente (date : {resetTime}). Une date est passée, un changement peut se produire à tout moment : ce qui est arrivé en premier se produit, et l'autre n'a alors pas lieu. Si ce n'était pas vous, annulez maintenant : une seule annulation met fin aux deux. Générez ensuite un nouveau code de récupération. Les données de ce téléphone sont conservées.",
      openSecurityLabel: "Vérifier les deux",
      cancelLabel: "Annuler les deux",
      confirmMessage:
        "Annuler la suppression du compte et la réinitialisation du mot de passe ? Vous serez déconnecté(e) de tous les appareils et le code de récupération actuel cessera de fonctionner. Pour vous reconnecter, il vous faut votre mot de passe actuel et un code de votre application d'authentification. Sans cette application, vous ne pourrez plus vous connecter.",
      voidedOldCodeMessage:
        "La suppression et la réinitialisation en attente ne s'appliquent plus, mais le code de récupération utilisé pour les demander fonctionne toujours. Générez un nouveau code de récupération. Si vous êtes déconnecté(e), connectez-vous d'abord.",
      cancelledMessage:
        "La suppression du compte et la réinitialisation sont annulées. Votre mot de passe n'a pas changé. Générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
      cancelledSignedOutMessage:
        "La suppression du compte et la réinitialisation sont annulées et vous êtes déconnecté(e). Connectez-vous avec votre mot de passe actuel, puis générez un nouveau code de récupération, car l'ancien ne fonctionne plus.",
      nothingPendingMessage:
        "Aucune réinitialisation du mot de passe ni suppression du compte n'est plus en attente.",
      responseLostMessage:
        "La réponse n'est pas parvenue à cet appareil : on ne sait pas si la suppression et la réinitialisation ont été annulées. Vérifiez à nouveau ou réessayez. Si l'on vous demande de vous connecter, elles ont probablement été annulées : connectez-vous et générez un nouveau code de récupération.",
    },
  },
  ru: {
    lookAgainLabel: "Проверить ещё раз",
    deletion: {
      warningTitle: "Ожидается удаление аккаунта",
      warningMessage:
        "Кто-то, у кого есть код восстановления этого аккаунта, запросил на сайте его удаление. Аккаунт Cloud и его синхронизированные данные будут удалены: {time}. Если это были не вы, отмените удаление, а затем создайте новый код восстановления. Данные на этом телефоне останутся.",
      overdueWarningMessage:
        "Кто-то, у кого есть код восстановления этого аккаунта, запросил на сайте его удаление. Срок ожидания истёк: {time}. Аккаунт Cloud и его синхронизированные данные могут удалить в любой момент. Если это были не вы, отмените удаление сейчас, а затем создайте новый код восстановления. Данные на этом телефоне останутся.",
      openSecurityLabel: "Проверить удаление",
      cancelLabel: "Отменить удаление",
      confirmMessage:
        "Отменить удаление аккаунта? Вы выйдете из аккаунта на всех устройствах, а текущий код восстановления перестанет действовать. Чтобы войти снова, понадобятся текущий пароль и код из приложения-аутентификатора. Без аутентификатора войти не получится.",
      voidedOldCodeMessage:
        "Ожидавшееся удаление аккаунта больше не сработает, но код восстановления, с которым его запросили, всё ещё действует. Создайте новый код восстановления. Если вы вышли из аккаунта, сначала войдите.",
      cancelledMessage:
        "Удаление аккаунта отменено. Создайте новый код восстановления: старый больше не действует.",
      cancelledSignedOutMessage:
        "Удаление аккаунта отменено, вы вышли из аккаунта. Войдите с текущим паролем и создайте новый код восстановления: старый больше не действует.",
      nothingPendingMessage: "Ни сброс пароля, ни удаление аккаунта больше не ожидаются.",
      responseLostMessage:
        "Ответ не дошёл до этого устройства, поэтому неизвестно, отменено ли удаление. Проверьте ещё раз или повторите попытку. Если приложение попросит войти, удаление, скорее всего, отменено: войдите и создайте новый код восстановления.",
    },
    both: {
      warningTitle: "Ожидаются удаление аккаунта и сброс пароля",
      warningMessage:
        "Кто-то, у кого есть код восстановления этого аккаунта, запросил на сайте удаление аккаунта Cloud и его синхронизированных данных (срок: {time}), и ещё ожидается сброс пароля (срок: {resetTime}). Сработает то, что наступит раньше, и тогда второе не произойдёт. Если это были не вы, отмените: одна отмена снимает оба. Затем создайте новый код восстановления. Данные на этом телефоне останутся.",
      overdueWarningMessage:
        "Кто-то, у кого есть код восстановления этого аккаунта, запросил на сайте удаление аккаунта Cloud и его синхронизированных данных (срок: {time}), и ещё ожидается сброс пароля (срок: {resetTime}). Один из сроков прошёл, изменение может произойти в любой момент: сработает то, что наступило раньше, а второе не произойдёт. Если это были не вы, отмените сейчас: одна отмена снимает оба. Затем создайте новый код восстановления. Данные на этом телефоне останутся.",
      openSecurityLabel: "Проверить оба запроса",
      cancelLabel: "Отменить оба",
      confirmMessage:
        "Отменить удаление аккаунта и сброс пароля? Вы выйдете из аккаунта на всех устройствах, а текущий код восстановления перестанет действовать. Чтобы войти снова, понадобятся текущий пароль и код из приложения-аутентификатора. Без аутентификатора войти не получится.",
      voidedOldCodeMessage:
        "Ожидавшиеся удаление аккаунта и сброс пароля больше не сработают, но код восстановления, с которым их запросили, всё ещё действует. Создайте новый код восстановления. Если вы вышли из аккаунта, сначала войдите.",
      cancelledMessage:
        "Удаление аккаунта и сброс пароля отменены. Пароль не изменился. Создайте новый код восстановления: старый больше не действует.",
      cancelledSignedOutMessage:
        "Удаление аккаунта и сброс пароля отменены, вы вышли из аккаунта. Войдите с текущим паролем и создайте новый код восстановления: старый больше не действует.",
      nothingPendingMessage: "Ни сброс пароля, ни удаление аккаунта больше не ожидаются.",
      responseLostMessage:
        "Ответ не дошёл до этого устройства, поэтому неизвестно, отменены ли удаление и сброс. Проверьте ещё раз или повторите попытку. Если приложение попросит войти, они, скорее всего, отменены: войдите и создайте новый код восстановления.",
    },
  },
  es: {
    lookAgainLabel: "Comprobar de nuevo",
    deletion: {
      warningTitle: "Hay una eliminación de la cuenta pendiente",
      warningMessage:
        "Alguien que tiene el código de recuperación de esta cuenta pidió en el sitio web que se elimine. La cuenta Cloud y sus datos sincronizados se eliminarán: {time}. Si no fuiste tú, cancela la eliminación y después genera un nuevo código de recuperación. Los datos de este teléfono se conservan.",
      overdueWarningMessage:
        "Alguien que tiene el código de recuperación de esta cuenta pidió en el sitio web que se elimine. El plazo de espera terminó: {time}. La cuenta Cloud y sus datos sincronizados pueden eliminarse en cualquier momento. Si no fuiste tú, cancela ahora y después genera un nuevo código de recuperación. Los datos de este teléfono se conservan.",
      openSecurityLabel: "Revisar la eliminación",
      cancelLabel: "Cancelar la eliminación",
      confirmMessage:
        "¿Cancelar la eliminación de la cuenta? Se cerrará tu sesión en todos los dispositivos y el código de recuperación actual dejará de funcionar. Para volver a entrar necesitas tu contraseña actual y un código de tu app de autenticación. Sin la app de autenticación no podrás iniciar sesión.",
      voidedOldCodeMessage:
        "La eliminación pendiente ya no se aplica, pero el código de recuperación con el que se pidió sigue funcionando. Genera un nuevo código de recuperación. Si tu sesión está cerrada, inicia sesión primero.",
      cancelledMessage:
        "La eliminación de la cuenta se ha cancelado. Genera un nuevo código de recuperación, porque el anterior ya no funciona.",
      cancelledSignedOutMessage:
        "La eliminación de la cuenta se ha cancelado y se ha cerrado tu sesión. Inicia sesión con tu contraseña actual y genera un nuevo código de recuperación, porque el anterior ya no funciona.",
      nothingPendingMessage:
        "Ya no hay ningún restablecimiento de contraseña ni eliminación de la cuenta pendientes.",
      responseLostMessage:
        "La respuesta no llegó a este dispositivo, así que no se sabe si la eliminación se ha cancelado. Compruébalo de nuevo o inténtalo otra vez. Si se te pide iniciar sesión, probablemente se canceló: inicia sesión y genera un nuevo código de recuperación.",
    },
    both: {
      warningTitle: "Hay una eliminación de la cuenta y un restablecimiento pendientes",
      warningMessage:
        "Alguien que tiene el código de recuperación de esta cuenta pidió en el sitio web que se eliminen la cuenta Cloud y sus datos sincronizados (fecha: {time}), y además hay un restablecimiento de contraseña pendiente (fecha: {resetTime}). Ocurre lo que llegue primero, y entonces lo otro no ocurre. Si no fuiste tú, cancela: una sola cancelación termina con ambos. Después genera un nuevo código de recuperación. Los datos de este teléfono se conservan.",
      overdueWarningMessage:
        "Alguien que tiene el código de recuperación de esta cuenta pidió en el sitio web que se eliminen la cuenta Cloud y sus datos sincronizados (fecha: {time}), y además hay un restablecimiento de contraseña pendiente (fecha: {resetTime}). Una fecha ya pasó, así que un cambio puede ocurrir en cualquier momento: ocurre lo que llegó primero, y lo otro no ocurre. Si no fuiste tú, cancela ahora: una sola cancelación termina con ambos. Después genera un nuevo código de recuperación. Los datos de este teléfono se conservan.",
      openSecurityLabel: "Revisar ambos",
      cancelLabel: "Cancelar ambos",
      confirmMessage:
        "¿Cancelar la eliminación de la cuenta y el restablecimiento de la contraseña? Se cerrará tu sesión en todos los dispositivos y el código de recuperación actual dejará de funcionar. Para volver a entrar necesitas tu contraseña actual y un código de tu app de autenticación. Sin la app de autenticación no podrás iniciar sesión.",
      voidedOldCodeMessage:
        "La eliminación y el restablecimiento pendientes ya no se aplican, pero el código de recuperación con el que se pidieron sigue funcionando. Genera un nuevo código de recuperación. Si tu sesión está cerrada, inicia sesión primero.",
      cancelledMessage:
        "La eliminación de la cuenta y el restablecimiento se han cancelado. Tu contraseña no ha cambiado. Genera un nuevo código de recuperación, porque el anterior ya no funciona.",
      cancelledSignedOutMessage:
        "La eliminación de la cuenta y el restablecimiento se han cancelado y se ha cerrado tu sesión. Inicia sesión con tu contraseña actual y genera un nuevo código de recuperación, porque el anterior ya no funciona.",
      nothingPendingMessage:
        "Ya no hay ningún restablecimiento de contraseña ni eliminación de la cuenta pendientes.",
      responseLostMessage:
        "La respuesta no llegó a este dispositivo, así que no se sabe si la eliminación y el restablecimiento se han cancelado. Compruébalo de nuevo o inténtalo otra vez. Si se te pide iniciar sesión, probablemente se cancelaron: inicia sesión y genera un nuevo código de recuperación.",
    },
  },
  it: {
    lookAgainLabel: "Controlla di nuovo",
    deletion: {
      warningTitle: "C'è un'eliminazione dell'account in attesa",
      warningMessage:
        "Qualcuno che ha il codice di recupero di questo account ha chiesto sul sito web di eliminarlo. L'account Cloud e i suoi dati sincronizzati verranno eliminati: {time}. Se non sei stato tu, annulla l'eliminazione e poi genera un nuovo codice di recupero. I dati su questo telefono restano.",
      overdueWarningMessage:
        "Qualcuno che ha il codice di recupero di questo account ha chiesto sul sito web di eliminarlo. Il periodo di attesa è terminato: {time}. L'account Cloud e i suoi dati sincronizzati possono essere eliminati in qualsiasi momento. Se non sei stato tu, annulla ora e poi genera un nuovo codice di recupero. I dati su questo telefono restano.",
      openSecurityLabel: "Controlla l'eliminazione",
      cancelLabel: "Annulla l'eliminazione",
      confirmMessage:
        "Annullare l'eliminazione dell'account? Verrai disconnesso da tutti i dispositivi e il codice di recupero attuale smetterà di funzionare. Per accedere di nuovo servono la password attuale e un codice della tua app di autenticazione. Senza l'app di autenticazione non potrai accedere.",
      voidedOldCodeMessage:
        "L'eliminazione in attesa non è più valida, ma il codice di recupero usato per chiederla funziona ancora. Genera un nuovo codice di recupero. Se sei disconnesso, accedi prima.",
      cancelledMessage:
        "L'eliminazione dell'account è stata annullata. Genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
      cancelledSignedOutMessage:
        "L'eliminazione dell'account è stata annullata e sei disconnesso. Accedi con la password attuale, poi genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
      nothingPendingMessage:
        "Non c'è più alcuna reimpostazione della password o eliminazione dell'account in attesa.",
      responseLostMessage:
        "La risposta non è arrivata a questo dispositivo, quindi non si sa se l'eliminazione è stata annullata. Controlla di nuovo o riprova. Se ti viene chiesto di accedere, probabilmente è stata annullata: accedi e genera un nuovo codice di recupero.",
    },
    both: {
      warningTitle: "Eliminazione dell'account e reimpostazione in attesa",
      warningMessage:
        "Qualcuno che ha il codice di recupero di questo account ha chiesto sul sito web di eliminare l'account Cloud e i suoi dati sincronizzati (data: {time}), ed è in attesa anche una reimpostazione della password (data: {resetTime}). Avviene ciò che arriva per primo, e l'altro allora non avviene. Se non sei stato tu, annulla: un solo annullamento mette fine a entrambe. Poi genera un nuovo codice di recupero. I dati su questo telefono restano.",
      overdueWarningMessage:
        "Qualcuno che ha il codice di recupero di questo account ha chiesto sul sito web di eliminare l'account Cloud e i suoi dati sincronizzati (data: {time}), ed è in attesa anche una reimpostazione della password (data: {resetTime}). Una data è passata, quindi un cambiamento può avvenire in qualsiasi momento: avviene ciò che è arrivato per primo, e l'altro non avviene. Se non sei stato tu, annulla ora: un solo annullamento mette fine a entrambe. Poi genera un nuovo codice di recupero. I dati su questo telefono restano.",
      openSecurityLabel: "Controlla entrambe",
      cancelLabel: "Annulla entrambe",
      confirmMessage:
        "Annullare l'eliminazione dell'account e la reimpostazione della password? Verrai disconnesso da tutti i dispositivi e il codice di recupero attuale smetterà di funzionare. Per accedere di nuovo servono la password attuale e un codice della tua app di autenticazione. Senza l'app di autenticazione non potrai accedere.",
      voidedOldCodeMessage:
        "L'eliminazione e la reimpostazione in attesa non sono più valide, ma il codice di recupero usato per chiederle funziona ancora. Genera un nuovo codice di recupero. Se sei disconnesso, accedi prima.",
      cancelledMessage:
        "L'eliminazione dell'account e la reimpostazione sono state annullate. La password non è cambiata. Genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
      cancelledSignedOutMessage:
        "L'eliminazione dell'account e la reimpostazione sono state annullate e sei disconnesso. Accedi con la password attuale, poi genera un nuovo codice di recupero, perché quello vecchio non funziona più.",
      nothingPendingMessage:
        "Non c'è più alcuna reimpostazione della password o eliminazione dell'account in attesa.",
      responseLostMessage:
        "La risposta non è arrivata a questo dispositivo, quindi non si sa se l'eliminazione e la reimpostazione sono state annullate. Controlla di nuovo o riprova. Se ti viene chiesto di accedere, probabilmente sono state annullate: accedi e genera un nuovo codice di recupero.",
    },
  },
  da: {
    lookAgainLabel: "Tjek igen",
    deletion: {
      warningTitle: "En sletning af kontoen venter",
      warningMessage:
        "En, der har kontoens gendannelseskode, har på webstedet bedt om at få kontoen slettet. Cloud-kontoen og dens synkroniserede data bliver slettet: {time}. Hvis det ikke var dig, skal du annullere sletningen og derefter oprette en ny gendannelseskode. Dataene på denne telefon bliver liggende.",
      overdueWarningMessage:
        "En, der har kontoens gendannelseskode, har på webstedet bedt om at få kontoen slettet. Ventetiden udløb: {time}. Cloud-kontoen og dens synkroniserede data kan blive slettet når som helst. Hvis det ikke var dig, skal du annullere nu og derefter oprette en ny gendannelseskode. Dataene på denne telefon bliver liggende.",
      openSecurityLabel: "Gennemgå sletningen",
      cancelLabel: "Annullér sletningen",
      confirmMessage:
        "Vil du annullere sletningen af kontoen? Du bliver logget ud på alle enheder, og den nuværende gendannelseskode holder op med at virke. For at logge ind igen skal du bruge din nuværende adgangskode og en kode fra din godkendelsesapp. Uden godkendelsesappen kan du ikke logge ind.",
      voidedOldCodeMessage:
        "Den ventende sletning gælder ikke længere, men den gendannelseskode, der blev brugt til den, virker stadig. Opret en ny gendannelseskode. Hvis du er logget ud, skal du logge ind først.",
      cancelledMessage:
        "Sletningen af kontoen er annulleret. Opret en ny gendannelseskode, for den gamle virker ikke længere.",
      cancelledSignedOutMessage:
        "Sletningen af kontoen er annulleret, og du er logget ud. Log ind med din nuværende adgangskode, og opret derefter en ny gendannelseskode, for den gamle virker ikke længere.",
      nothingPendingMessage:
        "Der venter ikke længere hverken en nulstilling af adgangskoden eller en sletning af kontoen.",
      responseLostMessage:
        "Svaret nåede ikke frem til denne enhed, så det er uvist, om sletningen er annulleret. Tjek igen, eller prøv igen. Hvis du bliver bedt om at logge ind, er den sandsynligvis annulleret: log ind, og opret en ny gendannelseskode.",
    },
    both: {
      warningTitle: "Sletning af kontoen og en nulstilling venter",
      warningMessage:
        "En, der har kontoens gendannelseskode, har på webstedet bedt om at få Cloud-kontoen og dens synkroniserede data slettet (dato: {time}), og en nulstilling af adgangskoden venter også (dato: {resetTime}). Det, der kommer først, sker, og så sker det andet ikke. Hvis det ikke var dig, skal du annullere: én annullering stopper begge. Opret derefter en ny gendannelseskode. Dataene på denne telefon bliver liggende.",
      overdueWarningMessage:
        "En, der har kontoens gendannelseskode, har på webstedet bedt om at få Cloud-kontoen og dens synkroniserede data slettet (dato: {time}), og en nulstilling af adgangskoden venter også (dato: {resetTime}). En dato er passeret, så en ændring kan ske når som helst: det, der kom først, sker, og så sker det andet ikke. Hvis det ikke var dig, skal du annullere nu: én annullering stopper begge. Opret derefter en ny gendannelseskode. Dataene på denne telefon bliver liggende.",
      openSecurityLabel: "Gennemgå begge",
      cancelLabel: "Annullér begge",
      confirmMessage:
        "Vil du annullere sletningen af kontoen og nulstillingen af adgangskoden? Du bliver logget ud på alle enheder, og den nuværende gendannelseskode holder op med at virke. For at logge ind igen skal du bruge din nuværende adgangskode og en kode fra din godkendelsesapp. Uden godkendelsesappen kan du ikke logge ind.",
      voidedOldCodeMessage:
        "Den ventende sletning og nulstilling gælder ikke længere, men den gendannelseskode, der blev brugt til dem, virker stadig. Opret en ny gendannelseskode. Hvis du er logget ud, skal du logge ind først.",
      cancelledMessage:
        "Sletningen af kontoen og nulstillingen er annulleret. Din adgangskode er ikke ændret. Opret en ny gendannelseskode, for den gamle virker ikke længere.",
      cancelledSignedOutMessage:
        "Sletningen af kontoen og nulstillingen er annulleret, og du er logget ud. Log ind med din nuværende adgangskode, og opret derefter en ny gendannelseskode, for den gamle virker ikke længere.",
      nothingPendingMessage:
        "Der venter ikke længere hverken en nulstilling af adgangskoden eller en sletning af kontoen.",
      responseLostMessage:
        "Svaret nåede ikke frem til denne enhed, så det er uvist, om sletningen og nulstillingen er annulleret. Tjek igen, eller prøv igen. Hvis du bliver bedt om at logge ind, er de sandsynligvis annulleret: log ind, og opret en ny gendannelseskode.",
    },
  },
  ms: {
    lookAgainLabel: "Semak semula",
    deletion: {
      warningTitle: "Pemadaman akaun sedang menunggu",
      warningMessage:
        "Seseorang yang mempunyai kod pemulihan akaun ini telah meminta di laman web supaya akaun ini dipadam. Akaun Cloud dan data yang disegerakkan akan dipadam: {time}. Jika bukan anda, batalkan pemadaman, kemudian jana kod pemulihan baharu. Data pada telefon ini kekal.",
      overdueWarningMessage:
        "Seseorang yang mempunyai kod pemulihan akaun ini telah meminta di laman web supaya akaun ini dipadam. Tempoh menunggu telah tamat: {time}. Akaun Cloud dan data yang disegerakkan boleh dipadam pada bila-bila masa. Jika bukan anda, batalkan sekarang, kemudian jana kod pemulihan baharu. Data pada telefon ini kekal.",
      openSecurityLabel: "Semak pemadaman",
      cancelLabel: "Batalkan pemadaman",
      confirmMessage:
        "Batalkan pemadaman akaun? Anda akan dilog keluar pada semua peranti, dan kod pemulihan semasa tidak akan berfungsi lagi. Untuk log masuk semula, anda memerlukan kata laluan semasa dan kod daripada aplikasi pengesah anda. Tanpa aplikasi pengesah, anda tidak akan dapat log masuk.",
      voidedOldCodeMessage:
        "Pemadaman yang menunggu tidak lagi terpakai, tetapi kod pemulihan yang digunakan untuk memintanya masih berfungsi. Jana kod pemulihan baharu. Jika anda telah log keluar, log masuk dahulu.",
      cancelledMessage:
        "Pemadaman akaun telah dibatalkan. Jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
      cancelledSignedOutMessage:
        "Pemadaman akaun telah dibatalkan dan anda telah log keluar. Log masuk dengan kata laluan semasa, kemudian jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
      nothingPendingMessage:
        "Tiada lagi penetapan semula kata laluan atau pemadaman akaun yang menunggu.",
      responseLostMessage:
        "Jawapan tidak sampai ke peranti ini, jadi tidak diketahui sama ada pemadaman telah dibatalkan. Semak semula atau cuba lagi. Jika anda diminta log masuk, ia mungkin telah dibatalkan: log masuk dan jana kod pemulihan baharu.",
    },
    both: {
      warningTitle: "Pemadaman akaun dan penetapan semula sedang menunggu",
      warningMessage:
        "Seseorang yang mempunyai kod pemulihan akaun ini telah meminta di laman web supaya akaun Cloud dan data yang disegerakkan dipadam (tarikh: {time}), dan penetapan semula kata laluan juga sedang menunggu (tarikh: {resetTime}). Yang tiba dahulu akan berlaku, dan yang satu lagi tidak berlaku. Jika bukan anda, batalkan: satu pembatalan menamatkan kedua-duanya. Kemudian jana kod pemulihan baharu. Data pada telefon ini kekal.",
      overdueWarningMessage:
        "Seseorang yang mempunyai kod pemulihan akaun ini telah meminta di laman web supaya akaun Cloud dan data yang disegerakkan dipadam (tarikh: {time}), dan penetapan semula kata laluan juga sedang menunggu (tarikh: {resetTime}). Satu tarikh telah berlalu, jadi perubahan boleh berlaku pada bila-bila masa: yang tiba dahulu akan berlaku, dan yang satu lagi tidak berlaku. Jika bukan anda, batalkan sekarang: satu pembatalan menamatkan kedua-duanya. Kemudian jana kod pemulihan baharu. Data pada telefon ini kekal.",
      openSecurityLabel: "Semak kedua-duanya",
      cancelLabel: "Batalkan kedua-duanya",
      confirmMessage:
        "Batalkan pemadaman akaun dan penetapan semula kata laluan? Anda akan dilog keluar pada semua peranti, dan kod pemulihan semasa tidak akan berfungsi lagi. Untuk log masuk semula, anda memerlukan kata laluan semasa dan kod daripada aplikasi pengesah anda. Tanpa aplikasi pengesah, anda tidak akan dapat log masuk.",
      voidedOldCodeMessage:
        "Pemadaman dan penetapan semula yang menunggu tidak lagi terpakai, tetapi kod pemulihan yang digunakan untuk memintanya masih berfungsi. Jana kod pemulihan baharu. Jika anda telah log keluar, log masuk dahulu.",
      cancelledMessage:
        "Pemadaman akaun dan penetapan semula telah dibatalkan. Kata laluan anda tidak berubah. Jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
      cancelledSignedOutMessage:
        "Pemadaman akaun dan penetapan semula telah dibatalkan dan anda telah log keluar. Log masuk dengan kata laluan semasa, kemudian jana kod pemulihan baharu, kerana kod lama tidak lagi berfungsi.",
      nothingPendingMessage:
        "Tiada lagi penetapan semula kata laluan atau pemadaman akaun yang menunggu.",
      responseLostMessage:
        "Jawapan tidak sampai ke peranti ini, jadi tidak diketahui sama ada pemadaman dan penetapan semula telah dibatalkan. Semak semula atau cuba lagi. Jika anda diminta log masuk, kedua-duanya mungkin telah dibatalkan: log masuk dan jana kod pemulihan baharu.",
    },
  },
};

/** What waits on the account, or null when nothing does. */
export function waitingKind(
  reset: { effectiveAt: string | null } | null,
  deletion: { effectiveAt: string | null } | null,
): WaitingKind | null {
  if (reset && deletion) return "both";
  if (deletion) return "deletion";
  return reset ? "reset" : null;
}

/** The copy that speaks of what waits; `copy` is the reset's own. */
export function selectWaitingCopy(
  copy: PendingResetCopy,
  language: InterfaceLanguage,
  kind: WaitingKind,
): PendingResetCopy & { lookAgainLabel: string } {
  const added = DELETION_COPY[language] ?? DELETION_COPY.en;
  return {
    ...copy,
    ...(kind === "reset" ? {} : added[kind]),
    lookAgainLabel: added.lookAgainLabel,
  };
}

/** The warning for whatever waits: a reset, a deletion or both. */
export function waitingWarning(
  copy: PendingResetCopy,
  reset: { effectiveAt: string | null } | null,
  deletion: { effectiveAt: string | null } | null,
  language: InterfaceLanguage,
  now: Date = new Date(),
): string {
  const kind = waitingKind(reset, deletion);
  if (kind === null) return "";
  const text = selectWaitingCopy(copy, language, kind);
  if (!deletion) {
    return pendingResetWarning(text, reset?.effectiveAt ?? null, language, now);
  }
  const isDue = (at: string | null | undefined) =>
    typeof at === "string" && new Date(at).getTime() <= now.getTime();
  const message =
    isDue(deletion.effectiveAt) || isDue(reset?.effectiveAt)
      ? text.overdueWarningMessage
      : text.warningMessage;
  return withPendingResetTime(
    // The reset's date first: the other marker is the one the helper fills.
    reset
      ? message.replace(
          "{resetTime}",
          withPendingResetTime("{time}", copy, reset.effectiveAt, language),
        )
      : message,
    copy,
    deletion.effectiveAt,
    language,
  );
}
