import type { InterfaceLanguage } from "../models/profile";

export type PrivacyNoticeSectionCopy = {
  title: string;
  body: string;
};

export type PrivacyNoticeCopy = {
  title: string;
  subtitle: string;
  backLabel: string;
  revisionLabel: string;
  sections: {
    onDevice: PrivacyNoticeSectionCopy;
    noTracking: PrivacyNoticeSectionCopy;
    leavesDevice: PrivacyNoticeSectionCopy;
    storePurchase: PrivacyNoticeSectionCopy;
    exports: PrivacyNoticeSectionCopy;
    rights: PrivacyNoticeSectionCopy;
    retention: PrivacyNoticeSectionCopy;
    predictions: PrivacyNoticeSectionCopy;
    contact: PrivacyNoticeSectionCopy;
  };
  policyLink: {
    title: string;
    hint: string;
    actionLabel: string;
    unavailable: string;
  };
};

const privacyCopyEn: PrivacyNoticeCopy = {
  title: "Privacy notice",
  subtitle:
    "What Ovumcy stores, what never leaves this device, and the choices you control.",
  backLabel: "Back",
  revisionLabel: "Last updated",
  sections: {
    onDevice: {
      title: "Your data stays on this device",
      body: "Cycle history, daily logs, symptoms, and your profile are stored in an encrypted database on this device. The encryption key lives in the device secure store and never leaves it. Tracking, predictions, statistics, and export work with no account and no network connection. Without sync or Ovumcy Cloud your data stays on this device, and the developer receives none of it. If you use pregnancy mode, pregnancy and postpartum entries, including the feeding status you note after a birth, are stored the same way and are never shared with a partner.",
    },
    noTracking: {
      title: "No tracking, no ads, no profiling",
      body: "Ovumcy contains no analytics, no advertising components, and no hidden telemetry. Ovumcy reports nothing about how you use the app, and your health data is never sold or shared for advertising. One third-party component is disclosed separately: Google Play's billing, described under “Buying through Google Play”.",
    },
    leavesDevice: {
      title: "When data leaves this device",
      body: "Only through an optional feature you turn on yourself, and only after this device has encrypted it. Encrypted backup and sync uploads records the server cannot read. The sync server can see technical details, among them each device's ID, the name you give it, when it was added and last connected, and the times of your sign-ins. It keeps a device's entry until you remove the device or the account is deleted. An Ovumcy Cloud account holds your login, two-factor settings, subscription state, and partner invitations — never readable health data. Partner sharing creates an encrypted extract for the person you invite, at the access level you choose, and you can revoke it at any time.",
    },
    storePurchase: {
      title: "Buying through Google Play",
      body: "Pregnancy mode is bought through Google Play. To show the price and to complete or restore a purchase, Google's billing component runs inside the app. It starts only when the app needs to know whether pregnancy mode is unlocked — after you log a positive pregnancy test, or on Android when you open pregnancy mode or its purchase screen, or end a pregnancy with a birth or open pregnancy settings in the weeks after one, when the app checks whether postpartum tracking can start, or choose to start postpartum tracking from a birth date. It also starts when you open the step for choosing an Ovumcy Cloud plan, which is bought through Google Play too, and at app start only while a cloud plan bought there has not yet been handed over to your Ovumcy Cloud account or a purchase of pregnancy mode started on this device is not yet confirmed. If you never do any of this, it never runs. It is Google's code: it exchanges purchase details with Google Play and may send Google technical diagnostics about its own operation. Ovumcy passes it none of your health data and keeps no record of the purchase itself. A cloud plan purchase is handed over to your Ovumcy Cloud account, which confirms it with Google; the app keeps only a note that this handover is still owed. For pregnancy mode it keeps only a note that a purchase was started, until the purchase is confirmed.",
    },
    exports: {
      title: "Exports and files you create",
      body: "CSV, JSON, and doctor-PDF exports are written to a temporary area, handed to the app you pick, and deleted afterwards. Once a file leaves Ovumcy through sharing or saving, it is outside the app's protection — treat it like any other medical document.",
    },
    rights: {
      title: "Your rights",
      body: "You can review and correct every record in the app, export your data in machine-readable CSV or JSON, erase all local data, and delete an Ovumcy Cloud account together with its server-side data. Under the GDPR these are the rights of access, rectification, portability, restriction, and erasure. For anything the in-app controls cannot do, contact us.",
    },
    retention: {
      title: "How long data is kept",
      body: "Local records are kept until you delete them — Ovumcy never removes them on a schedule. If you use Ovumcy Cloud, deleting your account erases the server-side data, and when a subscription lapses the encrypted server copy is purged after a limited retention period.",
    },
    predictions: {
      title: "Predictions",
      body: "Predictions are statistics calculated on this device from the days you logged. They are estimates, never medical advice and never a method of contraception, and they are not used to make automated decisions about you.",
    },
    contact: {
      title: "Who is responsible",
      body: "The controller is Maksim Kapranov, an individual developer in Belgrade, Serbia. Ovumcy is source-available under the PolyForm Noncommercial License 1.0.0. For privacy questions or requests, write to support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Full privacy policy",
    hint: "The complete policy is published on the website.",
    actionLabel: "Open ovumcy.com/privacy",
    unavailable:
      "This device cannot open the link right now. Visit ovumcy.com/privacy in a browser.",
  },
};

const privacyCopyDe: PrivacyNoticeCopy = {
  title: "Datenschutzhinweis",
  subtitle:
    "Was Ovumcy speichert, was dieses Gerät nie verlässt und worüber Sie entscheiden.",
  backLabel: "Zurück",
  revisionLabel: "Zuletzt aktualisiert",
  sections: {
    onDevice: {
      title: "Ihre Daten bleiben auf diesem Gerät",
      body: "Zyklusverlauf, Tageseinträge, Symptome und Ihr Profil liegen in einer verschlüsselten Datenbank auf diesem Gerät. Der Schlüssel liegt im sicheren Speicher des Geräts und verlässt ihn nie. Tracking, Prognosen, Statistiken und Export funktionieren ohne Konto und ohne Netzverbindung. Ohne Synchronisierung oder Ovumcy Cloud bleiben Ihre Daten auf diesem Gerät, und der Entwickler erhält nichts davon. Wenn Sie den Schwangerschaftsmodus nutzen, werden Schwangerschafts- und Wochenbetteinträge, auch der nach der Geburt eingetragene Stillstatus, genauso gespeichert und nie mit einer Partnerperson geteilt.",
    },
    noTracking: {
      title: "Kein Tracking, keine Werbung, kein Profiling",
      body: "Ovumcy enthält keine Analyse-Werkzeuge, keine Werbekomponenten und keine verdeckte Telemetrie. Ovumcy meldet nichts über Ihre Nutzung der App, und Ihre Gesundheitsdaten werden niemals verkauft oder für Werbung weitergegeben. Eine Komponente eines Drittanbieters wird gesondert offengelegt: die Abrechnung von Google Play, beschrieben unter „Kauf über Google Play“.",
    },
    leavesDevice: {
      title: "Wann Daten dieses Gerät verlassen",
      body: "Nur über eine optionale Funktion, die Sie selbst einschalten, und erst nachdem dieses Gerät die Daten verschlüsselt hat. Verschlüsselte Sicherung und Synchronisierung lädt Einträge hoch, die der Server nicht lesen kann. Sichtbar sind für den Sync-Server technische Angaben, darunter die Kennung jedes Geräts, der Name, den Sie ihm geben, wann es hinzugefügt wurde und sich zuletzt verbunden hat, und die Zeiten Ihrer Anmeldungen. Der Eintrag eines Geräts bleibt gespeichert, bis Sie das Gerät entfernen oder das Konto gelöscht wird. Ein Ovumcy-Cloud-Konto enthält Ihren Login, die Zwei-Faktor-Einstellungen, den Abostatus und Partner-Einladungen — nie lesbare Gesundheitsdaten. Die Partnerfreigabe erzeugt einen verschlüsselten Auszug für die eingeladene Person, auf der von Ihnen gewählten Zugriffsstufe, und Sie können sie jederzeit widerrufen.",
    },
    storePurchase: {
      title: "Kauf über Google Play",
      body: "Der Schwangerschaftsmodus wird über Google Play gekauft. Um den Preis anzuzeigen und einen Kauf abzuschließen oder wiederherzustellen, läuft in der App die Abrechnungskomponente von Google. Sie startet nur, wenn die App wissen muss, ob der Schwangerschaftsmodus freigeschaltet ist — nachdem Sie einen positiven Schwangerschaftstest eingetragen haben oder wenn Sie auf Android den Schwangerschaftsmodus oder dessen Kaufbildschirm öffnen oder eine Schwangerschaft mit einer Geburt beenden bzw. in den Wochen danach die Schwangerschaftseinstellungen öffnen, wenn die App prüft, ob das Wochenbett-Tracking starten kann, oder das Wochenbett-Tracking mit einem Geburtsdatum starten möchten. Sie startet außerdem, wenn Sie den Schritt zur Wahl eines Ovumcy-Cloud-Tarifs öffnen, der ebenfalls über Google Play gekauft wird, und beim App-Start nur, solange ein dort gekaufter Cloud-Tarif noch nicht an Ihr Ovumcy-Cloud-Konto übergeben wurde oder ein auf diesem Gerät begonnener Kauf des Schwangerschaftsmodus noch nicht bestätigt ist. Tun Sie nichts davon, läuft sie nie. Es ist Code von Google: Er tauscht Kaufdaten mit Google Play aus und kann technische Diagnosedaten über seinen eigenen Betrieb an Google senden. Ovumcy übergibt ihm keine Ihrer Gesundheitsdaten und speichert selbst nichts über den Kauf. Der Kauf eines Cloud-Tarifs wird an Ihr Ovumcy-Cloud-Konto übergeben, das ihn bei Google bestätigt; die App merkt sich nur, dass diese Übergabe noch aussteht. Beim Schwangerschaftsmodus merkt sie sich nur, dass ein Kauf begonnen wurde, bis er bestätigt ist.",
    },
    exports: {
      title: "Exporte und erzeugte Dateien",
      body: "CSV-, JSON- und Arzt-PDF-Exporte werden in einen temporären Bereich geschrieben, an die von Ihnen gewählte App übergeben und danach gelöscht. Sobald eine Datei Ovumcy durch Teilen oder Speichern verlässt, liegt sie außerhalb des Schutzes der App — behandeln Sie sie wie jedes andere medizinische Dokument.",
    },
    rights: {
      title: "Ihre Rechte",
      body: "Sie können jeden Eintrag in der App einsehen und korrigieren, Ihre Daten maschinenlesbar als CSV oder JSON exportieren, alle lokalen Daten löschen und ein Ovumcy-Cloud-Konto samt serverseitiger Daten entfernen. Nach der DSGVO sind das die Rechte auf Auskunft, Berichtigung, Datenübertragbarkeit, Einschränkung und Löschung. Für alles, was die Bedienelemente in der App nicht abdecken, schreiben Sie uns.",
    },
    retention: {
      title: "Wie lange Daten gespeichert bleiben",
      body: "Lokale Einträge bleiben, bis Sie sie löschen — Ovumcy entfernt sie nie automatisch nach Zeitplan. Wenn Sie Ovumcy Cloud nutzen, löscht das Entfernen Ihres Kontos die serverseitigen Daten; läuft ein Abo aus, wird die verschlüsselte Serverkopie nach einer begrenzten Aufbewahrungsfrist gelöscht.",
    },
    predictions: {
      title: "Prognosen",
      body: "Prognosen sind Statistiken, die auf diesem Gerät aus Ihren erfassten Tagen berechnet werden. Sie sind Schätzungen, keine medizinische Beratung und keine Verhütungsmethode, und sie dienen nicht dazu, automatisierte Entscheidungen über Sie zu treffen.",
    },
    contact: {
      title: "Wer verantwortlich ist",
      body: "Verantwortlicher ist Maksim Kapranov, ein einzelner Entwickler in Belgrad, Serbien. Der Quellcode von Ovumcy ist unter der PolyForm Noncommercial License 1.0.0 einsehbar. Bei Fragen oder Anliegen zum Datenschutz schreiben Sie an support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Vollständige Datenschutzerklärung",
    hint: "Die vollständige Erklärung ist auf der Website veröffentlicht.",
    actionLabel: "ovumcy.com/privacy öffnen",
    unavailable:
      "Dieses Gerät kann den Link gerade nicht öffnen. Rufen Sie ovumcy.com/privacy im Browser auf.",
  },
};

const privacyCopyFr: PrivacyNoticeCopy = {
  title: "Avis de confidentialité",
  subtitle:
    "Ce qu'Ovumcy enregistre, ce qui ne quitte jamais cet appareil et ce que vous contrôlez.",
  backLabel: "Retour",
  revisionLabel: "Dernière mise à jour",
  sections: {
    onDevice: {
      title: "Vos données restent sur cet appareil",
      body: "L'historique des cycles, les journaux quotidiens, les symptômes et votre profil sont stockés dans une base de données chiffrée sur cet appareil. La clé de chiffrement réside dans le stockage sécurisé de l'appareil et n'en sort jamais. Le suivi, les prévisions, les statistiques et l'export fonctionnent sans compte ni connexion réseau. Sans synchronisation ni Ovumcy Cloud, vos données restent sur cet appareil et le développeur n'en reçoit aucune. Si vous utilisez le mode grossesse, les entrées de grossesse et de post-partum, y compris le mode d'alimentation noté après la naissance, sont stockées de la même façon et ne sont jamais partagées avec un ou une partenaire.",
    },
    noTracking: {
      title: "Aucun pistage, aucune publicité, aucun profilage",
      body: "Ovumcy ne contient ni outils d'analyse, ni composants publicitaires, ni télémétrie cachée. Ovumcy ne transmet rien de votre utilisation de l'application, et vos données de santé ne sont jamais vendues ni partagées à des fins publicitaires. Un composant tiers est présenté à part : la facturation de Google Play, décrite dans « Achat via Google Play ».",
    },
    leavesDevice: {
      title: "Quand des données quittent cet appareil",
      body: "Uniquement via une fonction optionnelle que vous activez vous-même, et seulement après chiffrement par cet appareil. La sauvegarde et la synchronisation chiffrées envoient des enregistrements que le serveur ne peut pas lire. Le serveur de synchronisation voit des données techniques, dont l'identifiant de chaque appareil, le nom que vous lui donnez, la date et l'heure de son ajout et de sa dernière connexion, ainsi que celles de vos connexions au compte. Il conserve l'entrée d'un appareil jusqu'à ce que vous le retiriez ou que le compte soit supprimé. Un compte Ovumcy Cloud contient votre identifiant, vos réglages de double authentification, l'état de votre abonnement et les invitations de partenaire — jamais de données de santé lisibles. Le partage avec un partenaire crée un extrait chiffré pour la personne invitée, au niveau d'accès que vous choisissez, et vous pouvez le révoquer à tout moment.",
    },
    storePurchase: {
      title: "Achat via Google Play",
      body: "Le mode grossesse s'achète via Google Play. Pour afficher le prix et finaliser ou restaurer un achat, le composant de facturation de Google s'exécute dans l'application. Il ne démarre que lorsque l'application doit savoir si le mode grossesse est débloqué — après l'enregistrement d'un test de grossesse positif, ou sur Android quand vous ouvrez le mode grossesse ou son écran d'achat, ou terminez une grossesse par une naissance ou ouvrez les réglages de grossesse dans les semaines qui suivent, quand l'application vérifie si le suivi post-partum peut commencer, ou choisissez de démarrer le suivi post-partum à partir d'une date de naissance. Il démarre aussi quand vous ouvrez l'étape de choix d'un forfait Ovumcy Cloud, qui s'achète lui aussi via Google Play, et au lancement de l'application seulement tant qu'un forfait cloud acheté là n'a pas encore été transmis à votre compte Ovumcy Cloud ou qu'un achat du mode grossesse commencé sur cet appareil n'est pas encore confirmé. Si vous ne faites rien de tout cela, il ne s'exécute jamais. C'est du code de Google : il échange les détails de l'achat avec Google Play et peut envoyer à Google des diagnostics techniques sur son propre fonctionnement. Ovumcy ne lui transmet aucune de vos données de santé et ne conserve elle-même aucune trace de l'achat. L'achat d'un forfait cloud est transmis à votre compte Ovumcy Cloud, qui le confirme auprès de Google ; l'application note seulement que cette transmission reste à faire. Pour le mode grossesse, elle note seulement qu'un achat a été commencé, jusqu'à sa confirmation.",
    },
    exports: {
      title: "Exports et fichiers que vous créez",
      body: "Les exports CSV, JSON et le PDF pour le médecin sont écrits dans un espace temporaire, transmis à l'application que vous choisissez, puis supprimés. Dès qu'un fichier quitte Ovumcy par partage ou enregistrement, il échappe à la protection de l'application — traitez-le comme tout autre document médical.",
    },
    rights: {
      title: "Vos droits",
      body: "Vous pouvez consulter et corriger chaque enregistrement dans l'application, exporter vos données en CSV ou JSON lisibles par machine, effacer toutes les données locales et supprimer un compte Ovumcy Cloud avec ses données côté serveur. Le RGPD y correspond par les droits d'accès, de rectification, de portabilité, de limitation et d'effacement. Pour tout ce que les commandes de l'application ne permettent pas, écrivez-nous.",
    },
    retention: {
      title: "Durée de conservation",
      body: "Les enregistrements locaux sont conservés jusqu'à ce que vous les supprimiez — Ovumcy ne les efface jamais selon un calendrier. Avec Ovumcy Cloud, la suppression de votre compte efface les données côté serveur, et lorsqu'un abonnement expire, la copie chiffrée sur le serveur est purgée après une durée de conservation limitée.",
    },
    predictions: {
      title: "Prévisions",
      body: "Les prévisions sont des statistiques calculées sur cet appareil à partir des jours que vous avez enregistrés. Ce sont des estimations, jamais un avis médical ni une méthode de contraception, et elles ne servent pas à prendre des décisions automatisées à votre sujet.",
    },
    contact: {
      title: "Qui est responsable",
      body: "Le responsable du traitement est Maksim Kapranov, développeur indépendant à Belgrade (Serbie). Le code source d'Ovumcy est disponible sous la licence PolyForm Noncommercial 1.0.0. Pour toute question ou demande relative à la confidentialité, écrivez à support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Politique de confidentialité complète",
    hint: "La politique complète est publiée sur le site web.",
    actionLabel: "Ouvrir ovumcy.com/privacy",
    unavailable:
      "Cet appareil ne peut pas ouvrir le lien pour le moment. Consultez ovumcy.com/privacy dans un navigateur.",
  },
};

const privacyCopyRu: PrivacyNoticeCopy = {
  title: "Уведомление о конфиденциальности",
  subtitle:
    "Что Ovumcy хранит, что никогда не покидает это устройство и чем управляете Вы.",
  backLabel: "Назад",
  revisionLabel: "Обновлено",
  sections: {
    onDevice: {
      title: "Данные остаются на этом устройстве",
      body: "История циклов, дневные записи, симптомы и профиль хранятся в зашифрованной базе данных на этом устройстве. Ключ шифрования находится в защищённом хранилище устройства и никогда его не покидает. Ведение записей, прогнозы, статистика и экспорт работают без аккаунта и без подключения к сети. Без синхронизации и Ovumcy Cloud Ваши данные остаются на этом устройстве, и разработчик не получает ничего из них. Если Вы пользуетесь режимом беременности, записи о беременности и послеродовом периоде, включая отмеченный после родов способ кормления, хранятся так же и никогда не передаются партнёру.",
    },
    noTracking: {
      title: "Ни слежки, ни рекламы, ни профилирования",
      body: "В Ovumcy нет аналитики, рекламных компонентов и скрытой телеметрии. Ovumcy никуда не отправляет сведений о том, как Вы пользуетесь приложением, а данные о здоровье никогда не продаются и не передаются для рекламы. Один сторонний компонент описан отдельно: платёжный компонент Google Play — см. раздел «Покупка через Google Play».",
    },
    leavesDevice: {
      title: "Когда данные покидают устройство",
      body: "Только через дополнительную функцию, которую Вы включаете сами, и только после того, как устройство их зашифрует. Зашифрованные резервная копия и синхронизация выгружают записи, которые сервер прочитать не может. Серверу синхронизации видны технические сведения, в том числе идентификатор каждого устройства, имя, которое Вы ему дали, время его добавления и последнего подключения, а также время входов в аккаунт. Запись об устройстве хранится, пока Вы не уберёте его или пока аккаунт не будет удалён. Аккаунт Ovumcy Cloud хранит логин, настройки двухфакторной аутентификации, состояние подписки и приглашения партнёра — но никогда читаемые данные о здоровье. Доступ для партнёра создаёт зашифрованную выборку для приглашённого человека на выбранном Вами уровне доступа, и его можно отозвать в любой момент.",
    },
    storePurchase: {
      title: "Покупка через Google Play",
      body: "Режим беременности покупается через Google Play. Чтобы показать цену, провести или восстановить покупку, внутри приложения работает платёжный компонент Google. Он запускается только когда приложению нужно узнать, разблокирован ли режим беременности: после отметки положительного теста на беременность, а на Android — при открытии режима беременности или экрана покупки либо при завершении беременности родами и при открытии настроек беременности в первые недели после них, когда приложение проверяет, можно ли начать отслеживание послеродового периода, а также при выборе начать это отслеживание с даты родов. Ещё он запускается, когда Вы открываете шаг выбора тарифа Ovumcy Cloud — тариф тоже покупается через Google Play, — а при запуске приложения только пока купленный там тариф ещё не передан в Ваш аккаунт Ovumcy Cloud или пока не подтверждена покупка режима беременности, начатая на этом устройстве. Если Вы ничего из этого не делаете, он не запускается. Это код Google: он обменивается с Google Play данными о покупке и может отправлять в Google техническую диагностику собственной работы. Ovumcy не передаёт ему данных о здоровье и сама не хранит сведений о покупке. Покупка тарифа передаётся в Ваш аккаунт Ovumcy Cloud, который подтверждает её у Google; приложение хранит лишь отметку о том, что передача ещё не выполнена. О режиме беременности оно хранит лишь отметку о начатой покупке, пока та не подтверждена.",
    },
    exports: {
      title: "Экспорт и созданные файлы",
      body: "Экспорт в CSV, JSON и PDF для врача записывается во временную область, передаётся выбранному Вами приложению и затем удаляется. Как только файл покидает Ovumcy через отправку или сохранение, он вне защиты приложения — обращайтесь с ним как с любым медицинским документом.",
    },
    rights: {
      title: "Ваши права",
      body: "Вы можете просмотреть и исправить любую запись в приложении, выгрузить данные в машиночитаемый CSV или JSON, стереть все локальные данные и удалить аккаунт Ovumcy Cloud вместе с серверными данными. По GDPR это права на доступ, исправление, переносимость, ограничение обработки и удаление. Если встроенных средств недостаточно, напишите нам.",
    },
    retention: {
      title: "Сколько хранятся данные",
      body: "Локальные записи хранятся, пока Вы их не удалите, — Ovumcy не стирает их по расписанию. При использовании Ovumcy Cloud удаление аккаунта стирает серверные данные, а после окончания подписки зашифрованная серверная копия удаляется по истечении ограниченного срока хранения.",
    },
    predictions: {
      title: "Прогнозы",
      body: "Прогнозы — это статистика, рассчитанная на этом устройстве по Вашим записям. Это оценки, а не медицинская рекомендация и не метод контрацепции, и они не используются для автоматических решений о Вас.",
    },
    contact: {
      title: "Кто отвечает за обработку",
      body: "Исходный код Ovumcy открыт для просмотра и распространяется под лицензией PolyForm Noncommercial License 1.0.0. По вопросам конфиденциальности пишите на support@ovumcy.app. Оператор (контролёр) данных — Maksim Kapranov (Максим Капранов), независимый разработчик, Белград, Сербия.",
    },
  },
  policyLink: {
    title: "Полная политика конфиденциальности",
    hint: "Полный текст политики опубликован на сайте.",
    actionLabel: "Открыть ovumcy.com/privacy",
    unavailable:
      "Это устройство сейчас не может открыть ссылку. Откройте ovumcy.com/privacy в браузере.",
  },
};

const privacyCopyEs: PrivacyNoticeCopy = {
  title: "Aviso de privacidad",
  subtitle:
    "Qué guarda Ovumcy, qué nunca sale de este dispositivo y qué decides tú.",
  backLabel: "Atrás",
  revisionLabel: "Última actualización",
  sections: {
    onDevice: {
      title: "Tus datos permanecen en este dispositivo",
      body: "El historial de ciclos, los registros diarios, los síntomas y tu perfil se guardan en una base de datos cifrada en este dispositivo. La clave de cifrado reside en el almacén seguro del dispositivo y nunca sale de él. El seguimiento, las predicciones, las estadísticas y la exportación funcionan sin cuenta y sin conexión a la red. Sin sincronización ni Ovumcy Cloud, tus datos se quedan en este dispositivo y el desarrollador no recibe ninguno. Si usas el modo embarazo, los registros de embarazo y posparto, incluido el tipo de alimentación que anotas después del parto, se guardan igual y nunca se comparten con tu pareja.",
    },
    noTracking: {
      title: "Sin rastreo, sin anuncios, sin perfilado",
      body: "Ovumcy no incluye analítica, ni componentes publicitarios, ni telemetría oculta. Ovumcy no envía a ninguna parte nada sobre cómo usas la aplicación, y tus datos de salud nunca se venden ni se comparten con fines publicitarios. Un componente de terceros se describe aparte: la facturación de Google Play, en «Compra a través de Google Play».",
    },
    leavesDevice: {
      title: "Cuándo salen datos de este dispositivo",
      body: "Solo mediante una función opcional que actives tú, y solo después de que este dispositivo los cifre. La copia de seguridad y la sincronización cifradas suben registros que el servidor no puede leer. El servidor de sincronización sí ve datos técnicos, entre ellos el identificador de cada dispositivo, el nombre que le das, cuándo se añadió y cuándo se conectó por última vez, y las horas de tus inicios de sesión. Guarda la entrada de un dispositivo hasta que lo quites o se elimine la cuenta. Una cuenta de Ovumcy Cloud guarda tu acceso, la configuración de doble factor, el estado de la suscripción y las invitaciones de pareja, nunca datos de salud legibles. El acceso para tu pareja crea un extracto cifrado para la persona que invitas, con el nivel de acceso que elijas, y puedes revocarlo cuando quieras.",
    },
    storePurchase: {
      title: "Compra a través de Google Play",
      body: "El modo embarazo se compra a través de Google Play. Para mostrar el precio y completar o restaurar una compra, el componente de facturación de Google se ejecuta dentro de la aplicación. Solo se inicia cuando la aplicación necesita saber si el modo embarazo está desbloqueado: después de registrar una prueba de embarazo positiva, o en Android al abrir el modo embarazo o su pantalla de compra, o al finalizar un embarazo con un parto o abrir los ajustes del embarazo en las semanas siguientes, cuando la aplicación comprueba si puede empezar el seguimiento posparto, o al elegir iniciar el seguimiento posparto desde una fecha de nacimiento. También se inicia cuando abres el paso para elegir un plan de Ovumcy Cloud, que también se compra a través de Google Play, y al abrir la aplicación solo mientras un plan comprado allí aún no se haya entregado a tu cuenta de Ovumcy Cloud o una compra del modo embarazo iniciada en este dispositivo aún no esté confirmada. Si nunca haces nada de esto, nunca se ejecuta. Es código de Google: intercambia los datos de la compra con Google Play y puede enviar a Google diagnósticos técnicos sobre su propio funcionamiento. Ovumcy no le entrega ninguno de tus datos de salud ni guarda por su cuenta ningún registro de la compra. La compra de un plan en la nube se entrega a tu cuenta de Ovumcy Cloud, que la confirma con Google; la aplicación solo guarda una marca de que esa entrega sigue pendiente. Del modo embarazo solo guarda una marca de que se inició una compra, hasta que se confirme.",
    },
    exports: {
      title: "Exportaciones y archivos que creas",
      body: "Las exportaciones en CSV, JSON y el PDF para el médico se escriben en un área temporal, se entregan a la aplicación que elijas y después se borran. En cuanto un archivo sale de Ovumcy al compartirlo o guardarlo, queda fuera de la protección de la aplicación: trátalo como cualquier otro documento médico.",
    },
    rights: {
      title: "Tus derechos",
      body: "Puedes consultar y corregir cada registro en la aplicación, exportar tus datos en CSV o JSON legibles por máquina, borrar todos los datos locales y eliminar una cuenta de Ovumcy Cloud junto con sus datos en el servidor. Según el RGPD, se corresponden con los derechos de acceso, rectificación, portabilidad, limitación y supresión. Para lo que los controles de la aplicación no puedan resolver, escríbenos.",
    },
    retention: {
      title: "Cuánto tiempo se conservan los datos",
      body: "Los registros locales se conservan hasta que tú los borres: Ovumcy nunca los elimina de forma programada. Si usas Ovumcy Cloud, eliminar tu cuenta borra los datos del servidor y, cuando caduca una suscripción, la copia cifrada del servidor se purga tras un período de conservación limitado.",
    },
    predictions: {
      title: "Predicciones",
      body: "Las predicciones son estadísticas calculadas en este dispositivo a partir de los días que registras. Son estimaciones, nunca consejo médico ni un método anticonceptivo, y no se usan para tomar decisiones automatizadas sobre ti.",
    },
    contact: {
      title: "Quién es responsable",
      body: "El responsable del tratamiento es Maksim Kapranov, desarrollador independiente en Belgrado (Serbia). El código fuente de Ovumcy está disponible bajo la licencia PolyForm Noncommercial 1.0.0. Para preguntas o solicitudes sobre privacidad, escribe a support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Política de privacidad completa",
    hint: "La política completa está publicada en el sitio web.",
    actionLabel: "Abrir ovumcy.com/privacy",
    unavailable:
      "Este dispositivo no puede abrir el enlace ahora mismo. Visita ovumcy.com/privacy en un navegador.",
  },
};

const privacyCopyIt: PrivacyNoticeCopy = {
  title: "Informativa sulla privacy",
  subtitle:
    "Cosa conserva Ovumcy, cosa non lascia mai questo dispositivo e cosa decidi tu.",
  backLabel: "Indietro",
  revisionLabel: "Ultimo aggiornamento",
  sections: {
    onDevice: {
      title: "I tuoi dati restano su questo dispositivo",
      body: "Storico dei cicli, registrazioni giornaliere, sintomi e profilo sono conservati in un database cifrato su questo dispositivo. La chiave di cifratura risiede nell'archivio sicuro del dispositivo e non ne esce mai. Registrazione, previsioni, statistiche ed esportazione funzionano senza account e senza connessione di rete. Senza sincronizzazione né Ovumcy Cloud i tuoi dati restano su questo dispositivo e lo sviluppatore non ne riceve nessuno. Se usi la modalità gravidanza, i dati di gravidanza e post-parto, compreso il tipo di alimentazione indicato dopo la nascita, sono conservati allo stesso modo e non vengono mai condivisi con il partner.",
    },
    noTracking: {
      title: "Nessun tracciamento, nessuna pubblicità, nessuna profilazione",
      body: "Ovumcy non contiene strumenti di analisi, componenti pubblicitari o telemetria nascosta. Ovumcy non invia altrove nulla di come usi l'app e i tuoi dati sanitari non sono mai venduti né condivisi a fini pubblicitari. Un componente di terze parti è descritto a parte: la fatturazione di Google Play, in «Acquisto tramite Google Play».",
    },
    leavesDevice: {
      title: "Quando i dati lasciano questo dispositivo",
      body: "Solo tramite una funzione opzionale che attivi tu e solo dopo che questo dispositivo li ha cifrati. Backup e sincronizzazione cifrati caricano dati che il server non può leggere. Il server di sincronizzazione vede invece dati tecnici, tra cui l'identificativo di ogni dispositivo, il nome che gli dai, quando è stato aggiunto e quando si è connesso l'ultima volta, e gli orari dei tuoi accessi. Conserva la voce di un dispositivo finché non lo rimuovi o l'account non viene eliminato. Un account Ovumcy Cloud contiene le credenziali, le impostazioni a due fattori, lo stato dell'abbonamento e gli inviti per il partner, mai dati sanitari leggibili. La condivisione con il partner crea un estratto cifrato per la persona che inviti, al livello di accesso che scegli, e puoi revocarla in qualsiasi momento.",
    },
    storePurchase: {
      title: "Acquisto tramite Google Play",
      body: "La modalità gravidanza si acquista tramite Google Play. Per mostrare il prezzo e completare o ripristinare un acquisto, il componente di fatturazione di Google viene eseguito all'interno dell'app. Si avvia solo quando l'app deve sapere se la modalità gravidanza è sbloccata: dopo aver registrato un test di gravidanza positivo, oppure su Android quando apri la modalità gravidanza o la sua schermata di acquisto, o concludi una gravidanza con un parto o apri le impostazioni della gravidanza nelle settimane successive, quando l'app verifica se può iniziare il monitoraggio post-partum, o scegli di avviare il monitoraggio post-partum da una data di nascita. Si avvia anche quando apri il passaggio per scegliere un piano Ovumcy Cloud, che si acquista anch'esso tramite Google Play, e all'avvio dell'app solo finché un piano acquistato lì non è ancora stato consegnato al tuo account Ovumcy Cloud o un acquisto della modalità gravidanza iniziato su questo dispositivo non è ancora confermato. Se non fai mai nulla di tutto questo, non viene mai eseguito. È codice di Google: scambia i dati dell'acquisto con Google Play e può inviare a Google diagnostica tecnica sul proprio funzionamento. Ovumcy non gli passa nessuno dei tuoi dati sanitari e non conserva alcuna traccia dell'acquisto. L'acquisto di un piano cloud viene consegnato al tuo account Ovumcy Cloud, che lo conferma con Google; l'app conserva solo un segno che questa consegna è ancora in sospeso. Per la modalità gravidanza conserva solo un segno che un acquisto è stato iniziato, finché non è confermato.",
    },
    exports: {
      title: "Esportazioni e file che crei",
      body: "Le esportazioni in CSV, JSON e il PDF per il medico vengono scritte in un'area temporanea, consegnate all'app che scegli e poi eliminate. Quando un file esce da Ovumcy tramite condivisione o salvataggio, non è più protetto dall'app: trattalo come qualsiasi altro documento medico.",
    },
    rights: {
      title: "I tuoi diritti",
      body: "Puoi consultare e correggere ogni registrazione nell'app, esportare i dati in CSV o JSON leggibili da una macchina, cancellare tutti i dati locali ed eliminare un account Ovumcy Cloud insieme ai dati sul server. Nel GDPR corrispondono ai diritti di accesso, rettifica, portabilità, limitazione e cancellazione. Per ciò che i comandi dell'app non coprono, scrivici.",
    },
    retention: {
      title: "Per quanto tempo restano i dati",
      body: "Le registrazioni locali restano finché non le elimini: Ovumcy non le rimuove mai in modo programmato. Con Ovumcy Cloud, l'eliminazione dell'account cancella i dati sul server e, alla scadenza di un abbonamento, la copia cifrata sul server viene rimossa dopo un periodo di conservazione limitato.",
    },
    predictions: {
      title: "Previsioni",
      body: "Le previsioni sono statistiche calcolate su questo dispositivo a partire dai giorni che registri. Sono stime, mai un parere medico né un metodo contraccettivo, e non vengono usate per decisioni automatizzate sul tuo conto.",
    },
    contact: {
      title: "Chi è responsabile",
      body: "Il titolare del trattamento è Maksim Kapranov, sviluppatore indipendente a Belgrado (Serbia). Il codice sorgente di Ovumcy è disponibile con licenza PolyForm Noncommercial 1.0.0. Per domande o richieste sulla privacy scrivi a support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Informativa sulla privacy completa",
    hint: "L'informativa completa è pubblicata sul sito web.",
    actionLabel: "Apri ovumcy.com/privacy",
    unavailable:
      "Questo dispositivo non riesce ad aprire il link in questo momento. Visita ovumcy.com/privacy da un browser.",
  },
};

const privacyCopyDa: PrivacyNoticeCopy = {
  title: "Privatlivsoplysninger",
  subtitle:
    "Hvad Ovumcy gemmer, hvad der aldrig forlader denne enhed, og de valg, du selv bestemmer over.",
  backLabel: "Tilbage",
  revisionLabel: "Sidst opdateret",
  sections: {
    onDevice: {
      title: "Dine data bliver på denne enhed",
      body: "Cyklushistorik, daglige registreringer, symptomer og din profil gemmes i en krypteret database på denne enhed. Krypteringsnøglen ligger i enhedens sikre lager og forlader det aldrig. Registrering, forudsigelser, statistik og eksport virker uden konto og uden netforbindelse. Uden synkronisering eller Ovumcy Cloud bliver dine data på denne enhed, og udvikleren modtager intet af dem. Hvis du bruger graviditetstilstand, gemmes graviditets- og barselsregistreringer, også den ernæring, du noterer efter fødslen, på samme måde og deles aldrig med en partner.",
    },
    noTracking: {
      title: "Ingen sporing, ingen reklamer, ingen profilering",
      body: "Ovumcy indeholder ingen analyseværktøjer, ingen reklamekomponenter og ingen skjult telemetri. Ovumcy rapporterer intet om, hvordan du bruger appen, og dine sundhedsdata bliver aldrig solgt eller delt til reklameformål. Én komponent fra tredjepart oplyses særskilt: Google Plays betaling, beskrevet under “Køb via Google Play”.",
    },
    leavesDevice: {
      title: "Når data forlader denne enhed",
      body: "Kun gennem en valgfri funktion, som du selv slår til, og først efter at denne enhed har krypteret dem. Krypteret backup og synkronisering uploader registreringer, som serveren ikke kan læse. Synkroniseringsserveren kan se tekniske oplysninger, blandt andet hver enheds id, det navn, du giver den, hvornår den blev tilføjet og sidst havde forbindelse, og tidspunkterne for dine login. En enheds post gemmes, indtil du fjerner enheden, eller kontoen bliver slettet. En Ovumcy Cloud-konto indeholder dit login, indstillinger for totrinsbekræftelse, abonnementsstatus og partnerinvitationer — aldrig læselige sundhedsdata. Deling med en partner laver et krypteret udtræk til den person, du inviterer, med det adgangsniveau, du vælger, og du kan til enhver tid fjerne adgangen.",
    },
    storePurchase: {
      title: "Køb via Google Play",
      body: "Graviditetstilstand købes via Google Play. For at vise prisen og for at gennemføre eller gendanne et køb kører Googles betalingskomponent inde i appen. Den starter kun, når appen skal vide, om graviditetstilstand er låst op — efter du har registreret en positiv graviditetstest, eller på Android, når du åbner graviditetstilstand eller dens købsskærm, eller afslutter en graviditet med en fødsel eller åbner graviditetsindstillinger i ugerne efter, når appen tjekker, om registrering efter fødslen kan starte, eller vælger at starte registrering efter fødslen fra en fødselsdato. Den starter også, når du åbner trinnet, hvor du vælger en Ovumcy Cloud-plan, som også købes via Google Play, og ved appstart kun så længe en cloudplan, der er købt dér, endnu ikke er overdraget til din Ovumcy Cloud-konto, eller et køb af graviditetstilstand, der er startet på denne enhed, endnu ikke er bekræftet. Gør du aldrig noget af det, kører den aldrig. Det er Googles kode: Den udveksler købsoplysninger med Google Play og kan sende Google tekniske diagnoser om sin egen drift. Ovumcy giver den ingen af dine sundhedsdata og gemmer ikke selv nogen oplysninger om købet. Købet af en cloudplan overdrages til din Ovumcy Cloud-konto, som bekræfter det hos Google; appen gemmer kun en note om, at overdragelsen endnu mangler. For graviditetstilstand gemmer den kun en note om, at et køb er startet, indtil det er bekræftet.",
    },
    exports: {
      title: "Eksporter og filer, du opretter",
      body: "Eksporter som CSV, JSON og læge-PDF skrives til et midlertidigt område, gives videre til den app, du vælger, og slettes bagefter. Når en fil forlader Ovumcy ved deling eller lagring, er den uden for appens beskyttelse — behandl den som ethvert andet medicinsk dokument.",
    },
    rights: {
      title: "Dine rettigheder",
      body: "Du kan gennemse og rette hver registrering i appen, eksportere dine data i maskinlæsbar CSV eller JSON, slette alle lokale data og slette en Ovumcy Cloud-konto sammen med dens data på serveren. Efter GDPR er det retten til indsigt, berigtigelse, dataportabilitet, begrænsning og sletning. Til alt, som kontrollerne i appen ikke kan, kan du kontakte os.",
    },
    retention: {
      title: "Hvor længe data opbevares",
      body: "Lokale registreringer opbevares, indtil du sletter dem — Ovumcy fjerner dem aldrig efter en tidsplan. Hvis du bruger Ovumcy Cloud, sletter du serverdataene ved at slette din konto, og når et abonnement udløber, bliver den krypterede kopi på serveren slettet efter en begrænset opbevaringsperiode.",
    },
    predictions: {
      title: "Forudsigelser",
      body: "Forudsigelser er statistik, der beregnes på denne enhed ud fra de dage, du har registreret. De er estimater, aldrig lægefaglig rådgivning og aldrig en præventionsmetode, og de bruges ikke til at træffe automatiske afgørelser om dig.",
    },
    contact: {
      title: "Hvem der er ansvarlig",
      body: "Dataansvarlig er Maksim Kapranov, selvstændig udvikler i Beograd, Serbien. Ovumcys kildekode er åben for indsigt under PolyForm Noncommercial License 1.0.0. Har du spørgsmål eller henvendelser om privatliv, kan du skrive til support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Den fulde privatlivspolitik",
    hint: "Den komplette politik er udgivet på hjemmesiden.",
    actionLabel: "Åbn ovumcy.com/privacy",
    unavailable:
      "Denne enhed kan ikke åbne linket lige nu. Gå til ovumcy.com/privacy i en browser.",
  },
};

const privacyCopyMs: PrivacyNoticeCopy = {
  title: "Notis privasi",
  subtitle:
    "Apa yang Ovumcy simpan, apa yang tidak pernah meninggalkan peranti ini, dan pilihan yang anda kawal.",
  backLabel: "Kembali",
  revisionLabel: "Dikemas kini kali terakhir",
  sections: {
    onDevice: {
      title: "Data anda kekal pada peranti ini",
      body: "Sejarah kitaran, log harian, simptom dan profil anda disimpan dalam pangkalan data tersulit pada peranti ini. Kunci penyulitan berada dalam storan selamat peranti dan tidak pernah meninggalkannya. Penjejakan, ramalan, statistik dan eksport berfungsi tanpa akaun dan tanpa sambungan rangkaian. Tanpa penyegerakan atau Ovumcy Cloud, data anda kekal pada peranti ini dan pembangun tidak menerima apa-apa daripadanya. Jika anda menggunakan mod kehamilan, catatan kehamilan dan selepas bersalin, termasuk cara penyusuan yang anda catat selepas kelahiran, disimpan dengan cara yang sama dan tidak pernah dikongsi dengan pasangan.",
    },
    noTracking: {
      title: "Tiada penjejakan, tiada iklan, tiada pemprofilan",
      body: "Ovumcy tidak mengandungi analitik, tiada komponen pengiklanan dan tiada telemetri tersembunyi. Ovumcy tidak melaporkan apa-apa tentang cara anda menggunakan aplikasi, dan data kesihatan anda tidak pernah dijual atau dikongsi untuk pengiklanan. Satu komponen pihak ketiga dinyatakan secara berasingan: pengebilan Google Play, diterangkan di bawah “Membeli melalui Google Play”.",
    },
    leavesDevice: {
      title: "Apabila data meninggalkan peranti ini",
      body: "Hanya melalui ciri pilihan yang anda hidupkan sendiri, dan hanya selepas peranti ini menyulitkannya. Sandaran dan penyegerakan tersulit memuat naik rekod yang tidak dapat dibaca oleh pelayan. Pelayan segerak dapat melihat butiran teknikal, antaranya ID setiap peranti, nama yang anda berikan kepadanya, bila ia ditambahkan dan kali terakhir ia bersambung, serta masa log masuk anda. Rekod sesebuah peranti disimpan sehingga anda membuang peranti itu atau akaun dipadamkan. Akaun Ovumcy Cloud menyimpan log masuk, tetapan dua faktor, status langganan dan jemputan pasangan anda - tidak pernah data kesihatan yang boleh dibaca. Perkongsian pasangan mencipta ekstrak tersulit untuk orang yang anda jemput, pada tahap akses yang anda pilih, dan anda boleh membatalkannya pada bila-bila masa.",
    },
    storePurchase: {
      title: "Membeli melalui Google Play",
      body: "Mod kehamilan dibeli melalui Google Play. Untuk menunjukkan harga dan untuk melengkapkan atau memulihkan pembelian, komponen pengebilan Google berjalan di dalam aplikasi. Ia bermula hanya apabila aplikasi perlu tahu sama ada mod kehamilan telah dibuka kuncinya - selepas anda mencatat ujian kehamilan positif, atau pada Android apabila anda membuka mod kehamilan atau skrin pembeliannya, atau menamatkan kehamilan dengan kelahiran atau membuka tetapan kehamilan pada minggu selepas itu, apabila aplikasi menyemak sama ada penjejakan selepas bersalin boleh bermula, atau memilih untuk memulakan penjejakan selepas bersalin dari tarikh lahir. Ia juga bermula apabila anda membuka langkah untuk memilih pelan Ovumcy Cloud, yang turut dibeli melalui Google Play, dan semasa aplikasi dimulakan hanya selagi pelan awan yang dibeli di sana belum diserahkan kepada akaun Ovumcy Cloud anda atau pembelian mod kehamilan yang dimulakan pada peranti ini belum disahkan. Jika anda tidak pernah melakukan mana-mana daripada ini, ia tidak pernah berjalan. Ia ialah kod Google: ia bertukar butiran pembelian dengan Google Play dan mungkin menghantar diagnostik teknikal tentang operasinya sendiri kepada Google. Ovumcy tidak memberinya sebarang data kesihatan anda dan tidak menyimpan rekod pembelian itu sendiri. Pembelian pelan awan diserahkan kepada akaun Ovumcy Cloud anda, yang mengesahkannya dengan Google; aplikasi hanya menyimpan nota bahawa penyerahan ini masih belum selesai. Bagi mod kehamilan, ia hanya menyimpan nota bahawa pembelian telah dimulakan, sehingga pembelian itu disahkan.",
    },
    exports: {
      title: "Eksport dan fail yang anda cipta",
      body: "Eksport CSV, JSON dan PDF untuk doktor ditulis ke kawasan sementara, diserahkan kepada aplikasi yang anda pilih, dan dipadam selepas itu. Apabila fail meninggalkan Ovumcy melalui perkongsian atau penyimpanan, ia berada di luar perlindungan aplikasi - layannya seperti dokumen perubatan yang lain.",
    },
    rights: {
      title: "Hak anda",
      body: "Anda boleh menyemak dan membetulkan setiap rekod dalam aplikasi, mengeksport data anda dalam CSV atau JSON yang boleh dibaca mesin, memadam semua data setempat, dan memadam akaun Ovumcy Cloud bersama data sebelah pelayannya. Di bawah GDPR, ini ialah hak akses, pembetulan, kebolehpindahan, sekatan dan pemadaman. Untuk apa-apa yang tidak dapat dilakukan oleh kawalan dalam aplikasi, hubungi kami.",
    },
    retention: {
      title: "Berapa lama data disimpan",
      body: "Rekod setempat disimpan sehingga anda memadamkannya - Ovumcy tidak pernah membuangnya mengikut jadual. Jika anda menggunakan Ovumcy Cloud, memadam akaun anda memadam data sebelah pelayan, dan apabila langganan tamat tempoh, salinan tersulit pada pelayan dihapuskan selepas tempoh pengekalan yang terhad.",
    },
    predictions: {
      title: "Ramalan",
      body: "Ramalan ialah statistik yang dikira pada peranti ini daripada hari yang anda catat. Ia adalah anggaran, bukan nasihat perubatan dan bukan kaedah pencegahan kehamilan, dan ia tidak digunakan untuk membuat keputusan automatik tentang anda.",
    },
    contact: {
      title: "Siapa yang bertanggungjawab",
      body: "Pengawal data ialah Maksim Kapranov, pembangun bebas di Belgrade, Serbia. Kod sumber Ovumcy tersedia di bawah PolyForm Noncommercial License 1.0.0. Untuk soalan atau permintaan berkaitan privasi, tulis kepada support@ovumcy.app.",
    },
  },
  policyLink: {
    title: "Dasar privasi penuh",
    hint: "Dasar lengkap diterbitkan di laman web.",
    actionLabel: "Buka ovumcy.com/privacy",
    unavailable:
      "Peranti ini tidak dapat membuka pautan sekarang. Lawati ovumcy.com/privacy dalam pelayar.",
  },
};

const PRIVACY_NOTICE_COPY: Record<InterfaceLanguage, PrivacyNoticeCopy> = {
  en: privacyCopyEn,
  de: privacyCopyDe,
  fr: privacyCopyFr,
  ru: privacyCopyRu,
  es: privacyCopyEs,
  it: privacyCopyIt,
  da: privacyCopyDa,
  ms: privacyCopyMs,
};

export function selectPrivacyNoticeCopy(
  language: InterfaceLanguage,
): PrivacyNoticeCopy {
  return PRIVACY_NOTICE_COPY[language] ?? privacyCopyEn;
}
