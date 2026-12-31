import type { InterfaceLanguage } from "../models/profile";
import type { JoinProblem } from "../sync/sync-state-join-run";

/**
 * What the app says when the recovery phrase adds this device to an account under
 * protocol v2, and on the screen with the code of this device. What is lost comes
 * first in every text. `%d` is the number of a device on the screen, `%s` the label of
 * a button or a name.
 */
export type JoinAccountCopy = {
  title: string;
  titleReplaced: string;
  readFirst: string;
  diary: { replaced: string; kept: string; uploaded: string };
  leavesOut: string;
  leavesOldPlace: string;
  // The names of the devices follow.
  waitingLeavesOut: string;
  waitingLeavesOutNobody: string;
  devicesTitle: string;
  nameHint: string;
  device: string;
  deviceName: string;
  deviceWithoutName: string;
  deviceStays: string;
  deviceLeftOut: string;
  codesTitle: string;
  codesHint: string;
  codeLabel: string;
  codeKeeps: string;
  codeRepeated: string;
  problems: Record<JoinProblem, string>;
  fixCodes: string;
  continueLabel: string;
  working: string;
  confirm: {
    question: string;
    replaced: string;
    // The names of the devices follow.
    leavesOut: string;
    accept: string;
    acceptReplaced: string;
    deviceAuthPrompt: string;
    failed: string;
  };
  phraseHint: string;
  joined: {
    status: string;
    // The names of the devices follow.
    stillListed: string;
    otherBackup: string;
    doneLabel: string;
  };
  ownCode: {
    openLabel: string;
    openHint: string;
    title: string;
    intro: string;
    ownHands: string;
    noPassword: string;
    newEachTime: string;
    reading: string;
    earlierList: string;
    notListed: string;
    changeWaiting: string;
    failed: string;
    againLabel: string;
    closeLabel: string;
  };
};

