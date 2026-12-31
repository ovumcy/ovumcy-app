import type { InterfaceLanguage } from "../models/profile";

export type DataSharingConsentCopy = {
  titles: {
    managedSync: string;
    selfHostedSync: string;
    partnerShare: string;
  };
  intro: {
    sync: string;
    partnerShare: string;
  };
  leavesHeading: string;
  syncItems: {
    backup: string;
    device: string;
    key: string;
    login: string;
  };
  partnerItems: {
    summary: string;
    full: string;
    never: string;
  };
  recipient: {
    managedSync: string;
    selfHostedSync: string;
    partnerShare: string;
  };
  encryption: string;
  withdrawal: {
    sync: string;
    partnerShare: string;
  };
  withdrawControl: {
    title: string;
    givenHeading: string;
    purposes: {
      managedSync: string;
      selfHostedSync: string;
      partnerShare: string;
    };
    stops: string;
    keeps: string;
    revokesPartners: string;
    confirmRevoke: string;
    confirmRevokeLabel: string;
    withdrawLabel: string;
    withdrawn: string;
    failed: string;
    withdrawnAndRevoked: string;
    revokeFailed: string;
    signedOut: string;
    signInLabel: string;
  };
  legalBasis: string;
  controller: string;
  rights: string;
  policyLinkLabel: string;
  policyUnavailable: string;
  agreeLabel: string;
  declineLabel: string;
};

const consentCopyEn: DataSharingConsentCopy = {
  titles: {
    managedSync: "Turn on encrypted sync with Ovumcy Cloud?",
    selfHostedSync: "Turn on encrypted sync with your server?",
    partnerShare: "Share your cycle with a partner?",
  },
  intro: {
    sync: "Sync sends your health data off this device. Nothing is sent until you agree.",
    partnerShare:
      "Partner sharing sends a reduced copy of your cycle data off this device for the person you invite. Nothing is sent until you agree.",
  },
  leavesHeading: "What leaves this device",
  syncItems: {
    backup:
      "An encrypted backup of everything you log, with its size, checksum and version",
    device: "This device's ID and the label you give it",
    key: "Your data key, itself encrypted under your recovery phrase, and a short fingerprint of the phrase",
    login: "Your login; the server keeps only a hash of your password",
  },
  partnerItems: {
    summary: "Summary level: only a cycle summary computed on your device: current cycle day, next-period estimate, average and last cycle length, average period length, number of logged days, plus your age group and cycle settings; no day-by-day entries",
    full: "Full level: your age group, cycle settings and last period start, plus day-by-day entries: period days, flow, mood, ovulation tests, cycle factors, symptoms and notes, and also sexual activity, temperature and cervical mucus unless you hide them or turn their tracking off",
    never:
      "Never shared: pregnancy tests, pregnancy, postpartum and screening data, weight, blood pressure and your crisis-support contact",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud stores it. We see technical details, never your health data.",
    selfHostedSync:
      "The self-hosted server you set up stores it. Its operator sees technical details, never your health data.",
    partnerShare:
      "Only the person who opens your invite can read it. Ovumcy Cloud stores the copy but cannot read it.",
  },
  encryption:
    "It is end-to-end encrypted on this device before it is sent. Your recovery phrase never leaves the device, so the server cannot decrypt it.",
  withdrawal: {
    sync: "You can withdraw this consent at any time on this screen, or by disconnecting sync or deleting your account.",
    partnerShare:
      "You can withdraw this consent at any time on this screen, or by revoking the partner or deleting your account. Revoking deletes their copy from the server; anything they already downloaded may stay on their device.",
  },
  withdrawControl: {
    title: "Data-sharing consent",
    givenHeading: "You agreed to:",
    purposes: {
      managedSync: "Encrypted sync with Ovumcy Cloud",
      selfHostedSync: "Encrypted sync with your server",
      partnerShare: "Sharing your cycle with a partner",
    },
    stops:
      "Withdrawing it stops new backups and partner updates from leaving this device. A backup, sign-in, recovery or partner invite asks for your consent again first.",
    keeps:
      "Withdrawing does not delete your account or the backup already on the server: they stay until you disconnect sync or delete your account.",
    revokesPartners:
      "If a partner can read your cycle, their access is revoked too, after a confirm: their copy is deleted from the server; anything they already downloaded may stay on their device. Invites nobody has accepted yet are cancelled.",
    confirmRevoke:
      "Withdraw consent and revoke access for these partners? Their copy is deleted from the server.",
    confirmRevokeLabel: "Withdraw and revoke",
    withdrawLabel: "Withdraw consent",
    withdrawn: "Consent withdrawn. Nothing more is sent until you agree again.",
    failed: "Could not withdraw the consent. Try again.",
    withdrawnAndRevoked:
      "Consent withdrawn and partner access revoked. Nothing more is sent until you agree again.",
    revokeFailed:
      "Not finished: a partner may still be able to read the last copy, or an open invite may still work. Partners get no new updates. When you are online, open “Advanced” and revoke whatever is still listed under “Active partner access” and “Pending invites”.",
    signedOut:
      "Not finished: you are signed out of Ovumcy Cloud, so access could not be revoked. If you invited a partner, they may still be able to read the last copy. Nothing more is sent. Sign in again, then open “Advanced” and revoke whatever is still listed under “Active partner access” and “Pending invites”.",
    signInLabel: "Sign in again",
  },
  legalBasis:
    "Legal basis: your consent (GDPR Art. 6(1)(a)) and, because this is health data, your explicit consent (Art. 9(2)(a)).",
  controller:
    "Controller: Maksim Kapranov, an individual developer in Belgrade, Serbia. Contact: support@ovumcy.app.",
  rights:
    "Withdrawing consent does not affect what was sent before (Art. 7(3)). You can also object to the processing (Art. 21) and complain to a supervisory authority (Art. 77): in Serbia the Commissioner for Information of Public Importance and Personal Data Protection, or the authority in your EU country.",
  policyLinkLabel: "Privacy policy",
  policyUnavailable: "Could not open a browser. The policy is at",
  agreeLabel: "I agree",
  declineLabel: "Not now",
};

