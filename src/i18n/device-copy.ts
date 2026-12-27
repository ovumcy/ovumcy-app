import type { InterfaceLanguage } from "../models/profile";
import { resolveCopyLanguage } from "./runtime";

// Copy for the sync device-management section in Backup & sync. The remove
// prompts deliberately state the real server semantics: removing a device
// frees its slot but does not end that device's session (sessions are not
// device-bound), and a still-connected device re-registers on its next
// sign-in — see docs/sync-trust-model.md.
export type DeviceCopy = {
  title: string;
  subtitle: string;
  showDevicesLabel: string;
  refreshLabel: string;
  emptyLabel: string;
  thisDeviceBadge: string;
  lastSeenLabel: string;
  removeLabel: string;
  removeConfirmAction: string;
  removeDevicePrompt: (label: string) => string;
  removeCurrentDevicePrompt: (label: string) => string;
  statusRemoved: string;
  // Self-hosted servers revoke every session bound to a removed device.
  removeSelfHostedDevicePrompt: (label: string) => string;
  removeCurrentSelfHostedDevicePrompt: (label: string) => string;
  statusRemovedSignedOut: string;
  removeStepUpExplanation: string;
  fallbackDeviceLabel: string;
  errors: {
    notConnected: string;
    sessionEnded: string;
    syncNotAllowed: string;
    syncNotIncluded: string;
    deviceNotFound: string;
    rateLimited: string;
    networkFailed: string;
    appUpdateRequired: string;
    generic: string;
  };
};

const deviceCopyEn: DeviceCopy = {
  title: "Devices",
  subtitle:
    "Each device attached to this sync account uses one slot. Remove a device you no longer use to free its slot — for example after a reinstall.",
  showDevicesLabel: "Show devices",
  refreshLabel: "Refresh devices",
  emptyLabel: "No devices are attached to this account yet.",
  thisDeviceBadge: "This device",
  lastSeenLabel: "Last seen",
  removeLabel: "Remove device",
  removeConfirmAction: "Remove",
  removeDevicePrompt: (label: string) =>
    `Remove "${label}" from this account's device list? This frees its slot but does not sign that device out; if it is still connected, it can register again on its next sign-in.`,
  removeCurrentDevicePrompt: (label: string) =>
    `"${label}" is the device you are using right now. Removing it frees its slot but does not sign this device out — sync keeps working here, and it will register again the next time you sign in. Remove it anyway?`,
  statusRemoved: "Device removed. Its slot is now free.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Remove "${label}" from this account? Its slot is freed and that device is signed out of your sync server; it can sign in again later.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `"${label}" is the device you are using right now. Removing it frees its slot and signs this device out of your sync server; sign in again to keep syncing here. Remove it anyway?`,
  statusRemovedSignedOut:
    "Device removed and signed out of sync. Sign in again to keep syncing here.",
  removeStepUpExplanation:
    "Two-factor authentication is on for this account. Confirm removing the device with your password and a current code.",
  fallbackDeviceLabel: "Unnamed device",
  errors: {
    notConnected: "Connect this device to your sync account first.",
    sessionEnded: "Session expired. Sign in again.",
    syncNotAllowed: "Managing devices requires an active Ovumcy Cloud plan.",
    syncNotIncluded:
      "Managing devices needs cloud sync, which your Ovumcy Cloud plan does not include.",
    deviceNotFound: "That device is no longer in the list.",
    rateLimited:
      "Too many requests. Please wait a moment before trying again.",
    networkFailed: "Unable to reach the sync server right now.",
    appUpdateRequired:
      "Update Ovumcy to keep syncing. This version can no longer connect securely to Ovumcy Cloud.",
    generic: "Unable to update the device list right now. Please try again.",
  },
};