const STRINGS: Record<InterfaceLanguage, JoinAccountCopy> = {
  en: {
    title: "Add this device to the account?",
    titleReplaced: "The diary on this device will be replaced",
    readFirst: "Read this before you confirm.",
    diary: {
      replaced:
        "The diary on this device will be lost. The one from the account's backup takes its place. Records that are only on this device, and changes made since its last upload, cannot be recovered. To keep days that are recorded only here, cancel and first export them as JSON in Settings. Once the device has joined, import the file: it adds only the days that the diary then lacks.",
      kept: "The diary on this device stays.",
      uploaded:
        "The diary on this device stays. The account has no backup yet, so this diary becomes the first one, now or with your next upload.",
    },
    leavesOut:
      "The account gets a new key, and a device you leave out cannot open backups made with it. Every device whose code you do not enter is left out. The diary on it stays, and the recovery phrase can add the device again.",
    leavesOldPlace:
      "This device gives up the place it had in an account's list of devices. If that was another account, only that account's recovery phrase opens its backup here again.",
    waitingLeavesOut:
      "An earlier attempt to add this device can still reach the server, so only the same choice can go on. Enter the codes of all devices again except these, which it leaves out:",
    waitingLeavesOutNobody:
      "An earlier attempt to add this device can still reach the server, so only the same choice can go on. It leaves out no device. Enter the codes of all devices in the list again.",
    devicesTitle: "Devices in this account",
    nameHint:
      "A name is only what was typed on that device. It does not prove whose device it is.",
    device: "Device %d",
    deviceName: "Name: %s",
    deviceWithoutName: "No name",
    deviceStays: "Stays",
    deviceLeftOut: "Will be left out",
    codesTitle: "Codes of the devices you keep",
    codesHint:
      "On each device you want to keep, open “Backup & sync” and choose “%s”. Read the code from its screen while you hold that device in your own hands, never from a message or a call. The code is not a password.",
    codeLabel: "Code of a device you keep",
    codeKeeps: "This is the code of device %d. It stays.",
    codeRepeated: "The code of device %d is already entered.",
    problems: {
      mistyped:
        "This code is not complete yet, or it has a typing error. Compare it with the other device.",
      unsupported:
        "A newer version of the app made this code. Update the app on this device to use it.",
      not_in_list:
        "No device in this list has this code. Show a new code on the other device and enter that one. If it does not fit either, that device is not in this list.",
      other_choice_waiting:
        "An earlier attempt with another choice is still waiting. Only that choice can go on.",
      list_changed:
        "The list of devices changed in the meantime. Look at the new list and confirm again.",
      too_many_devices:
        "The list has no room for this many devices. Leave out at least one.",
    },
    fixCodes: "To go on, correct or clear every code that does not fit.",
    continueLabel: "Continue",
    working: "Adding this device. Keep the app open.",
    confirm: {
      question: "Add this device to the account?",
      replaced:
        "The diary on this device will be lost, with every change since its last upload. The one from the backup takes its place.",
      leavesOut: "These devices will not open backups made with the account's new key:",
      accept: "Add this device",
      acceptReplaced: "Replace the diary",
      deviceAuthPrompt: "Confirm it's you to add this device to the account",
      failed: "That did not work, and nothing was confirmed. Please try again.",
    },
    phraseHint:
      "The recovery phrase adds this device to the account. You see what changes first, and nothing is replaced before you confirm. The phrase is not sent or saved.",
    joined: {
      status: "This device now belongs to the account and can open its backup.",
      stillListed:
        "You did not keep these devices, but they are still in the list and can open the backup:",
      otherBackup:
        "The diary on this device is not based on the account's newest backup. You can restore that backup. It then replaces the diary here.",
      doneLabel: "OK",
    },
    ownCode: {
      openLabel: "Show this device's code",
      openHint:
        "You need it when you add another device to this account, so that this one stays in it.",
      title: "This device's code",
      intro:
        "Enter this code on the device you are adding. This device then stays in the account and can still open its backup.",
      ownHands:
        "Read the code from this screen, with both devices in your own hands. Do not send it to anyone. Never enter a code that came in a message or a call: it would keep someone else's device in your account.",
      noPassword: "The code is not a password and opens nothing.",
      newEachTime:
        "A new code appears each time this screen opens. Enter one code to its end, and do not mix two.",
      reading: "Preparing the code...",
      earlierList:
        "The server did not answer, so this code names the list this device knew last. If the other device does not accept it, open this screen again when you are online.",
      notListed:
        "This device is not in the account's list of devices, so it has no code. Go back and upload a backup: the app then makes the first one or asks for the recovery phrase.",
      changeWaiting:
        "A change that this device made to the list is still waiting. Go back and upload a backup, then show the code again.",
      failed: "The code could not be made. Please try again.",
      againLabel: "Show a new code",
      closeLabel: "Close",
    },
  },
  ru: {
    title: "Добавить это устройство к аккаунту?",
    titleReplaced: "Дневник на этом устройстве будет заменён",
    readFirst: "Прочитайте, прежде чем подтверждать.",
    diary: {
      replaced:
        "Дневник на этом устройстве пропадёт. Его место займёт дневник из резервной копии аккаунта. Записи, которые есть только здесь, и изменения после последней отправки вернуть нельзя. Чтобы сохранить дни, записанные только здесь, нажмите «Отмена» и сначала экспортируйте их в JSON в настройках. Когда устройство будет в аккаунте, импортируйте файл: он добавит только те дни, которых в дневнике тогда не будет.",
      kept: "Дневник на этом устройстве остаётся.",
      uploaded:
        "Дневник на этом устройстве остаётся. Резервной копии у аккаунта ещё нет, поэтому первой станет этот дневник: сейчас или при следующей отправке.",
    },
    leavesOut:
      "У аккаунта появится новый ключ, и копии, сделанные с ним, не откроет устройство, которое вы не оставите. Не остаётся каждое устройство, код которого вы не ввели. Дневник на нём сохранится, а само устройство можно снова добавить фразой восстановления.",
    leavesOldPlace:
      "Это устройство отдаёт место, которое занимало в списке устройств аккаунта. Если это был другой аккаунт, его резервную копию здесь снова откроет только фраза восстановления того аккаунта.",
    waitingLeavesOut:
      "Более ранняя попытка добавить это устройство ещё может дойти до сервера, поэтому продолжить можно только с тем же выбором. Введите ещё раз коды всех устройств, кроме этих, которые в нём не остаются:",
    waitingLeavesOutNobody:
      "Более ранняя попытка добавить это устройство ещё может дойти до сервера, поэтому продолжить можно только с тем же выбором. В нём остаются все устройства. Введите ещё раз коды всех устройств из списка.",
    devicesTitle: "Устройства этого аккаунта",
    nameHint:
      "Имя — это лишь то, что ввели на том устройстве. Оно не доказывает, чьё это устройство.",
    device: "Устройство %d",
    deviceName: "Имя: %s",
    deviceWithoutName: "Без имени",
    deviceStays: "Остаётся",
    deviceLeftOut: "Не останется",
    codesTitle: "Коды устройств, которые остаются",
    codesHint:
      "На каждом устройстве, которое хотите оставить, откройте «Резервная копия и синхронизация» и выберите «%s». Читайте код с его экрана, держа это устройство в руках, и никогда не берите его из сообщения или звонка. Код — это не пароль.",
    codeLabel: "Код устройства, которое остаётся",
    codeKeeps: "Это код устройства %d. Оно остаётся.",
    codeRepeated: "Код устройства %d уже введён.",
    problems: {
      mistyped: "Код ещё не полный, или в нём опечатка. Сверьте его с другим устройством.",
      unsupported:
        "Этот код сделала более новая версия приложения. Чтобы его использовать, обновите приложение на этом устройстве.",
      not_in_list:
        "Ни у одного устройства из этого списка нет такого кода. Покажите на другом устройстве новый код и введите его. Если не подойдёт и он, того устройства в этом списке нет.",
      other_choice_waiting:
        "Более ранняя попытка с другим выбором ещё ждёт. Продолжить можно только с тем выбором.",
      list_changed:
        "Список устройств тем временем изменился. Посмотрите новый список и подтвердите ещё раз.",
      too_many_devices:
        "В списке нет места для стольких устройств. Не оставляйте хотя бы одно.",
    },
    fixCodes: "Чтобы продолжить, исправьте или сотрите каждый код, который не подошёл.",
    continueLabel: "Продолжить",
    working: "Добавляем это устройство. Не закрывайте приложение.",
    confirm: {
      question: "Добавить это устройство к аккаунту?",
      replaced:
        "Дневник на этом устройстве пропадёт вместе со всеми изменениями после последней отправки. Его место займёт дневник из резервной копии.",
      leavesOut: "Эти устройства не откроют копии, для которых взят новый ключ аккаунта:",
      accept: "Добавить устройство",
      acceptReplaced: "Заменить дневник",
      deviceAuthPrompt: "Подтвердите, что это вы, чтобы добавить это устройство к аккаунту",
      failed: "Не получилось, ничего не подтверждено. Попробуйте ещё раз.",
    },
    phraseHint:
      "Фраза восстановления добавит это устройство к аккаунту. Сначала вы увидите, что изменится, и до вашего подтверждения ничего не заменится. Фраза не отправляется и не сохраняется.",
    joined: {
      status: "Теперь это устройство добавлено к аккаунту и может открыть его резервную копию.",
      stillListed:
        "Эти устройства вы не оставляли, но они всё ещё в списке и могут открыть резервную копию:",
      otherBackup:
        "Дневник на этом устройстве основан не на новейшей резервной копии аккаунта. Её можно восстановить. Тогда она заменит дневник здесь.",
      doneLabel: "Понятно",
    },
    ownCode: {
      openLabel: "Показать код этого устройства",
      openHint:
        "Он нужен, когда вы добавляете к аккаунту другое устройство, чтобы это в нём осталось.",
      title: "Код этого устройства",
      intro:
        "Введите этот код на устройстве, которое добавляете. Тогда это устройство останется в аккаунте и по-прежнему сможет открыть его резервную копию.",
      ownHands:
        "Читайте код с этого экрана, держа оба устройства в руках. Никому его не отправляйте. Никогда не вводите код, который пришёл в сообщении или который продиктовали по телефону: так в вашем аккаунте останется чужое устройство.",
      noPassword: "Код — это не пароль, он ничего не открывает.",
      newEachTime:
        "Каждый раз, когда открывается этот экран, код новый. Введите один код до конца и не смешивайте два.",
      reading: "Готовим код...",
      earlierList:
        "Сервер не ответил, поэтому код относится к списку, который это устройство знало последним. Если другое устройство его не примет, откройте этот экран снова, когда будет связь.",
      notListed:
        "Этого устройства нет в списке устройств аккаунта, поэтому кода у него нет. Вернитесь и отправьте резервную копию: приложение сделает первую копию или попросит фразу восстановления.",
      changeWaiting:
        "Изменение списка, которое сделало это устройство, ещё ждёт. Вернитесь и отправьте резервную копию, затем покажите код снова.",
      failed: "Не удалось сделать код. Попробуйте ещё раз.",
      againLabel: "Показать новый код",
      closeLabel: "Закрыть",
    },
  },
  es: {
    title: "¿Añadir este dispositivo a la cuenta?",
    titleReplaced: "Se reemplazará el diario de este dispositivo",
    readFirst: "Lee esto antes de confirmar.",
    diary: {
      replaced:
        "El diario de este dispositivo se perderá. Ocupará su lugar el de la copia de la cuenta. Los registros que solo están en este dispositivo y los cambios hechos desde su última subida no se pueden recuperar. Para conservar los días registrados solo aquí, cancela y expórtalos primero como JSON en Ajustes. Cuando el dispositivo esté en la cuenta, importa el archivo: solo añade los días que falten entonces en el diario.",
      kept: "El diario de este dispositivo se conserva.",
      uploaded:
        "El diario de este dispositivo se conserva. La cuenta aún no tiene ninguna copia, así que este diario será la primera, ahora o con tu próxima subida.",
    },
    leavesOut:
      "La cuenta recibe una clave nueva, y un dispositivo que dejes fuera no puede abrir las copias hechas con ella. Queda fuera todo dispositivo cuyo código no introduzcas. Su diario se conserva en él, y la frase de recuperación puede volver a añadir el dispositivo.",
    leavesOldPlace:
      "Este dispositivo deja el lugar que tenía en la lista de dispositivos de una cuenta. Si era otra cuenta, aquí solo la frase de recuperación de esa cuenta volverá a abrir su copia.",
    waitingLeavesOut:
      "Un intento anterior de añadir este dispositivo aún puede llegar al servidor, así que solo se puede seguir con la misma elección. Vuelve a introducir los códigos de todos los dispositivos menos estos, que deja fuera:",
    waitingLeavesOutNobody:
      "Un intento anterior de añadir este dispositivo aún puede llegar al servidor, así que solo se puede seguir con la misma elección. No deja fuera ningún dispositivo. Vuelve a introducir los códigos de todos los dispositivos de la lista.",
    devicesTitle: "Dispositivos de esta cuenta",
    nameHint:
      "Un nombre es solo lo que se escribió en ese dispositivo. No demuestra de quién es.",
    device: "Dispositivo %d",
    deviceName: "Nombre: %s",
    deviceWithoutName: "Sin nombre",
    deviceStays: "Se queda",
    deviceLeftOut: "Quedará fuera",
    codesTitle: "Códigos de los dispositivos que conservas",
    codesHint:
      "En cada dispositivo que quieras conservar, abre «Copia y sync» y elige «%s». Lee el código en su pantalla con ese dispositivo en tus manos, nunca de un mensaje ni de una llamada. El código no es una contraseña.",
    codeLabel: "Código de un dispositivo que conservas",
    codeKeeps: "Es el código del dispositivo %d. Se queda.",
    codeRepeated: "El código del dispositivo %d ya está introducido.",
    problems: {
      mistyped:
        "Este código aún no está completo o tiene un error. Compáralo con el otro dispositivo.",
      unsupported:
        "Una versión más nueva de la app creó este código. Actualiza la app en este dispositivo para usarlo.",
      not_in_list:
        "Ningún dispositivo de esta lista tiene este código. Muestra un código nuevo en el otro dispositivo e introdúcelo. Si tampoco sirve, ese dispositivo no está en esta lista.",
      other_choice_waiting:
        "Un intento anterior con otra elección sigue pendiente. Solo se puede seguir con esa elección.",
      list_changed:
        "La lista de dispositivos cambió mientras tanto. Mira la lista nueva y vuelve a confirmar.",
      too_many_devices:
        "En la lista no caben tantos dispositivos. Deja fuera al menos uno.",
    },
    fixCodes: "Para seguir, corrige o borra cada código que no sirva.",
    continueLabel: "Continuar",
    working: "Añadiendo este dispositivo. No cierres la app.",
    confirm: {
      question: "¿Añadir este dispositivo a la cuenta?",
      replaced:
        "El diario de este dispositivo se perderá, con todos los cambios desde su última subida. Ocupará su lugar el de la copia.",
      leavesOut: "Estos dispositivos no abrirán las copias hechas con la clave nueva de la cuenta:",
      accept: "Añadir dispositivo",
      acceptReplaced: "Reemplazar el diario",
      deviceAuthPrompt: "Confirma que eres tú para añadir este dispositivo a la cuenta",
      failed: "No ha funcionado y no se ha confirmado nada. Inténtalo de nuevo.",
    },
    phraseHint:
      "La frase de recuperación añade este dispositivo a la cuenta. Antes verás qué cambia, y no se reemplaza nada hasta que confirmes. La frase no se envía ni se guarda.",
    joined: {
      status: "Este dispositivo ya pertenece a la cuenta y puede abrir su copia.",
      stillListed:
        "No conservaste estos dispositivos, pero siguen en la lista y pueden abrir la copia:",
      otherBackup:
        "El diario de este dispositivo no se basa en la copia más reciente de la cuenta. Puedes restaurar esa copia. Entonces reemplazará el diario de aquí.",
      doneLabel: "Entendido",
    },
    ownCode: {
      openLabel: "Mostrar el código de este dispositivo",
      openHint:
        "Lo necesitas al añadir otro dispositivo a esta cuenta, para que este siga en ella.",
      title: "Código de este dispositivo",
      intro:
        "Introduce este código en el dispositivo que estás añadiendo. Así este dispositivo sigue en la cuenta y puede abrir su copia.",
      ownHands:
        "Lee el código en esta pantalla, con los dos dispositivos en tus manos. No se lo envíes a nadie. Nunca introduzcas un código que te llegó en un mensaje o una llamada: dejaría en tu cuenta el dispositivo de otra persona.",
      noPassword: "El código no es una contraseña y no abre nada.",
      newEachTime:
        "Cada vez que se abre esta pantalla aparece un código nuevo. Introduce uno hasta el final y no mezcles dos.",
      reading: "Preparando el código...",
      earlierList:
        "El servidor no respondió, así que este código corresponde a la última lista que conocía este dispositivo. Si el otro dispositivo no lo acepta, vuelve a abrir esta pantalla cuando tengas conexión.",
      notListed:
        "Este dispositivo no está en la lista de dispositivos de la cuenta, así que no tiene código. Vuelve atrás y sube una copia: la app creará la primera o pedirá la frase de recuperación.",
      changeWaiting:
        "Un cambio que este dispositivo hizo en la lista sigue pendiente. Vuelve atrás, sube una copia y muestra el código otra vez.",
      failed: "No se pudo crear el código. Inténtalo de nuevo.",
      againLabel: "Mostrar un código nuevo",
      closeLabel: "Cerrar",
    },
  },
  de: {
    title: "Dieses Gerät zum Konto hinzufügen?",
    titleReplaced: "Das Tagebuch auf diesem Gerät wird ersetzt",
    readFirst: "Lesen Sie das, bevor Sie bestätigen.",
    diary: {
      replaced:
        "Das Tagebuch auf diesem Gerät geht verloren. An seine Stelle tritt das Tagebuch aus der Sicherung des Kontos. Einträge, die es nur auf diesem Gerät gibt, und Änderungen seit dem letzten Hochladen lassen sich nicht wiederherstellen. Um Tage zu behalten, die nur hier eingetragen sind, brechen Sie ab und exportieren Sie sie zuerst in den Einstellungen als JSON. Wenn das Gerät im Konto ist, importieren Sie die Datei: Sie ergänzt nur die Tage, die dem Tagebuch dann fehlen.",
      kept: "Das Tagebuch auf diesem Gerät bleibt erhalten.",
      uploaded:
        "Das Tagebuch auf diesem Gerät bleibt erhalten. Das Konto hat noch keine Sicherung, daher wird dieses Tagebuch die erste: jetzt oder mit Ihrem nächsten Hochladen.",
    },
    leavesOut:
      "Das Konto bekommt einen neuen Schlüssel, und ein Gerät, das Sie nicht behalten, kann damit erstellte Sicherungen nicht öffnen. Das gilt für jedes Gerät, dessen Code Sie nicht eingeben. Das Tagebuch darauf bleibt erhalten, und mit der Wiederherstellungsphrase lässt sich das Gerät wieder hinzufügen.",
    leavesOldPlace:
      "Dieses Gerät gibt den Platz auf, den es in der Geräteliste eines Kontos hatte. War das ein anderes Konto, öffnet hier nur dessen Wiederherstellungsphrase wieder seine Sicherung.",
    waitingLeavesOut:
      "Ein früherer Versuch, dieses Gerät hinzuzufügen, kann den Server noch erreichen. Daher geht es nur mit derselben Auswahl weiter. Geben Sie die Codes aller Geräte noch einmal ein, außer von diesen, die sie nicht behält:",
    waitingLeavesOutNobody:
      "Ein früherer Versuch, dieses Gerät hinzuzufügen, kann den Server noch erreichen. Daher geht es nur mit derselben Auswahl weiter. Sie behält alle Geräte. Geben Sie die Codes aller Geräte der Liste noch einmal ein.",
    devicesTitle: "Geräte dieses Kontos",
    nameHint:
      "Ein Name ist nur das, was auf dem Gerät eingegeben wurde. Er beweist nicht, wem das Gerät gehört.",
    device: "Gerät %d",
    deviceName: "Name: %s",
    deviceWithoutName: "Ohne Namen",
    deviceStays: "Bleibt",
    deviceLeftOut: "Bleibt nicht",
    codesTitle: "Codes der Geräte, die Sie behalten",
    codesHint:
      "Öffnen Sie auf jedem Gerät, das Sie behalten möchten, „Backup & Sync“ und wählen Sie „%s“. Lesen Sie den Code von dessen Bildschirm ab, während Sie das Gerät selbst in der Hand halten, nie aus einer Nachricht oder einem Anruf. Der Code ist kein Passwort.",
    codeLabel: "Code eines Geräts, das Sie behalten",
    codeKeeps: "Das ist der Code von Gerät %d. Es bleibt.",
    codeRepeated: "Der Code von Gerät %d ist schon eingegeben.",
    problems: {
      mistyped:
        "Dieser Code ist noch nicht vollständig oder enthält einen Tippfehler. Vergleichen Sie ihn mit dem anderen Gerät.",
      unsupported:
        "Eine neuere Version der App hat diesen Code erstellt. Aktualisieren Sie die App auf diesem Gerät, um ihn zu verwenden.",
      not_in_list:
        "Kein Gerät in dieser Liste hat diesen Code. Zeigen Sie auf dem anderen Gerät einen neuen Code an und geben Sie diesen ein. Passt auch er nicht, steht das Gerät nicht in dieser Liste.",
      other_choice_waiting:
        "Ein früherer Versuch mit einer anderen Auswahl steht noch aus. Nur mit dieser Auswahl geht es weiter.",
      list_changed:
        "Die Geräteliste hat sich inzwischen geändert. Sehen Sie sich die neue Liste an und bestätigen Sie noch einmal.",
      too_many_devices:
        "Für so viele Geräte ist in der Liste kein Platz. Behalten Sie mindestens eines nicht.",
    },
    fixCodes:
      "Um fortzufahren, korrigieren oder löschen Sie jeden Code, der nicht passt.",
    continueLabel: "Weiter",
    working: "Dieses Gerät wird hinzugefügt. Lassen Sie die App geöffnet.",
    confirm: {
      question: "Dieses Gerät zum Konto hinzufügen?",
      replaced:
        "Das Tagebuch auf diesem Gerät geht verloren, mit allen Änderungen seit dem letzten Hochladen. An seine Stelle tritt das Tagebuch aus der Sicherung.",
      leavesOut:
        "Diese Geräte können Sicherungen mit dem neuen Schlüssel des Kontos nicht öffnen:",
      accept: "Gerät hinzufügen",
      acceptReplaced: "Tagebuch ersetzen",
      deviceAuthPrompt:
        "Bestätigen Sie, dass Sie es sind, um dieses Gerät zum Konto hinzuzufügen",
      failed:
        "Das hat nicht funktioniert, und es wurde nichts bestätigt. Bitte versuchen Sie es erneut.",
    },
    phraseHint:
      "Die Wiederherstellungsphrase fügt dieses Gerät zum Konto hinzu. Sie sehen vorher, was sich ändert, und vor Ihrer Bestätigung wird nichts ersetzt. Die Phrase wird weder gesendet noch gespeichert.",
    joined: {
      status: "Dieses Gerät gehört jetzt zum Konto und kann dessen Sicherung öffnen.",
      stillListed:
        "Diese Geräte haben Sie nicht behalten, sie stehen aber noch in der Liste und können die Sicherung öffnen:",
      otherBackup:
        "Das Tagebuch auf diesem Gerät beruht nicht auf der neuesten Sicherung des Kontos. Sie können diese Sicherung wiederherstellen. Sie ersetzt dann das Tagebuch hier.",
      doneLabel: "Verstanden",
    },
    ownCode: {
      openLabel: "Code dieses Geräts anzeigen",
      openHint:
        "Sie brauchen ihn, wenn Sie diesem Konto ein weiteres Gerät hinzufügen, damit dieses darin bleibt.",
      title: "Code dieses Geräts",
      intro:
        "Geben Sie diesen Code auf dem Gerät ein, das Sie hinzufügen. Dieses Gerät bleibt dann im Konto und kann dessen Sicherung weiter öffnen.",
      ownHands:
        "Lesen Sie den Code von diesem Bildschirm ab und halten Sie dabei beide Geräte selbst in der Hand. Senden Sie ihn niemandem. Geben Sie nie einen Code ein, der aus einer Nachricht oder einem Anruf stammt: Damit bliebe ein fremdes Gerät in Ihrem Konto.",
      noPassword: "Der Code ist kein Passwort und öffnet nichts.",
      newEachTime:
        "Bei jedem Öffnen dieses Bildschirms erscheint ein neuer Code. Geben Sie einen Code bis zum Ende ein und mischen Sie nicht zwei.",
      reading: "Code wird vorbereitet...",
      earlierList:
        "Der Server hat nicht geantwortet, daher gehört dieser Code zu der Liste, die dieses Gerät zuletzt kannte. Nimmt das andere Gerät ihn nicht an, öffnen Sie diesen Bildschirm erneut, wenn Sie online sind.",
      notListed:
        "Dieses Gerät steht nicht in der Geräteliste des Kontos und hat daher keinen Code. Gehen Sie zurück und laden Sie eine Sicherung hoch: Die App erstellt dann die erste oder fragt nach der Wiederherstellungsphrase.",
      changeWaiting:
        "Eine Änderung der Liste durch dieses Gerät steht noch aus. Gehen Sie zurück, laden Sie eine Sicherung hoch und zeigen Sie den Code dann erneut an.",
      failed: "Der Code konnte nicht erstellt werden. Bitte versuchen Sie es erneut.",
      againLabel: "Neuen Code anzeigen",
      closeLabel: "Schließen",
    },
  },
  fr: {
    title: "Ajouter cet appareil au compte ?",
    titleReplaced: "Le journal de cet appareil sera remplacé",
    readFirst: "Lisez ceci avant de confirmer.",
    diary: {
      replaced:
        "Le journal de cet appareil sera perdu. Celui de la sauvegarde du compte prendra sa place. Les entrées qui ne sont que sur cet appareil et les changements faits depuis son dernier envoi ne pourront pas être récupérés. Pour garder les jours notés seulement ici, annulez et exportez-les d'abord en JSON dans les réglages. Une fois l'appareil dans le compte, importez le fichier : il n'ajoute que les jours qui manquent alors au journal.",
      kept: "Le journal de cet appareil est conservé.",
      uploaded:
        "Le journal de cet appareil est conservé. Le compte n'a pas encore de sauvegarde, ce journal devient donc la première, maintenant ou lors de votre prochain envoi.",
    },
    leavesOut:
      "Le compte reçoit une nouvelle clé, et un appareil que vous ne gardez pas ne peut pas ouvrir les sauvegardes faites avec elle. C'est le cas de chaque appareil dont vous ne saisissez pas le code. Son journal y est conservé, et la phrase de récupération peut ajouter l'appareil de nouveau.",
    leavesOldPlace:
      "Cet appareil abandonne la place qu'il avait dans la liste des appareils d'un compte. S'il s'agissait d'un autre compte, seule la phrase de récupération de ce compte rouvrira sa sauvegarde ici.",
    waitingLeavesOut:
      "Une tentative précédente d'ajouter cet appareil peut encore atteindre le serveur, seul le même choix peut donc se poursuivre. Saisissez de nouveau les codes de tous les appareils sauf ceux-ci, qu'il ne garde pas :",
    waitingLeavesOutNobody:
      "Une tentative précédente d'ajouter cet appareil peut encore atteindre le serveur, seul le même choix peut donc se poursuivre. Il garde tous les appareils. Saisissez de nouveau les codes de tous les appareils de la liste.",
    devicesTitle: "Appareils de ce compte",
    nameHint:
      "Un nom est seulement ce qui a été saisi sur cet appareil. Il ne prouve pas à qui est l'appareil.",
    device: "Appareil %d",
    deviceName: "Nom : %s",
    deviceWithoutName: "Sans nom",
    deviceStays: "Reste",
    deviceLeftOut: "Ne restera pas",
    codesTitle: "Codes des appareils que vous gardez",
    codesHint:
      "Sur chaque appareil que vous voulez garder, ouvrez « Sauvegarde et sync » et choisissez « %s ». Lisez le code sur son écran en tenant vous-même l'appareil, jamais dans un message ni lors d'un appel. Le code n'est pas un mot de passe.",
    codeLabel: "Code d'un appareil que vous gardez",
    codeKeeps: "C'est le code de l'appareil %d. Il reste.",
    codeRepeated: "Le code de l'appareil %d est déjà saisi.",
    problems: {
      mistyped:
        "Ce code n'est pas encore complet ou contient une faute de frappe. Comparez-le avec l'autre appareil.",
      unsupported:
        "Une version plus récente de l'application a créé ce code. Mettez à jour l'application sur cet appareil pour l'utiliser.",
      not_in_list:
        "Aucun appareil de cette liste n'a ce code. Affichez un nouveau code sur l'autre appareil et saisissez-le. S'il ne convient pas non plus, cet appareil n'est pas dans cette liste.",
      other_choice_waiting:
        "Une tentative précédente avec un autre choix est encore en attente. Seul ce choix peut se poursuivre.",
      list_changed:
        "La liste des appareils a changé entre-temps. Regardez la nouvelle liste et confirmez de nouveau.",
      too_many_devices:
        "La liste n'a pas de place pour autant d'appareils. Renoncez à en garder au moins un.",
    },
    fixCodes: "Pour continuer, corrigez ou effacez chaque code qui ne convient pas.",
    continueLabel: "Continuer",
    working: "Ajout de cet appareil. Gardez l'application ouverte.",
    confirm: {
      question: "Ajouter cet appareil au compte ?",
      replaced:
        "Le journal de cet appareil sera perdu, avec tous les changements depuis son dernier envoi. Celui de la sauvegarde prendra sa place.",
      leavesOut:
        "Ces appareils n'ouvriront pas les sauvegardes faites avec la nouvelle clé du compte :",
      accept: "Ajouter l'appareil",
      acceptReplaced: "Remplacer le journal",
      deviceAuthPrompt: "Confirmez qu'il s'agit bien de vous pour ajouter cet appareil au compte",
      failed: "Cela n'a pas fonctionné et rien n'a été confirmé. Veuillez réessayer.",
    },
    phraseHint:
      "La phrase de récupération ajoute cet appareil au compte. Vous voyez d'abord ce qui change, et rien n'est remplacé avant votre confirmation. La phrase n'est ni envoyée ni enregistrée.",
    joined: {
      status: "Cet appareil fait maintenant partie du compte et peut ouvrir sa sauvegarde.",
      stillListed:
        "Vous n'avez pas gardé ces appareils, mais ils sont encore dans la liste et peuvent ouvrir la sauvegarde :",
      otherBackup:
        "Le journal de cet appareil n'est pas basé sur la sauvegarde la plus récente du compte. Vous pouvez restaurer cette sauvegarde. Elle remplacera alors le journal ici.",
      doneLabel: "Compris",
    },
    ownCode: {
      openLabel: "Afficher le code de cet appareil",
      openHint:
        "Il vous le faut quand vous ajoutez un autre appareil à ce compte, pour que celui-ci y reste.",
      title: "Code de cet appareil",
      intro:
        "Saisissez ce code sur l'appareil que vous ajoutez. Cet appareil reste alors dans le compte et peut toujours ouvrir sa sauvegarde.",
      ownHands:
        "Lisez le code sur cet écran, en tenant vous-même les deux appareils. Ne l'envoyez à personne. Ne saisissez jamais un code reçu dans un message ou lors d'un appel : il garderait l'appareil de quelqu'un d'autre dans votre compte.",
      noPassword: "Le code n'est pas un mot de passe et n'ouvre rien.",
      newEachTime:
        "Un nouveau code apparaît à chaque ouverture de cet écran. Saisissez un code jusqu'au bout et n'en mélangez pas deux.",
      reading: "Préparation du code...",
      earlierList:
        "Le serveur n'a pas répondu, ce code correspond donc à la dernière liste connue de cet appareil. Si l'autre appareil ne l'accepte pas, rouvrez cet écran une fois en ligne.",
      notListed:
        "Cet appareil n'est pas dans la liste des appareils du compte, il n'a donc pas de code. Revenez en arrière et envoyez une sauvegarde : l'application crée alors la première ou demande la phrase de récupération.",
      changeWaiting:
        "Un changement de la liste fait par cet appareil est encore en attente. Revenez en arrière, envoyez une sauvegarde, puis affichez de nouveau le code.",
      failed: "Le code n'a pas pu être créé. Veuillez réessayer.",
      againLabel: "Afficher un nouveau code",
      closeLabel: "Fermer",
    },
  },
  it: {
    title: "Aggiungere questo dispositivo all'account?",
    titleReplaced: "Il diario su questo dispositivo verrà sostituito",
    readFirst: "Leggi prima di confermare.",
    diary: {
      replaced:
        "Il diario su questo dispositivo andrà perso. Al suo posto ci sarà quello del backup dell'account. Le voci presenti solo su questo dispositivo e le modifiche fatte dopo l'ultimo caricamento non si possono recuperare. Per conservare i giorni registrati solo qui, annulla ed esportali prima come JSON nelle Impostazioni. Quando il dispositivo sarà nell'account, importa il file: aggiunge solo i giorni che allora mancano nel diario.",
      kept: "Il diario su questo dispositivo resta.",
      uploaded:
        "Il diario su questo dispositivo resta. L'account non ha ancora un backup, quindi questo diario diventa il primo, ora o con il prossimo caricamento.",
    },
    leavesOut:
      "L'account riceve una nuova chiave, e un dispositivo che escludi non può aprire i backup creati con quella. Viene escluso ogni dispositivo di cui non inserisci il codice. Il suo diario resta lì, e la frase di recupero può aggiungere di nuovo il dispositivo.",
    leavesOldPlace:
      "Questo dispositivo lascia il posto che aveva nell'elenco dei dispositivi di un account. Se era un altro account, qui solo la frase di recupero di quell'account riaprirà il suo backup.",
    waitingLeavesOut:
      "Un tentativo precedente di aggiungere questo dispositivo può ancora arrivare al server, quindi si può continuare solo con la stessa scelta. Inserisci di nuovo i codici di tutti i dispositivi tranne questi, che esclude:",
    waitingLeavesOutNobody:
      "Un tentativo precedente di aggiungere questo dispositivo può ancora arrivare al server, quindi si può continuare solo con la stessa scelta. Non esclude nessun dispositivo. Inserisci di nuovo i codici di tutti i dispositivi dell'elenco.",
    devicesTitle: "Dispositivi di questo account",
    nameHint:
      "Un nome è solo ciò che è stato scritto su quel dispositivo. Non dimostra di chi sia.",
    device: "Dispositivo %d",
    deviceName: "Nome: %s",
    deviceWithoutName: "Senza nome",
    deviceStays: "Resta",
    deviceLeftOut: "Verrà escluso",
    codesTitle: "Codici dei dispositivi che tieni",
    codesHint:
      "Su ogni dispositivo che vuoi tenere apri «Backup & sync» e scegli «%s». Leggi il codice dal suo schermo tenendo tu quel dispositivo in mano, mai da un messaggio o da una telefonata. Il codice non è una password.",
    codeLabel: "Codice di un dispositivo che tieni",
    codeKeeps: "È il codice del dispositivo %d. Resta.",
    codeRepeated: "Il codice del dispositivo %d è già inserito.",
    problems: {
      mistyped:
        "Questo codice non è ancora completo o contiene un errore. Confrontalo con l'altro dispositivo.",
      unsupported:
        "Questo codice è stato creato da una versione più recente dell'app. Aggiorna l'app su questo dispositivo per usarlo.",
      not_in_list:
        "Nessun dispositivo di questo elenco ha questo codice. Mostra un nuovo codice sull'altro dispositivo e inserisci quello. Se non va bene nemmeno quello, il dispositivo non è in questo elenco.",
      other_choice_waiting:
        "Un tentativo precedente con un'altra scelta è ancora in attesa. Si può continuare solo con quella scelta.",
      list_changed:
        "Nel frattempo l'elenco dei dispositivi è cambiato. Guarda il nuovo elenco e conferma di nuovo.",
      too_many_devices:
        "Nell'elenco non c'è posto per così tanti dispositivi. Escludine almeno uno.",
    },
    fixCodes: "Per continuare, correggi o cancella ogni codice che non va bene.",
    continueLabel: "Continua",
    working: "Aggiunta di questo dispositivo in corso. Tieni aperta l'app.",
    confirm: {
      question: "Aggiungere questo dispositivo all'account?",
      replaced:
        "Il diario su questo dispositivo andrà perso, con tutte le modifiche dopo l'ultimo caricamento. Al suo posto ci sarà quello del backup.",
      leavesOut: "Questi dispositivi non apriranno i backup creati con la nuova chiave dell'account:",
      accept: "Aggiungi dispositivo",
      acceptReplaced: "Sostituisci il diario",
      deviceAuthPrompt: "Conferma che sei tu per aggiungere questo dispositivo all'account",
      failed: "Non ha funzionato e non è stato confermato nulla. Riprova.",
    },
    phraseHint:
      "La frase di recupero aggiunge questo dispositivo all'account. Prima vedi che cosa cambia, e nulla viene sostituito finché non confermi. La frase non viene inviata né salvata.",
    joined: {
      status: "Questo dispositivo ora fa parte dell'account e può aprirne il backup.",
      stillListed:
        "Non hai tenuto questi dispositivi, ma sono ancora nell'elenco e possono aprire il backup:",
      otherBackup:
        "Il diario su questo dispositivo non si basa sul backup più recente dell'account. Puoi ripristinare quel backup. In quel caso sostituirà il diario qui.",
      doneLabel: "Ho capito",
    },
    ownCode: {
      openLabel: "Mostra il codice di questo dispositivo",
      openHint:
        "Ti serve quando aggiungi un altro dispositivo a questo account, perché questo ci resti.",
      title: "Codice di questo dispositivo",
      intro:
        "Inserisci questo codice sul dispositivo che stai aggiungendo. Così questo dispositivo resta nell'account e può ancora aprirne il backup.",
      ownHands:
        "Leggi il codice da questo schermo, tenendo tu in mano entrambi i dispositivi. Non inviarlo a nessuno. Non inserire mai un codice arrivato con un messaggio o una telefonata: terrebbe nel tuo account il dispositivo di qualcun altro.",
      noPassword: "Il codice non è una password e non apre nulla.",
      newEachTime:
        "Ogni volta che si apre questa schermata compare un nuovo codice. Inseriscine uno fino in fondo e non mescolarne due.",
      reading: "Preparazione del codice...",
      earlierList:
        "Il server non ha risposto, quindi questo codice si riferisce all'ultimo elenco noto a questo dispositivo. Se l'altro dispositivo non lo accetta, riapri questa schermata quando hai di nuovo la connessione.",
      notListed:
        "Questo dispositivo non è nell'elenco dei dispositivi dell'account, quindi non ha un codice. Torna indietro e carica un backup: l'app creerà il primo o chiederà la frase di recupero.",
      changeWaiting:
        "Una modifica dell'elenco fatta da questo dispositivo è ancora in attesa. Torna indietro, carica un backup e poi mostra di nuovo il codice.",
      failed: "Non è stato possibile creare il codice. Riprova.",
      againLabel: "Mostra un nuovo codice",
      closeLabel: "Chiudi",
    },
  },
  da: {
    title: "Føj denne enhed til kontoen?",
    titleReplaced: "Dagbogen på denne enhed bliver erstattet",
    readFirst: "Læs dette, før du bekræfter.",
    diary: {
      replaced:
        "Dagbogen på denne enhed går tabt. Dagbogen fra kontoens backup træder i stedet. Registreringer, som kun findes på denne enhed, og ændringer siden sidste upload kan ikke gendannes. Vil du beholde dage, der kun er registreret her, så annullér, og eksportér dem først som JSON i Indstillinger. Importér filen, når enheden er med i kontoen: den tilføjer kun de dage, som dagbogen da mangler.",
      kept: "Dagbogen på denne enhed bevares.",
      uploaded:
        "Dagbogen på denne enhed bevares. Kontoen har endnu ingen backup, så denne dagbog bliver den første, nu eller ved din næste upload.",
    },
    leavesOut:
      "Kontoen får en ny nøgle, og en enhed, du ikke beholder, kan ikke åbne backupper, der laves med den. Det gælder hver enhed, hvis kode du ikke indtaster. Dagbogen på den bevares, og gendannelsesfrasen kan tilføje enheden igen.",
    leavesOldPlace:
      "Denne enhed opgiver den plads, den havde på listen over en kontos enheder. Var det en anden konto, er det her kun den kontos gendannelsesfrase, der åbner dens backup igen.",
    waitingLeavesOut:
      "Et tidligere forsøg på at tilføje denne enhed kan stadig nå serveren, så kun det samme valg kan fortsætte. Indtast koderne til alle enheder igen undtagen disse, som det ikke beholder:",
    waitingLeavesOutNobody:
      "Et tidligere forsøg på at tilføje denne enhed kan stadig nå serveren, så kun det samme valg kan fortsætte. Det beholder alle enheder. Indtast koderne til alle enheder på listen igen.",
    devicesTitle: "Enheder på denne konto",
    nameHint:
      "Et navn er kun det, der blev skrevet på enheden. Det beviser ikke, hvis enhed det er.",
    device: "Enhed %d",
    deviceName: "Navn: %s",
    deviceWithoutName: "Uden navn",
    deviceStays: "Beholdes",
    deviceLeftOut: "Beholdes ikke",
    codesTitle: "Koder til de enheder, du beholder",
    codesHint:
      "Åbn “Backup og synkronisering” på hver enhed, du vil beholde, og vælg “%s”. Læs koden på dens skærm, mens du selv har enheden i hånden, aldrig fra en besked eller et opkald. Koden er ikke en adgangskode.",
    codeLabel: "Kode til en enhed, du beholder",
    codeKeeps: "Det er koden til enhed %d. Den beholdes.",
    codeRepeated: "Koden til enhed %d er allerede indtastet.",
    problems: {
      mistyped:
        "Koden er ikke fuldstændig endnu, eller der er en tastefejl. Sammenlign den med den anden enhed.",
      unsupported:
        "En nyere version af appen har lavet denne kode. Opdater appen på denne enhed for at bruge den.",
      not_in_list:
        "Ingen enhed på listen har denne kode. Vis en ny kode på den anden enhed, og indtast den. Hvis den heller ikke passer, er enheden ikke på denne liste.",
      other_choice_waiting:
        "Et tidligere forsøg med et andet valg venter stadig. Kun det valg kan fortsætte.",
      list_changed:
        "Listen over enheder er ændret i mellemtiden. Se den nye liste, og bekræft igen.",
      too_many_devices:
        "Der er ikke plads til så mange enheder på listen. Undlad at beholde mindst én.",
    },
    fixCodes: "Ret eller slet hver kode, der ikke passer, for at fortsætte.",
    continueLabel: "Fortsæt",
    working: "Tilføjer denne enhed. Hold appen åben.",
    confirm: {
      question: "Føj denne enhed til kontoen?",
      replaced:
        "Dagbogen på denne enhed går tabt med alle ændringer siden sidste upload. Dagbogen fra backuppen træder i stedet.",
      leavesOut: "Disse enheder kan ikke åbne backupper, der laves med kontoens nye nøgle:",
      accept: "Tilføj enheden",
      acceptReplaced: "Erstat dagbogen",
      deviceAuthPrompt: "Bekræft, at det er dig, for at føje denne enhed til kontoen",
      failed: "Det lykkedes ikke, og intet blev bekræftet. Prøv igen.",
    },
    phraseHint:
      "Gendannelsesfrasen føjer denne enhed til kontoen. Du ser først, hvad der ændres, og intet erstattes, før du bekræfter. Frasen bliver hverken sendt eller gemt.",
    joined: {
      status: "Denne enhed hører nu til kontoen og kan åbne dens backup.",
      stillListed:
        "Du beholdt ikke disse enheder, men de er stadig på listen og kan åbne backuppen:",
      otherBackup:
        "Dagbogen på denne enhed bygger ikke på kontoens nyeste backup. Du kan gendanne den backup. Den erstatter så dagbogen her.",
      doneLabel: "Forstået",
    },
    ownCode: {
      openLabel: "Vis denne enheds kode",
      openHint:
        "Du skal bruge den, når du føjer en anden enhed til kontoen, så denne bliver på den.",
      title: "Denne enheds kode",
      intro:
        "Indtast koden på den enhed, du tilføjer. Så bliver denne enhed på kontoen og kan stadig åbne dens backup.",
      ownHands:
        "Læs koden på denne skærm, mens du selv har begge enheder i hånden. Send den ikke til nogen. Indtast aldrig en kode fra en besked eller et opkald: Den ville beholde en andens enhed på din konto.",
      noPassword: "Koden er ikke en adgangskode og åbner intet.",
      newEachTime:
        "Der kommer en ny kode, hver gang denne skærm åbnes. Indtast én kode helt til ende, og bland ikke to.",
      reading: "Forbereder koden...",
      earlierList:
        "Serveren svarede ikke, så koden hører til den liste, denne enhed sidst kendte. Hvis den anden enhed ikke godtager den, så åbn denne skærm igen, når du er online.",
      notListed:
        "Denne enhed er ikke på listen over kontoens enheder, så den har ingen kode. Gå tilbage, og upload en backup: Så laver appen den første eller beder om gendannelsesfrasen.",
      changeWaiting:
        "En ændring af listen fra denne enhed venter stadig. Gå tilbage, upload en backup, og vis så koden igen.",
      failed: "Koden kunne ikke laves. Prøv igen.",
      againLabel: "Vis en ny kode",
      closeLabel: "Luk",
    },
  },
  ms: {
    title: "Tambah peranti ini pada akaun?",
    titleReplaced: "Diari pada peranti ini akan digantikan",
    readFirst: "Baca ini sebelum anda mengesahkan.",
    diary: {
      replaced:
        "Diari pada peranti ini akan hilang. Diari daripada sandaran akaun mengambil tempatnya. Catatan yang hanya ada pada peranti ini dan perubahan selepas muat naik terakhirnya tidak dapat dipulihkan. Untuk menyimpan hari yang hanya direkodkan di sini, batalkan dan eksport dahulu sebagai JSON dalam Tetapan. Setelah peranti berada dalam akaun, import fail itu: ia hanya menambah hari yang belum ada dalam diari ketika itu.",
      kept: "Diari pada peranti ini kekal.",
      uploaded:
        "Diari pada peranti ini kekal. Akaun belum mempunyai sandaran, jadi diari ini menjadi yang pertama, sekarang atau semasa muat naik anda yang seterusnya.",
    },
    leavesOut:
      "Akaun mendapat kunci baharu, dan peranti yang tidak anda kekalkan tidak dapat membuka sandaran yang dibuat dengannya. Ini termasuk setiap peranti yang kodnya tidak anda masukkan. Diari padanya kekal, dan frasa pemulihan boleh menambah peranti itu semula.",
    leavesOldPlace:
      "Peranti ini melepaskan tempatnya dalam senarai peranti sebuah akaun. Jika itu akaun lain, hanya frasa pemulihan akaun itu dapat membuka sandarannya semula di sini.",
    waitingLeavesOut:
      "Percubaan terdahulu untuk menambah peranti ini masih boleh sampai ke pelayan, jadi hanya pilihan yang sama boleh diteruskan. Masukkan semula kod semua peranti kecuali yang berikut, yang tidak dikekalkan oleh pilihan itu:",
    waitingLeavesOutNobody:
      "Percubaan terdahulu untuk menambah peranti ini masih boleh sampai ke pelayan, jadi hanya pilihan yang sama boleh diteruskan. Pilihan itu mengekalkan semua peranti. Masukkan semula kod semua peranti dalam senarai.",
    devicesTitle: "Peranti dalam akaun ini",
    nameHint:
      "Nama hanyalah apa yang ditaip pada peranti itu. Ia tidak membuktikan peranti itu milik siapa.",
    device: "Peranti %d",
    deviceName: "Nama: %s",
    deviceWithoutName: "Tiada nama",
    deviceStays: "Kekal",
    deviceLeftOut: "Tidak akan kekal",
    codesTitle: "Kod peranti yang anda kekalkan",
    codesHint:
      "Pada setiap peranti yang ingin anda kekalkan, buka “Sandaran & segerak” dan pilih “%s”. Baca kod daripada skrinnya semasa peranti itu berada di tangan anda sendiri, jangan sekali-kali daripada mesej atau panggilan. Kod itu bukan kata laluan.",
    codeLabel: "Kod peranti yang anda kekalkan",
    codeKeeps: "Ini kod peranti %d. Ia kekal.",
    codeRepeated: "Kod peranti %d sudah dimasukkan.",
    problems: {
      mistyped:
        "Kod ini belum lengkap atau tersilap taip. Bandingkan dengan peranti yang satu lagi.",
      unsupported:
        "Versi aplikasi yang lebih baharu membuat kod ini. Kemas kini aplikasi pada peranti ini untuk menggunakannya.",
      not_in_list:
        "Tiada peranti dalam senarai ini mempunyai kod ini. Paparkan kod baharu pada peranti yang satu lagi dan masukkan kod itu. Jika masih tidak sepadan, peranti itu tiada dalam senarai ini.",
      other_choice_waiting:
        "Percubaan terdahulu dengan pilihan lain masih menunggu. Hanya pilihan itu boleh diteruskan.",
      list_changed:
        "Senarai peranti telah berubah sementara itu. Lihat senarai baharu dan sahkan sekali lagi.",
      too_many_devices:
        "Senarai tidak mempunyai ruang untuk peranti sebanyak ini. Jangan kekalkan sekurang-kurangnya satu.",
    },
    fixCodes: "Untuk meneruskan, betulkan atau padamkan setiap kod yang tidak sepadan.",
    continueLabel: "Teruskan",
    working: "Menambah peranti ini. Biarkan aplikasi terbuka.",
    confirm: {
      question: "Tambah peranti ini pada akaun?",
      replaced:
        "Diari pada peranti ini akan hilang, bersama semua perubahan selepas muat naik terakhirnya. Diari daripada sandaran mengambil tempatnya.",
      leavesOut: "Peranti ini tidak dapat membuka sandaran yang dibuat dengan kunci baharu akaun:",
      accept: "Tambah peranti ini",
      acceptReplaced: "Gantikan diari",
      deviceAuthPrompt: "Sahkan ini anda untuk menambah peranti ini pada akaun",
      failed: "Tidak berjaya, dan tiada apa-apa disahkan. Sila cuba lagi.",
    },
    phraseHint:
      "Frasa pemulihan menambah peranti ini pada akaun. Anda melihat dahulu apa yang berubah, dan tiada apa-apa digantikan sebelum anda mengesahkan. Frasa tidak dihantar atau disimpan.",
    joined: {
      status: "Peranti ini kini sebahagian daripada akaun dan dapat membuka sandarannya.",
      stillListed:
        "Anda tidak mengekalkan peranti ini, tetapi ia masih dalam senarai dan dapat membuka sandaran:",
      otherBackup:
        "Diari pada peranti ini tidak berdasarkan sandaran terbaharu akaun. Anda boleh memulihkan sandaran itu. Ia kemudian menggantikan diari di sini.",
      doneLabel: "Faham",
    },
    ownCode: {
      openLabel: "Paparkan kod peranti ini",
      openHint:
        "Anda memerlukannya apabila menambah peranti lain pada akaun ini, supaya peranti ini kekal di dalamnya.",
      title: "Kod peranti ini",
      intro:
        "Masukkan kod ini pada peranti yang sedang anda tambah. Peranti ini kemudian kekal dalam akaun dan masih dapat membuka sandarannya.",
      ownHands:
        "Baca kod daripada skrin ini, dengan kedua-dua peranti di tangan anda sendiri. Jangan hantar kepada sesiapa. Jangan sekali-kali masukkan kod daripada mesej atau panggilan: ia akan mengekalkan peranti orang lain dalam akaun anda.",
      noPassword: "Kod ini bukan kata laluan dan tidak membuka apa-apa.",
      newEachTime:
        "Kod baharu muncul setiap kali skrin ini dibuka. Masukkan satu kod hingga selesai dan jangan campurkan dua kod.",
      reading: "Menyediakan kod...",
      earlierList:
        "Pelayan tidak menjawab, jadi kod ini merujuk kepada senarai terakhir yang diketahui peranti ini. Jika peranti yang satu lagi tidak menerimanya, buka skrin ini semula apabila anda dalam talian.",
      notListed:
        "Peranti ini tiada dalam senarai peranti akaun, jadi ia tidak mempunyai kod. Kembali dan muat naik sandaran: aplikasi kemudian membuat yang pertama atau meminta frasa pemulihan.",
      changeWaiting:
        "Perubahan senarai yang dibuat oleh peranti ini masih menunggu. Kembali dan muat naik sandaran, kemudian paparkan kod semula.",
      failed: "Kod tidak dapat dibuat. Sila cuba lagi.",
      againLabel: "Paparkan kod baharu",
      closeLabel: "Tutup",
    },
  },
};

export function getJoinAccountCopy(language: InterfaceLanguage): JoinAccountCopy {
  return STRINGS[language];
}