const consentCopyRu: DataSharingConsentCopy = {
  titles: {
    managedSync: "Включить зашифрованную синхронизацию с Ovumcy Cloud?",
    selfHostedSync: "Включить зашифрованную синхронизацию с Вашим сервером?",
    partnerShare: "Поделиться циклом с партнёром?",
  },
  intro: {
    sync: "Синхронизация отправляет Ваши данные о здоровье за пределы этого устройства. Ничего не отправляется, пока Вы не согласитесь.",
    partnerShare:
      "Доступ для партнёра отправляет сокращённую копию данных о цикле с этого устройства человеку, которого Вы пригласите. Ничего не отправляется, пока Вы не согласитесь.",
  },
  leavesHeading: "Что покидает устройство",
  syncItems: {
    backup:
      "Зашифрованная резервная копия всех Ваших записей с её размером, контрольной суммой и версией",
    device: "Идентификатор этого устройства и название, которое Вы ему дали",
    key: "Ваш ключ данных, зашифрованный фразой восстановления, и короткий отпечаток этой фразы",
    login: "Ваше имя для входа; сервер хранит только хеш пароля",
  },
  partnerItems: {
    summary:
      "«Только сводка»: сводка цикла, посчитанная на устройстве: текущий день цикла, прогноз следующих месячных, средняя и последняя длина цикла, средняя длина месячных, число отмеченных дней, а также возрастная группа и настройки цикла; без записей по дням",
    full: "«Полный доступ»: возрастная группа, настройки цикла и начало последних месячных, а также записи по дням: дни месячных, обильность, настроение, ЛГ-тесты, факторы цикла, симптомы и заметки, а ещё сексуальная активность, температура и цервикальная слизь, если Вы их не скрыли и не выключили их отслеживание",
    never:
      "Никогда не передаются: тесты на беременность, данные о беременности, послеродовом периоде и скринингах, вес, давление и Ваш контакт для экстренной поддержки",
  },
  recipient: {
    managedSync:
      "Хранится в Ovumcy Cloud. Мы видим технические сведения, но не Ваши данные о здоровье.",
    selfHostedSync:
      "Хранится на Вашем собственном сервере. Его оператор видит технические сведения, но не Ваши данные о здоровье.",
    partnerShare:
      "Прочитать копию может только тот, кто откроет Ваше приглашение. Ovumcy Cloud хранит её, но прочитать не может.",
  },
  encryption:
    "Данные шифруются сквозным шифрованием на этом устройстве до отправки. Фраза восстановления никогда не покидает устройство, поэтому сервер не может их расшифровать.",
  withdrawal: {
    sync: "Вы можете отозвать согласие в любой момент на этом экране, а также отключив синхронизацию или удалив аккаунт.",
    partnerShare:
      "Вы можете отозвать согласие в любой момент на этом экране, а также отозвав доступ партнёра или удалив аккаунт. Отзыв доступа удаляет его копию с сервера; уже загруженное может остаться на его устройстве.",
  },
  withdrawControl: {
    title: "Согласие на передачу данных",
    givenHeading: "Вы дали согласие на:",
    purposes: {
      managedSync: "зашифрованную синхронизацию с Ovumcy Cloud",
      selfHostedSync: "зашифрованную синхронизацию с Вашим сервером",
      partnerShare: "доступ партнёра к Вашему циклу",
    },
    stops:
      "После отзыва новые резервные копии и обновления для партнёра перестают покидать это устройство. Резервная копия, вход, восстановление доступа или приглашение партнёра сначала снова спросят согласие.",
    keeps:
      "Отзыв не удаляет аккаунт и резервную копию на сервере: они остаются, пока Вы не отключите синхронизацию или не удалите аккаунт.",
    revokesPartners:
      "Если у партнёра есть доступ к Вашему циклу, он тоже отзывается после подтверждения: копия удаляется с сервера; уже загруженное может остаться на его устройстве. Ещё не принятые приглашения отзываются.",
    confirmRevoke:
      "Отозвать согласие и доступ этих партнёров? Их копия будет удалена с сервера.",
    confirmRevokeLabel: "Отозвать согласие и доступ",
    withdrawLabel: "Отозвать согласие",
    withdrawn: "Согласие отозвано. Ничего не отправляется, пока Вы снова не согласитесь.",
    failed: "Не удалось отозвать согласие. Попробуйте ещё раз.",
    withdrawnAndRevoked:
      "Согласие и доступ партнёров отозваны. Ничего не отправляется, пока Вы снова не согласитесь.",
    revokeFailed:
      "Ещё не всё: партнёр, возможно, по-прежнему может читать последнюю копию, или открытое приглашение ещё действует. Новые данные партнёрам не отправляются. Когда будет связь, откройте «Дополнительно» и отзовите всё, что осталось в списках «Активный доступ партнёров» и «Ожидающие приглашения».",
    signedOut:
      "Ещё не всё: Вы вышли из Ovumcy Cloud, поэтому отозвать доступ не удалось. Если Вы приглашали партнёра, он, возможно, по-прежнему может читать последнюю копию. Новые данные не отправляются. Войдите снова, затем откройте «Дополнительно» и отзовите всё, что осталось в списках «Активный доступ партнёров» и «Ожидающие приглашения».",
    signInLabel: "Войти снова",
  },
  legalBasis:
    "Правовое основание: Ваше согласие (GDPR, ст. 6(1)(a)) и, поскольку это данные о здоровье, Ваше явное согласие (ст. 9(2)(a)).",
  controller:
    "Контролёр данных: Maksim Kapranov (Максим Капранов), независимый разработчик, Белград, Сербия. Контакт: support@ovumcy.app.",
  rights:
    "Отзыв согласия не влияет на то, что было отправлено до него (ст. 7(3)). Вы также можете возразить против обработки (ст. 21) и подать жалобу в надзорный орган (ст. 77): в Сербии — Уполномоченному по информации, имеющей общественное значение, и защите персональных данных, или в орган Вашей страны ЕС.",
  policyLinkLabel: "Политика конфиденциальности",
  policyUnavailable: "Не удалось открыть браузер. Политика находится по адресу",
  agreeLabel: "Даю согласие",
  declineLabel: "Не сейчас",
};