const deviceCopyDe: DeviceCopy = {
  title: "Geräte",
  subtitle:
    "Jedes mit diesem Sync-Konto verbundene Gerät belegt einen Platz. Entfernen Sie ein Gerät, das Sie nicht mehr verwenden, um seinen Platz freizugeben — zum Beispiel nach einer Neuinstallation.",
  showDevicesLabel: "Geräte anzeigen",
  refreshLabel: "Geräteliste aktualisieren",
  emptyLabel: "Mit diesem Konto sind noch keine Geräte verbunden.",
  thisDeviceBadge: "Dieses Gerät",
  lastSeenLabel: "Zuletzt gesehen",
  removeLabel: "Gerät entfernen",
  removeConfirmAction: "Entfernen",
  removeDevicePrompt: (label: string) =>
    `„${label}“ aus der Geräteliste dieses Kontos entfernen? Das gibt den Platz frei, meldet das Gerät aber nicht ab; ist es noch verbunden, kann es sich bei der nächsten Anmeldung erneut registrieren.`,
  removeCurrentDevicePrompt: (label: string) =>
    `„${label}“ ist das Gerät, das Sie gerade verwenden. Das Entfernen gibt seinen Platz frei, meldet dieses Gerät aber nicht ab — Sync funktioniert hier weiter, und es registriert sich bei der nächsten Anmeldung erneut. Trotzdem entfernen?`,
  statusRemoved: "Gerät entfernt. Sein Platz ist jetzt frei.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `„${label}“ aus diesem Konto entfernen? Sein Platz wird frei und das Gerät wird von Ihrem Sync-Server abgemeldet; es kann sich später wieder anmelden.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `„${label}“ ist das Gerät, das Sie gerade verwenden. Das Entfernen gibt seinen Platz frei und meldet dieses Gerät von Ihrem Sync-Server ab; melden Sie sich erneut an, um hier weiter zu synchronisieren. Trotzdem entfernen?`,
  statusRemovedSignedOut:
    "Gerät entfernt und vom Sync abgemeldet. Melden Sie sich erneut an, um hier weiter zu synchronisieren.",
  removeStepUpExplanation:
    "Für dieses Konto ist die Zwei-Faktor-Authentifizierung aktiv. Bestätigen Sie das Entfernen des Geräts mit Ihrem Passwort und einem aktuellen Code.",
  fallbackDeviceLabel: "Unbenanntes Gerät",
  errors: {
    notConnected: "Verbinden Sie dieses Gerät zuerst mit Ihrem Sync-Konto.",
    sessionEnded: "Sitzung abgelaufen. Melden Sie sich erneut an.",
    syncNotAllowed:
      "Die Geräteverwaltung erfordert einen aktiven Ovumcy-Cloud-Plan.",
    syncNotIncluded:
      "Die Geräteverwaltung braucht Cloud-Synchronisierung, die Ihr Ovumcy-Cloud-Plan nicht enthält.",
    deviceNotFound: "Dieses Gerät ist nicht mehr in der Liste.",
    rateLimited:
      "Zu viele Anfragen. Bitte warten Sie einen Moment, bevor Sie es erneut versuchen.",
    networkFailed: "Der Sync-Server ist gerade nicht erreichbar.",
    appUpdateRequired:
      "Aktualisiere Ovumcy, um weiter zu synchronisieren. Diese Version kann sich nicht mehr sicher mit Ovumcy Cloud verbinden.",
    generic:
      "Die Geräteliste konnte gerade nicht aktualisiert werden. Bitte versuchen Sie es erneut.",
  },
};

const deviceCopyFr: DeviceCopy = {
  title: "Appareils",
  subtitle:
    "Chaque appareil relié à ce compte de sync occupe une place. Retirez un appareil que vous n'utilisez plus pour libérer sa place — par exemple après une réinstallation.",
  showDevicesLabel: "Afficher les appareils",
  refreshLabel: "Actualiser la liste",
  emptyLabel: "Aucun appareil n'est encore relié à ce compte.",
  thisDeviceBadge: "Cet appareil",
  lastSeenLabel: "Dernière activité",
  removeLabel: "Retirer l'appareil",
  removeConfirmAction: "Retirer",
  removeDevicePrompt: (label: string) =>
    `Retirer « ${label} » de la liste des appareils de ce compte ? Cela libère sa place mais ne déconnecte pas cet appareil ; s'il est encore connecté, il pourra se réenregistrer à sa prochaine connexion.`,
  removeCurrentDevicePrompt: (label: string) =>
    `« ${label} » est l'appareil que vous utilisez en ce moment. Le retirer libère sa place sans le déconnecter — le sync continue ici, et il se réenregistrera à votre prochaine connexion. Le retirer quand même ?`,
  statusRemoved: "Appareil retiré. Sa place est maintenant libre.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Retirer « ${label} » de ce compte ? Sa place est libérée et cet appareil est déconnecté de votre serveur de sync ; il pourra se reconnecter plus tard.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `« ${label} » est l'appareil que vous utilisez en ce moment. Le retirer libère sa place et déconnecte cet appareil de votre serveur de sync ; reconnectez-vous pour continuer à synchroniser ici. Le retirer quand même ?`,
  statusRemovedSignedOut:
    "Appareil retiré et déconnecté du sync. Reconnectez-vous pour continuer à synchroniser ici.",
  removeStepUpExplanation:
    "La double authentification est activée pour ce compte. Confirmez le retrait de l'appareil avec votre mot de passe et un code actuel.",
  fallbackDeviceLabel: "Appareil sans nom",
  errors: {
    notConnected: "Connectez d'abord cet appareil à votre compte de sync.",
    sessionEnded: "Session expirée. Reconnectez-vous.",
    syncNotAllowed:
      "La gestion des appareils demande un plan Ovumcy Cloud actif.",
    syncNotIncluded:
      "La gestion des appareils nécessite la synchronisation cloud, que votre plan Ovumcy Cloud n'inclut pas.",
    deviceNotFound: "Cet appareil n'est plus dans la liste.",
    rateLimited:
      "Trop de requêtes. Veuillez patienter un instant avant de réessayer.",
    networkFailed: "Impossible de joindre le serveur de sync pour le moment.",
    appUpdateRequired:
      "Mettez à jour Ovumcy pour continuer à synchroniser. Cette version ne peut plus se connecter de façon sécurisée à Ovumcy Cloud.",
    generic:
      "Impossible de mettre à jour la liste des appareils pour le moment. Réessayez.",
  },
};

