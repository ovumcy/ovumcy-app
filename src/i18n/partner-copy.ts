import type { InterfaceLanguage } from "../models/profile";
import { resolveCopyLanguage } from "./runtime";
import { ruDayWord } from "./ru-plural";

const partnerCopyEn = {
  title: "Partner access",
  startOwnDiaryLabel: "Start your own diary",
  subtitle:
    "Invite a partner by link, choose the access level, and revoke access quickly when needed.",
  planLocked:
    "Partner access is a premium Ovumcy Cloud feature for the owner account that creates the invite.",
  ownerTitle: "Invite a partner",
  ownerHint:
    "Ovumcy issues a private invite link from your Ovumcy Cloud account. The partner accepts it in the app on their own device, as a guest or with their own Ovumcy Cloud account.",
  accessLevelLabel: "Access level",
  accessLevelSummary: "Summary only",
  accessLevelFull: "Full access",
  accessLevelSummaryHint:
    "Share the lighter summary view instead of detailed day-by-day history.",
  accessLevelFullHint:
    "Allow the full shared view, including detailed day-by-day history when it is available.",
  issueInviteLabel: "Create invite link",
  inviteLinkTitle: "Invite link",
  inviteLinkHint:
    "Share this link with the partner. They can accept it as a guest or after signing in to their own Ovumcy Cloud account. The link is shown only once, so share it now.",
  shareInviteLinkLabel: "Share invite link",
  shareInviteLinkUnavailable:
    "This browser cannot open a share sheet, so this invite link cannot be sent from here. Create a new invite in the Ovumcy app on your phone, or in a browser that supports sharing.",
  inviteReplacedNotice:
    "A newer invite link replaced the earlier one. Only the newest link can be accepted.",
  pendingInvitesTitle: "Pending invites",
  pendingInvitesEmpty: "No pending invites yet.",
  pendingInviteLabel: "Invite link pending",
  activePartnersTitle: "Active partner access",
  activePartnersEmpty: "No active partner access yet.",
  activePartnerLabel: "Partner access",
  grantReshareRequiredHint:
    "This device cannot send updates to this partner. If none of your other devices does, revoke access and send a new invite to keep sharing.",
  sharedGrantLegacyHint:
    "This shared view may no longer update. Ask the owner to remove your access and send a new invite.",
  sharedWithMeTitle: "Access shared with this account",
  sharedWithMeHint:
    "This Ovumcy Cloud account already has partner access. The granted access level stays visible here even after the invite banner is gone.",
  sharedWithMeEmpty: "No partner access has been shared with this account.",
  sharedGrantLabel: "Shared cycle view",
  lastSeenLabel: "Shared view last fetched",
  lastSeenNever: "Not fetched yet.",
  openSharedViewLabel: "Open shared view",
  revokeInviteLabel: "Revoke invite",
  revokeGrantLabel: "Revoke access",
  revokeGrantCancelsInvites:
    "This also cancels every invite that has not been accepted yet. Their links stop working.",
  acceptTitle: "Accept partner invite",
  acceptReadyHint:
    "This link is ready to be accepted on the currently signed-in Ovumcy Cloud account.",
  acceptSignInHint:
    "Sign in to your Ovumcy Cloud account first, then accept this partner invite on this device.",
  acceptActionLabel: "Accept invite",
  acceptChoiceHint:
    "Accept this invite as a guest on this device, or sign in to your Ovumcy Cloud account first.",
  acceptChoiceHintWeb:
    "Guest access works only in the Ovumcy app: open this invite link there to accept it as a guest. The invite stays unused until then. Or sign in to your Ovumcy Cloud account to accept it here.",
  acceptAsGuestActionLabel: "Accept as guest",
  acceptSignInActionLabel: "Sign in to accept",
  statusInviteIssued: "Partner invite link created.",
  statusInviteAccepted: "Partner invite accepted on this device.",
  statusInviteRevoked: "Pending partner invite revoked.",
  statusGrantRevoked:
    "Partner access revoked. Pending invite links were revoked too.",
  sharedViewTitle: "Shared cycle view",
  sharedViewSubtitle:
    "This read-only view is available only through Ovumcy Cloud partner sharing.",
  sharedViewBackLabel: "Back to partner access",
  sharedViewLoadingTitle: "Loading shared view",
  sharedViewLoadingSubtitle:
    "Decrypting the shared partner view on this device.",
  sharedViewNotReady:
    "The owner has not uploaded shared data for this grant yet.",
  sharedViewLocked:
    "This device cannot open the shared view because the invite key is missing.",
  sharedViewRekeyed:
    "The owner renewed this share. Open the new invite link from the owner to keep viewing.",
  sharedViewAccessEnded:
    "This share has ended. Ask the owner for a new invite link to view it again.",
  sharedViewSummaryHint:
    "Summary access keeps the lighter shared overview without detailed day-by-day history.",
  sharedViewFullHint:
    "Full access includes the shared summary and the detailed day-by-day history that the owner allowed.",
  sharedViewGeneratedAtLabel: "Updated",
  sharedViewMetricsTitle: "Shared summary",
  sharedViewHistoryTitle: "Recent shared history",
  sharedViewHistoryEmpty: "No shared day-by-day history is available yet.",
  sharedViewCycleDayLabel: "Cycle day",
  sharedViewNextPeriodLabel: "Next period window",
  sharedViewLastCycleLabel: "Last cycle",
  sharedViewAverageCycleLabel: "Average cycle",
  sharedViewAveragePeriodLabel: "Average period",
  sharedViewLoggedDaysLabel: "Logged days",
  sharedViewTopSymptomsLabel: "Top symptoms",
  sharedViewStaleNotice: "Shared data may be out of date — predictions hidden.",
  sharedViewHistoryQualifier: "Showing the last 90 days.",
  errors: {
    notConnected: "Sign in to Ovumcy Cloud first.",
    sessionExpired:
      "Your Ovumcy Cloud session has ended. Sign in again to continue.",
    invalidPartnerInvite:
      "This partner invite is not valid or has already been used. Ask for a new invite link.",
    partnerInviteNotFound: "This partner invite could not be found.",
    partnerInviteExpired: "This partner invite has expired.",
    partnerAccessUnavailable:
      "Partner access is not available for this Ovumcy Cloud account right now.",
    partnerAccessNotFound: "This partner access record could not be found.",
    networkFailed: "Unable to reach Ovumcy Cloud right now.",
    partnerInviteLimitReached:
      "You have reached the invite limit: too many pending invites, or too many created in the last 24 hours. Revoke a pending invite, or try again later.",
    partnerGrantLimitReached:
      "The person who invited you already shares with the maximum number of partners. Ask them to remove a partner and send you a new invite.",
    rateLimited: "Too many attempts. Please wait a moment before trying again.",
    generic: "Unable to update partner access right now. Please try again.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Partner invitations",
  guestUpgrade: {
    ctaLabel: "Keep your access",
    ctaHint:
      "Add a password so this shared access keeps working even after this device's guest session expires.",
    formTitle: "Keep your access",
    formHint:
      "This turns your guest access into a normal Ovumcy Cloud account. You'll get an Account ID to sign in with and a one-time recovery code — save both somewhere safe.",
    passwordLabel: "Password",
    passwordPlaceholder: "Enter password",
    submitLabel: "Keep access",
    cancelLabel: "Cancel",
    deviceAuthPrompt:
      "Confirm with device security to keep access to this shared account.",
    successMessage:
      "Your access is saved. Save the Account ID and recovery code below — the recovery code won't be shown again.",
    alreadyUpgradedMessage: "This account has already been upgraded.",
    revealTitle: "Save your Account ID and recovery code",
    revealHint:
      "You sign in with the Account ID and your password. The recovery code is shown only once; use it if you ever forget the password.",
    revealAccountIdLabel: "Account ID",
    revealConfirmLabel: "I have saved it",
    nudgeMessage: (days: number) =>
      `Your guest access expires in ${days} ${days === 1 ? "day" : "days"} — keep it before then.`,
    errors: {
      passwordRequired: "Password is required.",
      passwordTooShort: "Password must be at least 12 characters.",
      passwordTooLong:
        "Password is too long: use at most 72 characters, fewer with non-Latin letters or emoji.",
      invalidRegistrationInput:
        "Choose another password: this one is common, or it contains the app's name.",
      registrationFailed:
        "Unable to create the account right now. Please try again.",
      unauthorized:
        "This session has expired. Ask the owner for a new invite link.",
      rateLimited:
        "Too many attempts. Please wait a moment before trying again.",
      deviceAuthUnavailable:
        "Set up a device passcode or biometrics before keeping this shared access.",
      deviceAuthFailed:
        "Unable to confirm device security right now. Please try again.",
      generic: "Unable to save your access right now. Please try again.",
    },
  },
} as const;

const partnerCopyDe = {
  title: "Partnerzugriff",
  startOwnDiaryLabel: "Eigenes Tagebuch beginnen",
  subtitle:
    "Partner per Link einladen, Zugriffslevel wählen und den Zugriff bei Bedarf schnell widerrufen.",
  planLocked:
    "Partnerzugriff ist eine Premium-Funktion des Ovumcy-Cloud-Kontos, das die Einladung erstellt.",
  ownerTitle: "Partner einladen",
  ownerHint:
    "Ovumcy erstellt einen privaten Einladungslink aus Ihrem Ovumcy-Cloud-Konto. Der Partner nimmt ihn in der App auf seinem eigenen Gerät an – als Gast oder mit einem eigenen Ovumcy-Cloud-Konto.",
  accessLevelLabel: "Zugriffslevel",
  accessLevelSummary: "Nur Zusammenfassung",
  accessLevelFull: "Voller Zugriff",
  accessLevelSummaryHint:
    "Teilt die leichtere Zusammenfassung statt einer detaillierten Tageshistorie.",
  accessLevelFullHint:
    "Erlaubt die vollständige geteilte Ansicht, inklusive detaillierter Tageshistorie, wenn sie verfügbar ist.",
  issueInviteLabel: "Einladungslink erstellen",
  inviteLinkTitle: "Einladungslink",
  inviteLinkHint:
    "Teilen Sie diesen Link mit dem Partner. Er kann ihn als Gast annehmen oder nach der Anmeldung bei seinem eigenen Ovumcy-Cloud-Konto. Der Link wird nur einmal angezeigt, teilen Sie ihn daher jetzt.",
  shareInviteLinkLabel: "Einladungslink teilen",
  shareInviteLinkUnavailable:
    "Dieser Browser kann kein Teilen-Menü öffnen, daher kann dieser Einladungslink von hier nicht gesendet werden. Erstellen Sie eine neue Einladung in der Ovumcy-App auf Ihrem Smartphone oder in einem Browser mit Teilen-Funktion.",
  inviteReplacedNotice:
    "Ein neuerer Einladungslink hat den früheren ersetzt. Nur der neueste Link kann angenommen werden.",
  pendingInvitesTitle: "Ausstehende Einladungen",
  pendingInvitesEmpty: "Noch keine ausstehenden Einladungen.",
  pendingInviteLabel: "Einladungslink ausstehend",
  activePartnersTitle: "Aktive Partnerzugriffe",
  activePartnersEmpty: "Noch kein aktiver Partnerzugriff.",
  activePartnerLabel: "Partnerzugriff",
  grantReshareRequiredHint:
    "Dieses Gerät kann diesem Partnerzugriff keine Aktualisierungen senden. Wenn es auch keines Ihrer anderen Geräte tut, widerrufen Sie den Zugriff und senden Sie eine neue Einladung, um weiter zu teilen.",
  sharedGrantLegacyHint:
    "Diese geteilte Ansicht wird möglicherweise nicht mehr aktualisiert. Bitten Sie die Person, die sie geteilt hat, Ihren Zugriff zu entfernen und eine neue Einladung zu senden.",
  sharedWithMeTitle: "Mit diesem Konto geteilter Zugriff",
  sharedWithMeHint:
    "Dieses Ovumcy-Cloud-Konto hat bereits Partnerzugriff. Das gewährte Zugriffslevel bleibt hier sichtbar, auch nachdem das Einladungsbanner verschwunden ist.",
  sharedWithMeEmpty: "Mit diesem Konto wurde noch kein Partnerzugriff geteilt.",
  sharedGrantLabel: "Geteilte Zyklusansicht",
  lastSeenLabel: "Geteilte Ansicht zuletzt abgerufen",
  lastSeenNever: "Noch nicht abgerufen.",
  openSharedViewLabel: "Geteilte Ansicht öffnen",
  revokeInviteLabel: "Einladung widerrufen",
  revokeGrantLabel: "Zugriff widerrufen",
  revokeGrantCancelsInvites:
    "Damit werden auch alle noch nicht angenommenen Einladungen widerrufen. Ihre Links funktionieren dann nicht mehr.",
  acceptTitle: "Partnereinladung annehmen",
  acceptReadyHint:
    "Dieser Link kann mit dem aktuell angemeldeten Ovumcy-Cloud-Konto angenommen werden.",
  acceptSignInHint:
    "Melden Sie sich zuerst bei Ihrem Ovumcy-Cloud-Konto an und nehmen Sie dann diese Partnereinladung auf diesem Gerät an.",
  acceptActionLabel: "Einladung annehmen",
  acceptChoiceHint:
    "Nehmen Sie diese Einladung als Gast auf diesem Gerät an oder melden Sie sich zuerst bei Ihrem Ovumcy-Cloud-Konto an.",
  acceptChoiceHintWeb:
    "Der Gastzugang funktioniert nur in der Ovumcy-App: Öffnen Sie diesen Einladungslink dort, um die Einladung als Gast anzunehmen. Bis dahin bleibt sie unbenutzt. Oder melden Sie sich bei Ihrem Ovumcy-Cloud-Konto an, um sie hier anzunehmen.",
  acceptAsGuestActionLabel: "Als Gast annehmen",
  acceptSignInActionLabel: "Zum Annehmen anmelden",
  statusInviteIssued: "Partner-Einladungslink erstellt.",
  statusInviteAccepted: "Partnereinladung auf diesem Gerät angenommen.",
  statusInviteRevoked: "Ausstehende Partnereinladung widerrufen.",
  statusGrantRevoked:
    "Partnerzugriff widerrufen. Ausstehende Einladungslinks wurden ebenfalls widerrufen.",
  sharedViewTitle: "Geteilte Zyklusansicht",
  sharedViewSubtitle:
    "Diese schreibgeschützte Ansicht ist nur über den Partnerzugriff in Ovumcy Cloud verfügbar.",
  sharedViewBackLabel: "Zurück zum Partnerzugriff",
  sharedViewLoadingTitle: "Geteilte Ansicht wird geladen",
  sharedViewLoadingSubtitle:
    "Die geteilte Partneransicht wird auf diesem Gerät entschlüsselt.",
  sharedViewNotReady:
    "Die Besitzerin oder der Besitzer hat für diesen Zugriff noch keine geteilten Daten hochgeladen.",
  sharedViewLocked:
    "Diese geteilte Ansicht kann auf diesem Gerät nicht geöffnet werden, weil der Einladungsschlüssel fehlt.",
  sharedViewRekeyed:
    "Die Freigabe wurde erneuert. Öffnen Sie den neuen Einladungslink, um weiter mitzulesen.",
  sharedViewAccessEnded:
    "Diese Freigabe ist beendet. Bitten Sie um einen neuen Einladungslink, um wieder mitzulesen.",
  sharedViewSummaryHint:
    "Zusammenfassender Zugriff behält die leichtere Übersicht ohne detaillierte Tageshistorie.",
  sharedViewFullHint:
    "Voller Zugriff enthält die geteilte Übersicht und die detaillierte Tageshistorie, die von der Besitzerin oder dem Besitzer freigegeben wurde.",
  sharedViewGeneratedAtLabel: "Aktualisiert",
  sharedViewMetricsTitle: "Geteilte Zusammenfassung",
  sharedViewHistoryTitle: "Letzte geteilte Historie",
  sharedViewHistoryEmpty: "Noch keine geteilte Tageshistorie verfügbar.",
  sharedViewCycleDayLabel: "Zyklustag",
  sharedViewNextPeriodLabel: "Nächstes Periodenfenster",
  sharedViewLastCycleLabel: "Letzter Zyklus",
  sharedViewAverageCycleLabel: "Durchschnittlicher Zyklus",
  sharedViewAveragePeriodLabel: "Durchschnittliche Periode",
  sharedViewLoggedDaysLabel: "Erfasste Tage",
  sharedViewTopSymptomsLabel: "Häufigste Symptome",
  sharedViewStaleNotice:
    "Die geteilten Daten sind möglicherweise veraltet — Vorhersagen ausgeblendet.",
  sharedViewHistoryQualifier: "Zeigt die letzten 90 Tage.",
  errors: {
    notConnected: "Melden Sie sich zuerst bei Ovumcy Cloud an.",
    sessionExpired:
      "Ihre Sitzung bei Ovumcy Cloud ist abgelaufen. Melden Sie sich erneut an, um fortzufahren.",
    invalidPartnerInvite:
      "Diese Partnereinladung ist ungültig oder wurde bereits verwendet. Bitten Sie um einen neuen Einladungslink.",
    partnerInviteNotFound: "Diese Partnereinladung wurde nicht gefunden.",
    partnerInviteExpired: "Diese Partnereinladung ist abgelaufen.",
    partnerAccessUnavailable:
      "Partnerzugriff ist für dieses Ovumcy-Cloud-Konto gerade nicht verfügbar.",
    partnerAccessNotFound: "Dieser Partnerzugriff wurde nicht gefunden.",
    networkFailed: "Ovumcy Cloud ist gerade nicht erreichbar.",
    partnerInviteLimitReached:
      "Sie haben das Einladungslimit erreicht: zu viele ausstehende Einladungen oder zu viele in den letzten 24 Stunden erstellt. Widerrufen Sie eine ausstehende Einladung oder versuchen Sie es später erneut.",
    partnerGrantLimitReached:
      "Die einladende Person teilt bereits mit der maximalen Anzahl an Partnern. Bitten Sie darum, einen Partner zu entfernen und Ihnen eine neue Einladung zu senden.",
    rateLimited:
      "Zu viele Versuche. Bitte warten Sie einen Moment, bevor Sie es erneut versuchen.",
    generic:
      "Partnerzugriff konnte gerade nicht aktualisiert werden. Bitte versuchen Sie es erneut.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Partner-Einladungen",
  guestUpgrade: {
    ctaLabel: "Zugriff sichern",
    ctaHint:
      "Fügen Sie ein Passwort hinzu, damit dieser geteilte Zugriff auch nach Ablauf der Gastsitzung auf diesem Gerät weiter funktioniert.",
    formTitle: "Zugriff sichern",
    formHint:
      "Dadurch wird Ihr Gastzugriff in ein normales Ovumcy-Cloud-Konto umgewandelt. Sie erhalten eine Account-ID für die Anmeldung und einen einmaligen Wiederherstellungscode — bewahren Sie beides sicher auf.",
    passwordLabel: "Passwort",
    passwordPlaceholder: "Passwort eingeben",
    submitLabel: "Zugriff sichern",
    cancelLabel: "Abbrechen",
    deviceAuthPrompt:
      "Bestätigen Sie mit der Gerätesicherheit, um diesen geteilten Zugriff zu sichern.",
    successMessage:
      "Ihr Zugriff ist gesichert. Speichern Sie die Account-ID und den Wiederherstellungscode unten — der Code wird nicht erneut angezeigt.",
    alreadyUpgradedMessage: "Dieses Konto wurde bereits aktualisiert.",
    revealTitle: "Account-ID und Wiederherstellungscode speichern",
    revealHint:
      "Sie melden sich mit der Account-ID und Ihrem Passwort an. Der Wiederherstellungscode wird nur einmal angezeigt; verwenden Sie ihn, falls Sie das Passwort vergessen.",
    revealAccountIdLabel: "Account-ID",
    revealConfirmLabel: "Ich habe ihn gespeichert",
    nudgeMessage: (days: number) =>
      `Ihr Gastzugriff läuft in ${days} ${days === 1 ? "Tag" : "Tagen"} ab — sichern Sie ihn vorher.`,
    errors: {
      passwordRequired: "Passwort ist erforderlich.",
      passwordTooShort: "Das Passwort muss mindestens 12 Zeichen lang sein.",
      passwordTooLong:
        "Das Passwort ist zu lang: höchstens 72 Zeichen, mit nicht-lateinischen Buchstaben oder Emoji weniger.",
      invalidRegistrationInput:
        "Wählen Sie ein anderes Passwort: Dieses ist weit verbreitet oder enthält den Namen der App.",
      registrationFailed:
        "Das Konto kann gerade nicht erstellt werden. Bitte versuchen Sie es erneut.",
      unauthorized:
        "Diese Sitzung ist abgelaufen. Bitten Sie den Besitzer um einen neuen Einladungslink.",
      rateLimited:
        "Zu viele Versuche. Bitte warten Sie einen Moment, bevor Sie es erneut versuchen.",
      deviceAuthUnavailable:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie diesen geteilten Zugriff sichern.",
      deviceAuthFailed:
        "Der Geräteschutz konnte gerade nicht bestätigt werden. Bitte versuchen Sie es erneut.",
      generic:
        "Ihr Zugriff konnte gerade nicht gesichert werden. Bitte versuchen Sie es erneut.",
    },
  },
} as const;

const partnerCopyFr = {
  title: "Accès partenaire",
  startOwnDiaryLabel: "Commencer votre propre journal",
  subtitle:
    "Inviter un partenaire par lien, choisir le niveau d’accès et retirer rapidement l’accès si besoin.",
  planLocked:
    "L’accès partenaire est une fonction premium du compte Ovumcy Cloud qui crée l’invitation.",
  ownerTitle: "Inviter un partenaire",
  ownerHint:
    "Ovumcy crée un lien d’invitation privé depuis votre compte Ovumcy Cloud. Le partenaire l’accepte dans l’app sur son propre appareil, en tant qu’invité ou avec son propre compte Ovumcy Cloud.",
  accessLevelLabel: "Niveau d’accès",
  accessLevelSummary: "Résumé seulement",
  accessLevelFull: "Accès complet",
  accessLevelSummaryHint:
    "Partagez la vue récapitulative légère au lieu d’un historique détaillé jour par jour.",
  accessLevelFullHint:
    "Autorisez la vue partagée complète, y compris l’historique détaillé jour par jour lorsqu’il est disponible.",
  issueInviteLabel: "Créer un lien d’invitation",
  inviteLinkTitle: "Lien d’invitation",
  inviteLinkHint:
    "Partagez ce lien avec le partenaire. Il peut l’accepter en tant qu’invité ou après connexion à son propre compte Ovumcy Cloud. Le lien n’est affiché qu’une seule fois, partagez-le donc maintenant.",
  shareInviteLinkLabel: "Partager le lien d’invitation",
  shareInviteLinkUnavailable:
    "Ce navigateur ne peut pas ouvrir de menu de partage, ce lien d’invitation ne peut donc pas être envoyé d’ici. Créez une nouvelle invitation dans l’application Ovumcy sur votre téléphone, ou dans un navigateur compatible avec le partage.",
  inviteReplacedNotice:
    "Un lien d’invitation plus récent a remplacé le précédent. Seul le lien le plus récent peut être accepté.",
  pendingInvitesTitle: "Invitations en attente",
  pendingInvitesEmpty: "Aucune invitation en attente pour le moment.",
  pendingInviteLabel: "Lien d’invitation en attente",
  activePartnersTitle: "Accès partenaires actifs",
  activePartnersEmpty: "Aucun accès partenaire actif pour le moment.",
  activePartnerLabel: "Accès partenaire",
  grantReshareRequiredHint:
    "Cet appareil ne peut pas envoyer de mises à jour à cet accès partenaire. Si aucun de vos autres appareils ne le fait, retirez l’accès et envoyez une nouvelle invitation pour continuer le partage.",
  sharedGrantLegacyHint:
    "Cette vue partagée peut ne plus être mise à jour. Demandez à la personne qui la partage de retirer votre accès et de vous envoyer une nouvelle invitation.",
  sharedWithMeTitle: "Accès partagé avec ce compte",
  sharedWithMeHint:
    "Ce compte Ovumcy Cloud dispose déjà d’un accès partenaire. Le niveau accordé reste visible ici même après la disparition de la bannière d’invitation.",
  sharedWithMeEmpty:
    "Aucun accès partenaire n’a encore été partagé avec ce compte.",
  sharedGrantLabel: "Vue de cycle partagée",
  lastSeenLabel: "Dernière récupération de la vue partagée",
  lastSeenNever: "Pas encore récupérée.",
  openSharedViewLabel: "Ouvrir la vue partagée",
  revokeInviteLabel: "Retirer l’invitation",
  revokeGrantLabel: "Retirer l’accès",
  revokeGrantCancelsInvites:
    "Cela annule aussi toutes les invitations qui n’ont pas encore été acceptées. Leurs liens cesseront de fonctionner.",
  acceptTitle: "Accepter l’invitation partenaire",
  acceptReadyHint:
    "Ce lien peut être accepté avec le compte Ovumcy Cloud actuellement connecté.",
  acceptSignInHint:
    "Connectez-vous d’abord à votre compte Ovumcy Cloud, puis acceptez cette invitation partenaire sur cet appareil.",
  acceptActionLabel: "Accepter l’invitation",
  acceptChoiceHint:
    "Acceptez cette invitation en tant qu’invité sur cet appareil, ou connectez-vous d’abord à votre compte Ovumcy Cloud.",
  acceptChoiceHintWeb:
    "L’accès invité ne fonctionne que dans l’app Ovumcy : ouvrez-y ce lien d’invitation pour l’accepter en tant qu’invité. D’ici là, l’invitation reste inutilisée. Ou connectez-vous à votre compte Ovumcy Cloud pour l’accepter ici.",
  acceptAsGuestActionLabel: "Accepter en tant qu’invité",
  acceptSignInActionLabel: "Se connecter pour accepter",
  statusInviteIssued: "Lien d’invitation partenaire créé.",
  statusInviteAccepted: "Invitation partenaire acceptée sur cet appareil.",
  statusInviteRevoked: "Invitation partenaire en attente retirée.",
  statusGrantRevoked:
    "Accès partenaire retiré. Les liens d'invitation en attente ont aussi été retirés.",
  sharedViewTitle: "Vue de cycle partagée",
  sharedViewSubtitle:
    "Cette vue en lecture seule est disponible uniquement via le partage partenaire Ovumcy Cloud.",
  sharedViewBackLabel: "Retour à l’accès partenaire",
  sharedViewLoadingTitle: "Chargement de la vue partagée",
  sharedViewLoadingSubtitle:
    "La vue partenaire partagée est déchiffrée sur cet appareil.",
  sharedViewNotReady:
    "Le propriétaire n’a pas encore téléversé de données partagées pour cet accès.",
  sharedViewLocked:
    "Cet appareil ne peut pas ouvrir la vue partagée, car la clé d’invitation est absente.",
  sharedViewRekeyed:
    "Ce partage a été renouvelé. Ouvrez le nouveau lien d’invitation pour continuer à le consulter.",
  sharedViewAccessEnded:
    "Ce partage a pris fin. Demandez un nouveau lien d’invitation pour le consulter à nouveau.",
  sharedViewSummaryHint:
    "L’accès résumé conserve la vue partagée légère sans historique détaillé jour par jour.",
  sharedViewFullHint:
    "L’accès complet inclut la vue partagée et l’historique détaillé jour par jour autorisé par le propriétaire.",
  sharedViewGeneratedAtLabel: "Mis à jour",
  sharedViewMetricsTitle: "Résumé partagé",
  sharedViewHistoryTitle: "Historique partagé récent",
  sharedViewHistoryEmpty: "Aucun historique détaillé partagé pour le moment.",
  sharedViewCycleDayLabel: "Jour du cycle",
  sharedViewNextPeriodLabel: "Prochaine fenêtre de règles",
  sharedViewLastCycleLabel: "Dernier cycle",
  sharedViewAverageCycleLabel: "Cycle moyen",
  sharedViewAveragePeriodLabel: "Durée moyenne des règles",
  sharedViewLoggedDaysLabel: "Jours saisis",
  sharedViewTopSymptomsLabel: "Symptômes principaux",
  sharedViewStaleNotice:
    "Les données partagées sont peut-être obsolètes — prédictions masquées.",
  sharedViewHistoryQualifier: "Affiche les 90 derniers jours.",
  errors: {
    notConnected: "Connectez-vous d’abord à Ovumcy Cloud.",
    sessionExpired:
      "Votre session Ovumcy Cloud a pris fin. Reconnectez-vous pour continuer.",
    invalidPartnerInvite:
      "Cette invitation partenaire n’est pas valide ou a déjà été utilisée. Demandez un nouveau lien d’invitation.",
    partnerInviteNotFound: "Cette invitation partenaire est introuvable.",
    partnerInviteExpired: "Cette invitation partenaire a expiré.",
    partnerAccessUnavailable:
      "L’accès partenaire n’est pas disponible pour ce compte Ovumcy Cloud pour le moment.",
    partnerAccessNotFound: "Cet accès partenaire est introuvable.",
    networkFailed: "Impossible de joindre Ovumcy Cloud pour le moment.",
    partnerInviteLimitReached:
      "Vous avez atteint la limite d'invitations : trop d'invitations en attente, ou trop créées au cours des dernières 24 heures. Retirez une invitation en attente, ou réessayez plus tard.",
    partnerGrantLimitReached:
      "La personne qui vous a invité partage déjà avec le nombre maximal de partenaires. Demandez-lui de retirer un partenaire et de vous envoyer une nouvelle invitation.",
    rateLimited:
      "Trop de tentatives. Veuillez patienter un instant avant de réessayer.",
    generic:
      "Impossible de mettre à jour l’accès partenaire pour le moment. Réessayez.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Invitations partenaires",
  guestUpgrade: {
    ctaLabel: "Conserver votre accès",
    ctaHint:
      "Ajoutez un mot de passe pour que cet accès partagé continue de fonctionner même après l’expiration de la session invité sur cet appareil.",
    formTitle: "Conserver votre accès",
    formHint:
      "Cela transforme votre accès invité en compte Ovumcy Cloud normal. Vous recevrez un ID de compte pour vous connecter et un code de récupération à usage unique — conservez les deux en lieu sûr.",
    passwordLabel: "Mot de passe",
    passwordPlaceholder: "Saisir le mot de passe",
    submitLabel: "Conserver l’accès",
    cancelLabel: "Annuler",
    deviceAuthPrompt:
      "Confirmez avec la sécurité de l’appareil pour conserver cet accès partagé.",
    successMessage:
      "Votre accès est enregistré. Sauvegardez l’ID de compte et le code de récupération ci-dessous — le code ne sera plus affiché.",
    alreadyUpgradedMessage: "Ce compte a déjà été mis à niveau.",
    revealTitle: "Sauvegardez votre ID de compte et votre code de récupération",
    revealHint:
      "Vous vous connectez avec l’ID de compte et votre mot de passe. Le code de récupération n’est affiché qu’une fois ; utilisez-le si vous oubliez le mot de passe.",
    revealAccountIdLabel: "ID de compte",
    revealConfirmLabel: "Je l’ai sauvegardé",
    nudgeMessage: (days: number) =>
      `Votre accès invité expire dans ${days} ${days <= 1 ? "jour" : "jours"} — conservez-le avant.`,
    errors: {
      passwordRequired: "Le mot de passe est requis.",
      passwordTooShort:
        "Le mot de passe doit comporter au moins 12 caractères.",
      passwordTooLong:
        "Le mot de passe est trop long : 72 caractères au maximum, moins avec des lettres non latines ou des emoji.",
      invalidRegistrationInput:
        "Choisissez un autre mot de passe : celui-ci est très courant, ou contient le nom de l'application.",
      registrationFailed:
        "Impossible de créer le compte pour le moment. Veuillez réessayer.",
      unauthorized:
        "Cette session a expiré. Demandez un nouveau lien d’invitation au propriétaire.",
      rateLimited:
        "Trop de tentatives. Veuillez patienter un instant avant de réessayer.",
      deviceAuthUnavailable:
        "Configurez un code ou la biométrie sur cet appareil avant de conserver cet accès partagé.",
      deviceAuthFailed:
        "Impossible de confirmer la sécurité de l’appareil pour le moment. Réessayez.",
      generic:
        "Impossible d’enregistrer votre accès pour le moment. Réessayez.",
    },
  },
} as const;

const partnerCopyRu = {
  title: "Доступ партнёра",
  startOwnDiaryLabel: "Начать свой дневник",
  subtitle:
    "Приглашайте партнёра по ссылке, выбирайте уровень доступа и при необходимости быстро отзывайте доступ.",
  planLocked:
    "Доступ партнёра — это премиум-функция аккаунта Ovumcy Cloud, который создаёт приглашение.",
  ownerTitle: "Пригласить партнёра",
  ownerHint:
    "Ovumcy создаёт приватную ссылку-приглашение из Вашего аккаунта Ovumcy Cloud. Партнёр принимает её в приложении на своём устройстве — как гость или со своим аккаунтом Ovumcy Cloud.",
  accessLevelLabel: "Уровень доступа",
  accessLevelSummary: "Только сводка",
  accessLevelFull: "Полный доступ",
  accessLevelSummaryHint:
    "Открывает облегчённую сводку вместо подробной истории по дням.",
  accessLevelFullHint:
    "Открывает все общие данные, включая подробную историю по дням, когда она доступна.",
  issueInviteLabel: "Создать ссылку-приглашение",
  inviteLinkTitle: "Ссылка-приглашение",
  inviteLinkHint:
    "Поделитесь этой ссылкой с партнёром. Он может принять её как гость или после входа в собственный аккаунт Ovumcy Cloud. Ссылка показывается только один раз, поэтому поделитесь ею сейчас.",
  shareInviteLinkLabel: "Поделиться ссылкой-приглашением",
  shareInviteLinkUnavailable:
    "Этот браузер не может открыть меню «Поделиться», поэтому отсюда эту ссылку-приглашение отправить нельзя. Создайте новое приглашение в приложении Ovumcy на телефоне или в браузере с поддержкой функции «Поделиться».",
  inviteReplacedNotice:
    "Более новая ссылка-приглашение заменила прежнюю. Принять можно только самую новую ссылку.",
  pendingInvitesTitle: "Ожидающие приглашения",
  pendingInvitesEmpty: "Пока нет ожидающих приглашений.",
  pendingInviteLabel: "Ссылка-приглашение ожидает принятия",
  activePartnersTitle: "Активный доступ партнёров",
  activePartnersEmpty: "Пока нет активного доступа партнёров.",
  activePartnerLabel: "Доступ партнёра",
  grantReshareRequiredHint:
    "Это устройство не может отправлять обновления этому партнёру. Если их не отправляет и другое Ваше устройство, отзовите доступ и отправьте новое приглашение, чтобы продолжить делиться данными.",
  sharedGrantLegacyHint:
    "Эти общие данные могут больше не обновляться. Попросите владельца удалить Ваш доступ и отправить новое приглашение.",
  sharedWithMeTitle: "Доступ, выданный этому аккаунту",
  sharedWithMeHint:
    "У этого аккаунта Ovumcy Cloud уже есть партнёрский доступ. Выданный уровень доступа остаётся видимым здесь даже после исчезновения баннера приглашения.",
  sharedWithMeEmpty: "Этому аккаунту ещё не выдан партнёрский доступ.",
  sharedGrantLabel: "Общие данные цикла",
  lastSeenLabel: "Последняя загрузка общих данных",
  lastSeenNever: "Ещё не загружался.",
  openSharedViewLabel: "Открыть общие данные",
  revokeInviteLabel: "Отозвать приглашение",
  revokeGrantLabel: "Отозвать доступ",
  revokeGrantCancelsInvites:
    "Вместе с доступом отзываются и все ещё не принятые приглашения. Их ссылки перестанут работать.",
  acceptTitle: "Принять приглашение партнёра",
  acceptReadyHint:
    "Эту ссылку можно принять в текущем вошедшем аккаунте Ovumcy Cloud.",
  acceptSignInHint:
    "Сначала войдите в свой аккаунт Ovumcy Cloud, а потом примите это приглашение партнёра на этом устройстве.",
  acceptActionLabel: "Принять приглашение",
  acceptChoiceHint:
    "Примите это приглашение как гость на этом устройстве или сначала войдите в свой аккаунт Ovumcy Cloud.",
  acceptChoiceHintWeb:
    "Гостевой доступ работает только в приложении Ovumcy: откройте эту ссылку-приглашение там, чтобы принять его как гость. До этого приглашение остаётся неиспользованным. Или войдите в аккаунт Ovumcy Cloud, чтобы принять его здесь.",
  acceptAsGuestActionLabel: "Принять как гость",
  acceptSignInActionLabel: "Войти, чтобы принять",
  statusInviteIssued: "Ссылка-приглашение для партнёра создана.",
  statusInviteAccepted: "Приглашение партнёра принято на этом устройстве.",
  statusInviteRevoked: "Ожидающее приглашение партнёра отозвано.",
  statusGrantRevoked:
    "Доступ партнёра отозван. Ожидающие ссылки-приглашения тоже отозваны.",
  sharedViewTitle: "Общие данные цикла",
  sharedViewSubtitle:
    "Этот просмотр только для чтения доступен только через партнёрский доступ Ovumcy Cloud.",
  sharedViewBackLabel: "Назад к доступу партнёра",
  sharedViewLoadingTitle: "Загружаем общие данные",
  sharedViewLoadingSubtitle:
    "Общие данные партнёра расшифровываются прямо на этом устройстве.",
  sharedViewNotReady:
    "Владелец ещё не загрузил общие данные для этого доступа.",
  sharedViewLocked:
    "На этом устройстве нельзя открыть общие данные: не найден ключ приглашения.",
  sharedViewRekeyed:
    "Владелец обновил доступ. Откройте новую ссылку-приглашение, чтобы продолжить просмотр.",
  sharedViewAccessEnded:
    "Этот доступ закрыт. Попросите владельца прислать новую ссылку-приглашение.",
  sharedViewSummaryHint:
    "Режим сводки сохраняет облегчённый общий обзор без подробной истории по дням.",
  sharedViewFullHint:
    "Полный доступ включает общий обзор и подробную историю по дням в том объёме, который разрешил владелец.",
  sharedViewGeneratedAtLabel: "Обновлено",
  sharedViewMetricsTitle: "Общая сводка",
  sharedViewHistoryTitle: "Недавняя общая история",
  sharedViewHistoryEmpty: "Подробная общая история по дням пока недоступна.",
  sharedViewCycleDayLabel: "День цикла",
  sharedViewNextPeriodLabel: "Прогноз следующих месячных",
  sharedViewLastCycleLabel: "Последний цикл",
  sharedViewAverageCycleLabel: "Средняя длина цикла",
  sharedViewAveragePeriodLabel: "Средняя длина месячных",
  sharedViewLoggedDaysLabel: "Дней с записями",
  sharedViewTopSymptomsLabel: "Частые симптомы",
  sharedViewStaleNotice:
    "Общие данные могут быть устаревшими — прогнозы скрыты.",
  sharedViewHistoryQualifier: "Показаны последние 90 дней.",
  errors: {
    notConnected: "Сначала войдите в Ovumcy Cloud.",
    sessionExpired:
      "Сеанс в Ovumcy Cloud завершён. Войдите снова, чтобы продолжить.",
    invalidPartnerInvite:
      "Это приглашение партнёра недействительно или уже использовано. Попросите новую ссылку-приглашение.",
    partnerInviteNotFound: "Это приглашение партнёра не найдено.",
    partnerInviteExpired: "Срок действия этого приглашения партнёра истёк.",
    partnerAccessUnavailable:
      "Доступ партнёра сейчас недоступен для этого аккаунта Ovumcy Cloud.",
    partnerAccessNotFound: "Эта запись доступа партнёра не найдена.",
    networkFailed: "Сейчас не удаётся связаться с Ovumcy Cloud.",
    partnerInviteLimitReached:
      "Достигнут лимит приглашений: слишком много ожидающих или слишком много созданных за последние 24 часа. Отзовите ожидающее приглашение или повторите попытку позже.",
    partnerGrantLimitReached:
      "Пригласивший Вас человек уже делится данными с максимальным числом партнёров. Попросите отключить одного из партнёров и прислать Вам новое приглашение.",
    rateLimited:
      "Слишком много попыток. Пожалуйста, подождите немного, прежде чем повторить.",
    generic: "Сейчас не удалось обновить доступ партнёра. Попробуйте ещё раз.",
  },
  premiumEyebrowLabel: "Премиум",
  premiumLockTitle: "Приглашения партнёра",
  guestUpgrade: {
    ctaLabel: "Сохранить доступ",
    ctaHint:
      "Добавьте пароль, чтобы этот общий доступ продолжал работать даже после истечения гостевой сессии на этом устройстве.",
    formTitle: "Сохранить доступ",
    formHint:
      "Это превратит Ваш гостевой доступ в обычный аккаунт Ovumcy Cloud. Вы получите ID аккаунта для входа и одноразовый код восстановления — сохраните оба в надёжном месте.",
    passwordLabel: "Пароль",
    passwordPlaceholder: "Введите пароль",
    submitLabel: "Сохранить доступ",
    cancelLabel: "Отмена",
    deviceAuthPrompt:
      "Подтвердите защитой устройства, чтобы сохранить этот общий доступ.",
    successMessage:
      "Доступ сохранён. Сохраните ID аккаунта и код восстановления ниже — код больше не будет показан.",
    alreadyUpgradedMessage: "Этот аккаунт уже был обновлён.",
    revealTitle: "Сохраните ID аккаунта и код восстановления",
    revealHint:
      "Вход — по ID аккаунта и паролю. Код восстановления показывается только один раз; он понадобится, если Вы забудете пароль.",
    revealAccountIdLabel: "ID аккаунта",
    revealConfirmLabel: "Я сохранил(а)",
    nudgeMessage: (days: number) =>
      `Гостевой доступ истекает через ${days} ${ruDayWord(days)} — сохраните его заранее.`,
    errors: {
      passwordRequired: "Введите пароль.",
      passwordTooShort: "Пароль должен содержать не менее 12 символов.",
      passwordTooLong:
        "Пароль слишком длинный: не более 72 латинских символов; кириллица и эмодзи занимают больше места.",
      invalidRegistrationInput:
        "Выберите другой пароль: этот распространённый либо содержит название приложения.",
      registrationFailed: "Не удалось создать аккаунт. Попробуйте ещё раз.",
      unauthorized:
        "Сессия истекла. Попросите у владельца новую ссылку-приглашение.",
      rateLimited:
        "Слишком много попыток. Пожалуйста, подождите немного, прежде чем повторить.",
      deviceAuthUnavailable:
        "Перед сохранением этого общего доступа настройте блокировку экрана или биометрию на устройстве.",
      deviceAuthFailed:
        "Сейчас не удалось подтвердить защиту устройства. Попробуйте ещё раз.",
      generic: "Сейчас не удалось сохранить доступ. Попробуйте ещё раз.",
    },
  },
} as const;

const partnerCopyEs = {
  title: "Acceso de pareja",
  startOwnDiaryLabel: "Empezar tu propio diario",
  subtitle:
    "Invita a una pareja por enlace, elige el nivel de acceso y retira el acceso rápidamente si hace falta.",
  planLocked:
    "El acceso de pareja es una función premium de la cuenta de Ovumcy Cloud que crea la invitación.",
  ownerTitle: "Invitar a una pareja",
  ownerHint:
    "Ovumcy crea un enlace privado de invitación desde tu cuenta de Ovumcy Cloud. La pareja lo acepta en la app desde su propio dispositivo, como invitada o con su propia cuenta de Ovumcy Cloud.",
  accessLevelLabel: "Nivel de acceso",
  accessLevelSummary: "Solo resumen",
  accessLevelFull: "Acceso completo",
  accessLevelSummaryHint:
    "Comparte la vista resumida en lugar de un historial detallado día por día.",
  accessLevelFullHint:
    "Permite la vista compartida completa, incluido el historial detallado día por día cuando esté disponible.",
  issueInviteLabel: "Crear enlace de invitación",
  inviteLinkTitle: "Enlace de invitación",
  inviteLinkHint:
    "Comparte este enlace con la pareja. Puede aceptarlo como invitada o invitado, o tras iniciar sesión en su propia cuenta de Ovumcy Cloud. El enlace se muestra una sola vez, así que compártelo ahora.",
  shareInviteLinkLabel: "Compartir enlace de invitación",
  shareInviteLinkUnavailable:
    "Este navegador no puede abrir un menú para compartir, así que este enlace de invitación no se puede enviar desde aquí. Crea una nueva invitación en la app de Ovumcy en tu teléfono, o en un navegador que admita compartir.",
  inviteReplacedNotice:
    "Un enlace de invitación más reciente sustituyó al anterior. Solo se puede aceptar el enlace más reciente.",
  pendingInvitesTitle: "Invitaciones pendientes",
  pendingInvitesEmpty: "Todavía no hay invitaciones pendientes.",
  pendingInviteLabel: "Enlace de invitación pendiente",
  activePartnersTitle: "Accesos de pareja activos",
  activePartnersEmpty: "Todavía no hay acceso de pareja activo.",
  activePartnerLabel: "Acceso de pareja",
  grantReshareRequiredHint:
    "Este dispositivo no puede enviar actualizaciones a este acceso de pareja. Si ninguno de tus otros dispositivos lo hace, revoca el acceso y envía una nueva invitación para seguir compartiendo.",
  sharedGrantLegacyHint:
    "Es posible que esta vista compartida ya no se actualice. Pide a quien la comparte que elimine tu acceso y te envíe una nueva invitación.",
  sharedWithMeTitle: "Acceso compartido con esta cuenta",
  sharedWithMeHint:
    "Esta cuenta de Ovumcy Cloud ya tiene acceso de pareja. El nivel concedido sigue visible aquí incluso después de que desaparezca el banner de invitación.",
  sharedWithMeEmpty:
    "Todavía no se ha compartido acceso de pareja con esta cuenta.",
  sharedGrantLabel: "Vista compartida del ciclo",
  lastSeenLabel: "Última descarga de la vista compartida",
  lastSeenNever: "Todavía no se descargó.",
  openSharedViewLabel: "Abrir vista compartida",
  revokeInviteLabel: "Revocar invitación",
  revokeGrantLabel: "Revocar acceso",
  revokeGrantCancelsInvites:
    "Esto también cancela todas las invitaciones que aún no se han aceptado. Sus enlaces dejarán de funcionar.",
  acceptTitle: "Aceptar invitación de pareja",
  acceptReadyHint:
    "Este enlace puede aceptarse con la cuenta de Ovumcy Cloud que ya inició sesión.",
  acceptSignInHint:
    "Primero inicia sesión en tu cuenta de Ovumcy Cloud y después acepta esta invitación de pareja en este dispositivo.",
  acceptActionLabel: "Aceptar invitación",
  acceptChoiceHint:
    "Acepta esta invitación como invitado en este dispositivo, o inicia sesión primero en tu cuenta de Ovumcy Cloud.",
  acceptChoiceHintWeb:
    "El acceso como invitado solo funciona en la app de Ovumcy: abre allí este enlace de invitación para aceptarla como invitado. Hasta entonces, la invitación sigue sin usarse. O inicia sesión en tu cuenta de Ovumcy Cloud para aceptarla aquí.",
  acceptAsGuestActionLabel: "Aceptar como invitado",
  acceptSignInActionLabel: "Iniciar sesión para aceptar",
  statusInviteIssued: "Se creó el enlace de invitación de pareja.",
  statusInviteAccepted:
    "La invitación de pareja se aceptó en este dispositivo.",
  statusInviteRevoked: "Se revocó la invitación de pareja pendiente.",
  statusGrantRevoked:
    "Se revocó el acceso de pareja. También se revocaron los enlaces de invitación pendientes.",
  sharedViewTitle: "Vista compartida del ciclo",
  sharedViewSubtitle:
    "Esta vista de solo lectura solo está disponible mediante el acceso de pareja de Ovumcy Cloud.",
  sharedViewBackLabel: "Volver al acceso de pareja",
  sharedViewLoadingTitle: "Cargando vista compartida",
  sharedViewLoadingSubtitle:
    "La vista compartida de la pareja se está descifrando en este dispositivo.",
  sharedViewNotReady:
    "La persona propietaria todavía no ha subido datos compartidos para este acceso.",
  sharedViewLocked:
    "Este dispositivo no puede abrir la vista compartida porque falta la clave de invitación.",
  sharedViewRekeyed:
    "Se renovó este acceso compartido. Abre el nuevo enlace de invitación para seguir viéndolo.",
  sharedViewAccessEnded:
    "Este acceso compartido terminó. Pide un nuevo enlace de invitación para volver a verlo.",
  sharedViewSummaryHint:
    "El acceso de resumen mantiene la vista compartida ligera sin historial detallado día a día.",
  sharedViewFullHint:
    "El acceso completo incluye la vista compartida y el historial detallado día a día que la persona propietaria permitió.",
  sharedViewGeneratedAtLabel: "Actualizado",
  sharedViewMetricsTitle: "Resumen compartido",
  sharedViewHistoryTitle: "Historial compartido reciente",
  sharedViewHistoryEmpty: "Todavía no hay historial detallado compartido.",
  sharedViewCycleDayLabel: "Día del ciclo",
  sharedViewNextPeriodLabel: "Próxima ventana del periodo",
  sharedViewLastCycleLabel: "Último ciclo",
  sharedViewAverageCycleLabel: "Ciclo medio",
  sharedViewAveragePeriodLabel: "Periodo medio",
  sharedViewLoggedDaysLabel: "Días registrados",
  sharedViewTopSymptomsLabel: "Síntomas principales",
  sharedViewStaleNotice:
    "Los datos compartidos pueden estar desactualizados — predicciones ocultas.",
  sharedViewHistoryQualifier: "Mostrando los últimos 90 días.",
  errors: {
    notConnected: "Primero inicia sesión en Ovumcy Cloud.",
    sessionExpired:
      "Tu sesión de Ovumcy Cloud ha terminado. Vuelve a iniciar sesión para continuar.",
    invalidPartnerInvite:
      "Esta invitación de pareja no es válida o ya se ha usado. Pide un nuevo enlace de invitación.",
    partnerInviteNotFound: "No se encontró esta invitación de pareja.",
    partnerInviteExpired: "Esta invitación de pareja ha caducado.",
    partnerAccessUnavailable:
      "El acceso de pareja no está disponible para esta cuenta de Ovumcy Cloud ahora mismo.",
    partnerAccessNotFound: "No se encontró este acceso de pareja.",
    networkFailed: "No se puede contactar con Ovumcy Cloud ahora mismo.",
    partnerInviteLimitReached:
      "Alcanzaste el límite de invitaciones: demasiadas pendientes o demasiadas creadas en las últimas 24 horas. Revoca una invitación pendiente o vuelve a intentarlo más tarde.",
    partnerGrantLimitReached:
      "La persona que te invitó ya comparte con el número máximo de parejas. Pídele que quite a una pareja y te envíe una nueva invitación.",
    rateLimited:
      "Demasiados intentos. Espera un momento antes de volver a intentarlo.",
    generic:
      "No se pudo actualizar el acceso de pareja ahora mismo. Inténtalo otra vez.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Invitaciones de pareja",
  guestUpgrade: {
    ctaLabel: "Conservar tu acceso",
    ctaHint:
      "Añade una contraseña para que este acceso compartido siga funcionando incluso después de que expire la sesión de invitado en este dispositivo.",
    formTitle: "Conservar tu acceso",
    formHint:
      "Esto convierte tu acceso de invitado en una cuenta normal de Ovumcy Cloud. Recibirás un ID de cuenta para iniciar sesión y un código de recuperación de un solo uso — guarda ambos en un lugar seguro.",
    passwordLabel: "Contraseña",
    passwordPlaceholder: "Introduce la contraseña",
    submitLabel: "Conservar acceso",
    cancelLabel: "Cancelar",
    deviceAuthPrompt:
      "Confirma con la seguridad del dispositivo para conservar este acceso compartido.",
    successMessage:
      "Tu acceso está guardado. Guarda el ID de cuenta y el código de recuperación de abajo — el código no volverá a mostrarse.",
    alreadyUpgradedMessage: "Esta cuenta ya se ha actualizado.",
    revealTitle: "Guarda tu ID de cuenta y tu código de recuperación",
    revealHint:
      "Inicias sesión con el ID de cuenta y tu contraseña. El código de recuperación se muestra solo una vez; úsalo si alguna vez olvidas la contraseña.",
    revealAccountIdLabel: "ID de cuenta",
    revealConfirmLabel: "Lo he guardado",
    nudgeMessage: (days: number) =>
      `Tu acceso de invitado caduca en ${days} ${days === 1 ? "día" : "días"} — consérvalo antes de que ocurra.`,
    errors: {
      passwordRequired: "La contraseña es obligatoria.",
      passwordTooShort: "La contraseña debe tener al menos 12 caracteres.",
      passwordTooLong:
        "La contraseña es demasiado larga: 72 caracteres como máximo, menos con letras no latinas o emoji.",
      invalidRegistrationInput:
        "Elige otra contraseña: esta es muy común, o contiene el nombre de la aplicación.",
      registrationFailed:
        "No se puede crear la cuenta ahora mismo. Inténtalo de nuevo.",
      unauthorized:
        "Esta sesión ha caducado. Pide a la persona propietaria un nuevo enlace de invitación.",
      rateLimited:
        "Demasiados intentos. Espera un momento antes de volver a intentarlo.",
      deviceAuthUnavailable:
        "Configura un código o biometría en este dispositivo antes de conservar este acceso compartido.",
      deviceAuthFailed:
        "No se pudo confirmar la seguridad del dispositivo ahora mismo. Inténtalo de nuevo.",
      generic: "No se pudo guardar tu acceso ahora mismo. Inténtalo de nuevo.",
    },
  },
} as const;

const partnerCopyIt = {
  title: "Accesso partner",
  startOwnDiaryLabel: "Inizia il tuo diario",
  subtitle:
    "Invita un partner tramite link, scegli il livello di accesso e revoca l'accesso rapidamente quando serve.",
  planLocked:
    "L'accesso partner è una funzione premium di Ovumcy Cloud per l'account proprietario che crea l'invito.",
  ownerTitle: "Invita un partner",
  ownerHint:
    "Ovumcy crea un link di invito privato dal tuo account Ovumcy Cloud. Il partner lo accetta nell'app sul proprio dispositivo, come ospite o con il proprio account Ovumcy Cloud.",
  accessLevelLabel: "Livello di accesso",
  accessLevelSummary: "Solo riepilogo",
  accessLevelFull: "Accesso completo",
  accessLevelSummaryHint:
    "Condividi la vista di riepilogo più leggera invece della cronologia dettagliata giorno per giorno.",
  accessLevelFullHint:
    "Consenti la vista condivisa completa, inclusa la cronologia dettagliata giorno per giorno quando è disponibile.",
  issueInviteLabel: "Crea link di invito",
  inviteLinkTitle: "Link di invito",
  inviteLinkHint:
    "Condividi questo link con il partner. Può accettarlo come ospite o dopo aver effettuato l'accesso al proprio account Ovumcy Cloud. Il link viene mostrato una sola volta, quindi condividilo adesso.",
  shareInviteLinkLabel: "Condividi il link di invito",
  shareInviteLinkUnavailable:
    "Questo browser non può aprire un menu di condivisione, quindi questo link di invito non può essere inviato da qui. Crea un nuovo invito nell’app Ovumcy sul telefono, oppure in un browser che supporti la condivisione.",
  inviteReplacedNotice:
    "Un link di invito più recente ha sostituito quello precedente. Solo il link più recente può essere accettato.",
  pendingInvitesTitle: "Inviti in sospeso",
  pendingInvitesEmpty: "Ancora nessun invito in sospeso.",
  pendingInviteLabel: "Link di invito in sospeso",
  activePartnersTitle: "Accessi partner attivi",
  activePartnersEmpty: "Ancora nessun accesso partner attivo.",
  activePartnerLabel: "Accesso partner",
  grantReshareRequiredHint:
    "Questo dispositivo non può inviare aggiornamenti a questo accesso partner. Se non lo fa nessun altro tuo dispositivo, revoca l’accesso e invia un nuovo invito per continuare a condividere.",
  sharedGrantLegacyHint:
    "Questa vista condivisa potrebbe non aggiornarsi più. Chiedi a chi la condivide di rimuovere il tuo accesso e di inviarti un nuovo invito.",
  sharedWithMeTitle: "Accesso condiviso con questo account",
  sharedWithMeHint:
    "Questo account Ovumcy Cloud ha già un accesso partner. Il livello di accesso concesso resta visibile qui anche dopo la scomparsa del banner di invito.",
  sharedWithMeEmpty:
    "Nessun accesso partner è stato condiviso con questo account.",
  sharedGrantLabel: "Vista condivisa del ciclo",
  lastSeenLabel: "Ultimo scaricamento della vista condivisa",
  lastSeenNever: "Non ancora scaricata.",
  openSharedViewLabel: "Apri vista condivisa",
  revokeInviteLabel: "Revoca invito",
  revokeGrantLabel: "Revoca accesso",
  revokeGrantCancelsInvites:
    "Questo annulla anche tutti gli inviti non ancora accettati. I loro link smetteranno di funzionare.",
  acceptTitle: "Accetta invito partner",
  acceptReadyHint:
    "Questo link è pronto per essere accettato con l'account Ovumcy Cloud attualmente connesso.",
  acceptSignInHint:
    "Accedi prima al tuo account Ovumcy Cloud, poi accetta questo invito partner su questo dispositivo.",
  acceptActionLabel: "Accetta invito",
  acceptChoiceHint:
    "Accetta questo invito come ospite su questo dispositivo, oppure accedi prima al tuo account Ovumcy Cloud.",
  acceptChoiceHintWeb:
    "L'accesso come ospite funziona solo nell'app Ovumcy: apri lì questo link di invito per accettarlo come ospite. Fino ad allora l'invito resta inutilizzato. Oppure accedi al tuo account Ovumcy Cloud per accettarlo qui.",
  acceptAsGuestActionLabel: "Accetta come ospite",
  acceptSignInActionLabel: "Accedi per accettare",
  statusInviteIssued: "Link di invito partner creato.",
  statusInviteAccepted: "Invito partner accettato su questo dispositivo.",
  statusInviteRevoked: "Invito partner in sospeso revocato.",
  statusGrantRevoked:
    "Accesso partner revocato. Anche i link di invito in sospeso sono stati revocati.",
  sharedViewTitle: "Vista condivisa del ciclo",
  sharedViewSubtitle:
    "Questa vista di sola lettura è disponibile solo tramite la condivisione partner di Ovumcy Cloud.",
  sharedViewBackLabel: "Torna all'accesso partner",
  sharedViewLoadingTitle: "Caricamento della vista condivisa",
  sharedViewLoadingSubtitle:
    "La vista partner condivisa viene decifrata su questo dispositivo.",
  sharedViewNotReady:
    "Il proprietario non ha ancora caricato dati condivisi per questo accesso.",
  sharedViewLocked:
    "Questo dispositivo non può aprire la vista condivisa perché manca la chiave di invito.",
  sharedViewRekeyed:
    "Questa condivisione è stata rinnovata. Apri il nuovo link di invito per continuare a vederla.",
  sharedViewAccessEnded:
    "Questa condivisione è terminata. Chiedi un nuovo link di invito per vederla di nuovo.",
  sharedViewSummaryHint:
    "L'accesso di riepilogo mantiene la panoramica condivisa più leggera senza cronologia dettagliata giorno per giorno.",
  sharedViewFullHint:
    "L'accesso completo include il riepilogo condiviso e la cronologia dettagliata giorno per giorno che il proprietario ha consentito.",
  sharedViewGeneratedAtLabel: "Aggiornato",
  sharedViewMetricsTitle: "Riepilogo condiviso",
  sharedViewHistoryTitle: "Cronologia condivisa recente",
  sharedViewHistoryEmpty:
    "Nessuna cronologia condivisa giorno per giorno è ancora disponibile.",
  sharedViewCycleDayLabel: "Giorno del ciclo",
  sharedViewNextPeriodLabel: "Prossima finestra delle mestruazioni",
  sharedViewLastCycleLabel: "Ultimo ciclo",
  sharedViewAverageCycleLabel: "Ciclo medio",
  sharedViewAveragePeriodLabel: "Durata media delle mestruazioni",
  sharedViewLoggedDaysLabel: "Giorni registrati",
  sharedViewTopSymptomsLabel: "Sintomi principali",
  sharedViewStaleNotice:
    "I dati condivisi potrebbero essere obsoleti — previsioni nascoste.",
  sharedViewHistoryQualifier: "Mostra gli ultimi 90 giorni.",
  errors: {
    notConnected: "Accedi prima a Ovumcy Cloud.",
    sessionExpired:
      "La sessione di Ovumcy Cloud è terminata. Accedi di nuovo per continuare.",
    invalidPartnerInvite:
      "Questo invito partner non è valido o è già stato usato. Chiedi un nuovo link di invito.",
    partnerInviteNotFound: "Impossibile trovare questo invito partner.",
    partnerInviteExpired: "Questo invito partner è scaduto.",
    partnerAccessUnavailable:
      "L'accesso partner non è al momento disponibile per questo account Ovumcy Cloud.",
    partnerAccessNotFound:
      "Impossibile trovare questo record di accesso partner.",
    networkFailed: "Impossibile raggiungere Ovumcy Cloud in questo momento.",
    partnerInviteLimitReached:
      "Hai raggiunto il limite di inviti: troppi inviti in sospeso o troppi creati nelle ultime 24 ore. Revoca un invito in sospeso o riprova più tardi.",
    partnerGrantLimitReached:
      "La persona che ti ha invitato condivide già con il numero massimo di partner. Chiedile di rimuovere un partner e di inviarti un nuovo invito.",
    rateLimited: "Troppi tentativi. Attendi un momento prima di riprovare.",
    generic:
      "Impossibile aggiornare l'accesso partner in questo momento. Riprova.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Inviti partner",
  guestUpgrade: {
    ctaLabel: "Mantieni il tuo accesso",
    ctaHint:
      "Aggiungi una password in modo che questo accesso condiviso continui a funzionare anche dopo la scadenza della sessione ospite su questo dispositivo.",
    formTitle: "Mantieni il tuo accesso",
    formHint:
      "Questo trasforma il tuo accesso ospite in un normale account Ovumcy Cloud. Riceverai un ID account per accedere e un codice di recupero monouso — conservali entrambi in un luogo sicuro.",
    passwordLabel: "Password",
    passwordPlaceholder: "Inserisci la password",
    submitLabel: "Mantieni l'accesso",
    cancelLabel: "Annulla",
    deviceAuthPrompt:
      "Conferma con la sicurezza del dispositivo per mantenere questo accesso condiviso.",
    successMessage:
      "Il tuo accesso è stato salvato. Salva l'ID account e il codice di recupero qui sotto — il codice non verrà mostrato di nuovo.",
    alreadyUpgradedMessage: "Questo account è già stato aggiornato.",
    revealTitle: "Salva il tuo ID account e il codice di recupero",
    revealHint:
      "Accedi con l'ID account e la tua password. Il codice di recupero viene mostrato solo una volta; usalo se dovessi dimenticare la password.",
    revealAccountIdLabel: "ID account",
    revealConfirmLabel: "L'ho salvato",
    nudgeMessage: (days: number) =>
      `Il tuo accesso ospite scade tra ${days} ${days === 1 ? "giorno" : "giorni"} — mantienilo prima che accada.`,
    errors: {
      passwordRequired: "La password è obbligatoria.",
      passwordTooShort: "La password deve contenere almeno 12 caratteri.",
      passwordTooLong:
        "La password è troppo lunga: al massimo 72 caratteri, meno con lettere non latine o emoji.",
      invalidRegistrationInput:
        "Scegli un'altra password: questa è molto comune, oppure contiene il nome dell'app.",
      registrationFailed:
        "Impossibile creare l'account in questo momento. Riprova.",
      unauthorized:
        "Questa sessione è scaduta. Chiedi al proprietario un nuovo link di invito.",
      rateLimited: "Troppi tentativi. Attendi un momento prima di riprovare.",
      deviceAuthUnavailable:
        "Imposta un codice o la biometria su questo dispositivo prima di mantenere questo accesso condiviso.",
      deviceAuthFailed:
        "Impossibile confermare la sicurezza del dispositivo in questo momento. Riprova.",
      generic: "Impossibile salvare il tuo accesso in questo momento. Riprova.",
    },
  },
} as const;

const partnerCopyDa = {
  title: "Partneradgang",
  startOwnDiaryLabel: "Start din egen dagbog",
  subtitle:
    "Inviter en partner med et link, vælg adgangsniveauet, og træk adgangen hurtigt tilbage, hvis det bliver nødvendigt.",
  planLocked:
    "Partneradgang er en premiumfunktion i Ovumcy Cloud for den ejerkonto, der opretter invitationen.",
  ownerTitle: "Inviter en partner",
  ownerHint:
    "Ovumcy opretter et privat invitationslink fra din Ovumcy Cloud-konto. Partneren accepterer det i appen på sin egen enhed, som gæst eller med sin egen Ovumcy Cloud-konto.",
  accessLevelLabel: "Adgangsniveau",
  accessLevelSummary: "Kun overblik",
  accessLevelFull: "Fuld adgang",
  accessLevelSummaryHint:
    "Del det enklere overblik i stedet for den detaljerede historik dag for dag.",
  accessLevelFullHint:
    "Giv adgang til hele den delte visning, herunder den detaljerede historik dag for dag, når den er tilgængelig.",
  issueInviteLabel: "Opret invitationslink",
  inviteLinkTitle: "Invitationslink",
  inviteLinkHint:
    "Del dette link med partneren. Vedkommende kan acceptere det som gæst eller efter at have logget ind på sin egen Ovumcy Cloud-konto. Linket vises kun én gang, så del det nu.",
  shareInviteLinkLabel: "Del invitationslink",
  shareInviteLinkUnavailable:
    "Denne browser kan ikke åbne en delingsmenu, så dette invitationslink kan ikke sendes herfra. Opret en ny invitation i Ovumcy-appen på din telefon eller i en browser, der understøtter deling.",
  inviteReplacedNotice:
    "Et nyere invitationslink har erstattet det tidligere. Kun det nyeste link kan accepteres.",
  pendingInvitesTitle: "Ventende invitationer",
  pendingInvitesEmpty: "Ingen ventende invitationer endnu.",
  pendingInviteLabel: "Invitationslink venter",
  activePartnersTitle: "Aktiv partneradgang",
  activePartnersEmpty: "Ingen aktiv partneradgang endnu.",
  activePartnerLabel: "Partneradgang",
  grantReshareRequiredHint:
    "Denne enhed kan ikke sende opdateringer til denne partneradgang. Hvis ingen af dine andre enheder gør det, så træk adgangen tilbage, og send en ny invitation for at fortsætte med at dele.",
  sharedGrantLegacyHint:
    "Denne delte visning bliver måske ikke længere opdateret. Bed ejeren om at fjerne din adgang og sende en ny invitation.",
  sharedWithMeTitle: "Adgang delt med denne konto",
  sharedWithMeHint:
    "Denne Ovumcy Cloud-konto har allerede partneradgang. Det tildelte adgangsniveau er fortsat synligt her, også når invitationsbanneret er væk.",
  sharedWithMeEmpty: "Der er ikke delt nogen partneradgang med denne konto.",
  sharedGrantLabel: "Delt cyklusvisning",
  lastSeenLabel: "Delt visning sidst hentet",
  lastSeenNever: "Ikke hentet endnu.",
  openSharedViewLabel: "Åbn delt visning",
  revokeInviteLabel: "Træk invitation tilbage",
  revokeGrantLabel: "Træk adgang tilbage",
  revokeGrantCancelsInvites:
    "Det annullerer også alle invitationer, der endnu ikke er accepteret. Deres links holder op med at virke.",
  acceptTitle: "Accepter partnerinvitation",
  acceptReadyHint:
    "Dette link er klar til at blive accepteret på den Ovumcy Cloud-konto, du er logget ind på nu.",
  acceptSignInHint:
    "Log først ind på din Ovumcy Cloud-konto, og accepter derefter denne partnerinvitation på denne enhed.",
  acceptActionLabel: "Accepter invitation",
  acceptChoiceHint:
    "Accepter denne invitation som gæst på denne enhed, eller log først ind på din Ovumcy Cloud-konto.",
  acceptChoiceHintWeb:
    "Gæsteadgang virker kun i Ovumcy-appen: åbn dette invitationslink dér for at acceptere det som gæst. Invitationen forbliver ubrugt, indtil da. Eller log ind på din Ovumcy Cloud-konto for at acceptere den her.",
  acceptAsGuestActionLabel: "Accepter som gæst",
  acceptSignInActionLabel: "Log ind for at acceptere",
  statusInviteIssued: "Partnerinvitationens link er oprettet.",
  statusInviteAccepted: "Partnerinvitationen er accepteret på denne enhed.",
  statusInviteRevoked: "Den ventende partnerinvitation er trukket tilbage.",
  statusGrantRevoked:
    "Partneradgangen er trukket tilbage. Ventende invitationslinks er også trukket tilbage.",
  sharedViewTitle: "Delt cyklusvisning",
  sharedViewSubtitle:
    "Denne skrivebeskyttede visning er kun tilgængelig via partnerdeling i Ovumcy Cloud.",
  sharedViewBackLabel: "Tilbage til partneradgang",
  sharedViewLoadingTitle: "Indlæser delt visning",
  sharedViewLoadingSubtitle:
    "Dekrypterer den delte partnervisning på denne enhed.",
  sharedViewNotReady:
    "Ejeren har endnu ikke uploadet delte data til denne adgang.",
  sharedViewLocked:
    "Denne enhed kan ikke åbne den delte visning, fordi invitationsnøglen mangler.",
  sharedViewRekeyed:
    "Ejeren har fornyet denne deling. Åbn det nye invitationslink fra ejeren for at fortsætte med at se den.",
  sharedViewAccessEnded:
    "Denne deling er afsluttet. Bed ejeren om et nyt invitationslink for at se den igen.",
  sharedViewSummaryHint:
    "Med overblik-adgang får du det enklere delte overblik uden detaljeret historik dag for dag.",
  sharedViewFullHint:
    "Fuld adgang omfatter det delte overblik og den detaljerede historik dag for dag, som ejeren har tilladt.",
  sharedViewGeneratedAtLabel: "Opdateret",
  sharedViewMetricsTitle: "Delt overblik",
  sharedViewHistoryTitle: "Seneste delte historik",
  sharedViewHistoryEmpty: "Der er endnu ingen delt historik dag for dag.",
  sharedViewCycleDayLabel: "Cyklusdag",
  sharedViewNextPeriodLabel: "Tidsrum for næste menstruation",
  sharedViewLastCycleLabel: "Seneste cyklus",
  sharedViewAverageCycleLabel: "Gennemsnitlig cyklus",
  sharedViewAveragePeriodLabel: "Gennemsnitlig menstruation",
  sharedViewLoggedDaysLabel: "Registrerede dage",
  sharedViewTopSymptomsLabel: "Hyppigste symptomer",
  sharedViewStaleNotice:
    "De delte data kan være forældede – forudsigelser er skjult.",
  sharedViewHistoryQualifier: "Viser de seneste 90 dage.",
  errors: {
    notConnected: "Log først ind på Ovumcy Cloud.",
    sessionExpired:
      "Din session hos Ovumcy Cloud er udløbet. Log ind igen for at fortsætte.",
    invalidPartnerInvite:
      "Denne partnerinvitation er ikke gyldig eller er allerede brugt. Bed om et nyt invitationslink.",
    partnerInviteNotFound: "Denne partnerinvitation blev ikke fundet.",
    partnerInviteExpired: "Denne partnerinvitation er udløbet.",
    partnerAccessUnavailable:
      "Partneradgang er ikke tilgængelig for denne Ovumcy Cloud-konto lige nu.",
    partnerAccessNotFound: "Denne partneradgang blev ikke fundet.",
    networkFailed: "Kan ikke nå Ovumcy Cloud lige nu.",
    partnerInviteLimitReached:
      "Du har nået grænsen for invitationer: for mange ventende invitationer, eller for mange oprettet inden for de seneste 24 timer. Træk en ventende invitation tilbage, eller prøv igen senere.",
    partnerGrantLimitReached:
      "Den person, der inviterede dig, deler allerede med det maksimale antal partnere. Bed vedkommende om at fjerne en partner og sende dig en ny invitation.",
    rateLimited: "For mange forsøg. Vent et øjeblik, før du prøver igen.",
    generic: "Partneradgangen kan ikke opdateres lige nu. Prøv igen.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Partnerinvitationer",
  guestUpgrade: {
    ctaLabel: "Behold din adgang",
    ctaHint:
      "Tilføj en adgangskode, så denne delte adgang bliver ved med at virke, også når gæstesessionen på denne enhed udløber.",
    formTitle: "Behold din adgang",
    formHint:
      "Det gør din gæsteadgang til en almindelig Ovumcy Cloud-konto. Du får et konto-id til at logge ind med og en gendannelseskode, der kun vises én gang – gem begge et sikkert sted.",
    passwordLabel: "Adgangskode",
    passwordPlaceholder: "Indtast adgangskode",
    submitLabel: "Behold adgang",
    cancelLabel: "Annuller",
    deviceAuthPrompt:
      "Bekræft med enhedens sikkerhed for at beholde adgangen til denne delte konto.",
    successMessage:
      "Din adgang er gemt. Gem konto-id'et og gendannelseskoden nedenfor – gendannelseskoden vises ikke igen.",
    alreadyUpgradedMessage: "Denne konto er allerede opgraderet.",
    revealTitle: "Gem dit konto-id og din gendannelseskode",
    revealHint:
      "Du logger ind med konto-id'et og din adgangskode. Gendannelseskoden vises kun én gang. Brug den, hvis du nogensinde glemmer adgangskoden.",
    revealAccountIdLabel: "Konto-id",
    revealConfirmLabel: "Jeg har gemt det",
    nudgeMessage: (days: number) =>
      `Din gæsteadgang udløber om ${days} ${days === 1 ? "dag" : "dage"} – behold den inden da.`,
    errors: {
      passwordRequired: "Adgangskode er påkrævet.",
      passwordTooShort: "Adgangskoden skal være mindst 12 tegn.",
      passwordTooLong:
        "Adgangskoden er for lang: brug højst 72 tegn, færre med ikke-latinske bogstaver eller emojis.",
      invalidRegistrationInput:
        "Vælg en anden adgangskode: Denne er almindelig eller indeholder appens navn.",
      registrationFailed: "Kontoen kan ikke oprettes lige nu. Prøv igen.",
      unauthorized:
        "Denne session er udløbet. Bed ejeren om et nyt invitationslink.",
      rateLimited: "For mange forsøg. Vent et øjeblik, før du prøver igen.",
      deviceAuthUnavailable:
        "Opsæt en adgangskode til enheden eller biometri, før du beholder denne delte adgang.",
      deviceAuthFailed:
        "Enhedens sikkerhed kan ikke bekræftes lige nu. Prøv igen.",
      generic: "Din adgang kan ikke gemmes lige nu. Prøv igen.",
    },
  },
} as const;

const partnerCopyMs = {
  title: "Akses pasangan",
  startOwnDiaryLabel: "Mulakan diari anda sendiri",
  subtitle:
    "Jemput pasangan melalui pautan, pilih tahap akses dan batalkan akses dengan cepat apabila perlu.",
  planLocked:
    "Akses pasangan ialah ciri premium Ovumcy Cloud untuk akaun pemilik yang mencipta jemputan.",
  ownerTitle: "Jemput pasangan",
  ownerHint:
    "Ovumcy mengeluarkan pautan jemputan peribadi daripada akaun Ovumcy Cloud anda. Pasangan menerimanya dalam aplikasi pada peranti sendiri, sebagai tetamu atau dengan akaun Ovumcy Cloud sendiri.",
  accessLevelLabel: "Tahap akses",
  accessLevelSummary: "Ringkasan sahaja",
  accessLevelFull: "Akses penuh",
  accessLevelSummaryHint:
    "Kongsi paparan ringkasan yang lebih ringan, bukan sejarah terperinci hari demi hari.",
  accessLevelFullHint:
    "Benarkan paparan kongsi penuh, termasuk sejarah terperinci hari demi hari apabila tersedia.",
  issueInviteLabel: "Cipta pautan jemputan",
  inviteLinkTitle: "Pautan jemputan",
  inviteLinkHint:
    "Kongsi pautan ini dengan pasangan. Pasangan anda boleh menerimanya sebagai tetamu atau selepas log masuk ke akaun Ovumcy Cloud sendiri. Pautan ini hanya dipaparkan sekali, jadi kongsikannya sekarang.",
  shareInviteLinkLabel: "Kongsi pautan jemputan",
  shareInviteLinkUnavailable:
    "Pelayar ini tidak dapat membuka menu perkongsian, jadi pautan jemputan ini tidak boleh dihantar dari sini. Cipta jemputan baharu dalam aplikasi Ovumcy pada telefon anda, atau dalam pelayar yang menyokong perkongsian.",
  inviteReplacedNotice:
    "Pautan jemputan yang lebih baharu telah menggantikan yang terdahulu. Hanya pautan terbaharu boleh diterima.",
  pendingInvitesTitle: "Jemputan belum diterima",
  pendingInvitesEmpty: "Belum ada jemputan yang belum diterima.",
  pendingInviteLabel: "Pautan jemputan belum diterima",
  activePartnersTitle: "Akses pasangan yang aktif",
  activePartnersEmpty: "Belum ada akses pasangan yang aktif.",
  activePartnerLabel: "Akses pasangan",
  grantReshareRequiredHint:
    "Peranti ini tidak dapat menghantar kemas kini kepada akses pasangan ini. Jika tiada peranti anda yang lain melakukannya, batalkan akses dan hantar jemputan baharu untuk terus berkongsi.",
  sharedGrantLegacyHint:
    "Paparan kongsi ini mungkin tidak lagi dikemas kini. Minta pemilik membuang akses anda dan menghantar jemputan baharu.",
  sharedWithMeTitle: "Akses dikongsi dengan akaun ini",
  sharedWithMeHint:
    "Akaun Ovumcy Cloud ini sudah mempunyai akses pasangan. Tahap akses yang diberikan kekal kelihatan di sini walaupun sepanduk jemputan sudah hilang.",
  sharedWithMeEmpty: "Tiada akses pasangan dikongsi dengan akaun ini.",
  sharedGrantLabel: "Paparan kitaran dikongsi",
  lastSeenLabel: "Paparan kongsi terakhir diambil",
  lastSeenNever: "Belum diambil lagi.",
  openSharedViewLabel: "Buka paparan kongsi",
  revokeInviteLabel: "Batalkan jemputan",
  revokeGrantLabel: "Batalkan akses",
  revokeGrantCancelsInvites:
    "Ini juga membatalkan semua jemputan yang belum diterima. Pautannya tidak akan berfungsi lagi.",
  acceptTitle: "Terima jemputan pasangan",
  acceptReadyHint:
    "Pautan ini sedia diterima pada akaun Ovumcy Cloud yang sedang log masuk.",
  acceptSignInHint:
    "Log masuk ke akaun Ovumcy Cloud anda dahulu, kemudian terima jemputan pasangan ini pada peranti ini.",
  acceptActionLabel: "Terima jemputan",
  acceptChoiceHint:
    "Terima jemputan ini sebagai tetamu pada peranti ini, atau log masuk ke akaun Ovumcy Cloud anda dahulu.",
  acceptChoiceHintWeb:
    "Akses tetamu hanya berfungsi dalam aplikasi Ovumcy: buka pautan jemputan ini di sana untuk menerimanya sebagai tetamu. Jemputan kekal tidak digunakan sehingga itu. Atau log masuk ke akaun Ovumcy Cloud anda untuk menerimanya di sini.",
  acceptAsGuestActionLabel: "Terima sebagai tetamu",
  acceptSignInActionLabel: "Log masuk untuk menerima",
  statusInviteIssued: "Pautan jemputan pasangan dicipta.",
  statusInviteAccepted: "Jemputan pasangan diterima pada peranti ini.",
  statusInviteRevoked:
    "Jemputan pasangan yang belum diterima telah dibatalkan.",
  statusGrantRevoked:
    "Akses pasangan dibatalkan. Pautan jemputan yang belum diterima turut dibatalkan.",
  sharedViewTitle: "Paparan kitaran dikongsi",
  sharedViewSubtitle:
    "Paparan baca sahaja ini hanya tersedia melalui perkongsian pasangan Ovumcy Cloud.",
  sharedViewBackLabel: "Kembali ke akses pasangan",
  sharedViewLoadingTitle: "Memuatkan paparan kongsi",
  sharedViewLoadingSubtitle:
    "Menyahsulit paparan pasangan yang dikongsi pada peranti ini.",
  sharedViewNotReady: "Pemilik belum memuat naik data kongsi untuk akses ini.",
  sharedViewLocked:
    "Peranti ini tidak dapat membuka paparan kongsi kerana kunci jemputan tiada.",
  sharedViewRekeyed:
    "Pemilik telah memperbaharui perkongsian ini. Buka pautan jemputan baharu daripada pemilik untuk terus melihat.",
  sharedViewAccessEnded:
    "Perkongsian ini telah tamat. Minta pautan jemputan baharu daripada pemilik untuk melihatnya semula.",
  sharedViewSummaryHint:
    "Akses ringkasan mengekalkan gambaran keseluruhan yang lebih ringan tanpa sejarah terperinci hari demi hari.",
  sharedViewFullHint:
    "Akses penuh merangkumi ringkasan kongsi dan sejarah terperinci hari demi hari yang dibenarkan oleh pemilik.",
  sharedViewGeneratedAtLabel: "Dikemas kini",
  sharedViewMetricsTitle: "Ringkasan kongsi",
  sharedViewHistoryTitle: "Sejarah kongsi terkini",
  sharedViewHistoryEmpty: "Belum ada sejarah hari demi hari yang dikongsi.",
  sharedViewCycleDayLabel: "Hari kitaran",
  sharedViewNextPeriodLabel: "Julat haid seterusnya",
  sharedViewLastCycleLabel: "Kitaran terakhir",
  sharedViewAverageCycleLabel: "Purata kitaran",
  sharedViewAveragePeriodLabel: "Purata tempoh haid",
  sharedViewLoggedDaysLabel: "Hari direkodkan",
  sharedViewTopSymptomsLabel: "Simptom utama",
  sharedViewStaleNotice:
    "Data kongsi mungkin sudah lapuk — ramalan disembunyikan.",
  sharedViewHistoryQualifier: "Memaparkan 90 hari terakhir.",
  errors: {
    notConnected: "Log masuk ke Ovumcy Cloud dahulu.",
    sessionExpired:
      "Sesi Ovumcy Cloud anda telah tamat. Log masuk semula untuk meneruskan.",
    invalidPartnerInvite:
      "Jemputan pasangan ini tidak sah atau telah digunakan. Minta pautan jemputan baharu.",
    partnerInviteNotFound: "Jemputan pasangan ini tidak dijumpai.",
    partnerInviteExpired: "Jemputan pasangan ini telah tamat tempoh.",
    partnerAccessUnavailable:
      "Akses pasangan tidak tersedia untuk akaun Ovumcy Cloud ini buat masa ini.",
    partnerAccessNotFound: "Rekod akses pasangan ini tidak dijumpai.",
    networkFailed: "Tidak dapat menghubungi Ovumcy Cloud buat masa ini.",
    partnerInviteLimitReached:
      "Anda telah mencapai had jemputan: terlalu banyak jemputan belum diterima, atau terlalu banyak dicipta dalam 24 jam terakhir. Batalkan jemputan yang belum diterima, atau cuba lagi nanti.",
    partnerGrantLimitReached:
      "Orang yang menjemput anda sudah berkongsi dengan bilangan pasangan maksimum. Minta mereka membuang seorang pasangan dan menghantar jemputan baharu kepada anda.",
    rateLimited:
      "Terlalu banyak percubaan. Tunggu sebentar sebelum mencuba lagi.",
    generic:
      "Tidak dapat mengemas kini akses pasangan buat masa ini. Cuba lagi.",
  },
  premiumEyebrowLabel: "Premium",
  premiumLockTitle: "Jemputan pasangan",
  guestUpgrade: {
    ctaLabel: "Kekalkan akses anda",
    ctaHint:
      "Tambah kata laluan supaya akses kongsi ini terus berfungsi walaupun sesi tetamu peranti ini tamat tempoh.",
    formTitle: "Kekalkan akses anda",
    formHint:
      "Ini menukar akses tetamu anda kepada akaun Ovumcy Cloud biasa. Anda akan mendapat ID akaun untuk log masuk dan kod pemulihan sekali guna — simpan kedua-duanya di tempat yang selamat.",
    passwordLabel: "Kata laluan",
    passwordPlaceholder: "Masukkan kata laluan",
    submitLabel: "Kekalkan akses",
    cancelLabel: "Batal",
    deviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk mengekalkan akses kepada akaun kongsi ini.",
    successMessage:
      "Akses anda telah disimpan. Simpan ID akaun dan kod pemulihan di bawah — kod pemulihan tidak akan dipaparkan lagi.",
    alreadyUpgradedMessage: "Akaun ini telah dinaik taraf.",
    revealTitle: "Simpan ID akaun dan kod pemulihan anda",
    revealHint:
      "Anda log masuk dengan ID akaun dan kata laluan anda. Kod pemulihan dipaparkan sekali sahaja; gunakannya jika anda terlupa kata laluan.",
    revealAccountIdLabel: "ID akaun",
    revealConfirmLabel: "Saya sudah menyimpannya",
    nudgeMessage: (days: number) =>
      `Akses tetamu anda tamat tempoh dalam ${days} hari — kekalkannya sebelum itu.`,
    errors: {
      passwordRequired: "Kata laluan diperlukan.",
      passwordTooShort: "Kata laluan mestilah sekurang-kurangnya 12 aksara.",
      passwordTooLong:
        "Kata laluan terlalu panjang: gunakan paling banyak 72 aksara, lebih sedikit jika menggunakan huruf bukan Latin atau emoji.",
      invalidRegistrationInput:
        "Pilih kata laluan lain: kata laluan ini biasa digunakan, atau mengandungi nama aplikasi.",
      registrationFailed:
        "Tidak dapat mencipta akaun buat masa ini. Cuba lagi.",
      unauthorized:
        "Sesi ini telah tamat tempoh. Minta pautan jemputan baharu daripada pemilik.",
      rateLimited:
        "Terlalu banyak percubaan. Tunggu sebentar sebelum mencuba lagi.",
      deviceAuthUnavailable:
        "Sediakan kod laluan peranti atau biometrik sebelum mengekalkan akses kongsi ini.",
      deviceAuthFailed:
        "Tidak dapat mengesahkan keselamatan peranti buat masa ini. Cuba lagi.",
      generic: "Tidak dapat menyimpan akses anda buat masa ini. Cuba lagi.",
    },
  },
} as const;

const catalogs = {
  en: partnerCopyEn,
  de: partnerCopyDe,
  fr: partnerCopyFr,
  ru: partnerCopyRu,
  es: partnerCopyEs,
  it: partnerCopyIt,
  da: partnerCopyDa,
  ms: partnerCopyMs,
} as const satisfies Record<InterfaceLanguage, unknown>;

export function getPartnerCopy(locale?: string) {
  return catalogs[resolveCopyLanguage(locale) as InterfaceLanguage] ?? partnerCopyEn;
}

export type PartnerCopy = ReturnType<typeof getPartnerCopy>;