const consentCopyDe: DataSharingConsentCopy = {
  titles: {
    managedSync: "Verschlüsselte Synchronisierung mit Ovumcy Cloud einschalten?",
    selfHostedSync: "Verschlüsselte Synchronisierung mit Ihrem Server einschalten?",
    partnerShare: "Ihren Zyklus mit einer Partnerperson teilen?",
  },
  intro: {
    sync: "Die Synchronisierung sendet Ihre Gesundheitsdaten von diesem Gerät. Nichts wird gesendet, bevor Sie zustimmen.",
    partnerShare:
      "Die Partnerfreigabe sendet eine reduzierte Kopie Ihrer Zyklusdaten für die eingeladene Person von diesem Gerät. Nichts wird gesendet, bevor Sie zustimmen.",
  },
  leavesHeading: "Was dieses Gerät verlässt",
  syncItems: {
    backup:
      "Eine verschlüsselte Sicherung aller Einträge mit Größe, Prüfsumme und Version",
    device: "Die ID dieses Geräts und die Bezeichnung, die Sie ihm geben",
    key: "Ihr Datenschlüssel, verschlüsselt mit Ihrer Wiederherstellungsphrase, und ein kurzer Fingerabdruck der Phrase",
    login: "Ihr Login; der Server speichert nur einen Hash Ihres Passworts",
  },
  partnerItems: {
    summary:
      "Übersicht: nur eine auf Ihrem Gerät berechnete Zykluszusammenfassung: aktueller Zyklustag, Prognose der nächsten Periode, durchschnittliche und letzte Zykluslänge, durchschnittliche Periodenlänge, Anzahl der erfassten Tage sowie Ihre Altersgruppe und Zykluseinstellungen; keine tagesgenauen Einträge",
    full: "Vollständig: Ihre Altersgruppe, Zykluseinstellungen und der Beginn der letzten Periode sowie tagesgenaue Einträge: Periodentage, Blutungsstärke, Stimmung, Ovulationstests, Zyklusfaktoren, Symptome und Notizen, außerdem sexuelle Aktivität, Temperatur und Zervixschleim, sofern Sie sie nicht ausblenden oder deren Erfassung abschalten",
    never:
      "Nie geteilt: Schwangerschaftstests, Schwangerschafts-, Wochenbett- und Screening-Daten, Gewicht, Blutdruck und Ihr Krisenkontakt",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud speichert sie. Wir sehen technische Angaben, nie Ihre Gesundheitsdaten.",
    selfHostedSync:
      "Der selbst gehostete Server, den Sie eingerichtet haben, speichert sie. Sein Betreiber sieht technische Angaben, nie Ihre Gesundheitsdaten.",
    partnerShare:
      "Nur die Person, die Ihre Einladung öffnet, kann sie lesen. Ovumcy Cloud speichert die Kopie, kann sie aber nicht lesen.",
  },
  encryption:
    "Alles wird auf diesem Gerät Ende-zu-Ende verschlüsselt, bevor es gesendet wird. Ihre Wiederherstellungsphrase verlässt das Gerät nie, daher kann der Server nichts entschlüsseln.",
  withdrawal: {
    sync: "Sie können diese Einwilligung jederzeit auf diesem Bildschirm widerrufen, außerdem durch Trennen der Synchronisierung oder Löschen Ihres Kontos.",
    partnerShare:
      "Sie können diese Einwilligung jederzeit auf diesem Bildschirm widerrufen, außerdem durch Widerruf der Freigabe oder Löschen Ihres Kontos. Der Widerruf der Freigabe löscht die Kopie vom Server; bereits Heruntergeladenes kann auf dem Gerät der Person bleiben.",
  },
  withdrawControl: {
    title: "Einwilligung zur Datenweitergabe",
    givenHeading: "Sie haben eingewilligt in:",
    purposes: {
      managedSync: "Verschlüsselte Synchronisierung mit Ovumcy Cloud",
      selfHostedSync: "Verschlüsselte Synchronisierung mit Ihrem Server",
      partnerShare: "Teilen Ihres Zyklus mit einer Partnerperson",
    },
    stops:
      "Nach einem Widerruf verlassen keine neuen Sicherungen und keine Aktualisierungen für Ihre Partnerperson mehr dieses Gerät. Vor einer Sicherung, Anmeldung, Wiederherstellung oder Einladung werden Sie erneut um Ihre Einwilligung gebeten.",
    keeps:
      "Ein Widerruf löscht weder Ihr Konto noch die Sicherung auf dem Server: Beide bleiben bestehen, bis Sie die Synchronisierung trennen oder Ihr Konto löschen.",
    revokesPartners:
      "Hat eine Partnerperson Zugriff auf Ihren Zyklus, wird dieser nach einer Bestätigung ebenfalls widerrufen: Die Kopie wird vom Server gelöscht; bereits Heruntergeladenes kann auf ihrem Gerät bleiben. Noch nicht angenommene Einladungen werden widerrufen.",
    confirmRevoke:
      "Einwilligung und Zugriff dieser Partnerpersonen widerrufen? Ihre Kopie wird vom Server gelöscht.",
    confirmRevokeLabel: "Einwilligung und Zugriff widerrufen",
    withdrawLabel: "Einwilligung widerrufen",
    withdrawn: "Einwilligung widerrufen. Es wird nichts mehr gesendet, bis Sie erneut zustimmen.",
    failed: "Die Einwilligung konnte nicht widerrufen werden. Bitte versuchen Sie es erneut.",
    withdrawnAndRevoked:
      "Einwilligung und Partnerzugriff widerrufen. Es wird nichts mehr gesendet, bis Sie erneut zustimmen.",
    revokeFailed:
      "Noch nicht abgeschlossen: Eine Partnerperson kann die letzte Kopie möglicherweise noch lesen, oder eine offene Einladung funktioniert noch. Partnerpersonen erhalten keine neuen Daten. Öffnen Sie „Erweitert“, sobald Sie online sind, und widerrufen Sie alles, was unter „Aktive Partnerzugriffe“ und „Ausstehende Einladungen“ noch aufgeführt ist.",
    signedOut:
      "Noch nicht abgeschlossen: Sie sind bei Ovumcy Cloud abgemeldet, daher konnte der Zugriff nicht widerrufen werden. Falls Sie eine Partnerperson eingeladen haben, kann sie die letzte Kopie möglicherweise noch lesen. Es wird nichts mehr gesendet. Melden Sie sich erneut an, öffnen Sie dann „Erweitert“ und widerrufen Sie alles, was unter „Aktive Partnerzugriffe“ und „Ausstehende Einladungen“ noch aufgeführt ist.",
    signInLabel: "Erneut anmelden",
  },
  legalBasis:
    "Rechtsgrundlage: Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO) und, da es sich um Gesundheitsdaten handelt, Ihre ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a DSGVO).",
  controller:
    "Verantwortlicher: Maksim Kapranov, ein einzelner Entwickler in Belgrad, Serbien. Kontakt: support@ovumcy.app.",
  rights:
    "Der Widerruf berührt nicht, was vorher gesendet wurde (Art. 7 Abs. 3 DSGVO). Sie können der Verarbeitung außerdem widersprechen (Art. 21 DSGVO) und sich bei einer Aufsichtsbehörde beschweren (Art. 77 DSGVO): in Serbien beim Beauftragten für Informationen von öffentlicher Bedeutung und Schutz personenbezogener Daten oder bei der Behörde Ihres EU-Landes.",
  policyLinkLabel: "Datenschutzerklärung",
  policyUnavailable: "Der Browser konnte nicht geöffnet werden. Die Erklärung finden Sie unter",
  agreeLabel: "Ich stimme zu",
  declineLabel: "Nicht jetzt",
};