const deviceCopyRu: DeviceCopy = {
  title: "Устройства",
  subtitle:
    "Каждое устройство, привязанное к этому аккаунту синхронизации, занимает один слот. Удалите устройство, которым больше не пользуетесь, чтобы освободить слот — например, после переустановки.",
  showDevicesLabel: "Показать устройства",
  refreshLabel: "Обновить список",
  emptyLabel: "К этому аккаунту пока не привязано ни одного устройства.",
  thisDeviceBadge: "Это устройство",
  lastSeenLabel: "Последняя активность",
  removeLabel: "Удалить устройство",
  removeConfirmAction: "Удалить",
  removeDevicePrompt: (label: string) =>
    `Удалить «${label}» из списка устройств этого аккаунта? Это освободит слот, но не завершит сессию на том устройстве; если оно ещё подключено, оно сможет зарегистрироваться снова при следующем входе.`,
  removeCurrentDevicePrompt: (label: string) =>
    `«${label}» — это устройство, которым Вы пользуетесь сейчас. Удаление освободит его слот, но не завершит сессию — синхронизация здесь продолжит работать, а устройство снова зарегистрируется при следующем входе. Всё равно удалить?`,
  statusRemoved: "Устройство удалено. Слот освобождён.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Удалить «${label}» из аккаунта? Его слот освободится, а устройство будет отключено от Вашего сервера синхронизации; позже оно сможет войти снова.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `«${label}» — это устройство, которым Вы пользуетесь сейчас. Удаление освободит его слот и отключит это устройство от Вашего сервера синхронизации; чтобы продолжить синхронизацию здесь, войдите снова. Всё равно удалить?`,
  statusRemovedSignedOut:
    "Устройство удалено и отключено от синхронизации. Чтобы продолжить синхронизацию здесь, войдите снова.",
  removeStepUpExplanation:
    "Для аккаунта включена двухфакторная аутентификация. Подтвердите удаление устройства паролем и текущим кодом.",
  fallbackDeviceLabel: "Устройство без названия",
  errors: {
    notConnected: "Сначала подключите это устройство к аккаунту синхронизации.",
    sessionEnded: "Сессия истекла. Войдите снова.",
    syncNotAllowed:
      "Для управления устройствами нужен активный план Ovumcy Cloud.",
    syncNotIncluded:
      "Для управления устройствами нужна облачная синхронизация, а Ваш план Ovumcy Cloud её не включает.",
    deviceNotFound: "Этого устройства уже нет в списке.",
    rateLimited:
      "Слишком много запросов. Подождите немного и повторите попытку.",
    networkFailed: "Сейчас не удаётся связаться с сервером синхронизации.",
    appUpdateRequired:
      "Обновите Ovumcy, чтобы продолжить синхронизацию. Эта версия больше не может безопасно подключаться к Ovumcy Cloud.",
    generic: "Сейчас не удалось обновить список устройств. Попробуйте ещё раз.",
  },
};

