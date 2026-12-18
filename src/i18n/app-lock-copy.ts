import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

const appLockCopyEn = {
  screen: {
    title: "Ovumcy is locked",
    body: "Your entries stay on this device. Unlock with Face ID, a fingerprint or your phone's passcode.",
    unlockAction: "Unlock",
    unlockingAction: "Waiting for the phone…",
    prompt: "Unlock Ovumcy",
    cancelled: "Unlock was cancelled. Tap Unlock to try again.",
    failed: "The phone could not confirm it's you. Tap Unlock to try again.",
    lockout:
      "Biometrics are temporarily locked. Tap Unlock to enter your phone's passcode.",
  },
  setting: {
    label: "App lock",
    hint: "Asks for Face ID, a fingerprint or the phone's passcode when Ovumcy opens or comes back from the background. Turning it on or off needs the same check and applies right away.",
    stateOn: "Ovumcy locks when it opens or goes to the background.",
    stateOff: "Ovumcy opens without a lock.",
    enablePrompt: "Turn on app lock",
    disablePrompt: "Turn off app lock",
    unavailable: "Set up a passcode or biometrics on this phone to use app lock.",
    lockout:
      "Biometrics are temporarily locked. Try again to enter your phone's passcode.",
    failed: "App lock was not changed: the phone could not confirm it's you.",
    saveFailed: "App lock could not be saved. Try again.",
  },
} as const;

type AppLockCopy = WidenLiteral<typeof appLockCopyEn>;