const consentCopyFr: DataSharingConsentCopy = {
  titles: {
    managedSync: "Activer la synchronisation chiffrée avec Ovumcy Cloud ?",
    selfHostedSync: "Activer la synchronisation chiffrée avec votre serveur ?",
    partnerShare: "Partager votre cycle avec un·e partenaire ?",
  },
  intro: {
    sync: "La synchronisation envoie vos données de santé hors de cet appareil. Rien n'est envoyé avant votre accord.",
    partnerShare:
      "Le partage envoie hors de cet appareil une copie réduite de vos données de cycle pour la personne que vous invitez. Rien n'est envoyé avant votre accord.",
  },
  leavesHeading: "Ce qui quitte cet appareil",
  syncItems: {
    backup:
      "Une sauvegarde chiffrée de tout ce que vous enregistrez, avec sa taille, sa somme de contrôle et sa version",
    device: "L'identifiant de cet appareil et le nom que vous lui donnez",
    key: "Votre clé de données, elle-même chiffrée par votre phrase de récupération, et une courte empreinte de cette phrase",
    login: "Votre identifiant ; le serveur ne conserve qu'un hachage de votre mot de passe",
  },
  partnerItems: {
    summary:
      "Niveau résumé : uniquement un résumé du cycle calculé sur votre appareil : jour actuel du cycle, estimation des prochaines règles, durée moyenne et dernière durée du cycle, durée moyenne des règles, nombre de jours renseignés, ainsi que votre tranche d'âge et vos réglages de cycle ; aucune saisie jour par jour",
    full: "Niveau complet : votre tranche d'âge, vos réglages de cycle et le début des dernières règles, plus les saisies jour par jour : jours de règles, flux, humeur, tests d'ovulation, facteurs de cycle, symptômes et notes, ainsi que l'activité sexuelle, la température et la glaire cervicale si vous ne les masquez pas et n'en désactivez pas le suivi",
    never:
      "Jamais partagés : tests de grossesse, données de grossesse, de post-partum et de dépistage, poids, tension artérielle et votre contact de soutien en cas de crise",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud la conserve. Nous voyons des détails techniques, jamais vos données de santé.",
    selfHostedSync:
      "Le serveur auto-hébergé que vous avez configuré la conserve. Son opérateur voit des détails techniques, jamais vos données de santé.",
    partnerShare:
      "Seule la personne qui ouvre votre invitation peut la lire. Ovumcy Cloud conserve la copie mais ne peut pas la lire.",
  },
  encryption:
    "Tout est chiffré de bout en bout sur cet appareil avant l'envoi. Votre phrase de récupération ne quitte jamais l'appareil : le serveur ne peut donc rien déchiffrer.",
  withdrawal: {
    sync: "Vous pouvez retirer ce consentement à tout moment sur cet écran, ou en déconnectant la synchronisation ou en supprimant votre compte.",
    partnerShare:
      "Vous pouvez retirer ce consentement à tout moment sur cet écran, ou en révoquant le partage ou en supprimant votre compte. La révocation supprime sa copie du serveur ; ce qui a déjà été téléchargé peut rester sur son appareil.",
  },
  withdrawControl: {
    title: "Consentement au partage des données",
    givenHeading: "Vous avez consenti à :",
    purposes: {
      managedSync: "La synchronisation chiffrée avec Ovumcy Cloud",
      selfHostedSync: "La synchronisation chiffrée avec votre serveur",
      partnerShare: "Le partage de votre cycle avec un·e partenaire",
    },
    stops:
      "Une fois le consentement retiré, les nouvelles sauvegardes et les mises à jour pour votre partenaire ne quittent plus cet appareil. Une sauvegarde, une connexion, une récupération ou une invitation vous redemandera d'abord votre consentement.",
    keeps:
      "Le retrait ne supprime ni votre compte ni la sauvegarde déjà présente sur le serveur : ils restent en place jusqu'à ce que vous déconnectiez la synchronisation ou supprimiez votre compte.",
    revokesPartners:
      "Si un partenaire a accès à votre cycle, cet accès est aussi révoqué après confirmation : sa copie est supprimée du serveur ; ce qu'il a déjà téléchargé peut rester sur son appareil. Les invitations pas encore acceptées sont annulées.",
    confirmRevoke:
      "Retirer le consentement et révoquer l'accès de ces partenaires ? Leur copie sera supprimée du serveur.",
    confirmRevokeLabel: "Retirer et révoquer",
    withdrawLabel: "Retirer le consentement",
    withdrawn: "Consentement retiré. Rien d'autre n'est envoyé tant que vous n'acceptez pas à nouveau.",
    failed: "Impossible de retirer le consentement. Réessayez.",
    withdrawnAndRevoked:
      "Consentement retiré et accès des partenaires révoqué. Rien d'autre n'est envoyé tant que vous n'acceptez pas à nouveau.",
    revokeFailed:
      "Ce n'est pas terminé : un partenaire peut peut-être encore lire la dernière copie, ou une invitation ouverte peut encore fonctionner. Les partenaires ne reçoivent plus de nouvelles données. Une fois en ligne, ouvrez « Avancé » et révoquez tout ce qui figure encore dans « Accès partenaires actifs » et « Invitations en attente ».",
    signedOut:
      "Ce n'est pas terminé : votre session Ovumcy Cloud est fermée, l'accès n'a donc pas pu être révoqué. Si vous avez invité un partenaire, il peut peut-être encore lire la dernière copie. Plus rien n'est envoyé. Reconnectez-vous, puis ouvrez « Avancé » et révoquez tout ce qui figure encore dans « Accès partenaires actifs » et « Invitations en attente ».",
    signInLabel: "Se reconnecter",
  },
  legalBasis:
    "Base légale : votre consentement (RGPD, art. 6, par. 1, a) et, s'agissant de données de santé, votre consentement explicite (art. 9, par. 2, a).",
  controller:
    "Responsable du traitement : Maksim Kapranov, développeur indépendant à Belgrade (Serbie). Contact : support@ovumcy.app.",
  rights:
    "Le retrait du consentement ne remet pas en cause ce qui a été envoyé avant (art. 7, par. 3). Vous pouvez aussi vous opposer au traitement (art. 21) et introduire une réclamation auprès d'une autorité de contrôle (art. 77) : en Serbie, le Commissaire à l'information d'importance publique et à la protection des données personnelles, ou l'autorité de votre pays de l'UE.",
  policyLinkLabel: "Politique de confidentialité",
  policyUnavailable: "Impossible d'ouvrir un navigateur. La politique se trouve à l'adresse",
  agreeLabel: "J'accepte",
  declineLabel: "Pas maintenant",
};