const deviceCopyEs: DeviceCopy = {
  title: "Dispositivos",
  subtitle:
    "Cada dispositivo vinculado a esta cuenta de sync ocupa una plaza. Quita un dispositivo que ya no uses para liberar su plaza — por ejemplo, tras una reinstalación.",
  showDevicesLabel: "Mostrar dispositivos",
  refreshLabel: "Actualizar lista",
  emptyLabel: "Todavía no hay dispositivos vinculados a esta cuenta.",
  thisDeviceBadge: "Este dispositivo",
  lastSeenLabel: "Última actividad",
  removeLabel: "Quitar dispositivo",
  removeConfirmAction: "Quitar",
  removeDevicePrompt: (label: string) =>
    `¿Quitar "${label}" de la lista de dispositivos de esta cuenta? Esto libera su plaza, pero no cierra la sesión de ese dispositivo; si sigue conectado, podrá registrarse de nuevo en su próximo inicio de sesión.`,
  removeCurrentDevicePrompt: (label: string) =>
    `"${label}" es el dispositivo que estás usando ahora. Quitarlo libera su plaza sin cerrar la sesión: el sync sigue funcionando aquí y volverá a registrarse la próxima vez que inicies sesión. ¿Quitarlo de todos modos?`,
  statusRemoved: "Dispositivo quitado. Su plaza queda libre.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `¿Quitar "${label}" de esta cuenta? Su plaza queda libre y ese dispositivo se desconecta de tu servidor de sync; podrá volver a iniciar sesión más tarde.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `"${label}" es el dispositivo que estás usando ahora. Quitarlo libera su plaza y desconecta este dispositivo de tu servidor de sync; vuelve a iniciar sesión para seguir sincronizando aquí. ¿Quitarlo de todos modos?`,
  statusRemovedSignedOut:
    "Dispositivo quitado y desconectado del sync. Vuelve a iniciar sesión para seguir sincronizando aquí.",
  removeStepUpExplanation:
    "La autenticación en dos pasos está activada en esta cuenta. Confirma que quieres quitar el dispositivo con tu contraseña y un código actual.",
  fallbackDeviceLabel: "Dispositivo sin nombre",
  errors: {
    notConnected: "Primero conecta este dispositivo a tu cuenta de sync.",
    sessionEnded: "La sesión ha caducado. Vuelve a iniciar sesión.",
    syncNotAllowed:
      "Gestionar dispositivos requiere un plan activo de Ovumcy Cloud.",
    syncNotIncluded:
      "Gestionar dispositivos requiere la sincronización en la nube, que tu plan de Ovumcy Cloud no incluye.",
    deviceNotFound: "Ese dispositivo ya no está en la lista.",
    rateLimited:
      "Demasiadas solicitudes. Espera un momento antes de volver a intentarlo.",
    networkFailed: "No se puede contactar con el servidor de sync ahora mismo.",
    appUpdateRequired:
      "Actualiza Ovumcy para seguir sincronizando. Esta versión ya no puede conectarse de forma segura a Ovumcy Cloud.",
    generic:
      "No se pudo actualizar la lista de dispositivos ahora mismo. Inténtalo otra vez.",
  },
};

