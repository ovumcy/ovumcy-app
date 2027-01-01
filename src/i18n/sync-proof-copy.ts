import type { InterfaceLanguage } from "../models/profile";
import type { SyncProofErrorCode } from "../sync/sync-proof-error";

// What went wrong between the app and a server about a password, one sentence for each
// reason. The settings, device and account-security catalogs all carry these. None says
// that the password is wrong, and "nothing was changed" stands only where the action
// was never sent or the server refused it.
export type SyncProofCopy = Record<SyncProofErrorCode | "sign_in_rate_limited", string>;

export const syncProofCopy: Record<InterfaceLanguage, SyncProofCopy> = {
  en: {
    password_reset_required:
      "This account needs one password reset with your recovery code before the password works here. Your diary stays on this phone.",
    proof_expired: "That did not work this time. Try again.",
    proof_used:
      "The server had already received this request, so it may have been carried out. Open this screen again and look before you repeat it.",
    proof_refused:
      "The server did not accept the request, although the password is right. Try again later.",
    server_not_proven:
      "The server could not show that it is the right one. Nothing was changed. Check the server address.",
    server_name_not_allowed:
      "The server does not accept the address entered in this app. Whoever runs it has to add the host name or IP address from it to the ALLOWED_HOSTS setting.",
    server_update_required:
      "The server has to be updated to work with this version of the app, or something else answered in its place. Nothing was changed.",
    stretching_unavailable:
      "This phone could not check the password now, for example because too little memory is free. Close other apps and try again.",
    cancelled: "This was stopped before the request was sent. Nothing was changed.",
    app_update_required:
      "Update Ovumcy to keep syncing. This version can no longer connect securely to the server.",
    sign_in_rate_limited:
      "Too many sign-in attempts. You have to wait before the next one. A device that is already signed in keeps working.",
  },
  de: {
    password_reset_required:
      "Für dieses Konto muss das Passwort einmal mit Ihrem Wiederherstellungscode zurückgesetzt werden, bevor es hier funktioniert. Ihr Tagebuch bleibt auf diesem Telefon.",
    proof_expired: "Das hat diesmal nicht geklappt. Versuchen Sie es erneut.",
    proof_used:
      "Der Server hatte diese Anfrage schon erhalten, sie kann also ausgeführt worden sein. Öffnen Sie diesen Bildschirm erneut und sehen Sie nach, bevor Sie sie wiederholen.",
    proof_refused:
      "Der Server hat die Anfrage nicht angenommen, obwohl das Passwort stimmt. Versuchen Sie es später erneut.",
    server_not_proven:
      "Der Server konnte nicht zeigen, dass er der richtige ist. Es wurde nichts geändert. Prüfen Sie die Serveradresse.",
    server_name_not_allowed:
      "Der Server nimmt die in dieser App eingetragene Adresse nicht an. Wer ihn betreibt, muss den Hostnamen oder die IP-Adresse daraus in die Einstellung ALLOWED_HOSTS aufnehmen.",
    server_update_required:
      "Der Server muss aktualisiert werden, um mit dieser Version der App zu arbeiten, oder etwas anderes hat an seiner Stelle geantwortet. Es wurde nichts geändert.",
    stretching_unavailable:
      "Dieses Telefon konnte das Passwort gerade nicht prüfen, zum Beispiel weil zu wenig Speicher frei ist. Schließen Sie andere Apps und versuchen Sie es erneut.",
    cancelled:
      "Der Vorgang wurde beendet, bevor die Anfrage gesendet wurde. Es wurde nichts geändert.",
    app_update_required:
      "Aktualisieren Sie Ovumcy, um weiter zu synchronisieren. Diese Version kann sich nicht mehr sicher mit dem Server verbinden.",
    sign_in_rate_limited:
      "Zu viele Anmeldeversuche. Sie müssen bis zum nächsten warten. Ein Gerät, das schon angemeldet ist, funktioniert weiter.",
  },
  fr: {
    password_reset_required:
      "Pour ce compte, le mot de passe doit être réinitialisé une fois avec votre code de récupération avant de fonctionner ici. Votre journal reste sur ce téléphone.",
    proof_expired: "Cela n'a pas fonctionné cette fois. Réessayez.",
    proof_used:
      "Le serveur avait déjà reçu cette demande, elle a donc peut-être été exécutée. Rouvrez cet écran et vérifiez avant de la répéter.",
    proof_refused:
      "Le serveur n'a pas accepté la demande, alors que le mot de passe est correct. Réessayez plus tard.",
    server_not_proven:
      "Le serveur n'a pas pu montrer qu'il est le bon. Rien n'a été modifié. Vérifiez l'adresse du serveur.",
    server_name_not_allowed:
      "Le serveur n'accepte pas l'adresse saisie dans cette application. La personne qui le gère doit ajouter le nom d'hôte ou l'adresse IP qu'elle contient au réglage ALLOWED_HOSTS.",
    server_update_required:
      "Le serveur doit être mis à jour pour fonctionner avec cette version de l'application, ou autre chose a répondu à sa place. Rien n'a été modifié.",
    stretching_unavailable:
      "Ce téléphone n'a pas pu vérifier le mot de passe maintenant, par exemple parce que trop peu de mémoire est libre. Fermez d'autres applications et réessayez.",
    cancelled: "L'opération a été arrêtée avant l'envoi de la demande. Rien n'a été modifié.",
    app_update_required:
      "Mettez à jour Ovumcy pour continuer à synchroniser. Cette version ne peut plus se connecter de façon sécurisée au serveur.",
    sign_in_rate_limited:
      "Trop de tentatives de connexion. Vous devez attendre avant la prochaine. Un appareil déjà connecté continue de fonctionner.",
  },
  ru: {
    password_reset_required:
      "Для этого аккаунта нужно один раз сбросить пароль с помощью кода восстановления, и тогда пароль заработает здесь. Дневник остаётся на этом телефоне.",
    proof_expired: "В этот раз не получилось. Попробуйте ещё раз.",
    proof_used:
      "Сервер уже получал этот запрос, поэтому он мог быть выполнен. Откройте этот экран заново и посмотрите, прежде чем повторять.",
    proof_refused:
      "Сервер не принял запрос, хотя пароль верный. Попробуйте позже.",
    server_not_proven:
      "Сервер не смог подтвердить, что он настоящий. Ничего не изменилось. Проверьте адрес сервера.",
    server_name_not_allowed:
      "Сервер не принимает адрес, указанный в приложении. Тот, кто управляет сервером, должен добавить имя хоста или IP-адрес из него в настройку ALLOWED_HOSTS.",
    server_update_required:
      "Сервер нужно обновить, чтобы он работал с этой версией приложения, или вместо него ответило что-то другое. Ничего не изменилось.",
    stretching_unavailable:
      "Телефон сейчас не смог проверить пароль, например потому, что мало свободной памяти. Закройте другие приложения и попробуйте ещё раз.",
    cancelled: "Действие остановлено до отправки запроса. Ничего не изменилось.",
    app_update_required:
      "Обновите Ovumcy, чтобы продолжить синхронизацию. Эта версия больше не может безопасно подключаться к серверу.",
    sign_in_rate_limited:
      "Слишком много попыток входа. До следующей нужно подождать. Устройство, на котором вход уже выполнен, продолжает работать.",
  },
  es: {
    password_reset_required:
      "En esta cuenta hay que restablecer la contraseña una vez con tu código de recuperación para que funcione aquí. Tu diario sigue en este teléfono.",
    proof_expired: "Esta vez no ha funcionado. Vuelve a intentarlo.",
    proof_used:
      "El servidor ya había recibido esta solicitud, así que puede haberse realizado. Abre de nuevo esta pantalla y compruébalo antes de repetirla.",
    proof_refused:
      "El servidor no aceptó la solicitud, aunque la contraseña es correcta. Inténtalo más tarde.",
    server_not_proven:
      "El servidor no pudo demostrar que es el correcto. No se ha cambiado nada. Comprueba la dirección del servidor.",
    server_name_not_allowed:
      "El servidor no acepta la dirección introducida en esta aplicación. Quien lo administra debe añadir el nombre de host o la dirección IP que contiene al ajuste ALLOWED_HOSTS.",
    server_update_required:
      "Hay que actualizar el servidor para que funcione con esta versión de la aplicación, o bien otra cosa respondió en su lugar. No se ha cambiado nada.",
    stretching_unavailable:
      "Este teléfono no pudo comprobar la contraseña ahora, por ejemplo porque queda poca memoria libre. Cierra otras aplicaciones y vuelve a intentarlo.",
    cancelled: "Se detuvo antes de enviar la solicitud. No se ha cambiado nada.",
    app_update_required:
      "Actualiza Ovumcy para seguir sincronizando. Esta versión ya no puede conectarse de forma segura al servidor.",
    sign_in_rate_limited:
      "Demasiados intentos de inicio de sesión. Tienes que esperar antes del siguiente. Un dispositivo con la sesión ya iniciada sigue funcionando.",
  },
  it: {
    password_reset_required:
      "Per questo account la password va reimpostata una volta con il tuo codice di recupero prima che funzioni qui. Il tuo diario resta su questo telefono.",
    proof_expired: "Questa volta non ha funzionato. Riprova.",
    proof_used:
      "Il server aveva già ricevuto questa richiesta, quindi potrebbe essere stata eseguita. Riapri questa schermata e controlla prima di ripeterla.",
    proof_refused:
      "Il server non ha accettato la richiesta, anche se la password è corretta. Riprova più tardi.",
    server_not_proven:
      "Il server non è riuscito a dimostrare di essere quello giusto. Non è stato modificato nulla. Controlla l'indirizzo del server.",
    server_name_not_allowed:
      "Il server non accetta l'indirizzo inserito in questa app. Chi lo gestisce deve aggiungere il nome host o l'indirizzo IP che contiene all'impostazione ALLOWED_HOSTS.",
    server_update_required:
      "Il server va aggiornato per funzionare con questa versione dell'app, oppure qualcos'altro ha risposto al suo posto. Non è stato modificato nulla.",
    stretching_unavailable:
      "Questo telefono non è riuscito a verificare la password ora, per esempio perché c'è poca memoria libera. Chiudi altre app e riprova.",
    cancelled:
      "L'operazione è stata interrotta prima dell'invio della richiesta. Non è stato modificato nulla.",
    app_update_required:
      "Aggiorna Ovumcy per continuare a sincronizzare. Questa versione non può più connettersi in modo sicuro al server.",
    sign_in_rate_limited:
      "Troppi tentativi di accesso. Devi attendere prima del prossimo. Un dispositivo che ha già effettuato l'accesso continua a funzionare.",
  },
  da: {
    password_reset_required:
      "For denne konto skal adgangskoden nulstilles én gang med din gendannelseskode, før den virker her. Din dagbog bliver på denne telefon.",
    proof_expired: "Det lykkedes ikke denne gang. Prøv igen.",
    proof_used:
      "Serveren havde allerede modtaget denne anmodning, så den kan være udført. Åbn denne skærm igen, og se efter, før du gentager den.",
    proof_refused:
      "Serveren accepterede ikke anmodningen, selvom adgangskoden er rigtig. Prøv igen senere.",
    server_not_proven:
      "Serveren kunne ikke vise, at den er den rigtige. Intet blev ændret. Kontrollér serveradressen.",
    server_name_not_allowed:
      "Serveren accepterer ikke den adresse, der er angivet i denne app. Den, der driver serveren, skal føje værtsnavnet eller IP-adressen fra den til indstillingen ALLOWED_HOSTS.",
    server_update_required:
      "Serveren skal opdateres for at virke med denne version af appen, eller også svarede noget andet i stedet for den. Intet blev ændret.",
    stretching_unavailable:
      "Denne telefon kunne ikke kontrollere adgangskoden nu, for eksempel fordi der er for lidt ledig hukommelse. Luk andre apps, og prøv igen.",
    cancelled: "Det blev stoppet, før anmodningen blev sendt. Intet blev ændret.",
    app_update_required:
      "Opdater Ovumcy for at fortsætte synkroniseringen. Denne version kan ikke længere oprette en sikker forbindelse til serveren.",
    sign_in_rate_limited:
      "For mange loginforsøg. Du skal vente før det næste. En enhed, der allerede er logget ind, virker fortsat.",
  },
  ms: {
    password_reset_required:
      "Kata laluan akaun ini perlu ditetapkan semula sekali dengan kod pemulihan anda sebelum ia berfungsi di sini. Diari anda kekal pada telefon ini.",
    proof_expired: "Kali ini tidak berjaya. Cuba lagi.",
    proof_used:
      "Pelayan sudah pun menerima permintaan ini, jadi ia mungkin telah dilaksanakan. Buka semula skrin ini dan semak sebelum mengulanginya.",
    proof_refused:
      "Pelayan tidak menerima permintaan ini walaupun kata laluan itu betul. Cuba lagi kemudian.",
    server_not_proven:
      "Pelayan tidak dapat menunjukkan bahawa ia pelayan yang betul. Tiada apa-apa yang diubah. Semak alamat pelayan.",
    server_name_not_allowed:
      "Pelayan tidak menerima alamat yang dimasukkan dalam aplikasi ini. Pengendali pelayan perlu menambah nama hos atau alamat IP daripadanya pada tetapan ALLOWED_HOSTS.",
    server_update_required:
      "Pelayan perlu dikemas kini untuk berfungsi dengan versi aplikasi ini, atau sesuatu yang lain telah menjawab bagi pihaknya. Tiada apa-apa yang diubah.",
    stretching_unavailable:
      "Telefon ini tidak dapat menyemak kata laluan sekarang, contohnya kerana memori bebas tidak mencukupi. Tutup aplikasi lain dan cuba lagi.",
    cancelled:
      "Tindakan dihentikan sebelum permintaan dihantar. Tiada apa-apa yang diubah.",
    app_update_required:
      "Kemas kini Ovumcy untuk terus menyegerak. Versi ini tidak lagi boleh bersambung dengan selamat ke pelayan.",
    sign_in_rate_limited:
      "Terlalu banyak percubaan log masuk. Anda perlu menunggu sebelum percubaan seterusnya. Peranti yang sudah log masuk terus berfungsi.",
  },
};