const consentCopyEs: DataSharingConsentCopy = {
  titles: {
    managedSync: "¿Activar la sincronización cifrada con Ovumcy Cloud?",
    selfHostedSync: "¿Activar la sincronización cifrada con tu servidor?",
    partnerShare: "¿Compartir tu ciclo con tu pareja?",
  },
  intro: {
    sync: "La sincronización envía tus datos de salud fuera de este dispositivo. No se envía nada hasta que aceptes.",
    partnerShare:
      "Compartir con tu pareja envía fuera de este dispositivo una copia reducida de tus datos del ciclo para la persona que invites. No se envía nada hasta que aceptes.",
  },
  leavesHeading: "Qué sale de este dispositivo",
  syncItems: {
    backup:
      "Una copia de seguridad cifrada de todo lo que registras, con su tamaño, suma de comprobación y versión",
    device: "El ID de este dispositivo y el nombre que le pongas",
    key: "Tu clave de datos, cifrada a su vez con tu frase de recuperación, y una huella corta de la frase",
    login: "Tu usuario; el servidor solo guarda un hash de tu contraseña",
  },
  partnerItems: {
    summary:
      "Nivel resumen: solo un resumen del ciclo calculado en tu dispositivo: día actual del ciclo, estimación de la próxima regla, duración media y última del ciclo, duración media de la regla, número de días registrados, además de tu grupo de edad y ajustes del ciclo; sin registros día a día",
    full: "Nivel completo: tu grupo de edad, ajustes del ciclo e inicio de la última regla, más los registros día a día: días de regla, flujo, estado de ánimo, pruebas de ovulación, factores del ciclo, síntomas y notas, y también actividad sexual, temperatura y moco cervical si no los ocultas ni desactivas su seguimiento",
    never:
      "Nunca se comparten: pruebas de embarazo, datos de embarazo, posparto y cribado, peso, tensión arterial y tu contacto de apoyo en crisis",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud la guarda. Vemos datos técnicos, nunca tus datos de salud.",
    selfHostedSync:
      "La guarda el servidor autoalojado que configuraste. Su operador ve datos técnicos, nunca tus datos de salud.",
    partnerShare:
      "Solo la persona que abra tu invitación puede leerla. Ovumcy Cloud guarda la copia, pero no puede leerla.",
  },
  encryption:
    "Todo se cifra de extremo a extremo en este dispositivo antes de enviarse. Tu frase de recuperación nunca sale del dispositivo, así que el servidor no puede descifrarlo.",
  withdrawal: {
    sync: "Puedes retirar este consentimiento en cualquier momento en esta pantalla, o desconectando la sincronización o eliminando tu cuenta.",
    partnerShare:
      "Puedes retirar este consentimiento en cualquier momento en esta pantalla, o revocando el acceso o eliminando tu cuenta. Al revocarlo se borra su copia del servidor; lo que ya haya descargado puede quedar en su dispositivo.",
  },
  withdrawControl: {
    title: "Consentimiento para compartir datos",
    givenHeading: "Diste tu consentimiento para:",
    purposes: {
      managedSync: "La sincronización cifrada con Ovumcy Cloud",
      selfHostedSync: "La sincronización cifrada con tu servidor",
      partnerShare: "Compartir tu ciclo con tu pareja",
    },
    stops:
      "Al retirarlo, las nuevas copias de seguridad y las actualizaciones para tu pareja dejan de salir de este dispositivo. Antes de una copia de seguridad, un inicio de sesión, una recuperación o una invitación, se te volverá a pedir el consentimiento.",
    keeps:
      "Retirarlo no borra tu cuenta ni la copia de seguridad que ya está en el servidor: se mantienen hasta que desconectes la sincronización o elimines tu cuenta.",
    revokesPartners:
      "Si una pareja tiene acceso a tu ciclo, también se revoca tras una confirmación: su copia se borra del servidor; lo que ya haya descargado puede quedar en su dispositivo. Las invitaciones que nadie ha aceptado aún se cancelan.",
    confirmRevoke:
      "¿Retirar el consentimiento y revocar el acceso de estas parejas? Su copia se borrará del servidor.",
    confirmRevokeLabel: "Retirar y revocar",
    withdrawLabel: "Retirar el consentimiento",
    withdrawn: "Consentimiento retirado. No se envía nada más hasta que vuelvas a aceptar.",
    failed: "No se pudo retirar el consentimiento. Inténtalo de nuevo.",
    withdrawnAndRevoked:
      "Consentimiento retirado y acceso de pareja revocado. No se envía nada más hasta que vuelvas a aceptar.",
    revokeFailed:
      "Aún no ha terminado: es posible que una pareja todavía pueda leer la última copia o que una invitación abierta siga funcionando. Las parejas no reciben datos nuevos. Cuando tengas conexión, abre «Avanzado» y revoca todo lo que siga en «Accesos de pareja activos» e «Invitaciones pendientes».",
    signedOut:
      "Aún no ha terminado: tu sesión de Ovumcy Cloud está cerrada, así que no se pudo revocar el acceso. Si invitaste a una pareja, es posible que todavía pueda leer la última copia. Ya no se envía nada. Vuelve a iniciar sesión, abre «Avanzado» y revoca todo lo que siga en «Accesos de pareja activos» e «Invitaciones pendientes».",
    signInLabel: "Volver a iniciar sesión",
  },
  legalBasis:
    "Base jurídica: tu consentimiento (RGPD, art. 6.1.a) y, al tratarse de datos de salud, tu consentimiento explícito (art. 9.2.a).",
  controller:
    "Responsable del tratamiento: Maksim Kapranov, desarrollador independiente en Belgrado (Serbia). Contacto: support@ovumcy.app.",
  rights:
    "Retirar el consentimiento no afecta a lo enviado antes (art. 7.3). También puedes oponerte al tratamiento (art. 21) y presentar una reclamación ante una autoridad de control (art. 77): en Serbia, el Comisionado para la Información de Importancia Pública y la Protección de Datos Personales, o la autoridad de tu país de la UE.",
  policyLinkLabel: "Política de privacidad",
  policyUnavailable: "No se pudo abrir un navegador. La política está en",
  agreeLabel: "Acepto",
  declineLabel: "Ahora no",
};