const deviceCopyIt: DeviceCopy = {
  title: "Dispositivi",
  subtitle:
    "Ogni dispositivo collegato a questo account di sync occupa uno slot. Rimuovi un dispositivo che non usi più per liberare il suo slot — per esempio dopo una reinstallazione.",
  showDevicesLabel: "Mostra dispositivi",
  refreshLabel: "Aggiorna elenco",
  emptyLabel: "Nessun dispositivo è ancora collegato a questo account.",
  thisDeviceBadge: "Questo dispositivo",
  lastSeenLabel: "Ultima attività",
  removeLabel: "Rimuovi dispositivo",
  removeConfirmAction: "Rimuovi",
  removeDevicePrompt: (label: string) =>
    `Rimuovere "${label}" dall'elenco dei dispositivi di questo account? Questo libera il suo slot ma non disconnette quel dispositivo; se è ancora collegato, potrà registrarsi di nuovo al prossimo accesso.`,
  removeCurrentDevicePrompt: (label: string) =>
    `"${label}" è il dispositivo che stai usando adesso. Rimuoverlo libera il suo slot senza disconnetterlo: il sync continua a funzionare qui e si registrerà di nuovo al prossimo accesso. Rimuoverlo comunque?`,
  statusRemoved: "Dispositivo rimosso. Il suo slot è ora libero.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Rimuovere "${label}" da questo account? Il suo slot si libera e il dispositivo viene disconnesso dal tuo server di sync; potrà accedere di nuovo più tardi.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `"${label}" è il dispositivo che stai usando adesso. Rimuoverlo libera il suo slot e disconnette questo dispositivo dal tuo server di sync; accedi di nuovo per continuare a sincronizzare qui. Rimuoverlo comunque?`,
  statusRemovedSignedOut:
    "Dispositivo rimosso e disconnesso dal sync. Accedi di nuovo per continuare a sincronizzare qui.",
  removeStepUpExplanation:
    "L'autenticazione a due fattori è attiva per questo account. Conferma la rimozione del dispositivo con la password e un codice attuale.",
  fallbackDeviceLabel: "Dispositivo senza nome",
  errors: {
    notConnected: "Collega prima questo dispositivo al tuo account di sync.",
    sessionEnded: "Sessione scaduta. Accedi di nuovo.",
    syncNotAllowed:
      "La gestione dei dispositivi richiede un piano Ovumcy Cloud attivo.",
    syncNotIncluded:
      "La gestione dei dispositivi richiede la sincronizzazione cloud, che il tuo piano Ovumcy Cloud non include.",
    deviceNotFound: "Questo dispositivo non è più nell'elenco.",
    rateLimited:
      "Troppe richieste. Attendi un momento prima di riprovare.",
    networkFailed: "Impossibile raggiungere il server di sync in questo momento.",
    appUpdateRequired:
      "Aggiorna Ovumcy per continuare a sincronizzare. Questa versione non può più connettersi in modo sicuro a Ovumcy Cloud.",
    generic:
      "Impossibile aggiornare l'elenco dei dispositivi in questo momento. Riprova.",
  },
};

const deviceCopyDa: DeviceCopy = {
  title: "Enheder",
  subtitle:
    "Hver enhed, der er knyttet til denne synkroniseringskonto, bruger én plads. Fjern en enhed, du ikke længere bruger, for at frigøre dens plads — for eksempel efter en geninstallation.",
  showDevicesLabel: "Vis enheder",
  refreshLabel: "Opdatér enheder",
  emptyLabel: "Der er endnu ingen enheder knyttet til denne konto.",
  thisDeviceBadge: "Denne enhed",
  lastSeenLabel: "Sidst set",
  removeLabel: "Fjern enhed",
  removeConfirmAction: "Fjern",
  removeDevicePrompt: (label: string) =>
    `Vil du fjerne “${label}” fra denne kontos enhedsliste? Det frigør dens plads, men logger ikke enheden ud; hvis den stadig er forbundet, kan den registrere sig igen ved næste login.`,
  removeCurrentDevicePrompt: (label: string) =>
    `“${label}” er den enhed, du bruger lige nu. Når du fjerner den, frigøres dens plads, men denne enhed bliver ikke logget ud — synkroniseringen virker stadig her, og enheden registrerer sig igen, næste gang du logger ind. Vil du fjerne den alligevel?`,
  statusRemoved: "Enheden er fjernet. Dens plads er nu ledig.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Vil du fjerne “${label}” fra denne konto? Dens plads bliver frigjort, og enheden bliver logget ud af din synkroniseringsserver; den kan logge ind igen senere.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `“${label}” er den enhed, du bruger lige nu. Når du fjerner den, frigøres dens plads, og denne enhed bliver logget ud af din synkroniseringsserver; log ind igen for at fortsætte med at synkronisere her. Vil du fjerne den alligevel?`,
  statusRemovedSignedOut:
    "Enheden er fjernet og logget ud af synkroniseringen. Log ind igen for at fortsætte med at synkronisere her.",
  removeStepUpExplanation:
    "Totrinsbekræftelse er slået til for denne konto. Bekræft fjernelsen af enheden med din adgangskode og en aktuel kode.",
  fallbackDeviceLabel: "Enhed uden navn",
  errors: {
    notConnected: "Forbind først denne enhed til din synkroniseringskonto.",
    sessionEnded: "Sessionen er udløbet. Log ind igen.",
    syncNotAllowed: "Administration af enheder kræver en aktiv Ovumcy Cloud-plan.",
    syncNotIncluded:
      "Administration af enheder kræver cloud-synkronisering, som din Ovumcy Cloud-plan ikke omfatter.",
    deviceNotFound: "Den enhed er ikke længere på listen.",
    rateLimited:
      "For mange forespørgsler. Vent et øjeblik, før du prøver igen.",
    networkFailed: "Synkroniseringsserveren kan ikke nås lige nu.",
    appUpdateRequired:
      "Opdater Ovumcy for at fortsætte synkroniseringen. Denne version kan ikke længere oprette en sikker forbindelse til Ovumcy Cloud.",
    generic: "Enhedslisten kunne ikke opdateres lige nu. Prøv igen.",
  },
};