const appLockCopyCatalog: Record<InterfaceLanguage, AppLockCopy> = {
  en: appLockCopyEn,
  ru: {
    screen: {
      title: "Ovumcy заблокирован",
      body: "Записи хранятся на этом устройстве. Разблокируйте с помощью Face ID, отпечатка пальца или кода телефона.",
      unlockAction: "Разблокировать",
      unlockingAction: "Ждём подтверждения телефона…",
      prompt: "Разблокировать Ovumcy",
      cancelled: "Разблокировка отменена. Нажмите «Разблокировать», чтобы попробовать снова.",
      failed: "Телефон не подтвердил, что это вы. Нажмите «Разблокировать», чтобы попробовать снова.",
      lockout:
        "Биометрия временно заблокирована. Нажмите «Разблокировать», чтобы ввести код телефона.",
    },
    setting: {
      label: "Блокировка приложения",
      hint: "Ovumcy запрашивает Face ID, отпечаток пальца или код телефона при открытии и при возвращении из фона. Включение и выключение требуют той же проверки и применяются сразу.",
      stateOn: "Ovumcy блокируется при открытии и при уходе в фон.",
      stateOff: "Ovumcy открывается без блокировки.",
      enablePrompt: "Включить блокировку приложения",
      disablePrompt: "Выключить блокировку приложения",
      unavailable: "Чтобы включить блокировку, настройте на телефоне код или биометрию.",
      lockout: "Биометрия временно заблокирована. Попробуйте снова, чтобы ввести код телефона.",
      failed: "Блокировка не изменена: телефон не подтвердил, что это вы.",
      saveFailed: "Не удалось сохранить блокировку приложения. Попробуйте снова.",
    },
  },
  de: {
    screen: {
      title: "Ovumcy ist gesperrt",
      body: "Ihre Einträge bleiben auf diesem Gerät. Entsperren Sie mit Face ID, Fingerabdruck oder dem Code Ihres Telefons.",
      unlockAction: "Entsperren",
      unlockingAction: "Warten auf das Telefon…",
      prompt: "Ovumcy entsperren",
      cancelled: "Entsperren abgebrochen. Tippen Sie auf „Entsperren“, um es erneut zu versuchen.",
      failed: "Das Telefon konnte Sie nicht bestätigen. Tippen Sie auf „Entsperren“, um es erneut zu versuchen.",
      lockout:
        "Biometrie ist vorübergehend gesperrt. Tippen Sie auf „Entsperren“, um den Code Ihres Telefons einzugeben.",
    },
    setting: {
      label: "App-Sperre",
      hint: "Fragt nach Face ID, Fingerabdruck oder dem Telefoncode, wenn Ovumcy öffnet oder aus dem Hintergrund zurückkehrt. Ein- und Ausschalten erfordern dieselbe Prüfung und gelten sofort.",
      stateOn: "Ovumcy sperrt sich beim Öffnen und im Hintergrund.",
      stateOff: "Ovumcy öffnet ohne Sperre.",
      enablePrompt: "App-Sperre einschalten",
      disablePrompt: "App-Sperre ausschalten",
      unavailable: "Richten Sie auf diesem Telefon einen Code oder Biometrie ein, um die App-Sperre zu nutzen.",
      lockout: "Biometrie ist vorübergehend gesperrt. Versuchen Sie es erneut, um den Telefoncode einzugeben.",
      failed: "App-Sperre nicht geändert: Das Telefon konnte Sie nicht bestätigen.",
      saveFailed: "Die App-Sperre konnte nicht gespeichert werden. Versuchen Sie es erneut.",
    },
  },
  fr: {
    screen: {
      title: "Ovumcy est verrouillé",
      body: "Vos entrées restent sur cet appareil. Déverrouillez avec Face ID, une empreinte ou le code de votre téléphone.",
      unlockAction: "Déverrouiller",
      unlockingAction: "En attente du téléphone…",
      prompt: "Déverrouiller Ovumcy",
      cancelled: "Déverrouillage annulé. Touchez « Déverrouiller » pour réessayer.",
      failed: "Le téléphone n'a pas pu confirmer votre identité. Touchez « Déverrouiller » pour réessayer.",
      lockout:
        "La biométrie est temporairement bloquée. Touchez « Déverrouiller » pour saisir le code de votre téléphone.",
    },
    setting: {
      label: "Verrouillage de l'app",
      hint: "Demande Face ID, une empreinte ou le code du téléphone à l'ouverture d'Ovumcy et à son retour de l'arrière-plan. L'activer ou le désactiver demande la même vérification et s'applique tout de suite.",
      stateOn: "Ovumcy se verrouille à l'ouverture et en arrière-plan.",
      stateOff: "Ovumcy s'ouvre sans verrouillage.",
      enablePrompt: "Activer le verrouillage de l'app",
      disablePrompt: "Désactiver le verrouillage de l'app",
      unavailable: "Configurez un code ou la biométrie sur ce téléphone pour utiliser le verrouillage.",
      lockout: "La biométrie est temporairement bloquée. Réessayez pour saisir le code du téléphone.",
      failed: "Verrouillage inchangé : le téléphone n'a pas pu confirmer votre identité.",
      saveFailed: "Le verrouillage de l'app n'a pas pu être enregistré. Réessayez.",
    },
  },
  es: {
    screen: {
      title: "Ovumcy está bloqueada",
      body: "Tus registros se quedan en este dispositivo. Desbloquea con Face ID, una huella o el código de tu teléfono.",
      unlockAction: "Desbloquear",
      unlockingAction: "Esperando al teléfono…",
      prompt: "Desbloquear Ovumcy",
      cancelled: "Desbloqueo cancelado. Toca «Desbloquear» para intentarlo de nuevo.",
      failed: "El teléfono no pudo confirmar que eres tú. Toca «Desbloquear» para intentarlo de nuevo.",
      lockout:
        "La biometría está bloqueada temporalmente. Toca «Desbloquear» para introducir el código del teléfono.",
    },
    setting: {
      label: "Bloqueo de la app",
      hint: "Pide Face ID, una huella o el código del teléfono al abrir Ovumcy y al volver del segundo plano. Activarlo o desactivarlo requiere la misma comprobación y se aplica al momento.",
      stateOn: "Ovumcy se bloquea al abrirse y al pasar a segundo plano.",
      stateOff: "Ovumcy se abre sin bloqueo.",
      enablePrompt: "Activar el bloqueo de la app",
      disablePrompt: "Desactivar el bloqueo de la app",
      unavailable: "Configura un código o biometría en este teléfono para usar el bloqueo.",
      lockout: "La biometría está bloqueada temporalmente. Inténtalo de nuevo para introducir el código del teléfono.",
      failed: "El bloqueo no cambió: el teléfono no pudo confirmar que eres tú.",
      saveFailed: "No se pudo guardar el bloqueo de la app. Inténtalo de nuevo.",
    },
  },
  it: {
    screen: {
      title: "Ovumcy è bloccata",
      body: "Le tue annotazioni restano su questo dispositivo. Sblocca con Face ID, un'impronta o il codice del telefono.",
      unlockAction: "Sblocca",
      unlockingAction: "In attesa del telefono…",
      prompt: "Sblocca Ovumcy",
      cancelled: "Sblocco annullato. Tocca «Sblocca» per riprovare.",
      failed: "Il telefono non ha potuto confermare la tua identità. Tocca «Sblocca» per riprovare.",
      lockout:
        "La biometria è temporaneamente bloccata. Tocca «Sblocca» per inserire il codice del telefono.",
    },
    setting: {
      label: "Blocco dell'app",
      hint: "Chiede Face ID, un'impronta o il codice del telefono quando Ovumcy si apre o torna dallo sfondo. Attivarlo o disattivarlo richiede la stessa verifica e vale subito.",
      stateOn: "Ovumcy si blocca all'apertura e quando va in background.",
      stateOff: "Ovumcy si apre senza blocco.",
      enablePrompt: "Attiva il blocco dell'app",
      disablePrompt: "Disattiva il blocco dell'app",
      unavailable: "Imposta un codice o la biometria su questo telefono per usare il blocco.",
      lockout: "La biometria è temporaneamente bloccata. Riprova per inserire il codice del telefono.",
      failed: "Blocco non modificato: il telefono non ha potuto confermare la tua identità.",
      saveFailed: "Impossibile salvare il blocco dell'app. Riprova.",
    },
  },
  da: {
    screen: {
      title: "Ovumcy er låst",
      body: "Dine registreringer bliver på denne enhed. Lås op med Face ID, fingeraftryk eller telefonens kode.",
      unlockAction: "Lås op",
      unlockingAction: "Venter på telefonen…",
      prompt: "Lås Ovumcy op",
      cancelled: "Oplåsning annulleret. Tryk på \"Lås op\" for at prøve igen.",
      failed: "Telefonen kunne ikke bekræfte, at det er dig. Tryk på \"Lås op\" for at prøve igen.",
      lockout:
        "Biometri er midlertidigt låst. Tryk på \"Lås op\" for at indtaste telefonens kode.",
    },
    setting: {
      label: "Applås",
      hint: "Beder om Face ID, fingeraftryk eller telefonens kode, når Ovumcy åbner eller vender tilbage fra baggrunden. Til- og frakobling kræver samme kontrol og gælder med det samme.",
      stateOn: "Ovumcy låses ved åbning og i baggrunden.",
      stateOff: "Ovumcy åbner uden lås.",
      enablePrompt: "Slå applås til",
      disablePrompt: "Slå applås fra",
      unavailable: "Opsæt en kode eller biometri på denne telefon for at bruge applås.",
      lockout: "Biometri er midlertidigt låst. Prøv igen for at indtaste telefonens kode.",
      failed: "Applås blev ikke ændret: telefonen kunne ikke bekræfte, at det er dig.",
      saveFailed: "Applås kunne ikke gemmes. Prøv igen.",
    },
  },
  ms: {
    screen: {
      title: "Ovumcy dikunci",
      body: "Catatan anda kekal pada peranti ini. Buka kunci dengan Face ID, cap jari atau kod laluan telefon anda.",
      unlockAction: "Buka kunci",
      unlockingAction: "Menunggu telefon…",
      prompt: "Buka kunci Ovumcy",
      cancelled: "Buka kunci dibatalkan. Ketik \"Buka kunci\" untuk cuba lagi.",
      failed: "Telefon tidak dapat mengesahkan anda. Ketik \"Buka kunci\" untuk cuba lagi.",
      lockout:
        "Biometrik dikunci buat sementara. Ketik \"Buka kunci\" untuk memasukkan kod laluan telefon.",
    },
    setting: {
      label: "Kunci aplikasi",
      hint: "Meminta Face ID, cap jari atau kod laluan telefon apabila Ovumcy dibuka atau kembali dari latar belakang. Menghidupkan atau mematikannya memerlukan semakan yang sama dan berkuat kuasa serta-merta.",
      stateOn: "Ovumcy dikunci apabila dibuka dan apabila ke latar belakang.",
      stateOff: "Ovumcy dibuka tanpa kunci.",
      enablePrompt: "Hidupkan kunci aplikasi",
      disablePrompt: "Matikan kunci aplikasi",
      unavailable: "Sediakan kod laluan atau biometrik pada telefon ini untuk menggunakan kunci aplikasi.",
      lockout: "Biometrik dikunci buat sementara. Cuba lagi untuk memasukkan kod laluan telefon.",
      failed: "Kunci aplikasi tidak diubah: telefon tidak dapat mengesahkan anda.",
      saveFailed: "Kunci aplikasi tidak dapat disimpan. Cuba lagi.",
    },
  },
};

export function getAppLockCopy(language: string | null | undefined) {
  return appLockCopyCatalog[resolveCopyLanguage(language)];
}