const consentCopyIt: DataSharingConsentCopy = {
  titles: {
    managedSync: "Attivare la sincronizzazione cifrata con Ovumcy Cloud?",
    selfHostedSync: "Attivare la sincronizzazione cifrata con il tuo server?",
    partnerShare: "Condividere il tuo ciclo con il partner?",
  },
  intro: {
    sync: "La sincronizzazione invia i tuoi dati sanitari fuori da questo dispositivo. Non viene inviato nulla finché non accetti.",
    partnerShare:
      "La condivisione invia fuori da questo dispositivo una copia ridotta dei dati del ciclo per la persona che inviti. Non viene inviato nulla finché non accetti.",
  },
  leavesHeading: "Cosa lascia questo dispositivo",
  syncItems: {
    backup:
      "Un backup cifrato di tutto ciò che registri, con dimensione, checksum e versione",
    device: "L'ID di questo dispositivo e il nome che gli assegni",
    key: "La tua chiave dei dati, a sua volta cifrata con la frase di recupero, e una breve impronta della frase",
    login: "Il tuo login; il server conserva solo un hash della password",
  },
  partnerItems: {
    summary:
      "Livello riepilogo: solo un riepilogo del ciclo calcolato sul tuo dispositivo: giorno attuale del ciclo, stima delle prossime mestruazioni, durata media e ultima del ciclo, durata media delle mestruazioni, numero di giorni registrati, oltre alla tua fascia d'età e alle impostazioni del ciclo; nessuna registrazione giorno per giorno",
    full: "Livello completo: la tua fascia d'età, le impostazioni del ciclo e l'inizio delle ultime mestruazioni, più le registrazioni giorno per giorno: giorni di mestruazione, flusso, umore, test di ovulazione, fattori del ciclo, sintomi e note, oltre ad attività sessuale, temperatura e muco cervicale se non li nascondi e non ne disattivi il monitoraggio",
    never:
      "Mai condivisi: test di gravidanza, dati su gravidanza, post-partum e screening, peso, pressione arteriosa e il tuo contatto di supporto in caso di crisi",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud lo conserva. Vediamo dettagli tecnici, mai i tuoi dati sanitari.",
    selfHostedSync:
      "Lo conserva il server self-hosted che hai configurato. Il suo gestore vede dettagli tecnici, mai i tuoi dati sanitari.",
    partnerShare:
      "Solo chi apre il tuo invito può leggerla. Ovumcy Cloud conserva la copia ma non può leggerla.",
  },
  encryption:
    "Tutto viene cifrato end-to-end su questo dispositivo prima dell'invio. La frase di recupero non lascia mai il dispositivo, quindi il server non può decifrare nulla.",
  withdrawal: {
    sync: "Puoi revocare questo consenso in qualsiasi momento da questa schermata, oppure scollegando la sincronizzazione o eliminando l'account.",
    partnerShare:
      "Puoi revocare questo consenso in qualsiasi momento da questa schermata, oppure revocando l'accesso o eliminando l'account. La revoca dell'accesso cancella la sua copia dal server; ciò che ha già scaricato può restare sul suo dispositivo.",
  },
  withdrawControl: {
    title: "Consenso alla condivisione dei dati",
    givenHeading: "Hai dato il consenso a:",
    purposes: {
      managedSync: "Sincronizzazione cifrata con Ovumcy Cloud",
      selfHostedSync: "Sincronizzazione cifrata con il tuo server",
      partnerShare: "Condivisione del tuo ciclo con il partner",
    },
    stops:
      "Dopo la revoca, i nuovi backup e gli aggiornamenti per il partner non lasciano più questo dispositivo. Prima di un backup, un accesso, un recupero o un invito, ti verrà chiesto di nuovo il consenso.",
    keeps:
      "La revoca non cancella l'account né il backup già sul server: restano finché non scolleghi la sincronizzazione o elimini l'account.",
    revokesPartners:
      "Se un partner ha accesso al tuo ciclo, anche questo accesso viene revocato dopo una conferma: la sua copia viene cancellata dal server; ciò che ha già scaricato può restare sul suo dispositivo. Gli inviti non ancora accettati vengono annullati.",
    confirmRevoke:
      "Revocare il consenso e l'accesso di questi partner? La loro copia verrà cancellata dal server.",
    confirmRevokeLabel: "Revoca consenso e accesso",
    withdrawLabel: "Revoca il consenso",
    withdrawn: "Consenso revocato. Non viene inviato altro finché non accetti di nuovo.",
    failed: "Impossibile revocare il consenso. Riprova.",
    withdrawnAndRevoked:
      "Consenso e accesso dei partner revocati. Non viene inviato altro finché non accetti di nuovo.",
    revokeFailed:
      "Non è ancora finito: un partner potrebbe ancora leggere l'ultima copia, oppure un invito aperto potrebbe ancora funzionare. I partner non ricevono nuovi dati. Quando sei online, apri «Avanzate» e revoca tutto ciò che è ancora elencato in «Accessi partner attivi» e «Inviti in sospeso».",
    signedOut:
      "Non è ancora finito: la tua sessione di Ovumcy Cloud è chiusa, quindi non è stato possibile revocare l'accesso. Se hai invitato un partner, potrebbe ancora leggere l'ultima copia. Non viene inviato altro. Accedi di nuovo, poi apri «Avanzate» e revoca tutto ciò che è ancora elencato in «Accessi partner attivi» e «Inviti in sospeso».",
    signInLabel: "Accedi di nuovo",
  },
  legalBasis:
    "Base giuridica: il tuo consenso (art. 6, par. 1, lett. a GDPR) e, trattandosi di dati sulla salute, il tuo consenso esplicito (art. 9, par. 2, lett. a GDPR).",
  controller:
    "Titolare del trattamento: Maksim Kapranov, sviluppatore indipendente a Belgrado (Serbia). Contatto: support@ovumcy.app.",
  rights:
    "La revoca del consenso non pregiudica ciò che è stato inviato prima (art. 7, par. 3). Puoi anche opporti al trattamento (art. 21) e proporre reclamo a un'autorità di controllo (art. 77): in Serbia il Commissario per le informazioni di interesse pubblico e la protezione dei dati personali, oppure l'autorità del tuo Paese UE.",
  policyLinkLabel: "Informativa sulla privacy",
  policyUnavailable: "Impossibile aprire un browser. L'informativa si trova all'indirizzo",
  agreeLabel: "Accetto",
  declineLabel: "Non ora",
};