const deviceCopyMs: DeviceCopy = {
  title: "Peranti",
  subtitle:
    "Setiap peranti yang dipautkan pada akaun penyegerakan ini menggunakan satu slot. Buang peranti yang tidak lagi anda gunakan untuk membebaskan slotnya — contohnya selepas pemasangan semula.",
  showDevicesLabel: "Tunjukkan peranti",
  refreshLabel: "Muat semula peranti",
  emptyLabel: "Belum ada peranti yang dipautkan pada akaun ini.",
  thisDeviceBadge: "Peranti ini",
  lastSeenLabel: "Terakhir dilihat",
  removeLabel: "Buang peranti",
  removeConfirmAction: "Buang",
  removeDevicePrompt: (label: string) =>
    `Buang "${label}" daripada senarai peranti akaun ini? Ini membebaskan slotnya tetapi tidak melog keluar peranti itu; jika ia masih bersambung, ia boleh mendaftar semula pada log masuk seterusnya.`,
  removeCurrentDevicePrompt: (label: string) =>
    `"${label}" ialah peranti yang sedang anda gunakan sekarang. Membuangnya membebaskan slotnya tetapi tidak melog keluar peranti ini — penyegerakan terus berfungsi di sini, dan ia akan mendaftar semula pada kali seterusnya anda log masuk. Buang juga?`,
  statusRemoved: "Peranti dibuang. Slotnya kini bebas.",
  removeSelfHostedDevicePrompt: (label: string) =>
    `Buang "${label}" daripada akaun ini? Slotnya dibebaskan dan peranti itu dilog keluar daripada pelayan penyegerakan anda; ia boleh log masuk semula kemudian.`,
  removeCurrentSelfHostedDevicePrompt: (label: string) =>
    `"${label}" ialah peranti yang sedang anda gunakan sekarang. Membuangnya membebaskan slotnya dan melog keluar peranti ini daripada pelayan penyegerakan anda; log masuk semula untuk terus menyegerak di sini. Buang juga?`,
  statusRemovedSignedOut:
    "Peranti dibuang dan dilog keluar daripada penyegerakan. Log masuk semula untuk terus menyegerak di sini.",
  removeStepUpExplanation:
    "Pengesahan dua faktor dihidupkan untuk akaun ini. Sahkan pembuangan peranti dengan kata laluan anda dan kod semasa.",
  fallbackDeviceLabel: "Peranti tanpa nama",
  errors: {
    notConnected: "Sambungkan peranti ini ke akaun penyegerakan anda dahulu.",
    sessionEnded: "Sesi telah tamat. Log masuk semula.",
    syncNotAllowed: "Pengurusan peranti memerlukan pelan Ovumcy Cloud yang aktif.",
    syncNotIncluded:
      "Pengurusan peranti memerlukan penyegerakan awan, yang tidak termasuk dalam pelan Ovumcy Cloud anda.",
    deviceNotFound: "Peranti itu tiada lagi dalam senarai.",
    rateLimited:
      "Terlalu banyak permintaan. Tunggu sebentar sebelum mencuba lagi.",
    networkFailed: "Pelayan penyegerakan tidak dapat dicapai buat masa ini.",
    appUpdateRequired:
      "Kemas kini Ovumcy untuk terus menyegerak. Versi ini tidak lagi boleh bersambung dengan selamat ke Ovumcy Cloud.",
    generic: "Senarai peranti tidak dapat dikemas kini buat masa ini. Cuba lagi.",
  },
};

const catalogs = {
  en: deviceCopyEn,
  de: deviceCopyDe,
  fr: deviceCopyFr,
  ru: deviceCopyRu,
  es: deviceCopyEs,
  it: deviceCopyIt,
  da: deviceCopyDa,
  ms: deviceCopyMs,
} as const satisfies Record<InterfaceLanguage, DeviceCopy>;

export function getDeviceCopy(locale?: string): DeviceCopy {
  return catalogs[resolveCopyLanguage(locale) as InterfaceLanguage] ?? deviceCopyEn;
}