const consentCopyDa: DataSharingConsentCopy = {
  titles: {
    managedSync: "Vil du slå krypteret synkronisering med Ovumcy Cloud til?",
    selfHostedSync: "Vil du slå krypteret synkronisering med din server til?",
    partnerShare: "Vil du dele din cyklus med en partner?",
  },
  intro: {
    sync: "Synkronisering sender dine sundhedsdata væk fra denne enhed. Der sendes ikke noget, før du siger ja.",
    partnerShare:
      "Deling med en partner sender en forkortet kopi af dine cyklusdata væk fra denne enhed til den person, du inviterer. Der sendes ikke noget, før du siger ja.",
  },
  leavesHeading: "Hvad forlader denne enhed",
  syncItems: {
    backup:
      "En krypteret backup af alt, hvad du registrerer, med størrelse, kontrolsum og version",
    device: "Denne enheds id og det navn, du giver den",
    key: "Din datanøgle, som selv er krypteret med din gendannelsesfrase, og et kort fingeraftryk af frasen",
    login: "Dit login; serveren gemmer kun en hash af din adgangskode",
  },
  partnerItems: {
    summary:
      "Oversigtsniveau: kun en cyklusoversigt, der er beregnet på din enhed: nuværende cyklusdag, estimat for næste menstruation, gennemsnitlig og seneste cykluslængde, gennemsnitlig menstruationslængde, antal registrerede dage samt din aldersgruppe og dine cyklusindstillinger; ingen registreringer dag for dag",
    full: "Fuldt niveau: din aldersgruppe, dine cyklusindstillinger og første dag i din seneste menstruation samt registreringer dag for dag: menstruationsdage, blødning, humør, ægløsningstests, cyklusfaktorer, symptomer og noter, og desuden seksuel aktivitet, temperatur og livmoderhalsslim, medmindre du skjuler dem eller slår registreringen af dem fra",
    never:
      "Deles aldrig: graviditetstests, data om graviditet, barselsperioden og screening, vægt, blodtryk og din kontakt til krisehjælp",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud gemmer dem. Vi ser tekniske oplysninger, aldrig dine sundhedsdata.",
    selfHostedSync:
      "Den selvhostede server, du har sat op, gemmer dem. Dens ejer ser tekniske oplysninger, aldrig dine sundhedsdata.",
    partnerShare:
      "Kun den person, der åbner din invitation, kan læse dem. Ovumcy Cloud gemmer kopien, men kan ikke læse den.",
  },
  encryption:
    "Alt bliver krypteret ende til ende på denne enhed, før det sendes. Din gendannelsesfrase forlader aldrig enheden, så serveren kan ikke dekryptere noget.",
  withdrawal: {
    sync: "Du kan når som helst trække dit samtykke tilbage på denne skærm, eller ved at afbryde synkroniseringen eller slette din konto.",
    partnerShare:
      "Du kan når som helst trække dit samtykke tilbage på denne skærm, eller ved at fjerne partnerens adgang eller slette din konto. Når du fjerner adgangen, slettes partnerens kopi fra serveren; det, partneren allerede har downloadet, kan blive liggende på partnerens enhed.",
  },
  withdrawControl: {
    title: "Samtykke til deling af data",
    givenHeading: "Du har givet samtykke til:",
    purposes: {
      managedSync: "Krypteret synkronisering med Ovumcy Cloud",
      selfHostedSync: "Krypteret synkronisering med din server",
      partnerShare: "Deling af din cyklus med en partner",
    },
    stops:
      "Når du trækker samtykket tilbage, forlader nye backups og opdateringer til partnere ikke længere denne enhed. Ved en backup, et login, en gendannelse eller en partnerinvitation bliver du først spurgt om samtykke igen.",
    keeps:
      "Når du trækker samtykket tilbage, slettes hverken din konto eller den backup, der allerede ligger på serveren: De bliver liggende, indtil du afbryder synkroniseringen eller sletter din konto.",
    revokesPartners:
      "Hvis en partner kan læse din cyklus, bliver partnerens adgang også fjernet efter en bekræftelse: Partnerens kopi slettes fra serveren; det, partneren allerede har downloadet, kan blive liggende på partnerens enhed. Invitationer, som ingen har accepteret endnu, annulleres.",
    confirmRevoke:
      "Vil du trække samtykket tilbage og fjerne adgangen for disse partnere? Deres kopi bliver slettet fra serveren.",
    confirmRevokeLabel: "Træk tilbage og fjern adgang",
    withdrawLabel: "Træk samtykke tilbage",
    withdrawn: "Samtykket er trukket tilbage. Der sendes ikke mere, før du siger ja igen.",
    failed: "Samtykket kunne ikke trækkes tilbage. Prøv igen.",
    withdrawnAndRevoked:
      "Samtykket er trukket tilbage, og partnernes adgang er fjernet. Der sendes ikke mere, før du siger ja igen.",
    revokeFailed:
      "Ikke færdig endnu: En partner kan måske stadig læse den seneste kopi, eller en åben invitation virker måske stadig. Partnere får ingen nye data. Når du er online, skal du åbne “Avanceret” og fjerne alt, der stadig står under “Aktiv partneradgang” og “Ventende invitationer”.",
    signedOut:
      "Ikke færdig endnu: Du er logget ud af Ovumcy Cloud, så adgangen kunne ikke fjernes. Hvis du har inviteret en partner, kan partneren måske stadig læse den seneste kopi. Der sendes ikke mere. Log ind igen, åbn “Avanceret”, og fjern alt, der stadig står under “Aktiv partneradgang” og “Ventende invitationer”.",
    signInLabel: "Log ind igen",
  },
  legalBasis:
    "Retsgrundlag: dit samtykke (GDPR art. 6, stk. 1, litra a) og, da det er helbredsoplysninger, dit udtrykkelige samtykke (art. 9, stk. 2, litra a).",
  controller:
    "Dataansvarlig: Maksim Kapranov, selvstændig udvikler i Beograd, Serbien. Kontakt: support@ovumcy.app.",
  rights:
    "Tilbagetrækning af samtykke påvirker ikke det, der allerede er sendt (art. 7, stk. 3). Du kan også gøre indsigelse mod behandlingen (art. 21) og klage til en tilsynsmyndighed (art. 77): i Serbien Kommissæren for information af offentlig betydning og beskyttelse af personoplysninger, eller myndigheden i dit EU-land.",
  policyLinkLabel: "Privatlivspolitik",
  policyUnavailable: "Der kunne ikke åbnes en browser. Politikken findes på",
  agreeLabel: "Jeg accepterer",
  declineLabel: "Ikke nu",
};

const consentCopyMs: DataSharingConsentCopy = {
  titles: {
    managedSync: "Hidupkan penyegerakan tersulit dengan Ovumcy Cloud?",
    selfHostedSync: "Hidupkan penyegerakan tersulit dengan pelayan anda?",
    partnerShare: "Kongsi kitaran anda dengan pasangan?",
  },
  intro: {
    sync: "Penyegerakan menghantar data kesihatan anda keluar dari peranti ini. Tiada apa-apa dihantar sehingga anda bersetuju.",
    partnerShare:
      "Perkongsian pasangan menghantar salinan terkurang data kitaran anda keluar dari peranti ini untuk orang yang anda jemput. Tiada apa-apa dihantar sehingga anda bersetuju.",
  },
  leavesHeading: "Apa yang meninggalkan peranti ini",
  syncItems: {
    backup:
      "Sandaran tersulit bagi segala yang anda catat, dengan saiz, hasil semak dan versinya",
    device: "ID peranti ini dan label yang anda berikan kepadanya",
    key: "Kunci data anda, yang sendiri disulitkan di bawah frasa pemulihan anda, dan cap jari ringkas bagi frasa itu",
    login: "Log masuk anda; pelayan hanya menyimpan cincangan kata laluan anda",
  },
  partnerItems: {
    summary: "Tahap ringkasan: hanya ringkasan kitaran yang dikira pada peranti anda: hari kitaran semasa, anggaran haid seterusnya, purata dan panjang kitaran terakhir, purata tempoh haid, bilangan hari yang dicatat, serta kumpulan umur dan tetapan kitaran anda; tiada entri hari demi hari",
    full: "Tahap penuh: kumpulan umur, tetapan kitaran dan permulaan haid terakhir anda, serta entri hari demi hari: hari haid, aliran, mood, ujian ovulasi, faktor kitaran, simptom dan nota, dan juga aktiviti seksual, suhu dan lendir serviks melainkan anda menyembunyikannya atau mematikan penjejakannya",
    never:
      "Tidak pernah dikongsi: ujian kehamilan, data kehamilan, selepas bersalin dan saringan, berat badan, tekanan darah dan kenalan sokongan krisis anda",
  },
  recipient: {
    managedSync:
      "Ovumcy Cloud menyimpannya. Kami melihat butiran teknikal, tidak pernah data kesihatan anda.",
    selfHostedSync:
      "Pelayan yang dihoskan sendiri yang anda sediakan menyimpannya. Pengendalinya melihat butiran teknikal, tidak pernah data kesihatan anda.",
    partnerShare:
      "Hanya orang yang membuka jemputan anda boleh membacanya. Ovumcy Cloud menyimpan salinan itu tetapi tidak dapat membacanya.",
  },
  encryption:
    "Ia disulitkan hujung ke hujung pada peranti ini sebelum dihantar. Frasa pemulihan anda tidak pernah meninggalkan peranti, jadi pelayan tidak dapat menyahsulitnya.",
  withdrawal: {
    sync: "Anda boleh menarik balik persetujuan ini pada bila-bila masa pada skrin ini, atau dengan memutuskan penyegerakan atau memadam akaun anda.",
    partnerShare:
      "Anda boleh menarik balik persetujuan ini pada bila-bila masa pada skrin ini, atau dengan membatalkan akses pasangan atau memadam akaun anda. Pembatalan akses memadam salinan mereka daripada pelayan; apa-apa yang sudah mereka muat turun mungkin kekal pada peranti mereka.",
  },
  withdrawControl: {
    title: "Persetujuan perkongsian data",
    givenHeading: "Anda bersetuju dengan:",
    purposes: {
      managedSync: "Penyegerakan tersulit dengan Ovumcy Cloud",
      selfHostedSync: "Penyegerakan tersulit dengan pelayan anda",
      partnerShare: "Berkongsi kitaran anda dengan pasangan",
    },
    stops:
      "Menarik balik persetujuan menghentikan sandaran baharu dan kemas kini pasangan daripada meninggalkan peranti ini. Sandaran, log masuk, pemulihan atau jemputan pasangan akan meminta persetujuan anda semula terlebih dahulu.",
    keeps:
      "Menarik balik persetujuan tidak memadam akaun anda atau sandaran yang sudah ada pada pelayan: ia kekal sehingga anda memutuskan penyegerakan atau memadam akaun anda.",
    revokesPartners:
      "Jika seorang pasangan boleh membaca kitaran anda, aksesnya turut dibatalkan, selepas pengesahan: salinan mereka dipadam daripada pelayan; apa-apa yang sudah mereka muat turun mungkin kekal pada peranti mereka. Jemputan yang belum diterima oleh sesiapa akan dibatalkan.",
    confirmRevoke:
      "Tarik balik persetujuan dan batalkan akses untuk pasangan ini? Salinan mereka dipadam daripada pelayan.",
    confirmRevokeLabel: "Tarik balik dan batalkan",
    withdrawLabel: "Tarik balik persetujuan",
    withdrawn: "Persetujuan ditarik balik. Tiada apa-apa lagi dihantar sehingga anda bersetuju semula.",
    failed: "Persetujuan tidak dapat ditarik balik. Cuba lagi.",
    withdrawnAndRevoked:
      "Persetujuan ditarik balik dan akses pasangan dibatalkan. Tiada apa-apa lagi dihantar sehingga anda bersetuju semula.",
    revokeFailed:
      "Belum selesai: pasangan mungkin masih boleh membaca salinan terakhir, atau jemputan yang terbuka mungkin masih berfungsi. Pasangan tidak menerima data baharu. Apabila anda dalam talian, buka “Lanjutan” dan batalkan semua yang masih disenaraikan di bawah “Akses pasangan yang aktif” dan “Jemputan belum diterima”.",
    signedOut:
      "Belum selesai: anda telah dilog keluar daripada Ovumcy Cloud, jadi akses tidak dapat dibatalkan. Jika anda pernah menjemput pasangan, mereka mungkin masih boleh membaca salinan terakhir. Tiada apa-apa lagi dihantar. Log masuk semula, kemudian buka “Lanjutan” dan batalkan semua yang masih disenaraikan di bawah “Akses pasangan yang aktif” dan “Jemputan belum diterima”.",
    signInLabel: "Log masuk semula",
  },
  legalBasis:
    "Asas undang-undang: persetujuan anda (GDPR Art. 6(1)(a)) dan, kerana ini data kesihatan, persetujuan nyata anda (Art. 9(2)(a)).",
  controller:
    "Pengawal data: Maksim Kapranov, pembangun bebas di Belgrade, Serbia. Hubungi: support@ovumcy.app.",
  rights:
    "Menarik balik persetujuan tidak menjejaskan apa yang telah dihantar sebelumnya (Art. 7(3)). Anda juga boleh membantah pemprosesan (Art. 21) dan membuat aduan kepada pihak berkuasa penyeliaan (Art. 77): di Serbia, Pesuruhjaya bagi Maklumat Berkepentingan Awam dan Perlindungan Data Peribadi, atau pihak berkuasa di negara EU anda.",
  policyLinkLabel: "Dasar privasi",
  policyUnavailable: "Tidak dapat membuka pelayar. Dasar itu terdapat di",
  agreeLabel: "Saya bersetuju",
  declineLabel: "Bukan sekarang",
};

const DATA_SHARING_CONSENT_COPY: Record<InterfaceLanguage, DataSharingConsentCopy> = {
  en: consentCopyEn,
  ru: consentCopyRu,
  de: consentCopyDe,
  fr: consentCopyFr,
  es: consentCopyEs,
  it: consentCopyIt,
  da: consentCopyDa,
  ms: consentCopyMs,
};

export function selectDataSharingConsentCopy(
  language: InterfaceLanguage,
): DataSharingConsentCopy {
  return DATA_SHARING_CONSENT_COPY[language];
}
