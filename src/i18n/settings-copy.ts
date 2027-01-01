import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

const settingsCopyEn = {
  title: "Settings",
  common: {
    cancelAction: "Cancel",
    confirmAction: "Confirm",
    saveChanges: "Save changes",
    daysShort: "d",
    changeDate: "Choose date",
    clearDate: "Clear date",
    notSet: "Not set",
    saving: "Saving...",
  },
  cycle: {
    title: "Cycle Parameters",
    subtitle: "Cycle and period length, your last period and goal.",
    decrease: "Decrease: %s",
    increase: "Increase: %s",
    cycleLength: "Typical cycle length",
    periodLength: "Period duration",
    lastPeriodStart: "Last period start date",
    lastPeriodStartHint:
      "Optional fallback if your journal does not have a marked cycle start yet.",
    errorIncompatible:
      "Period duration is incompatible with cycle length. Menstruation cannot take up almost the whole cycle.",
    warningApproximate:
      "With these values, ovulation cannot be calculated reliably. Prediction will be approximate.",
    infoAdjusted:
      "Period length was adjusted automatically so at least 10 days remain before the next cycle.",
    infoPeriodLong:
      "A duration above 8 days may indicate cycle irregularities; please discuss with a doctor.",
    infoCycleLong:
      "A cycle longer than 45 days is less common; please discuss with a doctor.",
    infoCycleShort:
      "A cycle shorter than 24 days is less common; please discuss with a doctor.",
    autoPeriodFill: "Auto-fill period days",
    autoPeriodFillHint:
      "After the first mark, the rest of the period days are added.",
    predictionModeLabel: "Prediction mode",
    predictionModeHint: "Choose how Ovumcy should show date predictions.",
    predictionModeRegular: "Regular",
    predictionModeRegularHint:
      "Show the standard prediction view from your cycle settings and recorded history.",
    predictionModeIrregular: "Irregular",
    predictionModeIrregularHint:
      "Keep predictions visible, but read them as approximate guidance.",
    predictionModeFactsOnly: "Facts only",
    predictionModeFactsOnlyHint:
      "Turn date predictions off and show only recorded facts and saved markers.",
    save: "Save Changes",
  },
  ageGroup: {
    title: "Age group",
    hint: "Optional. Stored with your profile; predictions use only your own cycle history.",
    unspecified: "Prefer not to say",
    under40: "Under 40",
    age40to45: "40-44",
    age45plus: "45+",
  },
  goal: {
    title: "Usage goal",
    hint: "Optional. This changes how fertile days are framed in the UI. It does not change the algorithm.",
    avoid: "Avoid pregnancy",
    trying: "Trying to conceive",
    health: "Track my health",
  },
  tracking: {
    title: "Additional tracking",
    subtitle:
      "Choose extra fields for daily logging. Saved values stay in your private history.",
    trackBBT: "Show BBT field",
    trackBBTHint:
      "Shows a basal body temperature field in dashboard and calendar entries.",
    trackBBTStateOn: "Currently visible in dashboard and calendar day editor.",
    trackBBTStateOff: "Currently hidden from new dashboard and calendar entries.",
    trackBBTDetails: "Show BBT measurement details",
    trackBBTDetailsHint:
      "Adds the time of the reading, where it was taken and a new-thermometer marker beside the temperature. Shown while the BBT field is on.",
    trackBBTDetailsStateOn: "Currently shown beside the temperature in the day editor.",
    trackBBTDetailsStateOff: "Currently hidden. Details you already saved are kept.",
    trackCervicalMucus: "Show cervical mucus field",
    trackCervicalMucusHint:
      "Shows cervical mucus choices in dashboard and calendar entries.",
    trackCervicalMucusStateOn:
      "Currently visible in dashboard and calendar day editor.",
    trackCervicalMucusStateOff:
      "Currently hidden from new dashboard and calendar entries.",
    trackLHTest: "Show LH test field",
    trackLHTestHint:
      "Shows LH test choices in dashboard and calendar entries.",
    trackLHTestStateOn:
      "Currently visible in dashboard and calendar day editor.",
    trackLHTestStateOff:
      "Currently hidden. LH results you already saved are kept.",
    hideSexChip: "Show intimacy section",
    hideSexChipHint:
      "Shows intimacy in new dashboard and calendar entries.",
    hideSexChipStateOn:
      "Currently visible in dashboard and calendar day editor.",
    hideSexChipStateOff:
      "Currently hidden in dashboard and calendar day editor.",
    hideNotes: "Show notes section",
    hideNotesHint:
      "Hides notes in dashboard and calendar entries without deleting saved notes.",
    hideNotesStateOn:
      "Currently visible in dashboard and calendar day editor.",
    hideNotesStateOff:
      "Currently hidden in dashboard and calendar day editor.",
    showHistoricalPhases: "Show fertile windows for past cycles",
    showHistoricalPhasesHint:
      "Shows ovulation, fertile peak, and pre-fertile markers on past completed cycles in the calendar, based on recorded cycle starts.",
    showHistoricalPhasesStateOn:
      "Currently shown on past months in the calendar.",
    showHistoricalPhasesStateOff:
      "Currently hidden; only upcoming predicted cycles show fertile windows.",
    hideCycleFactors: "Show cycle factors",
    hideCycleFactorsHint:
      "Adds cycle factor tags (stress, illness, travel, ...) to dashboard and calendar entries without deleting saved tags.",
    hideCycleFactorsStateOn:
      "Currently visible in dashboard and calendar day editor.",
    hideCycleFactorsStateOff:
      "Currently hidden in dashboard and calendar day editor.",
    temperatureUnit: "BBT unit",
    temperatureUnitHint: "Used when the BBT field is visible.",
    temperatureUnitCelsius: "Celsius",
    temperatureUnitFahrenheit: "Fahrenheit",
    save: "Save tracking",
  },
  reminders: {
    title: "Reminders",
    subtitle:
      "Schedule reminders on this device. They work with no account and no plan.",
    localOnlyHint:
      "On-device reminders stay on this device only. They do not send your health data to a server.",
    timeLabel: "Reminder time",
    timeHint:
      "Used for daily logging and for the next scheduled cycle reminders on this device.",
    leadDaysLabel: "Reminder lead time (days)",
    leadDaysHint:
      "How many days before the predicted period window this device schedules the upcoming-period reminder (0–14). 0 reminds you on the day itself.",
    dailyLog: "Remind me to log today",
    dailyLogHint:
      "Schedules a daily reminder to open Ovumcy and update today's entry.",
    dailyLogStateOn: "A daily on-device reminder is enabled.",
    dailyLogStateOff: "No daily logging reminder is scheduled.",
    upcomingPeriod: "Remind me before the next period window",
    upcomingPeriodHint:
      "Schedules a local reminder ahead of the next predicted period window when predictions are available.",
    upcomingPeriodStateOn:
      "An upcoming-period reminder is enabled.",
    upcomingPeriodStateOff: "No upcoming-period reminder is scheduled.",
    fertileWindow: "Remind me before the fertile window",
    fertileWindowHint:
      "Schedules a local reminder ahead of the next predicted fertile window when predictions are available.",
    fertileWindowStateOn:
      "A fertile-window reminder is enabled.",
    fertileWindowStateOff: "No fertile-window reminder is scheduled.",
    statusOn: "On",
    statusOff: "Off",
    cycleDay: {
      title: "Cycle day reminders",
      hint: "Get a reminder on a chosen day of the running cycle, at a chosen hour. It is skipped when predictions are paused or the cycle is overdue.",
      empty: "No cycle day reminders yet.",
      add: "Add a cycle day reminder",
      limitReached: "You can keep up to 10 cycle day reminders.",
      ruleHeading: "Reminder",
      dayLabel: "Cycle day (1–90)",
      hourLabel: "Hour (0–23)",
      labelLabel: "Label (optional)",
      labelHint:
        "A note for yourself. It stays in the app unless you turn on the option below.",
      showLabel: "Show the label in the notification",
      showLabelHint:
        "Off by default. When on, the label appears on your lock screen and in the notification history kept by your device.",
      delete: "Delete reminder",
    },
    saved: "Reminder settings updated for this device.",
    permissionDenied:
      "Allow notifications in device settings to receive reminders on this device.",
    unavailable: "This device cannot schedule local reminders right now.",
    errors: {
      invalidTime: "Use a valid reminder time in HH:MM format.",
      saveFailed:
        "Unable to save reminder settings right now. Please try again.",
    },
  },
  interface: {
    title: "Interface",
    subtitle: "Control app language and appearance on this device.",
    languageLabel: "Language",
    languageHint: "Saved only on this device.",
    previewHint: "Language and theme preview immediately. Save to keep them on this device.",
    themeLabel: "Theme",
    themeHint: "Saved only on this device.",
    cycleViewLabel: "Cycle map",
    cycleViewHint: "Choose how the dashboard draws your cycle.",
    cycleViewRing: "Ring",
    cycleViewRibbon: "Ribbon",
    screenCaptureProtectionLabel: "Protect screenshots",
    screenCaptureProtectionHint:
      "Blocks screenshots and recent-app previews on supported devices.",
    screenCaptureProtectionStateOn:
      "Screenshots are blocked on supported devices.",
    screenCaptureProtectionStateOff:
      "Screenshots and app previews can be captured on this device.",
    discardChanges: "Leave without saving",
    save: "Save interface",
    saveBeforeLeave: "Save and leave",
    keepEditing: "Stay",
    themeLight: "Light",
    themeDark: "Dark",
    themeSystem: "System",
    firstDayOfWeekLabel: "First day of the week",
    firstDayOfWeekHint:
      "Sets which day the calendar week begins on.",
    firstDayOfWeekSunday: "Sunday",
    firstDayOfWeekMonday: "Monday",
    saved: "Interface settings updated for this device.",
    languageSaved: "Language updated for this device.",
    themeSaved: "Theme updated for this device.",
    unsavedPrompt:
      "You have unsaved settings changes. Save them before leaving settings?",
  },
  privacy: {
    title: "Privacy",
  },
  account: {
    title: "Backup & sync",
    subtitle:
      "Protect this device first, then connect either Ovumcy Cloud or your own sync server.",
    backToSettingsLabel: "Back to settings",
    localStepTitle: "1. Protect this device",
    localStepHint:
      "Create a recovery phrase on this device. Keep it offline in case you ever need to restore your data.",
    preparingTitle: "Preparing your protected backup...",
    preparingHint:
      "Ovumcy is generating a recovery phrase on this device right now.",
    accountStepTitle: "2. Connect an account",
    accountStepHintManaged:
      "Sign in to your Ovumcy Cloud account here. Your health data still syncs separately as an encrypted backup.",
    accountStepHintSelfHosted:
      "Create or sign in to the account on your own sync server.",
    planStepTitle: "3. Cloud plan",
    planStepHint:
      "Cloud access and billing are checked separately. Sync turns on only after this account has an active Ovumcy Cloud plan.",
    planSignInFirst: "Sign in first to check your plan status.",
    planUnknown:
      "Ovumcy is checking whether this cloud account has an active plan.",
    planInactive:
      "This cloud account is signed in, but cloud sync is still locked because no active plan was found.",
    planCheckFailed:
      "Ovumcy could not confirm this cloud plan right now. Try again in a moment.",
    planUnavailable:
      "Your Ovumcy Cloud account and billing stay separate from encrypted sync storage.",
    planActive: "Ovumcy Cloud is active for this account.",
    checkPlanAgain: "Check plan again",
    advancedSectionLabel: "Advanced",
    syncStepTitle: "4. Sync this backup",
    syncStepHintManaged:
      "Once this cloud account has an active plan, you can upload or restore the protected backup here.",
    syncStepHintSelfHosted:
      "After you sign in to your own server, you can upload or restore the protected backup here.",
    syncBlockedNoPlan:
      "Cloud sync stays locked until this account has an active Ovumcy Cloud plan.",
    modeLabel: "Sync mode",
    modeManaged: "Ovumcy Cloud",
    modeSelfHosted: "Self-hosted",
    managedHint:
      "Ovumcy Cloud stores your encrypted backup on our hosted service. Self-hosted keeps sync on your own server.",
    selfHostedHint:
      "Use a host, IP:port, or full URL. Public http is rejected; localhost and private-network http are allowed.",
    selfHostedHintAndroid:
      "Use a host, IP:port, or full URL. On Android the server must use https; a private address without a scheme gets https.",
    endpointLabel: "Server endpoint",
    endpointHint: "Required only for self-hosted sync.",
    endpointPlaceholder: "sync.example.com or 192.168.1.20:8080",
    deviceLabel: "Device label",
    deviceHint:
      "Shown later in connected device lists and encrypted recovery flows.",
    devicePlaceholder: "Enter device name",
    stateLabel: "Recovery phrase status",
    stateReady: "This device already has a recovery phrase.",
    stateMissing: "This device does not have a recovery phrase yet.",
    connectionLabel: "Account session",
    connectionReady: "This device is signed in to a sync account.",
    connectionMissing: "This device is not signed in to a sync account yet.",
    lastSyncLabel: "Last sync",
    lastSyncNever: "Not synced yet.",
    modeRowLabel: "Destination",
    endpointRowLabel: "Server",
    encryptionRowLabel: "Device protection",
    encryptionReady: "Recovery materials are stored only on this device.",
    encryptionMissing: "No recovery phrase has been created on this device yet.",
    loginLabel: "Email or login",
    loginPlaceholder: "owner@example.com",
    managedLoginLabel: "Account ID",
    managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    managedLoginHint: "Only for signing in. Creating an account needs just a password: the Account ID is generated and shown to you.",
    passwordLabel: "Password",
    passwordPlaceholder: "Enter password",
    recoveryImportTitle: "Restore access with a recovery phrase",
    recoveryImportHint:
      "Use this when this device has no local sync keys but you still have the account password and the 12-word recovery phrase.",
    recoveryPhraseInputLabel: "Recovery phrase",
    recoveryPhraseInputPlaceholder: "twelve words separated by spaces",
    recoveryPhraseInputHint:
      "Enter the exact 12 words that protect your sync master key.",
    recoverAccessLabel: "Restore access",
    registerLabel: "Create account",
    loginActionLabel: "Sign in",
    syncNowLabel: "Sync now",
    restoreLabel: "Restore from server",
    disconnectLabel: "Disconnect",
    restorePrompt:
      "Restore the encrypted backup copy from the server and replace the current local data on this device? Anything recorded only on this device is lost.",
    restoreAccept: "Restore backup copy",
    restoreDeviceAuthPrompt:
      "Confirm with device security to restore encrypted data from the sync server.",
    syncTargetChangePrompt:
      "Changing the sync mode or server removes this device's sync keys and signs it out. Your data stays on this device, and your recovery phrase can still restore the old backup. A partner you invited can still read the last shared copy until you revoke their access. Continue?",
    syncTargetChangeAccept:
      "Change and remove keys",
    syncTargetChangeDeviceAuthPrompt:
      "Confirm with device security to remove this device's sync keys.",
    accountChangePrompt:
      "This device's sync key belongs to the account it last synced with. Signing in to a different account, or creating a new one, replaces this key and its recovery phrase on this device. Continue?",
    accountChangeAccept:
      "Continue",
    accountChangeDeviceAuthPrompt:
      "Confirm with device security to sign in with this device's sync key.",
    restoreOlderBackupPrompt:
      "This backup may be older than the data this device last synced, or its age can't be checked. Restoring it may bring back older data and replace newer data on this device. Restore it anyway?",
    restoreOlderBackupAccept: "Restore anyway",
    uploadOverBackupPrompt:
      "This account already has an encrypted backup copy on the server, but this device hasn't synced with its current sync key yet. Uploading now will replace that server copy with this device's data. Replace it?",
    uploadOverBackupAccept: "Replace server copy",
    withdrawalTitle: "Right of withdrawal and refunds (EU/EEA)",
    withdrawalBody:
      "If you buy an Ovumcy Cloud plan as a consumer in the EU or EEA, you have 14 days to withdraw without giving a reason. Cloud access starts immediately at your request, so the withdrawal right ends once the service has been fully provided; withdraw earlier and you pay only for the part already used. To withdraw or ask about a refund, write to support@ovumcy.app.",
    offerDismissLabel: "Dismiss this offer",
    offerPromoEyebrow: "Offer",
    offerAnnouncementEyebrow: "News",
    disconnectPrompt:
      "Disconnect this device from the sync server session? Local encrypted keys will stay on this device.",
    disconnectPromptManaged:
      "Disconnect this device from the sync server session? Local encrypted keys will stay on this device, but partner-access keys are removed: partner sharing on this device, including access accepted as a guest, needs a new invite to resume. A partner you invited can still read the last shared copy. If you don't want that, revoke their access first.",
    disconnectDeviceAuthPrompt:
      "Confirm with device security to disconnect this device from the sync server.",
    deleteAccountLabel: "Delete account",
    deleteAccountPrompt:
      "Permanently delete your account and all its data from the server? The diary, settings and sync keys on this device are erased too. This cannot be undone. Export a backup first if you want to keep your records.",
    deleteAccountAccept: "Delete account",
    deleteAccountMaybeDeletedPrompt:
      "Your account may already be deleted. Delete the data on this device?",
    deleteAccountMaybeDeletedAccept: "Delete data on this device",
    deleteAccountDeviceAuthPrompt:
      "Confirm with device security to permanently delete your account.",
    deleteAccountSubscriptionWarningTitle: "Your subscription will keep billing",
    deleteAccountSubscriptionWarningMessage:
      "Deleting your account does NOT cancel an active Ovumcy Cloud subscription. If you subscribed through a store or website, cancel it there, or you may keep being charged. Confirm below only if you understand this and still want to permanently delete your account.",
    deleteAccountSubscriptionWarningAccept: "I understand, delete anyway",
    deleteAccountBillingUnknownWarningTitle:
      "We could not confirm your subscription status",
    deleteAccountBillingUnknownWarningMessage:
      "Ovumcy could not check whether you have an active Ovumcy Cloud subscription. Deleting your account does NOT cancel a subscription. If you subscribed through a store or website, check and cancel it there, or you may keep being charged. Confirm below only if you understand this and still want to permanently delete your account.",
    recoveryTitle: "Recovery phrase for this device",
    recoveryHint:
      "Write down the 12 words exactly and keep them offline. If you lose every device and this phrase, synced data cannot be recovered.",
    recoveryNotice:
      "This screen shows the recovery phrase only when you prepare or recreate local sync keys.",
    recoveryShownOnce: "Shown only once after generation.",
    recoveryExportLabel: "Export as text",
    recoveryCodeTitle: "Account recovery code",
    recoveryCodeHint:
      "Save this code somewhere safe. It is shown only once and lets you reset your sync account password if you forget it.",
    recoveryKitTitle: "Save your Account ID and recovery code",
    recoveryKitHint:
      "Save both somewhere safe. You sign in with the Account ID and your password, and you need the recovery code to reset a forgotten password. The recovery code is shown only once.",
    recoveryKitAccountIdLabel: "Account ID",
    prepareLabel: "Create recovery phrase",
    regenerateLabel: "Create a new recovery phrase",
    regeneratePrompt:
      "A new recovery phrase also creates new sync keys on this device. Encrypted backups made until now cannot be opened with the new phrase. Sync again right away, so that the server has a backup the new phrase opens. Continue?",
    regenerateAccept: "Create new phrase",
    regenerateDeviceAuthPrompt:
      "Confirm with device security to create a new recovery phrase for this device.",
    discardChangesLabel: "Leave without saving",
    saveBeforeLeaveLabel: "Save and leave",
    keepEditingLabel: "Stay",
    unsavedPrompt:
      "You have unsaved backup and sync changes. Save them before leaving this screen?",
    prepared: "Recovery phrase created for this device.",
    regenerated: "A new recovery phrase was created for this device.",
    connected: "Connected to the sync server on this device.",
    connectedNoPlan:
      "Cloud account connected. Sync will turn on when this account has an active cloud plan.",
    recovered: "Sync access restored on this device.",
    uploaded: "Encrypted backup copy uploaded to the sync server.",
    restored: "Encrypted backup copy restored from the sync server.",
    restoredLeftOutTemplate: "Damaged entries left out: %d",
    disconnected: "Sync server session removed from this device.",
    disconnectedRemoteUnconfirmed:
      "Signed out on this device. The server did not confirm the sign-out, so the server session ends when it expires.",
    syncNotIncluded:
      "Your Ovumcy Cloud plan does not include cloud sync, so upload and restore stay locked. Your data stays on this device.",
    deleted: "Account deleted. Returning to onboarding.",
    errors: {
      loginRequired: "Login is required.",
      accountIdInvalid: "Enter the 16-character Account ID (letters a-f and digits).",
      passwordRequired: "Password is required.",
      passwordTooShort: "Password must be at least 12 characters.",
      deviceLabelRequired: "Device label is required.",
      endpointRequired: "Enter a sync server endpoint.",
      invalidEndpoint: "Enter a valid host, IP address, or full URL.",
      unsupportedScheme: "Only https and approved local-network http endpoints are supported.",
      insecurePublicHttp: "Public sync endpoints must use https.",
      cleartextNotPermitted: "On Android and iPhone, the sync server must use https.",
      appUpdateRequired:
        "Update Ovumcy to keep syncing. This version can no longer connect securely to Ovumcy Cloud.",
      invalidRegistrationInput:
        "Choose another password: this one is common, or it contains the app's name or your login. On your own server, also check that the login is valid.",
      registrationFailed: "Unable to create a sync account with these details.",
      registrationUnconfirmed:
        "The server's answer did not arrive, so the account may already exist. Sign in with the same login and password. Then make a new recovery code under Advanced, Account security. If the sign-in is refused, create the account again.",
      managedRegistrationUnconfirmed:
        "The server's answer did not arrive, so you received no Account ID. An account may have been made, but it cannot be used without that ID. Create the account again. The diary on this phone is unchanged.",
      invalidCredentials: "Invalid login or password.",
      recoveryPhraseRequired: "Recovery phrase is required.",
      invalidRecoveryPhrase: "Enter the exact 12-word recovery phrase.",
      recoveryNotAvailable:
        "This sync server does not support recovery phrase import.",
      recoveryPackageNotFound:
        "No recovery package is stored for this account yet.",
      tooManyDevices:
        "This account has reached its device limit. On a device that is still connected, open Backup & sync and remove a device you no longer use to free a slot.",
      syncNotPrepared: "Prepare encrypted sync on this device first.",
      signInSuperseded:
        "Your keys or connection changed while you were signing in. Sign in again.",
      restoreIncomplete:
        "The last restore did not finish, so the data on this device may be incomplete. Restore the backup again before uploading.",
      notConnected: "Connect this device to a sync server first.",
      recoveryKeyChangedElsewhere:
        "This device does not hold your account's current recovery phrase, so nothing was uploaded. The phrase may have been changed, here or on another device. Enter the current phrase below. The diary on this device stays as it is.",
      recoveryKeyRotationConflict:
        "Your recovery phrase was already changed elsewhere (on another device, or by an earlier change here that was never confirmed), so this change was not saved and the phrase shown now never became active. Enter the phrase from that change below. After that you can change it from here.",
      blobNotFound: "No encrypted backup copy exists on this server yet.",
      recoveryKeyReplacedOnServer:
        "Another device replaced this account's recovery key on your sync server, so the key on this device no longer matches. Enter the account's current recovery phrase below. The diary on this device stays as it is.",
      rekeyServerUnsupported:
        "Your sync server is too old to replace this account's recovery key safely, so nothing was uploaded and your backup is unchanged. Update the sync server, or enter the account's current recovery phrase below.",
      remoteBackupChanged:
        "The backup on the server was changed by another device. Restoring it replaces the data on this device, so what was recorded here since the last sync is lost. To keep days recorded only here, first export them as JSON in Settings. Then restore, import the file and upload again.",
      invalidPayload:
        "The encrypted backup copy from the server could not be read.",
      backupFromNewerApp:
        "This backup was made by a newer version of the app. Update the app, then restore again. Nothing on this device was changed.",
      networkFailed: "Unable to reach the sync server right now.",
      recoveryExportUnavailable:
        "This device cannot export the recovery phrase right now.",
      recoveryExportFailed:
        "The recovery phrase could not be exported right now. Please try again.",
      deviceAuthUnavailable:
        "Set up a device passcode or biometrics on this device to continue.",
      deviceAuthUnavailableRecreateKeys:
        "Set up a device passcode or biometrics before recreating local sync keys.",
      deviceAuthUnavailableRestore:
        "Set up a device passcode or biometrics before restoring data from the sync server.",
      deviceAuthUnavailableDisconnect:
        "Set up a device passcode or biometrics before disconnecting this device from the sync server.",
      deviceAuthUnavailableDeleteAccount:
        "Set up a device passcode or biometrics before deleting your account.",
      deviceAuthFailed:
        "Unable to confirm device security right now. Please try again.",
      saveFailed: "Unable to prepare encrypted sync right now. Please try again.",
      syncFailed:
        "Unable to upload the encrypted backup copy right now. Please try again.",
      staleGeneration:
        "The backup on the server is newer than this upload. Check that this device's date and time are correct, then try again.",
      invalidBlob:
        "The server did not accept this backup. Check that this device's date and time are correct, then try again.",
      consentRequired:
        "Sync needs your consent to share data with this destination. Agree to the data-sharing notice when prompted, then try again.",
      restoreFailed:
        "Unable to restore the encrypted backup copy right now. Please try again.",
      deleteAccountFailed:
        "Unable to delete your account right now. Nothing was changed. Please try again.",
      deleteAccountCleanupUnavailable:
        "Deletion was stopped safely. The server cannot currently confirm that your synced data would be removed too. Your account and data are unchanged. Please try again later.",
      deleteAccountServerErased:
        "Your Ovumcy Cloud account has been erased, but the data on this device could not be fully cleared. Try again to finish clearing this device.",
      registrationDisabled:
        "This sync server does not accept new accounts. Sign in to an existing account instead.",
      loginInvalidLength:
        "Use a login of 3 to 254 characters.",
      passwordTooLong:
        "Password is too long: use at most 72 characters, fewer with non-Latin letters or emoji.",
      deviceLabelInvalidLength:
        "Use a device label of 2 to 64 characters, fewer with non-Latin letters or emoji.",
      backupTooLarge:
        "The encrypted backup copy is larger than this sync server accepts. Nothing was uploaded.",
      serverBusy:
        "The sync server is busy right now. Nothing was changed. Please try again later.",
      retryInSeconds:
        "Try again in %s s.",
    },
  },
  symptoms: {
    title: "Custom symptoms",
    subtitle: "Create short private labels for patterns you want to log.",
    name: "Symptom name",
    namePlaceholder: "Enter symptom name",
    nameHint: "Use 40 characters or fewer. For longer details, use notes.",
    icon: "Icon",
    add: "Add symptom",
    save: "Save symptom",
    hide: "Hide",
    restore: "Restore",
    activeHeading: "Visible in new entries",
    activeHint: "Active custom symptoms appear in dashboard and calendar day pickers.",
    activeItem: "Visible in new entries",
    archivedHeading: "Archived from new entries",
    archivedHint: "Past logs keep them. Restore one when you want it back in the picker.",
    archivedItem: "Hidden from new entries",
    archivedBadge: "Hidden",
    empty: "No custom symptoms yet. Add one above to make it available in new entries.",
    emptyActive:
      "No visible custom symptoms right now. Restore one below or add a new one above.",
    created: "Custom symptom added.",
    updated: "Custom symptom updated.",
    archived: "Custom symptom hidden.",
    restored: "Custom symptom restored.",
    errors: {
      labelRequired: "Name is required.",
      labelTooLong:
        "Use 40 characters or fewer. For longer details, use notes.",
      labelInvalidCharacters:
        "Use plain text only. Angle brackets and control characters are not allowed.",
      duplicateLabel: "That symptom name already exists in your list.",
      catalogFull: "You have reached the limit of 200 symptoms of your own.",
      saveFailed: "Unable to save this symptom right now. Please try again.",
      notFound: "This symptom could not be found anymore. Reload settings and try again.",
    },
  },
  export: {
    title: "Export data",
    subtitle:
      "Create a local backup or a doctor-friendly table from your recorded entries.",
    storageHint:
      "Exports include only manually tracked records. Predictions are not included.",
    sensitiveHint:
      "Exported files are sensitive. Save and share them only where you trust the device or destination.",
    pdfCloudOnlyHint:
      "PDF export is an Ovumcy Cloud perk. CSV and JSON stay available locally on this device.",
    pdfPlanHint:
      "This Ovumcy Cloud account needs an active plan to unlock PDF export.",
    pdfScopeHint:
      "The PDF covers at most the last %d completed cycles and the last %d pregnancy tests of the chosen range.",
    noData:
      "No tracked entries yet. Once you log days in dashboard or calendar, export becomes available here.",
    presetLabel: "Presets",
    presetAll: "All time",
    preset30: "30 days",
    preset90: "90 days",
    preset365: "365 days",
    fromLabel: "From date",
    toLabel: "To date",
    datePlaceholder: "YYYY-MM-DD",
    summaryTotalTemplate: "Total entries: %d",
    summaryRangeTemplate: "Date range: %s to %s",
    summaryRangeEmpty: "Date range: -",
    csvAction: "Export as CSV",
    jsonAction: "Export as JSON",
    pdfAction: "Export as PDF",
    csvStatus: "CSV export is ready.",
    jsonStatus:
      "JSON backup is ready. Check that the file was saved before you rely on it.",
    pdfStatus: "PDF report is ready.",
    includeCyclesLabel: "Include detected cycle summaries",
    includeCyclesHint:
      "Adds each completed cycle, as the temperature-shift check and your records describe it, to the JSON file and as a separate CSV file. No predictions.",
    cyclesAction: "Cycle summaries as CSV",
    cyclesStatus: "Cycle summaries CSV is ready.",
    errors: {
      invalidFromDate: "Use a valid start date.",
      invalidToDate: "Use a valid end date.",
      invalidRange: "End date must be on or after start date.",
      pdfLocked: "PDF export is available only with an active Ovumcy Cloud plan.",
      exportFailed: "Unable to prepare your export right now. Please try again.",
      deliveryUnavailable:
        "This device cannot open the export destination right now. Try again from a supported browser or share-capable device.",
      deliveryFailed:
        "The export file was prepared, but sharing or download failed. Please try again.",
    },
  },
  import: {
    title: "Restore from backup",
    subtitle:
      "Import a JSON export made by this app or by Ovumcy on the web. Days you don't already have are added. Days Ovumcy filled in by itself are replaced by the ones in the file. Nothing you entered is overwritten or deleted.",
    pickAction: "Choose export file",
    previewTitle: "Ready to restore",
    previewCreatedTemplate: "Backup created: %s",
    previewRangeTemplate: "Backup range: %s to %s",
    previewTotalTemplate: "Entries in backup: %d",
    previewAddTemplate: "Days to restore: %d",
    previewSkipTemplate: "Days already on this device (kept unchanged): %d",
    previewRejectTemplate: "Entries that can't be imported: %d",
    previewUnrecognizedTemplate: "Days with data that wasn't recognised and was left out: %d",
    previewSymptomsTemplate: "New custom symptoms: %d",
    previewPregnanciesTemplate: "New pregnancy records: %d",
    previewKickSessionsTemplate: "New kick-count sessions: %d",
    previewContractionSessionsTemplate: "New contraction sessions: %d",
    previewPostpartumRecordsTemplate: "New postpartum records: %d",
    previewScreeningResponsesTemplate: "New check-ins: %d",
    previewScreeningResponsesSkippedTemplate:
      "Check-ins skipped (duplicates or unreadable): %d",
    previewStartsLeftOutTemplate:
      "Period starts left out because this device has its own entry for that day or period: %d",
    previewRecordsLeftOutTemplate:
      "Pregnancy, postpartum and timer records left out (unreadable, or a current record of that kind is already here): %d",
    previewProfileRestore:
      "Cycle settings from the backup will be applied — this device still has the default settings.",
    previewProfileKept: "Your current settings stay unchanged.",
    previewSettingsOffered:
      "This backup has settings that will not be applied, because this device was already set up.",
    previewSettingsOptIn:
      "Also use the backup's settings (cycle, goal, tracked fields, appearance) where this device still has the defaults",
    previewSettingsTaken:
      "Settings still at their defaults here will be taken from the backup. What you have set stays, and so do your last period start, app lock and screen protection.",
    previewCrisisContactTemplate: "Support contact that will be added: %s",
    successSettingsNote:
      "Settings from the backup were applied where this device still had the defaults.",
    previewSymptomsOverLimitTemplate:
      "Custom symptoms not added because your symptom list is full: %d",
    previewRemindersOptIn:
      "Also turn on the reminders saved in this backup",
    previewChanged:
      "This device changed since the preview. Check the updated numbers and confirm again.",
    previewNothingNew: "Everything in this backup is already on this device.",
    previewNothingToAdd: "There is nothing to add from this backup.",
    confirmAction: "Restore now",
    cancelAction: "Cancel",
    applyingLabel: "Restoring...",
    successTemplate: "Restored %d days (%d already present, %d ignored).",
    successTemplateOne: "Restored %d day (%d already present, %d ignored).",
    successProfileNote: "Cycle settings were restored from the backup.",
    errors: {
      malformed:
        "This file can't be read as a backup. Choose an unmodified JSON export created by Ovumcy.",
      unrecognizedFormat: "This file isn't a valid Ovumcy export.",
      newerVersion:
        "This backup was made by a newer version of Ovumcy. Update the app, then try again.",
      tooLarge: "That file is too large to import.",
      pickUnavailable: "Choosing files isn't available on this device right now.",
      readFailed: "The selected file couldn't be read. Please try again.",
      importInterrupted:
        "The restore stopped before it was finished. Some entries may already have been added. Restore the same file again to add the rest; nothing is added twice.",
      importFailed: "Restore failed. Please try again.",
    },
  },
  danger: {
    title: "Danger zone",
    subtitle:
      "Closing the app does not clear local data. Use this only when you want to erase local health records from this device.",
    clearTitle: "Clear all local data",
    clearSubtitle:
      "Removes onboarding, profile settings, daily logs, pregnancy and postpartum records, check-ins, custom symptoms, local export state, sync keys and the recovery phrase, then returns the app to onboarding.",
    confirmationLabel: "Type CLEAR to confirm",
    confirmationPlaceholder: "CLEAR",
    confirmationHint:
      "This action cannot be undone from the app. Export a backup first if you want to keep your records. A backup on a sync server stays there, but only the recovery phrase you wrote down opens it. A partner you invited can still read the last shared copy. If you don't want that, revoke their access first.",
    deviceAuthPrompt:
      "Confirm with device security to erase local data from this device.",
    action: "Clear local data",
    success: "Local data cleared. Returning to onboarding.",
    invalidConfirmation: "Type CLEAR exactly to confirm local data removal.",
    deviceAuthUnavailable:
      "Set up a device passcode or biometrics before clearing local data.",
    deviceAuthFailed: "Unable to confirm device security right now. Please try again.",
    failed:
      "Unable to clear local data right now. Please try again.",
  },
  status: {
    cycleSaved: "Cycle settings saved. Predictions were refreshed.",
    cycleSavedStartFromLoggedDays:
      "Cycle settings saved. The last period start was taken from your logged days, so it differs from the date you entered.",
    trackingSaved: "Tracking fields updated for dashboard and calendar.",
    invalidLastPeriodStart:
      "Enter a last period start date within the last year, not in the future.",
    spottingLastPeriodStart:
      "This day is logged as spotting, so it cannot start a period. Change the day in the calendar first.",
    saveFailed: "Unable to save your settings. Please try again.",
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Open Ovumcy Cloud",
    pdfExportTitle: "Doctor-friendly PDF",
  },
} as const;

type SettingsCopy = WidenLiteral<typeof settingsCopyEn>;

const settingsCopyDe: SettingsCopy = {
  ...settingsCopyEn,
  title: "Einstellungen",
  common: {
    ...settingsCopyEn.common,
    cancelAction: "Abbrechen",
    confirmAction: "Bestätigen",
    daysShort: "T",
    saveChanges: "Änderungen speichern",
    changeDate: "Datum wählen",
    clearDate: "Datum löschen",
    notSet: "Nicht festgelegt",
    saving: "Wird gespeichert...",
  },
  cycle: {
    ...settingsCopyEn.cycle,
    title: "Zyklusparameter",
    subtitle: "Zyklus- und Periodenlänge, letzte Periode und Ziel.",
    decrease: "Verringern: %s",
    increase: "Erhöhen: %s",
    cycleLength: "Übliche Zykluslänge",
    periodLength: "Periodendauer",
    lastPeriodStart: "Startdatum der letzten Periode",
    lastPeriodStartHint:
      "Optionaler Fallback, wenn in Ihrem Journal noch kein Zyklusbeginn markiert ist.",
    errorIncompatible:
      "Die Periodendauer ist mit der Zykluslänge nicht vereinbar. Die Menstruation kann nicht fast den gesamten Zyklus einnehmen.",
    warningApproximate:
      "Mit diesen Werten lässt sich der Eisprung nicht zuverlässig berechnen. Die Vorhersage wird nur ungefähr sein.",
    infoAdjusted:
      "Die Periodendauer wurde automatisch angepasst, damit mindestens 10 Tage bis zum nächsten Zyklus bleiben.",
    infoPeriodLong:
      "Eine Dauer von mehr als 8 Tagen kann auf Zyklusunregelmäßigkeiten hinweisen. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
    infoCycleLong:
      "Ein Zyklus von mehr als 45 Tagen ist seltener. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
    infoCycleShort:
      "Ein Zyklus unter 24 Tagen ist seltener. Sprechen Sie darüber mit einer Ärztin oder einem Arzt.",
    autoPeriodFill: "Periodentage automatisch ausfüllen",
    autoPeriodFillHint:
      "Nach der ersten Markierung werden die übrigen Periodentage ergänzt.",
    predictionModeLabel: "Vorhersagemodus",
    predictionModeHint: "Wählen Sie, wie Ovumcy Datumsvorhersagen anzeigen soll.",
    predictionModeRegular: "Regelmäßig",
    predictionModeRegularHint:
      "Zeigt die Standardvorhersage auf Basis Ihrer Zykluseinstellungen und Ihres Verlaufs.",
    predictionModeIrregular: "Unregelmäßig",
    predictionModeIrregularHint:
      "Lässt Vorhersagen sichtbar, aber nur als ungefähre Orientierung.",
    predictionModeFactsOnly: "Nur Fakten",
    predictionModeFactsOnlyHint:
      "Schaltet Datumsvorhersagen aus und zeigt nur erfasste Fakten und gespeicherte Marker.",
    save: "Änderungen speichern",
  },
  ageGroup: {
    ...settingsCopyEn.ageGroup,
    title: "Altersgruppe",
    hint: "Optional. Wird mit Ihrem Profil gespeichert; Vorhersagen verwenden ausschließlich Ihre eigene Zyklushistorie.",
    unspecified: "Keine Angabe",
    under40: "Unter 40",
  },
  goal: {
    ...settingsCopyEn.goal,
    title: "Nutzungsziel",
    hint: "Optional. Das verändert nur, wie fruchtbare Tage in der Oberfläche eingeordnet werden. Es ändert nicht den Algorithmus.",
    avoid: "Schwangerschaft vermeiden",
    trying: "Schwanger werden",
    health: "Meine Gesundheit verfolgen",
  },
  tracking: {
    ...settingsCopyEn.tracking,
    title: "Zusätzliches Tracking",
    subtitle:
      "Wählen Sie zusätzliche Felder für tägliche Einträge. Gespeicherte Werte bleiben in Ihrem privaten Verlauf.",
    trackBBT: "BBT-Feld anzeigen",
    trackBBTHint:
      "Zeigt ein Feld für Basaltemperatur in Dashboard- und Kalendereinträgen.",
    trackBBTStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    trackBBTStateOff:
      "Derzeit in neuen Dashboard- und Kalendereinträgen verborgen.",
    trackBBTDetails: "Details zur Temperaturmessung anzeigen",
    trackBBTDetailsHint:
      "Ergänzt neben der Temperatur die Uhrzeit der Messung, den Messort und eine Markierung für ein neues Thermometer. Sichtbar, solange das BBT-Feld eingeschaltet ist.",
    trackBBTDetailsStateOn: "Derzeit neben der Temperatur im Tageseditor sichtbar.",
    trackBBTDetailsStateOff: "Derzeit verborgen. Bereits gespeicherte Angaben bleiben erhalten.",
    trackCervicalMucus: "Zervixschleim-Feld anzeigen",
    trackCervicalMucusHint:
      "Zeigt Auswahlmöglichkeiten für Zervixschleim in Dashboard- und Kalendereinträgen.",
    trackCervicalMucusStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    trackCervicalMucusStateOff:
      "Derzeit in neuen Dashboard- und Kalendereinträgen verborgen.",
    trackLHTest: "LH-Test-Feld anzeigen",
    trackLHTestHint:
      "Zeigt Auswahlmöglichkeiten für den LH-Test in Dashboard- und Kalendereinträgen.",
    trackLHTestStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    trackLHTestStateOff:
      "Derzeit verborgen. Bereits gespeicherte LH-Ergebnisse bleiben erhalten.",
    hideSexChip: "Intimitätsbereich anzeigen",
    hideSexChipHint:
      "Zeigt Intimität in neuen Dashboard- und Kalendereinträgen an.",
    hideSexChipStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    hideSexChipStateOff:
      "Derzeit im Dashboard und im Tageseditor des Kalenders verborgen.",
    hideNotes: "Notizbereich anzeigen",
    hideNotesHint:
      "Blendet Notizen in Dashboard- und Kalendereinträgen aus, ohne gespeicherte Notizen zu löschen.",
    hideNotesStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    hideNotesStateOff:
      "Derzeit im Dashboard und im Tageseditor des Kalenders verborgen.",
    showHistoricalPhases: "Fruchtbare Fenster für vergangene Zyklen anzeigen",
    showHistoricalPhasesHint:
      "Zeigt Eisprung, fruchtbares Maximum und vor-fruchtbare Markierungen für vergangene abgeschlossene Zyklen im Kalender, basierend auf erfassten Zyklusbeginnen.",
    showHistoricalPhasesStateOn:
      "Derzeit in vergangenen Kalendermonaten angezeigt.",
    showHistoricalPhasesStateOff:
      "Derzeit verborgen; nur kommende vorhergesagte Zyklen zeigen fruchtbare Fenster.",
    hideCycleFactors: "Zyklusfaktoren anzeigen",
    hideCycleFactorsHint:
      "Fügt Dashboard- und Kalendereinträgen Zyklusfaktor-Tags (Stress, Krankheit, Reisen, ...) hinzu, ohne gespeicherte Tags zu löschen.",
    hideCycleFactorsStateOn:
      "Derzeit im Dashboard und im Tageseditor des Kalenders sichtbar.",
    hideCycleFactorsStateOff:
      "Derzeit im Dashboard und im Tageseditor des Kalenders verborgen.",
    temperatureUnit: "BBT-Einheit",
    temperatureUnitHint: "Wird verwendet, wenn das BBT-Feld sichtbar ist.",
    temperatureUnitCelsius: "Celsius",
    temperatureUnitFahrenheit: "Fahrenheit",
    save: "Tracking speichern",
  },
  reminders: {
    title: "Erinnerungen",
    subtitle:
      "Planen Sie Erinnerungen auf diesem Gerät. Sie funktionieren ohne Konto und ohne Plan.",
    localOnlyHint:
      "Geräte-Erinnerungen bleiben nur auf diesem Gerät. Es werden keine Gesundheitsdaten an einen Server gesendet.",
    timeLabel: "Erinnerungszeit",
    timeHint:
      "Wird für tägliche Log-Erinnerungen und für die nächsten geplanten Zyklus-Erinnerungen auf diesem Gerät verwendet.",
    leadDaysLabel: "Vorlaufzeit der Erinnerung (Tage)",
    leadDaysHint:
      "Wie viele Tage vor dem vorhergesagten Periodenfenster dieses Gerät die Erinnerung plant (0–14). Der Wert 0 erinnert Sie am Tag selbst.",
    dailyLog: "Mich an den heutigen Eintrag erinnern",
    dailyLogHint:
      "Plant eine tägliche Erinnerung, Ovumcy zu öffnen und den heutigen Eintrag zu aktualisieren.",
    dailyLogStateOn: "Eine tägliche Geräte-Erinnerung ist aktiviert.",
    dailyLogStateOff: "Es ist keine tägliche Log-Erinnerung geplant.",
    upcomingPeriod: "Vor dem nächsten Periodenfenster erinnern",
    upcomingPeriodHint:
      "Plant eine lokale Erinnerung vor dem nächsten vorhergesagten Periodenfenster, wenn Vorhersagen verfügbar sind.",
    upcomingPeriodStateOn:
      "Eine Erinnerung vor der nächsten Periode ist aktiviert.",
    upcomingPeriodStateOff:
      "Es ist keine Erinnerung vor der nächsten Periode geplant.",
    fertileWindow: "Vor dem fruchtbaren Fenster erinnern",
    fertileWindowHint:
      "Plant eine lokale Erinnerung vor dem nächsten vorhergesagten fruchtbaren Fenster, wenn Vorhersagen verfügbar sind.",
    fertileWindowStateOn:
      "Eine Erinnerung vor dem fruchtbaren Fenster ist aktiviert.",
    fertileWindowStateOff:
      "Es ist keine Erinnerung vor dem fruchtbaren Fenster geplant.",
    statusOn: "An",
    statusOff: "Aus",
    cycleDay: {
      title: "Zyklustag-Erinnerungen",
      hint: "Erhalten Sie eine Erinnerung an einem gewählten Tag des laufenden Zyklus zu einer gewählten Stunde. Sie entfällt, wenn Prognosen pausiert sind oder der Zyklus überfällig ist.",
      empty: "Noch keine Zyklustag-Erinnerungen.",
      add: "Zyklustag-Erinnerung hinzufügen",
      limitReached: "Sie können bis zu 10 Zyklustag-Erinnerungen behalten.",
      ruleHeading: "Erinnerung",
      dayLabel: "Zyklustag (1–90)",
      hourLabel: "Stunde (0–23)",
      labelLabel: "Bezeichnung (optional)",
      labelHint:
        "Eine Notiz für Sie. Sie bleibt in der App, sofern Sie die Option unten nicht aktivieren.",
      showLabel: "Bezeichnung in der Benachrichtigung anzeigen",
      showLabelHint:
        "Standardmäßig aus. Wenn aktiv, erscheint die Bezeichnung auf dem Sperrbildschirm und im Benachrichtigungsverlauf Ihres Geräts.",
      delete: "Erinnerung löschen",
    },
    saved: "Erinnerungseinstellungen wurden für dieses Gerät aktualisiert.",
    permissionDenied:
      "Erlauben Sie Benachrichtigungen in den Geräteeinstellungen, um Erinnerungen auf diesem Gerät zu erhalten.",
    unavailable:
      "Dieses Gerät kann lokale Erinnerungen im Moment nicht planen.",
    errors: {
      invalidTime:
        "Verwenden Sie eine gültige Erinnerungszeit im Format HH:MM.",
      saveFailed:
        "Die Erinnerungseinstellungen konnten gerade nicht gespeichert werden. Bitte versuchen Sie es erneut.",
    },
  },
  interface: {
    ...settingsCopyEn.interface,
    title: "Oberfläche",
    subtitle: "Steuern Sie Sprache und Erscheinungsbild der App auf diesem Gerät.",
    languageLabel: "Sprache",
    languageHint: "Wird nur auf diesem Gerät gespeichert.",
    previewHint:
      "Sprache und Design werden sofort als Vorschau angezeigt. Speichern Sie, um sie auf diesem Gerät zu behalten.",
    themeLabel: "Design",
    themeHint: "Wird nur auf diesem Gerät gespeichert.",
    cycleViewLabel: "Zykluskarte",
    cycleViewHint: "Wählen Sie, wie das Dashboard Ihren Zyklus darstellt.",
    cycleViewRing: "Ring",
    cycleViewRibbon: "Band",
    screenCaptureProtectionLabel: "Screenshots schützen",
    screenCaptureProtectionHint:
      "Blockiert Screenshots und die Vorschau im App-Umschalter auf unterstützten Geräten.",
    screenCaptureProtectionStateOn:
      "Screenshots sind auf unterstützten Geräten blockiert.",
    screenCaptureProtectionStateOff:
      "Screenshots und App-Vorschauen können auf diesem Gerät aufgenommen werden.",
    discardChanges: "Ohne Speichern verlassen",
    save: "Oberfläche speichern",
    saveBeforeLeave: "Speichern und verlassen",
    keepEditing: "Bleiben",
    themeLight: "Hell",
    themeDark: "Dunkel",
    themeSystem: "System",
    firstDayOfWeekLabel: "Erster Tag der Woche",
    firstDayOfWeekHint:
      "Legt fest, mit welchem Tag die Kalenderwoche beginnt.",
    firstDayOfWeekSunday: "Sonntag",
    firstDayOfWeekMonday: "Montag",
    saved: "Oberflächeneinstellungen für dieses Gerät aktualisiert.",
    languageSaved: "Sprache für dieses Gerät aktualisiert.",
    themeSaved: "Design für dieses Gerät aktualisiert.",
    unsavedPrompt:
      "Sie haben ungespeicherte Einstellungsänderungen. Vor dem Verlassen speichern?",
  },
  privacy: {
    title: "Datenschutz",
  },
  account: {
    ...settingsCopyEn.account,
    title: "Backup & Sync",
    subtitle:
      "Schützen Sie zuerst dieses Gerät und verbinden Sie dann entweder Ovumcy Cloud oder Ihren eigenen Sync-Server.",
    backToSettingsLabel: "Zurück zu den Einstellungen",
    localStepTitle: "1. Dieses Gerät schützen",
    localStepHint:
      "Erstellen Sie auf diesem Gerät eine Wiederherstellungsphrase. Bewahren Sie sie offline auf, falls Sie Ihre Daten jemals wiederherstellen müssen.",
    preparingTitle: "Ihr geschütztes Backup wird vorbereitet...",
    preparingHint:
      "Ovumcy erzeugt gerade auf diesem Gerät eine Wiederherstellungsphrase.",
    accountStepTitle: "2. Konto verbinden",
    accountStepHintManaged:
      "Melden Sie sich hier mit Ihrem Ovumcy-Cloud-Konto an. Ihre Gesundheitsdaten werden weiterhin separat als verschlüsseltes Backup synchronisiert.",
    accountStepHintSelfHosted:
      "Erstellen Sie ein Konto auf Ihrem eigenen Sync-Server oder melden Sie sich dort an.",
    planStepTitle: "3. Cloud-Tarif",
    planStepHint:
      "Cloud-Zugriff und Abrechnung werden getrennt geprüft. Sync wird erst aktiviert, wenn dieses Konto einen aktiven Ovumcy-Cloud-Tarif hat.",
    planSignInFirst: "Melden Sie sich zuerst an, um Ihren Tarifstatus zu prüfen.",
    planUnknown:
      "Ovumcy prüft, ob dieses Cloud-Konto einen aktiven Tarif hat.",
    planInactive:
      "Dieses Cloud-Konto ist angemeldet, aber Cloud-Sync bleibt gesperrt, weil kein aktiver Tarif gefunden wurde.",
    planCheckFailed:
      "Ovumcy konnte den Cloud-Tarif gerade nicht bestätigen. Versuchen Sie es gleich noch einmal.",
    planUnavailable:
      "Ihr Ovumcy-Cloud-Konto und die Abrechnung bleiben vom verschlüsselten Sync-Speicher getrennt.",
    planActive: "Ovumcy Cloud ist für dieses Konto aktiv.",
    checkPlanAgain: "Tarif erneut prüfen",
    advancedSectionLabel: "Erweitert",
    syncStepTitle: "4. Dieses Backup synchronisieren",
    syncStepHintManaged:
      "Sobald dieses Cloud-Konto einen aktiven Tarif hat, können Sie hier das geschützte Backup hochladen oder wiederherstellen.",
    syncStepHintSelfHosted:
      "Sobald Sie an Ihrem eigenen Server angemeldet sind, können Sie hier das geschützte Backup hochladen oder wiederherstellen.",
    syncBlockedNoPlan:
      "Cloud-Sync bleibt gesperrt, bis dieses Konto einen aktiven Ovumcy Cloud-Tarif hat.",
    modeLabel: "Sync-Modus",
    modeManaged: "Ovumcy Cloud",
    modeSelfHosted: "Selbst gehostet",
    managedHint:
      "Ovumcy Cloud speichert Ihr verschlüsseltes Backup auf unserem gehosteten Dienst. Selbst gehostet behält Sync auf Ihrem eigenen Server.",
    selfHostedHint:
      "Nutzen Sie einen Host, IP:Port oder eine vollständige URL. Öffentliches http wird abgelehnt; localhost und privates Netzwerk-http sind erlaubt.",
    selfHostedHintAndroid:
      "Nutzen Sie einen Host, IP:Port oder eine vollständige URL. Unter Android muss der Server https verwenden; eine private Adresse ohne Schema erhält https.",
    endpointLabel: "Server-Endpunkt",
    endpointHint: "Nur für self-hosted Sync erforderlich.",
    endpointPlaceholder: "sync.example.com oder 192.168.1.20:8080",
    deviceLabel: "Gerätebezeichnung",
    deviceHint:
      "Wird später in verbundenen Gerätelisten und in verschlüsselten Wiederherstellungsabläufen angezeigt.",
    devicePlaceholder: "Gerätenamen eingeben",
    stateLabel: "Status der Wiederherstellungsphrase",
    stateReady: "Dieses Gerät hat bereits eine Wiederherstellungsphrase.",
    stateMissing: "Dieses Gerät hat noch keine Wiederherstellungsphrase.",
    connectionLabel: "Kontositzung",
    connectionReady: "Dieses Gerät ist bei einem Sync-Konto angemeldet.",
    connectionMissing:
      "Dieses Gerät ist noch bei keinem Sync-Konto angemeldet.",
    lastSyncLabel: "Letzte Synchronisierung",
    lastSyncNever: "Noch nicht synchronisiert.",
    modeRowLabel: "Ziel",
    endpointRowLabel: "Server",
    encryptionRowLabel: "Geräteschutz",
    encryptionReady:
      "Die Wiederherstellungsdaten werden nur auf diesem Gerät gespeichert.",
    encryptionMissing:
      "Auf diesem Gerät wurde noch keine Wiederherstellungsphrase erstellt.",
    loginLabel: "E-Mail oder Login",
    loginPlaceholder: "owner@example.com",
    managedLoginLabel: "Account-ID",
    managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    managedLoginHint: "Nur für die Anmeldung. Für ein neues Konto genügt ein Passwort: Die Account-ID wird erzeugt und Ihnen angezeigt.",
    passwordLabel: "Passwort",
    passwordPlaceholder: "Passwort eingeben",
    recoveryImportTitle: "Zugriff mit Wiederherstellungsphrase wiederherstellen",
    recoveryImportHint:
      "Nutzen Sie das, wenn dieses Gerät keine lokalen Sync-Schlüssel mehr hat, Sie aber noch Kontopasswort und 12-Wort-Wiederherstellungsphrase besitzen.",
    recoveryPhraseInputLabel: "Wiederherstellungsphrase",
    recoveryPhraseInputPlaceholder: "zwölf Wörter mit Leerzeichen getrennt",
    recoveryPhraseInputHint:
      "Geben Sie exakt die 12 Wörter ein, mit denen Ihr Sync-Master-Key geschützt ist.",
    recoverAccessLabel: "Zugriff wiederherstellen",
    registerLabel: "Konto erstellen",
    loginActionLabel: "Anmelden",
    syncNowLabel: "Jetzt synchronisieren",
    restoreLabel: "Vom Server wiederherstellen",
    disconnectLabel: "Trennen",
    restorePrompt:
      "Die verschlüsselte Sicherungskopie vom Server wiederherstellen und die aktuellen lokalen Daten auf diesem Gerät ersetzen? Was nur auf diesem Gerät eingetragen ist, geht verloren.",
    restoreAccept: "Sicherung wiederherstellen",
    restoreDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um verschlüsselte Daten vom Sync-Server wiederherzustellen.",
    syncTargetChangePrompt:
      "Wenn Sie den Sync-Modus oder Server ändern, werden die Sync-Schlüssel dieses Geräts entfernt und es wird abgemeldet. Ihre Daten bleiben auf diesem Gerät, und mit Ihrer Wiederherstellungsphrase können Sie die alte Sicherung weiterhin wiederherstellen. Eine von Ihnen eingeladene Person kann die zuletzt geteilte Kopie weiterhin lesen, bis Sie den Zugriff widerrufen. Fortfahren?",
    syncTargetChangeAccept:
      "Ändern und Schlüssel entfernen",
    syncTargetChangeDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um die Sync-Schlüssel dieses Geräts zu entfernen.",
    accountChangePrompt:
      "Der Sync-Schlüssel dieses Geräts gehört zu dem Konto, mit dem es zuletzt synchronisiert wurde. Wenn Sie sich bei einem anderen Konto anmelden oder ein neues erstellen, werden dieser Schlüssel und seine Wiederherstellungsphrase auf diesem Gerät ersetzt. Fortfahren?",
    accountChangeAccept:
      "Fortfahren",
    accountChangeDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um sich mit dem Sync-Schlüssel dieses Geräts anzumelden.",
    restoreOlderBackupPrompt:
      "Diese Sicherung ist möglicherweise älter als der Stand, den dieses Gerät zuletzt synchronisiert hat, oder ihr Alter lässt sich nicht prüfen. Die Wiederherstellung kann ältere Daten zurückbringen und neuere Daten auf diesem Gerät ersetzen. Trotzdem wiederherstellen?",
    restoreOlderBackupAccept: "Trotzdem wiederherstellen",
    uploadOverBackupPrompt:
      "Für dieses Konto liegt bereits eine verschlüsselte Sicherungskopie auf dem Server, aber dieses Gerät hat mit seinem aktuellen Sync-Schlüssel noch nicht synchronisiert. Beim Hochladen wird die Serverkopie durch die Daten dieses Geräts ersetzt. Ersetzen?",
    uploadOverBackupAccept: "Serverkopie ersetzen",
    withdrawalTitle: "Widerrufsrecht und Erstattungen (EU/EWR)",
    withdrawalBody:
      "Wenn Sie einen Ovumcy-Cloud-Plan als Verbraucherin oder Verbraucher in der EU oder im EWR kaufen, können Sie den Vertrag innerhalb von 14 Tagen ohne Angabe von Gründen widerrufen. Der Cloud-Zugang beginnt auf Ihren Wunsch sofort; das Widerrufsrecht erlischt daher, sobald die Leistung vollständig erbracht ist. Bei früherem Widerruf zahlen Sie nur den bereits genutzten Anteil. Für einen Widerruf oder Fragen zur Erstattung schreiben Sie an support@ovumcy.app.",
    offerDismissLabel: "Dieses Angebot ausblenden",
    offerPromoEyebrow: "Angebot",
    offerAnnouncementEyebrow: "Neuigkeiten",
    disconnectPrompt:
      "Dieses Gerät von der Sync-Server-Sitzung trennen? Die lokalen verschlüsselten Schlüssel bleiben auf diesem Gerät.",
    disconnectPromptManaged:
      "Dieses Gerät von der Sync-Server-Sitzung trennen? Die lokalen verschlüsselten Schlüssel bleiben auf diesem Gerät, aber die Schlüssel für den Partnerzugriff werden entfernt: Partnerfreigaben auf diesem Gerät, auch als Gast angenommener Zugriff, brauchen danach eine neue Einladung. Eine von Ihnen eingeladene Person kann die zuletzt geteilte Kopie weiterhin lesen. Wenn Sie das nicht möchten, widerrufen Sie zuerst den Zugriff.",
    disconnectDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um dieses Gerät vom Sync-Server zu trennen.",
    deleteAccountLabel: "Konto löschen",
    deleteAccountPrompt:
      "Ihr Konto und alle Daten dauerhaft vom Server löschen? Auch das Tagebuch, die Einstellungen und die Sync-Schlüssel auf diesem Gerät werden gelöscht. Dies kann nicht rückgängig gemacht werden. Exportieren Sie zuerst ein Backup, wenn Sie Ihre Einträge behalten möchten.",
    deleteAccountAccept: "Konto löschen",
    deleteAccountMaybeDeletedPrompt:
      "Ihr Konto ist möglicherweise bereits gelöscht. Die Daten auf diesem Gerät löschen?",
    deleteAccountMaybeDeletedAccept: "Daten auf diesem Gerät löschen",
    deleteAccountDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um Ihr Konto dauerhaft zu löschen.",
    deleteAccountSubscriptionWarningTitle: "Ihr Abo wird weiter abgerechnet",
    deleteAccountSubscriptionWarningMessage:
      "Das Löschen Ihres Kontos kündigt NICHT ein aktives Ovumcy-Cloud-Abo. Wenn Sie über einen Store oder eine Website abonniert haben, kündigen Sie es dort, sonst werden Sie möglicherweise weiterhin belastet. Bestätigen Sie unten nur, wenn Sie das verstanden haben und Ihr Konto trotzdem dauerhaft löschen möchten.",
    deleteAccountSubscriptionWarningAccept: "Verstanden, trotzdem löschen",
    deleteAccountBillingUnknownWarningTitle:
      "Ihr Abo-Status konnte nicht bestätigt werden",
    deleteAccountBillingUnknownWarningMessage:
      "Ovumcy konnte nicht prüfen, ob Sie ein aktives Ovumcy-Cloud-Abo haben. Das Löschen Ihres Kontos kündigt ein Abo NICHT. Wenn Sie über einen Store oder eine Website abonniert haben, prüfen und kündigen Sie es dort, sonst werden Sie möglicherweise weiterhin belastet. Bestätigen Sie unten nur, wenn Sie das verstanden haben und Ihr Konto trotzdem dauerhaft löschen möchten.",
    recoveryTitle: "Wiederherstellungsphrase für dieses Gerät",
    recoveryHint:
      "Schreiben Sie die 12 Wörter exakt auf und bewahren Sie sie offline auf. Wenn Sie alle Geräte und diese Phrase verlieren, können synchronisierte Daten nicht wiederhergestellt werden.",
    recoveryNotice:
      "Dieser Bildschirm zeigt die Wiederherstellungsphrase nur, wenn Sie lokale Sync-Schlüssel vorbereiten oder neu erstellen.",
    recoveryShownOnce: "Wird nach der Erstellung nur einmal angezeigt.",
    recoveryExportLabel: "Als Text exportieren",
    recoveryCodeTitle: "Konto-Wiederherstellungscode",
    recoveryCodeHint:
      "Speichern Sie diesen Code sicher. Er wird nur einmal angezeigt und erlaubt Ihnen, das Passwort Ihres Sync-Kontos zurückzusetzen, falls Sie es vergessen.",
    recoveryKitTitle: "Account-ID und Wiederherstellungscode speichern",
    recoveryKitHint:
      "Speichern Sie beides sicher. Sie melden sich mit der Account-ID und Ihrem Passwort an und brauchen den Wiederherstellungscode, um ein vergessenes Passwort zurückzusetzen. Der Wiederherstellungscode wird nur einmal angezeigt.",
    recoveryKitAccountIdLabel: "Account-ID",
    prepareLabel: "Wiederherstellungsphrase erstellen",
    regenerateLabel: "Neue Wiederherstellungsphrase erstellen",
    regeneratePrompt:
      "Mit einer neuen Wiederherstellungsphrase entstehen auch neue Sync-Schlüssel auf diesem Gerät. Bisherige verschlüsselte Backups lassen sich mit der neuen Phrase nicht öffnen. Synchronisieren Sie danach sofort, damit auf dem Server ein Backup liegt, das sich mit der neuen Phrase öffnen lässt. Fortfahren?",
    regenerateAccept: "Neue Phrase erstellen",
    regenerateDeviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um eine neue Wiederherstellungsphrase für dieses Gerät zu erstellen.",
    discardChangesLabel: "Ohne Speichern verlassen",
    saveBeforeLeaveLabel: "Speichern und verlassen",
    keepEditingLabel: "Bleiben",
    unsavedPrompt:
      "Sie haben ungespeicherte Änderungen für Backup und Sync. Vor dem Verlassen speichern?",
    prepared: "Die Wiederherstellungsphrase wurde für dieses Gerät erstellt.",
    regenerated: "Für dieses Gerät wurde eine neue Wiederherstellungsphrase erstellt.",
    connected: "Dieses Gerät ist mit dem Sync-Server verbunden.",
    connectedNoPlan:
      "Cloud-Konto verbunden. Sync wird aktiviert, wenn dieses Konto einen aktiven Cloud-Tarif hat.",
    recovered: "Der Sync-Zugriff wurde auf diesem Gerät wiederhergestellt.",
    uploaded:
      "Verschlüsselte Sicherungskopie auf den Sync-Server hochgeladen.",
    restored:
      "Verschlüsselte Sicherungskopie vom Sync-Server wiederhergestellt.",
    restoredLeftOutTemplate: "Beschädigte Einträge ausgelassen: %d",
    disconnected: "Die Sync-Server-Sitzung wurde von diesem Gerät entfernt.",
    disconnectedRemoteUnconfirmed:
      "Auf diesem Gerät abgemeldet. Der Server hat die Abmeldung nicht bestätigt, daher endet die Server-Sitzung erst mit ihrem Ablauf.",
    syncNotIncluded:
      "Ihr Ovumcy-Cloud-Plan enthält keine Cloud-Synchronisierung, daher bleiben Hochladen und Wiederherstellen gesperrt. Ihre Daten bleiben auf diesem Gerät.",
    deleted: "Konto gelöscht. Rückkehr zum Onboarding.",
    errors: {
      ...settingsCopyEn.account.errors,
      loginRequired: "Login ist erforderlich.",
      accountIdInvalid: "Geben Sie die 16-stellige Account-ID ein (Buchstaben a-f und Ziffern).",
      passwordRequired: "Passwort ist erforderlich.",
      passwordTooShort: "Das Passwort muss mindestens 12 Zeichen lang sein.",
      deviceLabelRequired: "Die Gerätebezeichnung ist erforderlich.",
      endpointRequired: "Geben Sie einen Sync-Server-Endpunkt ein.",
      invalidEndpoint: "Geben Sie einen gültigen Host, eine IP-Adresse oder eine vollständige URL ein.",
      unsupportedScheme:
        "Nur https und zugelassene lokale http-Endpunkte werden unterstützt.",
      insecurePublicHttp:
        "Öffentliche Sync-Endpunkte müssen https verwenden.",
      cleartextNotPermitted: "Unter Android und iPhone muss der Sync-Server https verwenden.",
      appUpdateRequired:
        "Aktualisiere Ovumcy, um weiter zu synchronisieren. Diese Version kann sich nicht mehr sicher mit Ovumcy Cloud verbinden.",
      invalidRegistrationInput:
        "Wählen Sie ein anderes Passwort: Dieses ist weit verbreitet oder enthält den Namen der App oder Ihren Login. Prüfen Sie auf Ihrem eigenen Server auch, ob der Login gültig ist.",
      registrationFailed:
        "Mit diesen Angaben konnte kein Sync-Konto erstellt werden.",
      registrationUnconfirmed:
        "Die Antwort des Servers kam nicht an, das Konto existiert also vielleicht schon. Melden Sie sich mit demselben Login und Passwort an. Erstellen Sie danach unter Erweitert, Konto-Sicherheit einen neuen Wiederherstellungscode. Wird die Anmeldung abgelehnt, erstellen Sie das Konto noch einmal.",
      managedRegistrationUnconfirmed:
        "Die Antwort des Servers kam nicht an, Sie haben also keine Account-ID erhalten. Vielleicht wurde ein Konto angelegt, aber ohne diese ID lässt es sich nicht verwenden. Erstellen Sie das Konto noch einmal. Das Tagebuch auf diesem Telefon ist unverändert.",
      invalidCredentials: "Ungültiger Login oder ungültiges Passwort.",
      recoveryPhraseRequired: "Die Wiederherstellungsphrase ist erforderlich.",
      invalidRecoveryPhrase:
        "Geben Sie die exakte Wiederherstellungsphrase mit 12 Wörtern ein.",
      recoveryNotAvailable:
        "Dieser Sync-Server unterstützt keinen Import per Wiederherstellungsphrase.",
      recoveryPackageNotFound:
        "Für dieses Konto ist noch kein Recovery-Paket gespeichert.",
      tooManyDevices:
        "Dieses Konto hat das Geräte-Limit erreicht. Öffnen Sie auf einem noch verbundenen Gerät Backup & Sync und entfernen Sie ein Gerät, das Sie nicht mehr verwenden, um einen Platz freizugeben.",
      syncNotPrepared:
        "Bereiten Sie zuerst den verschlüsselten Sync auf diesem Gerät vor.",
      signInSuperseded:
        "Ihre Schlüssel oder Ihre Verbindung haben sich während der Anmeldung geändert. Melden Sie sich erneut an.",
      restoreIncomplete:
        "Die letzte Wiederherstellung wurde nicht abgeschlossen, daher können die Daten auf diesem Gerät unvollständig sein. Stellen Sie das Backup erneut wieder her, bevor Sie hochladen.",
      notConnected:
        "Verbinden Sie dieses Gerät zuerst mit einem Sync-Server.",
      recoveryKeyChangedElsewhere:
        "Dieses Gerät hat nicht die aktuelle Wiederherstellungsphrase Ihres Kontos, daher wurde nichts hochgeladen. Möglicherweise wurde die Phrase geändert, hier oder auf einem anderen Gerät. Geben Sie unten die aktuelle Phrase ein. Das Tagebuch auf diesem Gerät bleibt unverändert.",
      recoveryKeyRotationConflict:
        "Ihre Wiederherstellungsphrase wurde bereits anderswo geändert (auf einem anderen Gerät oder durch eine frühere, nie bestätigte Änderung hier), daher wurde diese Änderung nicht gespeichert und die jetzt angezeigte Phrase wurde nie aktiv. Geben Sie unten die Phrase aus jener Änderung ein. Danach können Sie sie hier ändern.",
      blobNotFound:
        "Auf diesem Server gibt es noch keine verschlüsselte Sicherungskopie.",
      recoveryKeyReplacedOnServer:
        "Ein anderes Gerät hat den Wiederherstellungsschlüssel dieses Kontos auf Ihrem Sync-Server ersetzt, der Schlüssel auf diesem Gerät passt nicht mehr. Geben Sie unten die aktuelle Wiederherstellungsphrase des Kontos ein. Das Tagebuch auf diesem Gerät bleibt unverändert.",
      rekeyServerUnsupported:
        "Ihr Sync-Server ist zu alt, um den Wiederherstellungsschlüssel dieses Kontos sicher zu ersetzen, daher wurde nichts hochgeladen und Ihre Sicherung ist unverändert. Aktualisieren Sie den Sync-Server, oder geben Sie unten die aktuelle Wiederherstellungsphrase des Kontos ein.",
      remoteBackupChanged:
        "Die Sicherung auf dem Server wurde von einem anderen Gerät geändert. Beim Wiederherstellen ersetzt sie die Daten auf diesem Gerät. Was Sie hier seit der letzten Synchronisierung eingetragen haben, geht dabei verloren. Um Tage zu behalten, die nur hier eingetragen sind, exportieren Sie sie zuerst in den Einstellungen als JSON. Stellen Sie dann die Sicherung wieder her, importieren Sie die Datei und laden Sie erneut hoch.",
      invalidPayload:
        "Die verschlüsselte Sicherungskopie vom Server konnte nicht gelesen werden.",
      backupFromNewerApp:
        "Diese Sicherung wurde mit einer neueren Version der App erstellt. Aktualisieren Sie die App und stellen Sie sie dann erneut wieder her. Auf diesem Gerät wurde nichts geändert.",
      networkFailed:
        "Der Sync-Server ist gerade nicht erreichbar.",
      recoveryExportUnavailable:
        "Dieses Gerät kann die Wiederherstellungsphrase gerade nicht exportieren.",
      recoveryExportFailed:
        "Die Wiederherstellungsphrase konnte gerade nicht exportiert werden. Bitte versuchen Sie es erneut.",
      deviceAuthUnavailable:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, um fortzufahren.",
      deviceAuthUnavailableRecreateKeys:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie lokale Sync-Schlüssel neu erstellen.",
      deviceAuthUnavailableRestore:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie Daten vom Sync-Server wiederherstellen.",
      deviceAuthUnavailableDisconnect:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie dieses Gerät vom Sync-Server trennen.",
      deviceAuthUnavailableDeleteAccount:
        "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie Ihr Konto löschen.",
      deviceAuthFailed:
        "Der Geräteschutz konnte gerade nicht bestätigt werden. Bitte versuchen Sie es erneut.",
      saveFailed:
        "Der verschlüsselte Sync konnte gerade nicht vorbereitet werden. Bitte versuchen Sie es erneut.",
      syncFailed:
        "Die verschlüsselte Sicherungskopie konnte gerade nicht hochgeladen werden. Bitte versuchen Sie es erneut.",
      staleGeneration:
        "Die Sicherung auf dem Server ist neuer als dieser Upload. Prüfen Sie, ob Datum und Uhrzeit dieses Geräts stimmen, und versuchen Sie es dann erneut.",
      invalidBlob:
        "Der Server hat diese Sicherung nicht angenommen. Prüfen Sie, ob Datum und Uhrzeit dieses Geräts stimmen, und versuchen Sie es dann erneut.",
      consentRequired:
        "Für die Synchronisierung brauchen wir Ihre Einwilligung, Daten an dieses Ziel zu übermitteln. Stimmen Sie dem Hinweis zur Datenweitergabe zu, wenn er erscheint, und versuchen Sie es dann erneut.",
      restoreFailed:
        "Die verschlüsselte Sicherungskopie konnte gerade nicht wiederhergestellt werden. Bitte versuchen Sie es erneut.",
      deleteAccountFailed:
        "Ihr Konto konnte gerade nicht gelöscht werden. Es wurde nichts geändert. Bitte versuchen Sie es erneut.",
      deleteAccountCleanupUnavailable:
        "Die Löschung wurde sicher gestoppt. Der Server kann gerade nicht bestätigen, dass auch Ihre synchronisierten Daten entfernt würden. Konto und Daten sind unverändert. Bitte versuchen Sie es später erneut.",
      deleteAccountServerErased:
        "Ihr Ovumcy-Cloud-Konto wurde gelöscht, aber die Daten auf diesem Gerät konnten nicht vollständig entfernt werden. Versuchen Sie es erneut, um dieses Gerät fertig zu leeren.",
      registrationDisabled:
        "Dieser Sync-Server nimmt keine neuen Konten an. Melden Sie sich stattdessen bei einem bestehenden Konto an.",
      loginInvalidLength:
        "Verwenden Sie einen Login mit 3 bis 254 Zeichen.",
      passwordTooLong:
        "Das Passwort ist zu lang: höchstens 72 Zeichen, mit nicht-lateinischen Buchstaben oder Emoji weniger.",
      deviceLabelInvalidLength:
        "Verwenden Sie eine Gerätebezeichnung mit 2 bis 64 Zeichen, mit nicht-lateinischen Buchstaben oder Emoji weniger.",
      backupTooLarge:
        "Die verschlüsselte Sicherung ist größer, als dieser Sync-Server annimmt. Es wurde nichts hochgeladen.",
      serverBusy:
        "Der Sync-Server ist gerade ausgelastet. Es wurde nichts geändert. Bitte versuchen Sie es später erneut.",
      retryInSeconds:
        "Erneut versuchen in %s s.",
    },
  },
  symptoms: {
    ...settingsCopyEn.symptoms,
    title: "Eigene Symptome",
    subtitle:
      "Erstellen Sie kurze private Bezeichnungen für Muster, die Sie protokollieren möchten.",
    name: "Symptomname",
    namePlaceholder: "Symptomname eingeben",
    nameHint:
      "Verwenden Sie höchstens 40 Zeichen. Für längere Details nutzen Sie Notizen.",
    icon: "Symbol",
    add: "Symptom hinzufügen",
    save: "Symptom speichern",
    hide: "Ausblenden",
    restore: "Wiederherstellen",
    activeHeading: "In neuen Einträgen sichtbar",
    activeHint:
      "Aktive eigene Symptome erscheinen im Dashboard und in Tagesauswahlen des Kalenders.",
    activeItem: "In neuen Einträgen sichtbar",
    archivedHeading: "Für neue Einträge archiviert",
    archivedHint:
      "Vergangene Einträge behalten sie. Stellen Sie eines wieder her, wenn es wieder im Auswahlfeld erscheinen soll.",
    archivedItem: "In neuen Einträgen verborgen",
    archivedBadge: "Verborgen",
    empty:
      "Es gibt noch keine eigenen Symptome. Fügen Sie oben eines hinzu, damit es in neuen Einträgen verfügbar ist.",
    emptyActive:
      "Zurzeit sind keine sichtbaren eigenen Symptome vorhanden. Stellen Sie unten eines wieder her oder fügen Sie oben ein neues hinzu.",
    created: "Eigenes Symptom hinzugefügt.",
    updated: "Eigenes Symptom aktualisiert.",
    archived: "Eigenes Symptom verborgen.",
    restored: "Eigenes Symptom wiederhergestellt.",
    errors: {
      ...settingsCopyEn.symptoms.errors,
      labelRequired: "Ein Name ist erforderlich.",
      labelTooLong:
        "Verwenden Sie höchstens 40 Zeichen. Für längere Details nutzen Sie Notizen.",
      labelInvalidCharacters:
        "Verwenden Sie nur Klartext. Spitzklammern und Steuerzeichen sind nicht erlaubt.",
      duplicateLabel: "Dieser Symptomname existiert bereits in Ihrer Liste.",
      catalogFull: "Sie haben die Höchstzahl von 200 eigenen Symptomen erreicht.",
      saveFailed:
        "Dieses Symptom konnte gerade nicht gespeichert werden. Bitte versuchen Sie es erneut.",
      notFound:
        "Dieses Symptom konnte nicht mehr gefunden werden. Laden Sie die Einstellungen neu und versuchen Sie es erneut.",
    },
  },
  export: {
    ...settingsCopyEn.export,
    title: "Daten exportieren",
    subtitle:
      "Erstellen Sie ein lokales Backup oder eine ärztetaugliche Tabelle aus Ihren erfassten Einträgen.",
    storageHint:
      "Exporte enthalten nur manuell erfasste Einträge. Vorhersagen sind nicht enthalten.",
    sensitiveHint:
      "Exportierte Dateien sind sensibel. Speichern und teilen Sie sie nur an Orten, denen Sie vertrauen.",
    pdfCloudOnlyHint:
      "Der PDF-Export ist ein Ovumcy-Cloud-Vorteil. CSV und JSON bleiben lokal auf diesem Gerät verfügbar.",
    pdfPlanHint:
      "Dieses Ovumcy-Cloud-Konto braucht einen aktiven Tarif, um den PDF-Export freizuschalten.",
    pdfScopeHint:
      "Das PDF enthält höchstens die letzten %d abgeschlossenen Zyklen und die letzten %d Schwangerschaftstests des gewählten Zeitraums.",
    noData:
      "Es gibt noch keine erfassten Einträge. Sobald Sie Tage im Dashboard oder Kalender protokollieren, wird der Export hier verfügbar.",
    presetLabel: "Voreinstellungen",
    presetAll: "Gesamte Zeit",
    preset30: "30 Tage",
    preset90: "90 Tage",
    preset365: "365 Tage",
    fromLabel: "Von",
    toLabel: "Bis",
    summaryTotalTemplate: "Gesamteinträge: %d",
    summaryRangeTemplate: "Datumsbereich: %s bis %s",
    summaryRangeEmpty: "Datumsbereich: -",
    csvAction: "Als CSV exportieren",
    jsonAction: "Als JSON exportieren",
    pdfAction: "Als PDF exportieren",
    csvStatus: "CSV-Export ist bereit.",
    jsonStatus:
      "JSON-Backup ist bereit. Prüfe, ob die Datei gespeichert wurde, bevor du dich darauf verlässt.",
    pdfStatus: "PDF-Bericht ist bereit.",
    includeCyclesLabel: "Erkannte Zykluszusammenfassungen einbeziehen",
    includeCyclesHint:
      "Fügt jeden abgeschlossenen Zyklus, wie ihn die Prüfung des Temperaturanstiegs und Ihre Einträge beschreiben, der JSON-Datei hinzu und als separate CSV-Datei. Keine Vorhersagen.",
    cyclesAction: "Zykluszusammenfassungen als CSV",
    cyclesStatus: "CSV mit Zykluszusammenfassungen ist bereit.",
    errors: {
      ...settingsCopyEn.export.errors,
      invalidFromDate: "Verwenden Sie ein gültiges Startdatum.",
      invalidToDate: "Verwenden Sie ein gültiges Enddatum.",
      invalidRange:
        "Das Enddatum muss am oder nach dem Startdatum liegen.",
      pdfLocked:
        "Der PDF-Export ist nur mit einem aktiven Ovumcy-Cloud-Tarif verfügbar.",
      exportFailed:
        "Der Export konnte gerade nicht vorbereitet werden. Bitte versuchen Sie es erneut.",
      deliveryUnavailable:
        "Dieses Gerät kann das Exportziel gerade nicht öffnen. Versuchen Sie es über einen unterstützten Browser oder ein Gerät mit Teilen/Speichern-Funktion.",
      deliveryFailed:
        "Die Exportdatei wurde vorbereitet, aber das Teilen oder Herunterladen ist fehlgeschlagen. Bitte versuchen Sie es erneut.",
    },
  },
  import: {
    title: "Aus Sicherung wiederherstellen",
    subtitle:
      "Importieren Sie einen JSON-Export aus dieser App oder aus der Web-Version von Ovumcy. Tage, die Sie noch nicht haben, werden hinzugefügt. Tage, die Ovumcy selbst ausgefüllt hat, werden durch die aus der Datei ersetzt. Nichts, was Sie selbst eingetragen haben, wird überschrieben oder gelöscht.",
    pickAction: "Exportdatei auswählen",
    previewTitle: "Bereit zur Wiederherstellung",
    previewCreatedTemplate: "Sicherung erstellt: %s",
    previewRangeTemplate: "Zeitraum der Sicherung: %s bis %s",
    previewTotalTemplate: "Einträge in der Sicherung: %d",
    previewAddTemplate: "Tage zum Wiederherstellen: %d",
    previewSkipTemplate: "Tage bereits auf diesem Gerät (bleiben unverändert): %d",
    previewRejectTemplate: "Einträge, die nicht importiert werden können: %d",
    previewUnrecognizedTemplate: "Tage mit nicht erkannten und daher ausgelassenen Angaben: %d",
    previewSymptomsTemplate: "Neue eigene Symptome: %d",
    previewPregnanciesTemplate: "Neue Schwangerschaftseinträge: %d",
    previewKickSessionsTemplate: "Neue Tritt-Zähler-Sitzungen: %d",
    previewContractionSessionsTemplate: "Neue Wehen-Sitzungen: %d",
    previewPostpartumRecordsTemplate: "Neue Wochenbett-Einträge: %d",
    previewScreeningResponsesTemplate: "Neue Check-ins: %d",
    previewScreeningResponsesSkippedTemplate:
      "Übersprungene Check-ins (doppelt oder nicht lesbar): %d",
    previewStartsLeftOutTemplate:
      "Ausgelassene Periodenbeginne, weil dieses Gerät für den Tag oder die Periode einen eigenen Eintrag hat: %d",
    previewRecordsLeftOutTemplate:
      "Ausgelassene Schwangerschafts-, Wochenbett- und Timer-Einträge (nicht lesbar, oder ein aktueller Eintrag dieser Art ist schon vorhanden): %d",
    previewProfileRestore:
      "Die Zykluseinstellungen aus der Sicherung werden übernommen — dieses Gerät hat noch die Standardeinstellungen.",
    previewProfileKept: "Ihre aktuellen Einstellungen bleiben unverändert.",
    previewSettingsOffered:
      "Diese Sicherung enthält Einstellungen, die nicht übernommen werden, weil dieses Gerät bereits eingerichtet ist.",
    previewSettingsOptIn:
      "Auch die Einstellungen der Sicherung (Zyklus, Ziel, erfasste Felder, Darstellung) verwenden, wo dieses Gerät noch die Standardwerte hat",
    previewSettingsTaken:
      "Einstellungen, die hier noch auf dem Standard stehen, werden aus der Sicherung übernommen. Was Sie selbst eingestellt haben, bleibt, ebenso Ihr letzter Periodenbeginn, die App-Sperre und der Bildschirmschutz.",
    previewCrisisContactTemplate: "Unterstützungskontakt, der hinzugefügt wird: %s",
    successSettingsNote:
      "Einstellungen aus der Sicherung wurden übernommen, wo dieses Gerät noch die Standardwerte hatte.",
    previewSymptomsOverLimitTemplate:
      "Nicht hinzugefügte eigene Symptome, weil Ihre Symptomliste voll ist: %d",
    previewRemindersOptIn:
      "Auch die in dieser Sicherung gespeicherten Erinnerungen einschalten",
    previewChanged:
      "Auf diesem Gerät hat sich seit der Vorschau etwas geändert. Prüfen Sie die neuen Zahlen und bestätigen Sie erneut.",
    previewNothingNew:
      "Alles aus dieser Sicherung ist bereits auf diesem Gerät vorhanden.",
    previewNothingToAdd: "Aus dieser Sicherung gibt es nichts hinzuzufügen.",
    confirmAction: "Jetzt wiederherstellen",
    cancelAction: "Abbrechen",
    applyingLabel: "Wird wiederhergestellt...",
    successTemplate: "%d Tage wiederhergestellt (%d bereits vorhanden, %d ignoriert).",
    successTemplateOne: "%d Tag wiederhergestellt (%d bereits vorhanden, %d ignoriert).",
    successProfileNote:
      "Die Zykluseinstellungen wurden aus der Sicherung wiederhergestellt.",
    errors: {
      malformed:
        "Diese Datei konnte nicht als Sicherung gelesen werden. Wählen Sie einen unveränderten JSON-Export aus Ovumcy.",
      unrecognizedFormat: "Diese Datei ist kein gültiger Ovumcy-Export.",
      newerVersion:
        "Diese Sicherung stammt aus einer neueren Version von Ovumcy. Aktualisiere die App und versuche es erneut.",
      tooLarge: "Diese Datei ist zu groß zum Importieren.",
      pickUnavailable:
        "Die Dateiauswahl ist auf diesem Gerät gerade nicht verfügbar.",
      readFailed:
        "Die ausgewählte Datei konnte nicht gelesen werden. Bitte versuchen Sie es erneut.",
      importInterrupted:
        "Die Wiederherstellung wurde nicht abgeschlossen. Einige Einträge wurden möglicherweise schon hinzugefügt. Stellen Sie dieselbe Datei noch einmal wieder her, um den Rest hinzuzufügen; nichts wird doppelt hinzugefügt.",
      importFailed:
        "Wiederherstellung fehlgeschlagen. Bitte versuchen Sie es erneut.",
    },
  },
  danger: {
    ...settingsCopyEn.danger,
    title: "Gefahrenbereich",
    subtitle:
      "Das Schließen der App löscht keine lokalen Daten. Nutzen Sie dies nur, wenn Sie Gesundheitsdaten von diesem Gerät entfernen möchten.",
    clearTitle: "Alle lokalen Daten löschen",
    clearSubtitle:
      "Entfernt Onboarding, Profileinstellungen, tägliche Einträge, Schwangerschafts- und Wochenbett-Einträge, Check-ins, eigene Symptome, den lokalen Exportstatus, die Sync-Schlüssel und die Wiederherstellungsphrase und bringt die App anschließend zurück ins Onboarding.",
    confirmationLabel: "Zum Bestätigen CLEAR eingeben",
    confirmationHint:
      "Diese Aktion kann in der App nicht rückgängig gemacht werden. Exportieren Sie zuerst ein Backup, wenn Sie Ihre Einträge behalten möchten. Ein Backup auf einem Sync-Server bleibt dort, lässt sich aber nur mit der Wiederherstellungsphrase öffnen, die Sie notiert haben. Eine von Ihnen eingeladene Person kann die zuletzt geteilte Kopie weiterhin lesen. Wenn Sie das nicht möchten, widerrufen Sie zuerst den Zugriff.",
    deviceAuthPrompt:
      "Bestätigen Sie mit Geräteschutz, um lokale Daten von diesem Gerät zu löschen.",
    action: "Lokale Daten löschen",
    success: "Lokale Daten gelöscht. Zurück zum Onboarding.",
    invalidConfirmation:
      "Geben Sie zum Bestätigen exakt CLEAR ein.",
    deviceAuthUnavailable:
      "Richten Sie auf diesem Gerät zuerst einen Code oder Biometrie ein, bevor Sie lokale Daten löschen.",
    deviceAuthFailed:
      "Der Geräteschutz konnte gerade nicht bestätigt werden. Bitte versuchen Sie es erneut.",
    failed:
      "Lokale Daten konnten gerade nicht gelöscht werden. Bitte versuchen Sie es erneut.",
  },
  status: {
    ...settingsCopyEn.status,
    cycleSaved:
      "Zykluseinstellungen gespeichert. Vorhersagen wurden aktualisiert.",
    cycleSavedStartFromLoggedDays:
      "Zykluseinstellungen gespeichert. Der Beginn der letzten Periode wurde aus Ihren eingetragenen Tagen übernommen und weicht daher vom eingegebenen Datum ab.",
    trackingSaved:
      "Tracking-Felder für Dashboard und Kalender aktualisiert.",
    invalidLastPeriodStart:
      "Geben Sie als Beginn der letzten Periode ein Datum aus dem letzten Jahr ein, das nicht in der Zukunft liegt.",
    spottingLastPeriodStart:
      "Dieser Tag ist als Schmierblutung eingetragen und kann keine Periode beginnen. Ändern Sie den Tag zuerst im Kalender.",
    saveFailed:
      "Ihre Einstellungen konnten nicht gespeichert werden. Bitte versuchen Sie es erneut.",
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Ovumcy Cloud öffnen",
    pdfExportTitle: "Arztgerechtes PDF",
  },
};

const settingsCopyFr: SettingsCopy = {
  ...settingsCopyEn,
  title: "Réglages",
  common: {
    ...settingsCopyEn.common,
    cancelAction: "Annuler",
    confirmAction: "Confirmer",
    daysShort: "j",
    saveChanges: "Enregistrer les modifications",
    changeDate: "Choisir une date",
    clearDate: "Effacer la date",
    notSet: "Non défini",
    saving: "Enregistrement...",
  },
  cycle: {
    ...settingsCopyEn.cycle,
    title: "Paramètres du cycle",
    subtitle: "Durée du cycle et des règles, dernières règles et objectif.",
    decrease: "Diminuer : %s",
    increase: "Augmenter : %s",
    cycleLength: "Durée habituelle du cycle",
    periodLength: "Durée des règles",
    lastPeriodStart: "Date de début des dernières règles",
    lastPeriodStartHint:
      "Valeur de secours facultative si votre journal n'a pas encore de début de cycle marqué.",
    errorIncompatible:
      "La durée des règles est incompatible avec la durée du cycle. Les règles ne peuvent pas occuper presque tout le cycle.",
    warningApproximate:
      "Avec ces valeurs, l'ovulation ne peut pas être calculée de façon fiable. La prédiction sera approximative.",
    infoAdjusted:
      "La durée des règles a été ajustée automatiquement pour qu'il reste au moins 10 jours avant le cycle suivant.",
    infoPeriodLong:
      "Une durée supérieure à 8 jours peut indiquer des irrégularités. Parlez-en avec un médecin.",
    infoCycleLong:
      "Un cycle de plus de 45 jours est moins courant. Parlez-en avec un médecin.",
    infoCycleShort:
      "Un cycle inférieur à 24 jours est moins courant. Parlez-en avec un médecin.",
    autoPeriodFill: "Remplir automatiquement les jours de règles",
    autoPeriodFillHint:
      "Après le premier jour marqué, les autres jours de règles sont ajoutés.",
    predictionModeLabel: "Mode de prédiction",
    predictionModeHint: "Choisissez comment Ovumcy doit afficher les prévisions de dates.",
    predictionModeRegular: "Régulier",
    predictionModeRegularHint:
      "Affiche la vue standard des prévisions à partir de vos réglages de cycle et de votre historique.",
    predictionModeIrregular: "Irrégulier",
    predictionModeIrregularHint:
      "Laisse les prévisions visibles, mais lisez-les comme une indication approximative.",
    predictionModeFactsOnly: "Seulement les faits",
    predictionModeFactsOnlyHint:
      "Désactive les prévisions de dates et affiche seulement les faits enregistrés et les marqueurs sauvegardés.",
    save: "Enregistrer les modifications",
  },
  ageGroup: {
    ...settingsCopyEn.ageGroup,
    title: "Tranche d'âge",
    hint: "Optionnel. Enregistré avec votre profil ; les prédictions n'utilisent que votre propre historique de cycles.",
    unspecified: "Préfère ne pas répondre",
    under40: "Moins de 40 ans",
  },
  goal: {
    ...settingsCopyEn.goal,
    title: "Objectif d'usage",
    hint: "Optionnel. Cela change seulement la façon dont les jours fertiles sont présentés dans l'interface. L'algorithme ne change pas.",
    avoid: "Éviter une grossesse",
    trying: "Essayer de concevoir",
    health: "Suivre ma santé",
  },
  tracking: {
    ...settingsCopyEn.tracking,
    title: "Suivi supplémentaire",
    subtitle:
      "Choisissez des champs supplémentaires pour les entrées quotidiennes. Les valeurs enregistrées restent dans votre historique privé.",
    trackBBT: "Afficher le champ TB",
    trackBBTHint:
      "Affiche un champ de température basale dans le tableau de bord et les entrées du calendrier.",
    trackBBTStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    trackBBTStateOff:
      "Actuellement masqué dans les nouvelles entrées du tableau de bord et du calendrier.",
    trackBBTDetails: "Afficher les détails de la mesure de température",
    trackBBTDetailsHint:
      "Ajoute à côté de la température l'heure de la mesure, le lieu de mesure et un repère pour un nouveau thermomètre. Affiché tant que le champ TB est activé.",
    trackBBTDetailsStateOn: "Actuellement affiché à côté de la température dans l'éditeur du jour.",
    trackBBTDetailsStateOff: "Actuellement masqué. Les détails déjà enregistrés sont conservés.",
    trackCervicalMucus: "Afficher le champ de glaire cervicale",
    trackCervicalMucusHint:
      "Affiche des choix de glaire cervicale dans le tableau de bord et les entrées du calendrier.",
    trackCervicalMucusStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    trackCervicalMucusStateOff:
      "Actuellement masqué dans les nouvelles entrées du tableau de bord et du calendrier.",
    trackLHTest: "Afficher le champ de test LH",
    trackLHTestHint:
      "Affiche des choix de test LH dans le tableau de bord et les entrées du calendrier.",
    trackLHTestStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    trackLHTestStateOff:
      "Actuellement masqué. Les résultats LH déjà enregistrés sont conservés.",
    hideSexChip: "Afficher la section intimité",
    hideSexChipHint:
      "Affiche l'intimité dans les nouvelles entrées du tableau de bord et du calendrier.",
    hideSexChipStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    hideSexChipStateOff:
      "Actuellement masquée dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    hideNotes: "Afficher la section notes",
    hideNotesHint:
      "Masque les notes dans le tableau de bord et les entrées du calendrier sans supprimer les notes enregistrées.",
    hideNotesStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    hideNotesStateOff:
      "Actuellement masquée dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    showHistoricalPhases: "Afficher les fenêtres fertiles sur les cycles passés",
    showHistoricalPhasesHint:
      "Affiche l'ovulation, le pic de fertilité et les marqueurs pré-fertiles sur les cycles passés terminés dans le calendrier, à partir des débuts de cycle enregistrés.",
    showHistoricalPhasesStateOn:
      "Actuellement affiché sur les mois passés du calendrier.",
    showHistoricalPhasesStateOff:
      "Actuellement masqué ; seuls les prochains cycles prédits affichent des fenêtres fertiles.",
    hideCycleFactors: "Afficher les facteurs de cycle",
    hideCycleFactorsHint:
      "Ajoute les étiquettes de facteurs de cycle (stress, maladie, voyage, ...) au tableau de bord et aux entrées du calendrier sans supprimer les étiquettes enregistrées.",
    hideCycleFactorsStateOn:
      "Actuellement visible dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    hideCycleFactorsStateOff:
      "Actuellement masqué dans le tableau de bord et dans l'éditeur journalier du calendrier.",
    temperatureUnit: "Unité TB",
    temperatureUnitHint: "Utilisée quand le champ TB est visible.",
    temperatureUnitCelsius: "Celsius",
    temperatureUnitFahrenheit: "Fahrenheit",
    save: "Enregistrer le suivi",
  },
  reminders: {
    title: "Rappels",
    subtitle:
      "Planifiez des rappels sur cet appareil. Ils fonctionnent sans compte ni abonnement.",
    localOnlyHint:
      "Les rappels de l’appareil restent sur cet appareil uniquement. Ils n’envoient pas vos données de santé à un serveur.",
    timeLabel: "Heure du rappel",
    timeHint:
      "Utilisée pour le rappel quotidien et pour les prochains rappels de cycle planifiés sur cet appareil.",
    leadDaysLabel: "Délai de rappel (jours)",
    leadDaysHint:
      "Combien de jours avant la fenêtre de règles prédite cet appareil planifie le rappel (0–14). La valeur 0 vous rappelle le jour même.",
    dailyLog: "Me rappeler de noter aujourd’hui",
    dailyLogHint:
      "Planifie un rappel quotidien pour ouvrir Ovumcy et mettre à jour l’entrée du jour.",
    dailyLogStateOn: "Un rappel quotidien sur l’appareil est activé.",
    dailyLogStateOff:
      "Aucun rappel quotidien de saisie n’est planifié.",
    upcomingPeriod: "Me rappeler avant la prochaine fenêtre de règles",
    upcomingPeriodHint:
      "Planifie un rappel local avant la prochaine fenêtre de règles prédite lorsque les prédictions sont disponibles.",
    upcomingPeriodStateOn:
      "Un rappel avant les prochaines règles est activé.",
    upcomingPeriodStateOff:
      "Aucun rappel avant les prochaines règles n’est planifié.",
    fertileWindow: "Me rappeler avant la fenêtre fertile",
    fertileWindowHint:
      "Planifie un rappel local avant la prochaine fenêtre fertile prédite lorsque les prédictions sont disponibles.",
    fertileWindowStateOn:
      "Un rappel avant la fenêtre fertile est activé.",
    fertileWindowStateOff:
      "Aucun rappel avant la fenêtre fertile n’est planifié.",
    statusOn: "Activé",
    statusOff: "Désactivé",
    cycleDay: {
      title: "Rappels par jour de cycle",
      hint: "Recevez un rappel un jour choisi du cycle en cours, à une heure choisie. Il est ignoré quand les prévisions sont en pause ou que le cycle est en retard.",
      empty: "Aucun rappel par jour de cycle pour l’instant.",
      add: "Ajouter un rappel par jour de cycle",
      limitReached: "Vous pouvez conserver jusqu’à 10 rappels par jour de cycle.",
      ruleHeading: "Rappel",
      dayLabel: "Jour du cycle (1–90)",
      hourLabel: "Heure (0–23)",
      labelLabel: "Libellé (facultatif)",
      labelHint:
        "Une note pour vous. Elle reste dans l’application sauf si vous activez l’option ci-dessous.",
      showLabel: "Afficher le libellé dans la notification",
      showLabelHint:
        "Désactivé par défaut. Activé, le libellé apparaît sur l’écran verrouillé et dans l’historique des notifications de votre appareil.",
      delete: "Supprimer le rappel",
    },
    saved: "Les réglages de rappel ont été mis à jour pour cet appareil.",
    permissionDenied:
      "Autorisez les notifications dans les réglages de l’appareil pour recevoir les rappels sur cet appareil.",
    unavailable:
      "Cet appareil ne peut pas planifier de rappels locaux pour le moment.",
    errors: {
      invalidTime: "Utilisez une heure valide au format HH:MM.",
      saveFailed:
        "Impossible d’enregistrer les réglages de rappel pour le moment. Réessayez.",
    },
  },
  interface: {
    ...settingsCopyEn.interface,
    title: "Interface",
    subtitle:
      "Contrôlez la langue et l'apparence de l'app sur cet appareil.",
    languageLabel: "Langue",
    languageHint: "Enregistrée seulement sur cet appareil.",
    previewHint:
      "La langue et le thème se prévisualisent immédiatement. Enregistrez pour les conserver sur cet appareil.",
    themeLabel: "Thème",
    themeHint: "Enregistré seulement sur cet appareil.",
    cycleViewLabel: "Carte du cycle",
    cycleViewHint: "Choisissez comment le tableau de bord représente votre cycle.",
    cycleViewRing: "Anneau",
    cycleViewRibbon: "Ruban",
    screenCaptureProtectionLabel: "Protéger les captures d’écran",
    screenCaptureProtectionHint:
      "Bloque les captures d’écran et l’aperçu dans le sélecteur d’apps sur les appareils compatibles.",
    screenCaptureProtectionStateOn:
      "Les captures d’écran sont bloquées sur les appareils compatibles.",
    screenCaptureProtectionStateOff:
      "Les captures d’écran et aperçus de l’app peuvent être capturés sur cet appareil.",
    discardChanges: "Quitter sans enregistrer",
    save: "Enregistrer l'interface",
    saveBeforeLeave: "Enregistrer et quitter",
    keepEditing: "Rester",
    themeLight: "Clair",
    themeDark: "Sombre",
    themeSystem: "Système",
    firstDayOfWeekLabel: "Premier jour de la semaine",
    firstDayOfWeekHint:
      "Définit le jour où commence la semaine du calendrier.",
    firstDayOfWeekSunday: "Dimanche",
    firstDayOfWeekMonday: "Lundi",
    saved: "Les réglages d'interface ont été mis à jour sur cet appareil.",
    languageSaved: "Langue mise à jour sur cet appareil.",
    themeSaved: "Thème mis à jour sur cet appareil.",
    unsavedPrompt:
      "Vous avez des modifications de réglages non enregistrées. Les enregistrer avant de quitter ?",
  },
  privacy: {
    title: "Confidentialité",
  },
  account: {
    ...settingsCopyEn.account,
    title: "Sauvegarde et sync",
    subtitle:
      "Protégez d'abord cet appareil, puis connectez Ovumcy Cloud ou votre propre serveur de sync.",
    backToSettingsLabel: "Retour aux réglages",
    localStepTitle: "1. Protéger cet appareil",
    localStepHint:
      "Créez une phrase de récupération sur cet appareil. Gardez-la hors ligne au cas où vous auriez besoin de restaurer vos données.",
    preparingTitle: "Préparation de votre sauvegarde protégée...",
    preparingHint:
      "Ovumcy génère une phrase de récupération sur cet appareil en ce moment.",
    accountStepTitle: "2. Connecter un compte",
    accountStepHintManaged:
      "Connectez-vous ici à votre compte Ovumcy Cloud. Vos données de santé restent synchronisées séparément sous forme de sauvegarde chiffrée.",
    accountStepHintSelfHosted:
      "Créez un compte sur votre propre serveur de sync ou connectez-vous-y.",
    planStepTitle: "3. Plan cloud",
    planStepHint:
      "L'accès cloud et la facturation sont vérifiés séparément. Le sync s'active seulement quand ce compte a un plan Ovumcy Cloud actif.",
    planSignInFirst:
      "Connectez-vous d'abord pour vérifier l'état de votre abonnement.",
    planUnknown:
      "Ovumcy vérifie si ce compte cloud a un plan actif.",
    planInactive:
      "Ce compte cloud est connecté, mais le sync cloud reste bloqué car aucun plan actif n'a été trouvé.",
    planCheckFailed:
      "Ovumcy n'a pas pu confirmer le plan cloud pour le moment. Réessayez dans un instant.",
    planUnavailable:
      "Votre compte Ovumcy Cloud et la facturation restent séparés du stockage de sync chiffré.",
    planActive: "Ovumcy Cloud est actif pour ce compte.",
    checkPlanAgain: "Revérifier le plan",
    advancedSectionLabel: "Avancé",
    syncStepTitle: "4. Synchroniser cette sauvegarde",
    syncStepHintManaged:
      "Une fois que ce compte cloud a un plan actif, vous pouvez téléverser ou restaurer la sauvegarde protégée ici.",
    syncStepHintSelfHosted:
      "Après connexion à votre propre serveur, vous pourrez téléverser ou restaurer la sauvegarde protégée ici.",
    syncBlockedNoPlan:
      "Le sync cloud reste bloqué tant que ce compte n'a pas un plan Ovumcy Cloud actif.",
    modeLabel: "Mode de sync",
    modeManaged: "Ovumcy Cloud",
    modeSelfHosted: "Auto-hébergé",
    managedHint:
      "Ovumcy Cloud stocke votre sauvegarde chiffrée sur notre service hébergé. Auto-hébergé garde le sync sur votre propre serveur.",
    selfHostedHint:
      "Utilisez un hôte, une IP:port ou une URL complète. Le http public est refusé ; http localhost et réseau privé sont autorisés.",
    selfHostedHintAndroid:
      "Utilisez un hôte, une IP:port ou une URL complète. Sur Android, le serveur doit utiliser https ; une adresse privée sans schéma reçoit https.",
    endpointLabel: "Point d'accès du serveur",
    endpointHint: "Nécessaire seulement pour le sync self-hosted.",
    endpointPlaceholder: "sync.example.com ou 192.168.1.20:8080",
    deviceLabel: "Nom de l'appareil",
    deviceHint:
      "Sera affiché plus tard dans les listes d'appareils connectés et les flux de récupération chiffrée.",
    devicePlaceholder: "Entrer un nom d'appareil",
    stateLabel: "Statut de la phrase de récupération",
    stateReady: "Cet appareil a déjà une phrase de récupération.",
    stateMissing: "Cet appareil n'a pas encore de phrase de récupération.",
    connectionLabel: "Session du compte",
    connectionReady: "Cet appareil est connecté à un compte de sync.",
    connectionMissing:
      "Cet appareil n'est pas encore connecté à un compte de sync.",
    lastSyncLabel: "Dernier sync",
    lastSyncNever: "Pas encore synchronisé.",
    modeRowLabel: "Destination",
    endpointRowLabel: "Serveur",
    encryptionRowLabel: "Protection de l'appareil",
    encryptionReady:
      "Les éléments de récupération sont stockés uniquement sur cet appareil.",
    encryptionMissing:
      "Aucune phrase de récupération n'a encore été créée sur cet appareil.",
    loginLabel: "E-mail ou identifiant",
    loginPlaceholder: "owner@example.com",
    managedLoginLabel: "ID de compte",
    managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    managedLoginHint: "Uniquement pour la connexion. Pour créer un compte, un mot de passe suffit : l’ID de compte est généré et vous est affiché.",
    passwordLabel: "Mot de passe",
    passwordPlaceholder: "Saisir le mot de passe",
    recoveryImportTitle:
      "Restaurer l'accès avec une phrase de récupération",
    recoveryImportHint:
      "Utilisez cette option quand cet appareil n'a plus de clés locales de sync, mais que vous avez encore le mot de passe du compte et la phrase de récupération de 12 mots.",
    recoveryPhraseInputLabel: "Phrase de récupération",
    recoveryPhraseInputPlaceholder: "douze mots séparés par des espaces",
    recoveryPhraseInputHint:
      "Saisissez exactement les 12 mots qui protègent votre clé maître de sync.",
    recoverAccessLabel: "Restaurer l'accès",
    registerLabel: "Créer un compte",
    loginActionLabel: "Se connecter",
    syncNowLabel: "Synchroniser maintenant",
    restoreLabel: "Restaurer depuis le serveur",
    disconnectLabel: "Déconnecter",
    restorePrompt:
      "Restaurer la copie de sauvegarde chiffrée depuis le serveur et remplacer les données locales actuelles de cet appareil ? Ce qui est noté seulement sur cet appareil est perdu.",
    restoreAccept: "Restaurer la sauvegarde",
    restoreDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour restaurer des données chiffrées depuis le serveur de sync.",
    syncTargetChangePrompt:
      "Changer le mode de synchronisation ou le serveur supprime les clés de synchronisation de cet appareil et le déconnecte. Vos données restent sur cet appareil, et votre phrase de récupération permet toujours de restaurer l'ancienne sauvegarde. Une personne que vous avez invitée peut toujours lire la dernière copie partagée tant que vous ne retirez pas son accès. Continuer ?",
    syncTargetChangeAccept:
      "Changer et supprimer les clés",
    syncTargetChangeDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour supprimer les clés de synchronisation de cet appareil.",
    accountChangePrompt:
      "La clé de synchronisation de cet appareil appartient au compte avec lequel il a été synchronisé en dernier. Vous connecter à un autre compte, ou en créer un nouveau, remplace cette clé et sa phrase de récupération sur cet appareil. Continuer ?",
    accountChangeAccept:
      "Continuer",
    accountChangeDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour vous connecter avec la clé de synchronisation de cet appareil.",
    restoreOlderBackupPrompt:
      "Cette sauvegarde est peut-être plus ancienne que les données synchronisées en dernier par cet appareil, ou son ancienneté ne peut pas être vérifiée. La restaurer peut ramener des données plus anciennes et remplacer des données plus récentes sur cet appareil. La restaurer quand même ?",
    restoreOlderBackupAccept: "Restaurer quand même",
    uploadOverBackupPrompt:
      "Ce compte a déjà une copie de sauvegarde chiffrée sur le serveur, mais cet appareil n'a pas encore synchronisé avec sa clé de synchronisation actuelle. Le téléversement remplacera cette copie serveur par les données de cet appareil. La remplacer ?",
    uploadOverBackupAccept: "Remplacer la copie serveur",
    withdrawalTitle: "Droit de rétractation et remboursements (UE/EEE)",
    withdrawalBody:
      "Si vous achetez un forfait Ovumcy Cloud en tant que consommateur dans l'UE ou l'EEE, vous disposez de 14 jours pour vous rétracter sans motif. L'accès au cloud démarre immédiatement à votre demande : le droit de rétractation prend donc fin une fois le service entièrement fourni, et si vous vous rétractez avant, vous ne payez que la part déjà utilisée. Pour vous rétracter ou pour toute question sur un remboursement, écrivez à support@ovumcy.app.",
    offerDismissLabel: "Ignorer cette offre",
    offerPromoEyebrow: "Offre",
    offerAnnouncementEyebrow: "Actualité",
    disconnectPrompt:
      "Déconnecter cet appareil de la session du serveur de sync ? Les clés chiffrées locales resteront sur cet appareil.",
    disconnectPromptManaged:
      "Déconnecter cet appareil de la session du serveur de sync ? Les clés chiffrées locales resteront sur cet appareil, mais les clés de l'accès partenaire seront supprimées : le partage partenaire sur cet appareil, y compris un accès accepté en tant qu'invité, nécessitera une nouvelle invitation. Une personne que vous avez invitée peut toujours lire la dernière copie partagée. Si vous ne le voulez pas, retirez d'abord son accès.",
    disconnectDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour déconnecter cet appareil du serveur de sync.",
    deleteAccountLabel: "Supprimer le compte",
    deleteAccountPrompt:
      "Supprimer définitivement votre compte et toutes ses données du serveur ? Le journal, les réglages et les clés de sync de cet appareil sont aussi effacés. Cette action est irréversible. Exportez d'abord une sauvegarde si vous voulez conserver vos données.",
    deleteAccountAccept: "Supprimer le compte",
    deleteAccountMaybeDeletedPrompt:
      "Votre compte a peut-être déjà été supprimé. Supprimer les données de cet appareil ?",
    deleteAccountMaybeDeletedAccept: "Supprimer les données de cet appareil",
    deleteAccountDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour supprimer définitivement votre compte.",
    deleteAccountSubscriptionWarningTitle:
      "Votre abonnement continuera d'être facturé",
    deleteAccountSubscriptionWarningMessage:
      "Supprimer votre compte n'annule PAS un abonnement Ovumcy Cloud actif. Si vous êtes abonné via une boutique ou un site web, annulez-le à cet endroit, sinon vous pourriez continuer à être facturé. Ne confirmez ci-dessous que si vous avez compris et que vous souhaitez quand même supprimer définitivement votre compte.",
    deleteAccountSubscriptionWarningAccept: "J'ai compris, supprimer quand même",
    deleteAccountBillingUnknownWarningTitle:
      "Nous n'avons pas pu confirmer l'état de votre abonnement",
    deleteAccountBillingUnknownWarningMessage:
      "Ovumcy n'a pas pu vérifier si vous avez un abonnement Ovumcy Cloud actif. Supprimer votre compte n'annule PAS un abonnement. Si vous êtes abonné via une boutique ou un site web, vérifiez-le et annulez-le à cet endroit, sinon vous pourriez continuer à être facturé. Ne confirmez ci-dessous que si vous avez compris et que vous souhaitez quand même supprimer définitivement votre compte.",
    recoveryTitle: "Phrase de récupération pour cet appareil",
    recoveryHint:
      "Notez exactement les 12 mots et gardez-les hors ligne. Si vous perdez tous les appareils et cette phrase, les données synchronisées ne pourront pas être récupérées.",
    recoveryCodeTitle: "Code de récupération du compte",
    recoveryCodeHint:
      "Conservez ce code en lieu sûr. Il s'affiche une seule fois et permet de réinitialiser le mot de passe de votre compte de sync si vous l'oubliez.",
    recoveryKitTitle: "Conservez votre ID de compte et votre code de récupération",
    recoveryKitHint:
      "Conservez les deux en lieu sûr. Vous vous connectez avec l'ID de compte et votre mot de passe, et le code de récupération sert à réinitialiser un mot de passe oublié. Le code de récupération s'affiche une seule fois.",
    recoveryKitAccountIdLabel: "ID de compte",
    recoveryNotice:
      "Cet écran affiche la phrase de récupération seulement quand vous préparez ou recréez les clés locales de sync.",
    recoveryShownOnce: "Affichée une seule fois après la génération.",
    recoveryExportLabel: "Exporter en texte",
    prepareLabel: "Créer la phrase de récupération",
    regenerateLabel: "Créer une nouvelle phrase de récupération",
    regeneratePrompt:
      "Une nouvelle phrase de récupération crée aussi de nouvelles clés de sync sur cet appareil. Les sauvegardes chiffrées faites jusqu'ici ne s'ouvrent pas avec la nouvelle phrase. Synchronisez aussitôt après, pour que le serveur ait une sauvegarde que la nouvelle phrase ouvre. Continuer ?",
    regenerateAccept: "Créer une nouvelle phrase",
    regenerateDeviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour créer une nouvelle phrase de récupération pour cet appareil.",
    discardChangesLabel: "Quitter sans enregistrer",
    saveBeforeLeaveLabel: "Enregistrer et quitter",
    keepEditingLabel: "Rester",
    unsavedPrompt:
      "Vous avez des modifications de sauvegarde et de sync non enregistrées. Les enregistrer avant de quitter cet écran ?",
    prepared: "La phrase de récupération a été créée pour cet appareil.",
    regenerated:
      "Une nouvelle phrase de récupération a été créée pour cet appareil.",
    connected: "Cet appareil est connecté au serveur de sync.",
    connectedNoPlan:
      "Compte cloud connecté. Le sync s'activera quand ce compte aura un plan cloud actif.",
    recovered: "L'accès au sync a été restauré sur cet appareil.",
    uploaded:
      "Copie de sauvegarde chiffrée téléversée vers le serveur de sync.",
    restored:
      "Copie de sauvegarde chiffrée restaurée depuis le serveur de sync.",
    restoredLeftOutTemplate: "Entrées endommagées laissées de côté : %d",
    disconnected: "La session du serveur de sync a été supprimée de cet appareil.",
    disconnectedRemoteUnconfirmed:
      "Déconnecté sur cet appareil. Le serveur n'a pas confirmé la déconnexion : la session du serveur prendra fin à son expiration.",
    syncNotIncluded:
      "Votre plan Ovumcy Cloud n'inclut pas la synchronisation cloud : l'envoi et la restauration restent verrouillés. Vos données restent sur cet appareil.",
    deleted: "Compte supprimé. Retour à l'onboarding.",
    errors: {
      ...settingsCopyEn.account.errors,
      loginRequired: "L'identifiant est obligatoire.",
      accountIdInvalid: "Saisissez l'ID de compte à 16 caractères (lettres a-f et chiffres).",
      passwordRequired: "Le mot de passe est obligatoire.",
      passwordTooShort: "Le mot de passe doit comporter au moins 12 caractères.",
      deviceLabelRequired: "Le nom de l'appareil est obligatoire.",
      endpointRequired: "Saisissez un point d'accès du serveur de sync.",
      invalidEndpoint:
        "Saisissez un hôte, une adresse IP ou une URL complète valide.",
      unsupportedScheme:
        "Seuls https et les endpoints http approuvés pour le réseau local sont pris en charge.",
      insecurePublicHttp:
        "Les endpoints publics de sync doivent utiliser https.",
      cleartextNotPermitted: "Sur Android et iPhone, le serveur de sync doit utiliser https.",
      appUpdateRequired:
        "Mettez à jour Ovumcy pour continuer à synchroniser. Cette version ne peut plus se connecter de façon sécurisée à Ovumcy Cloud.",
      invalidRegistrationInput:
        "Choisissez un autre mot de passe : celui-ci est très courant, ou contient le nom de l'application ou votre identifiant. Sur votre propre serveur, vérifiez aussi que l'identifiant est valide.",
      registrationFailed:
        "Impossible de créer un compte de sync avec ces informations.",
      registrationUnconfirmed:
        "La réponse du serveur n'est pas arrivée : le compte existe peut-être déjà. Connectez-vous avec le même identifiant et le même mot de passe. Créez ensuite un nouveau code de récupération dans Avancé, Sécurité du compte. Si la connexion est refusée, créez à nouveau le compte.",
      managedRegistrationUnconfirmed:
        "La réponse du serveur n'est pas arrivée : vous n'avez pas reçu d'ID de compte. Un compte a peut-être été créé, mais il est inutilisable sans cet ID. Créez à nouveau le compte. Le journal sur ce téléphone n'a pas changé.",
      invalidCredentials: "Identifiant ou mot de passe invalide.",
      recoveryPhraseRequired: "La phrase de récupération est obligatoire.",
      invalidRecoveryPhrase:
        "Saisissez exactement la phrase de récupération de 12 mots.",
      recoveryNotAvailable:
        "Ce serveur de sync ne prend pas en charge l'import par phrase de récupération.",
      recoveryPackageNotFound:
        "Aucun paquet de récupération n'est encore stocké pour ce compte.",
      tooManyDevices:
        "Ce compte a atteint la limite d'appareils. Sur un appareil encore connecté, ouvrez Sauvegarde et sync et retirez un appareil que vous n'utilisez plus pour libérer une place.",
      syncNotPrepared:
        "Préparez d'abord le sync chiffré sur cet appareil.",
      signInSuperseded:
        "Vos clés ou votre connexion ont changé pendant la connexion à votre compte. Reconnectez-vous.",
      restoreIncomplete:
        "La dernière restauration n'a pas abouti : les données de cet appareil peuvent être incomplètes. Restaurez à nouveau la sauvegarde avant d'envoyer.",
      notConnected:
        "Connectez d'abord cet appareil à un serveur de sync.",
      recoveryKeyChangedElsewhere:
        "Cet appareil n'a pas la phrase de récupération actuelle de votre compte : rien n'a été envoyé. La phrase a peut-être été changée, ici ou sur un autre appareil. Saisissez la phrase actuelle ci-dessous. Le journal sur cet appareil reste inchangé.",
      recoveryKeyRotationConflict:
        "Votre phrase de récupération a déjà été changée ailleurs (sur un autre appareil, ou par un changement antérieur ici jamais confirmé) : ce changement n'a donc pas été enregistré et la phrase affichée maintenant n'est jamais devenue active. Saisissez ci-dessous la phrase issue de ce changement. Vous pourrez ensuite la changer ici.",
      blobNotFound:
        "Aucune copie de sauvegarde chiffrée n'existe encore sur ce serveur.",
      recoveryKeyReplacedOnServer:
        "Un autre appareil a remplacé la clé de récupération de ce compte sur votre serveur de sync, et la clé de cet appareil ne correspond plus. Saisissez ci-dessous la phrase de récupération actuelle du compte. Le journal sur cet appareil reste inchangé.",
      rekeyServerUnsupported:
        "Votre serveur de sync est trop ancien pour remplacer la clé de récupération de ce compte en toute sécurité : rien n'a été envoyé et votre sauvegarde est inchangée. Mettez à jour le serveur de sync, ou saisissez ci-dessous la phrase de récupération actuelle du compte.",
      remoteBackupChanged:
        "La sauvegarde sur le serveur a été modifiée par un autre appareil. La restaurer remplace les données de cet appareil : ce que vous avez noté ici depuis la dernière sync est perdu. Pour garder les jours notés seulement ici, exportez-les d'abord en JSON dans les réglages. Ensuite, restaurez, importez le fichier et envoyez à nouveau.",
      invalidPayload:
        "La copie de sauvegarde chiffrée provenant du serveur n'a pas pu être lue.",
      backupFromNewerApp:
        "Cette sauvegarde a été créée par une version plus récente de l'application. Mettez l'application à jour, puis restaurez à nouveau. Rien n'a été modifié sur cet appareil.",
      networkFailed:
        "Impossible d'atteindre le serveur de sync pour le moment.",
      recoveryExportUnavailable:
        "Cet appareil ne peut pas exporter la phrase de récupération pour le moment.",
      recoveryExportFailed:
        "La phrase de récupération n'a pas pu être exportée pour le moment. Réessayez.",
      deviceAuthUnavailable:
        "Configurez un code ou la biométrie sur cet appareil pour continuer.",
      deviceAuthUnavailableRecreateKeys:
        "Configurez un code ou la biométrie sur cet appareil avant de recréer les clés locales de sync.",
      deviceAuthUnavailableRestore:
        "Configurez un code ou la biométrie sur cet appareil avant de restaurer des données depuis le serveur de sync.",
      deviceAuthUnavailableDisconnect:
        "Configurez un code ou la biométrie sur cet appareil avant de le déconnecter du serveur de sync.",
      deviceAuthUnavailableDeleteAccount:
        "Configurez un code ou la biométrie sur cet appareil avant de supprimer votre compte.",
      deviceAuthFailed:
        "Impossible de confirmer la sécurité de l'appareil pour le moment. Réessayez.",
      saveFailed:
        "Impossible de préparer le sync chiffré pour le moment. Réessayez.",
      syncFailed:
        "Impossible de téléverser la copie de sauvegarde chiffrée pour le moment. Réessayez.",
      staleGeneration:
        "La sauvegarde sur le serveur est plus récente que ce téléversement. Vérifiez que la date et l'heure de cet appareil sont correctes, puis réessayez.",
      invalidBlob:
        "Le serveur n'a pas accepté cette sauvegarde. Vérifiez que la date et l'heure de cet appareil sont correctes, puis réessayez.",
      consentRequired:
        "La synchronisation nécessite votre consentement pour transmettre des données à cette destination. Acceptez l'avis de partage des données lorsqu'il s'affiche, puis réessayez.",
      restoreFailed:
        "Impossible de restaurer la copie de sauvegarde chiffrée pour le moment. Réessayez.",
      deleteAccountFailed:
        "Impossible de supprimer votre compte pour le moment. Rien n'a été modifié. Veuillez réessayer.",
      deleteAccountCleanupUnavailable:
        "La suppression a été interrompue par sécurité. Le serveur ne peut pas confirmer pour le moment que vos données synchronisées seraient aussi supprimées. Votre compte et vos données restent intacts. Réessayez plus tard.",
      deleteAccountServerErased:
        "Votre compte Ovumcy Cloud a été supprimé, mais les données de cet appareil n'ont pas pu être entièrement effacées. Réessayez pour terminer l'effacement de cet appareil.",
      registrationDisabled:
        "Ce serveur de sync n'accepte pas de nouveaux comptes. Connectez-vous plutôt à un compte existant.",
      loginInvalidLength:
        "Utilisez un identifiant de 3 à 254 caractères.",
      passwordTooLong:
        "Le mot de passe est trop long : 72 caractères au maximum, moins avec des lettres non latines ou des emoji.",
      deviceLabelInvalidLength:
        "Utilisez un nom d'appareil de 2 à 64 caractères, moins avec des lettres non latines ou des emoji.",
      backupTooLarge:
        "La sauvegarde chiffrée dépasse la taille acceptée par ce serveur de sync. Rien n'a été envoyé.",
      serverBusy:
        "Le serveur de sync est occupé pour le moment. Rien n'a été modifié. Veuillez réessayer plus tard.",
      retryInSeconds:
        "Réessayez dans %s s.",
    },
  },
  symptoms: {
    ...settingsCopyEn.symptoms,
    title: "Symptômes personnalisés",
    subtitle:
      "Créez des libellés privés et courts pour les schémas que vous voulez enregistrer.",
    name: "Nom du symptôme",
    namePlaceholder: "Saisir le nom du symptôme",
    nameHint:
      "Utilisez 40 caractères ou moins. Pour plus de détails, utilisez les notes.",
    icon: "Icône",
    add: "Ajouter un symptôme",
    save: "Enregistrer le symptôme",
    hide: "Masquer",
    restore: "Restaurer",
    activeHeading: "Visible dans les nouvelles entrées",
    activeHint:
      "Les symptômes personnalisés actifs apparaissent dans le tableau de bord et le calendrier.",
    activeItem: "Visible dans les nouvelles entrées",
    archivedHeading: "Retiré des nouvelles entrées",
    archivedHint:
      "Les anciens enregistrements le conservent. Restaurez-en un quand vous voulez le revoir dans le sélecteur.",
    archivedItem: "Masqué dans les nouvelles entrées",
    archivedBadge: "Masqué",
    empty:
      "Aucun symptôme personnalisé pour le moment. Ajoutez-en un ci-dessus pour l'utiliser dans les nouvelles entrées.",
    emptyActive:
      "Aucun symptôme personnalisé visible pour le moment. Restaurez-en un ci-dessous ou ajoutez-en un nouveau ci-dessus.",
    created: "Symptôme personnalisé ajouté.",
    updated: "Symptôme personnalisé mis à jour.",
    archived: "Symptôme personnalisé masqué.",
    restored: "Symptôme personnalisé restauré.",
    errors: {
      ...settingsCopyEn.symptoms.errors,
      labelRequired: "Le nom est obligatoire.",
      labelTooLong:
        "Utilisez 40 caractères ou moins. Pour plus de détails, utilisez les notes.",
      labelInvalidCharacters:
        "Utilisez uniquement du texte simple. Les chevrons et caractères de contrôle ne sont pas autorisés.",
      duplicateLabel: "Ce nom de symptôme existe déjà dans votre liste.",
      catalogFull: "Vous avez atteint la limite de 200 symptômes personnels.",
      saveFailed:
        "Impossible d'enregistrer ce symptôme pour le moment. Réessayez.",
      notFound:
        "Impossible de retrouver ce symptôme. Rechargez les réglages et réessayez.",
    },
  },
  export: {
    ...settingsCopyEn.export,
    title: "Exporter les données",
    subtitle:
      "Créez une sauvegarde locale ou un tableau lisible pour un médecin à partir de vos entrées enregistrées.",
    storageHint:
      "Les exports incluent seulement les enregistrements saisis manuellement. Les prédictions ne sont pas incluses.",
    sensitiveHint:
      "Les fichiers exportés sont sensibles. Enregistrez-les et partagez-les seulement vers une destination de confiance.",
    pdfCloudOnlyHint:
      "L'export PDF est un avantage Ovumcy Cloud. CSV et JSON restent disponibles localement sur cet appareil.",
    pdfPlanHint:
      "Ce compte Ovumcy Cloud a besoin d'un plan actif pour débloquer l'export PDF.",
    pdfScopeHint:
      "Le PDF contient au plus les %d derniers cycles terminés et les %d derniers tests de grossesse de la période choisie.",
    noData:
      "Aucune entrée enregistrée pour le moment. Une fois des jours saisis dans le tableau de bord ou le calendrier, l'export apparaîtra ici.",
    presetLabel: "Préréglages",
    presetAll: "Toute la période",
    preset30: "30 jours",
    preset90: "90 jours",
    preset365: "365 jours",
    fromLabel: "Du",
    toLabel: "Au",
    summaryTotalTemplate: "Nombre total d'entrées : %d",
    summaryRangeTemplate: "Plage de dates : %s à %s",
    summaryRangeEmpty: "Plage de dates : -",
    csvAction: "Exporter en CSV",
    jsonAction: "Exporter en JSON",
    pdfAction: "Exporter en PDF",
    csvStatus: "L'export CSV est prêt.",
    jsonStatus:
      "La sauvegarde JSON est prête. Vérifiez que le fichier a bien été enregistré avant de compter dessus.",
    pdfStatus: "Le rapport PDF est prêt.",
    includeCyclesLabel: "Inclure les résumés de cycles détectés",
    includeCyclesHint:
      "Ajoute chaque cycle terminé, tel que le décrivent la vérification de la hausse de température et vos saisies, au fichier JSON et dans un fichier CSV séparé. Aucune prédiction.",
    cyclesAction: "Résumés de cycles en CSV",
    cyclesStatus: "Le CSV des résumés de cycles est prêt.",
    errors: {
      ...settingsCopyEn.export.errors,
      invalidFromDate: "Utilisez une date de début valide.",
      invalidToDate: "Utilisez une date de fin valide.",
      invalidRange:
        "La date de fin doit être postérieure ou égale à la date de début.",
      pdfLocked:
        "L'export PDF est disponible seulement avec un plan Ovumcy Cloud actif.",
      exportFailed:
        "Impossible de préparer votre export pour le moment. Réessayez.",
      deliveryUnavailable:
        "Cet appareil ne peut pas ouvrir la destination d'export pour le moment. Réessayez depuis un navigateur compatible ou un appareil pouvant partager/enregistrer.",
      deliveryFailed:
        "Le fichier a été préparé, mais le partage ou le téléchargement a échoué. Réessayez.",
    },
  },
  import: {
    title: "Restaurer depuis une sauvegarde",
    subtitle:
      "Importez un export JSON créé par cette app ou par la version web d'Ovumcy. Les jours que vous n'avez pas encore sont ajoutés. Les jours qu'Ovumcy a remplis de lui-même sont remplacés par ceux du fichier. Rien de ce que vous avez saisi n'est écrasé ni supprimé.",
    pickAction: "Choisir le fichier d'export",
    previewTitle: "Prêt à restaurer",
    previewCreatedTemplate: "Sauvegarde créée : %s",
    previewRangeTemplate: "Période de la sauvegarde : %s à %s",
    previewTotalTemplate: "Entrées dans la sauvegarde : %d",
    previewAddTemplate: "Jours à restaurer : %d",
    previewSkipTemplate: "Jours déjà sur cet appareil (conservés tels quels) : %d",
    previewRejectTemplate: "Entrées impossibles à importer : %d",
    previewUnrecognizedTemplate: "Jours avec des données non reconnues et laissées de côté : %d",
    previewSymptomsTemplate: "Nouveaux symptômes personnalisés : %d",
    previewPregnanciesTemplate: "Nouvelles grossesses enregistrées : %d",
    previewKickSessionsTemplate: "Nouvelles séances de comptage des mouvements : %d",
    previewContractionSessionsTemplate: "Nouvelles séances de contractions : %d",
    previewPostpartumRecordsTemplate: "Nouveaux enregistrements post-partum : %d",
    previewScreeningResponsesTemplate: "Nouveaux points : %d",
    previewScreeningResponsesSkippedTemplate:
      "Points ignorés (en double ou illisibles) : %d",
    previewStartsLeftOutTemplate:
      "Débuts de règles laissés de côté, car cet appareil a déjà sa propre saisie pour ce jour ou ces règles : %d",
    previewRecordsLeftOutTemplate:
      "Données de grossesse, de post-partum et de minuteur laissées de côté (illisibles, ou un suivi en cours du même type existe déjà ici) : %d",
    previewProfileRestore:
      "Les réglages de cycle de la sauvegarde seront appliqués — cet appareil a encore les réglages par défaut.",
    previewProfileKept: "Vos réglages actuels restent inchangés.",
    previewSettingsOffered:
      "Cette sauvegarde contient des réglages qui ne seront pas appliqués, car cet appareil est déjà configuré.",
    previewSettingsOptIn:
      "Utiliser aussi les réglages de la sauvegarde (cycle, objectif, champs suivis, apparence) là où cet appareil a encore les réglages par défaut",
    previewSettingsTaken:
      "Les réglages encore par défaut ici seront repris de la sauvegarde. Ce que vous avez réglé reste en place, tout comme le début de vos dernières règles, le verrouillage de l'app et la protection de l'écran.",
    previewCrisisContactTemplate: "Contact de soutien qui sera ajouté : %s",
    successSettingsNote:
      "Les réglages de la sauvegarde ont été appliqués là où cet appareil avait encore les réglages par défaut.",
    previewSymptomsOverLimitTemplate:
      "Symptômes personnalisés non ajoutés, car votre liste est pleine : %d",
    previewRemindersOptIn:
      "Activer aussi les rappels enregistrés dans cette sauvegarde",
    previewChanged:
      "Cet appareil a changé depuis l'aperçu. Vérifiez les nouveaux chiffres et confirmez à nouveau.",
    previewNothingNew:
      "Tout le contenu de cette sauvegarde est déjà sur cet appareil.",
    previewNothingToAdd: "Il n'y a rien à ajouter depuis cette sauvegarde.",
    confirmAction: "Restaurer maintenant",
    cancelAction: "Annuler",
    applyingLabel: "Restauration...",
    successTemplate: "%d jours restaurés (%d déjà présents, %d ignorés).",
    successTemplateOne: "%d jour restauré (%d déjà présents, %d ignorés).",
    successProfileNote:
      "Les réglages de cycle ont été restaurés depuis la sauvegarde.",
    errors: {
      malformed:
        "Ce fichier n'a pas pu être lu comme une sauvegarde. Choisissez un export JSON non modifié créé par Ovumcy.",
      unrecognizedFormat: "Ce fichier n'est pas un export Ovumcy valide.",
      newerVersion:
        "Cette sauvegarde vient d'une version plus récente d'Ovumcy. Mettez l'application à jour, puis réessayez.",
      tooLarge: "Ce fichier est trop volumineux pour être importé.",
      pickUnavailable:
        "Le choix de fichiers n'est pas disponible sur cet appareil pour le moment.",
      readFailed: "Le fichier sélectionné n'a pas pu être lu. Réessayez.",
      importInterrupted:
        "La restauration s'est arrêtée avant la fin. Certaines entrées ont peut-être déjà été ajoutées. Restaurez de nouveau le même fichier pour ajouter le reste ; rien n'est ajouté deux fois.",
      importFailed: "Échec de la restauration. Réessayez.",
    },
  },
  danger: {
    ...settingsCopyEn.danger,
    title: "Zone de danger",
    subtitle:
      "Fermer l'app ne supprime pas les données locales. Utilisez ceci seulement si vous voulez effacer les données de santé de cet appareil.",
    clearTitle: "Effacer toutes les données locales",
    clearSubtitle:
      "Supprime l'onboarding, les réglages du profil, les entrées quotidiennes, les données de grossesse et de post-partum, les points, les symptômes personnalisés, l'état local d'export, les clés de sync et la phrase de récupération, puis renvoie l'app vers l'onboarding.",
    confirmationLabel: "Tapez CLEAR pour confirmer",
    confirmationHint:
      "Cette action ne peut pas être annulée depuis l'app. Exportez d'abord une sauvegarde si vous voulez conserver vos données. Une sauvegarde sur un serveur de sync y reste, mais seule la phrase de récupération que vous avez notée l'ouvre. Une personne que vous avez invitée peut toujours lire la dernière copie partagée. Si vous ne le voulez pas, retirez d'abord son accès.",
    deviceAuthPrompt:
      "Confirmez avec la sécurité de l'appareil pour effacer les données locales de cet appareil.",
    action: "Effacer les données locales",
    success: "Données locales effacées. Retour à l'onboarding.",
    invalidConfirmation:
      "Tapez exactement CLEAR pour confirmer la suppression des données locales.",
    deviceAuthUnavailable:
      "Configurez un code ou la biométrie sur cet appareil avant d'effacer les données locales.",
    deviceAuthFailed:
      "Impossible de confirmer la sécurité de l'appareil pour le moment. Réessayez.",
    failed:
      "Impossible d'effacer les données locales pour le moment. Réessayez.",
  },
  status: {
    ...settingsCopyEn.status,
    cycleSaved:
      "Réglages du cycle enregistrés. Les prédictions ont été mises à jour.",
    cycleSavedStartFromLoggedDays:
      "Réglages du cycle enregistrés. Le début des dernières règles a été repris de vos jours notés, il diffère donc de la date saisie.",
    trackingSaved:
      "Les champs de suivi ont été mis à jour pour le tableau de bord et le calendrier.",
    invalidLastPeriodStart:
      "Saisissez une date de début des dernières règles comprise dans l'année écoulée et pas dans le futur.",
    spottingLastPeriodStart:
      "Ce jour est noté comme spotting, il ne peut donc pas commencer des règles. Modifiez d'abord ce jour dans le calendrier.",
    saveFailed:
      "Impossible d'enregistrer vos réglages. Réessayez.",
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Ouvrir Ovumcy Cloud",
    pdfExportTitle: "PDF pour votre médecin",
  },
};

const settingsCopyDa: SettingsCopy = {
  title: "Indstillinger",
  common: {
    cancelAction: "Annullér",
    confirmAction: "Bekræft",
    saveChanges: "Gem ændringer",
    daysShort: "d.",
    changeDate: "Vælg dato",
    clearDate: "Ryd dato",
    notSet: "Ikke angivet",
    saving: "Gemmer...",
  },
  cycle: {
    title: "Cyklusparametre",
    subtitle: "Cyklus- og menstruationslængde, seneste menstruation og mål.",
    decrease: "Mindsk: %s",
    increase: "Øg: %s",
    cycleLength: "Typisk cykluslængde",
    periodLength: "Menstruationens varighed",
    lastPeriodStart: "Startdato for seneste menstruation",
    lastPeriodStartHint:
      "Valgfri reserve, hvis din journal endnu ikke har en markeret cyklusstart.",
    errorIncompatible:
      "Menstruationen er for lang i forhold til cyklussen. Den kan ikke fylde næsten hele cyklussen.",
    warningApproximate:
      "Med disse værdier kan ægløsningen ikke beregnes sikkert, så forudsigelserne bliver kun omtrentlige.",
    infoAdjusted:
      "Menstruationens længde er rettet automatisk, så der er mindst 10 dage til næste cyklus.",
    infoPeriodLong:
      "Menstruation i mere end 8 dage kan være tegn på, at cyklussen er uregelmæssig. Tal gerne med en læge om det.",
    infoCycleLong:
      "Det er mindre almindeligt med en cyklus på over 45 dage. Tal gerne med en læge om det.",
    infoCycleShort:
      "Det er mindre almindeligt med en cyklus på under 24 dage. Tal gerne med en læge om det.",
    autoPeriodFill: "Udfyld menstruationsdage automatisk",
    autoPeriodFillHint:
      "Efter første markering tilføjes resten af menstruationsdagene.",
    predictionModeLabel: "Forudsigelsestilstand",
    predictionModeHint: "Vælg, hvordan Ovumcy skal vise forudsigelser af datoer.",
    predictionModeRegular: "Regelmæssig",
    predictionModeRegularHint:
      "Viser den almindelige forudsigelsesvisning ud fra dine cyklusindstillinger og din registrerede historik.",
    predictionModeIrregular: "Uregelmæssig",
    predictionModeIrregularHint:
      "Holder forudsigelserne synlige, men læs dem som en omtrentlig vejledning.",
    predictionModeFactsOnly: "Kun fakta",
    predictionModeFactsOnlyHint:
      "Slår forudsigelser af datoer fra og viser kun det, du har registreret, og dine gemte markeringer.",
    save: "Gem ændringer",
  },
  ageGroup: {
    title: "Aldersgruppe",
    hint: "Valgfrit. Gemmes i din profil. Forudsigelserne bygger kun på din egen cyklushistorik.",
    unspecified: "Vil ikke oplyse",
    under40: "Under 40",
    age40to45: "40-44",
    age45plus: "45+",
  },
  goal: {
    title: "Formål",
    hint: "Valgfrit. Det ændrer, hvordan frugtbare dage bliver formuleret i appen. Det ændrer ikke algoritmen.",
    avoid: "Undgå graviditet",
    trying: "Prøver at blive gravid",
    health: "Følge mit helbred",
  },
  tracking: {
    title: "Ekstra registrering",
    subtitle:
      "Vælg ekstra felter til den daglige registrering. Gemte værdier bliver i din private historik.",
    trackBBT: "Vis felt til BBT",
    trackBBTHint:
      "Viser et felt til basaltemperatur i registreringer på oversigten og i kalenderen.",
    trackBBTStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    trackBBTStateOff:
      "Er i øjeblikket skjult i nye registreringer på oversigten og i kalenderen.",
    trackBBTDetails: "Vis detaljer om BBT-målingen",
    trackBBTDetailsHint:
      "Tilføjer tidspunktet for målingen, hvor den blev taget, og en markering for nyt termometer ved siden af temperaturen. Vises, når BBT-feltet er slået til.",
    trackBBTDetailsStateOn:
      "Vises i øjeblikket ved siden af temperaturen i dagsredigeringen.",
    trackBBTDetailsStateOff:
      "Er i øjeblikket skjult. Detaljer, du allerede har gemt, bliver beholdt.",
    trackCervicalMucus: "Vis felt til livmoderhalsslim",
    trackCervicalMucusHint:
      "Viser valgmuligheder for livmoderhalsslim i registreringer på oversigten og i kalenderen.",
    trackCervicalMucusStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    trackCervicalMucusStateOff:
      "Er i øjeblikket skjult i nye registreringer på oversigten og i kalenderen.",
    trackLHTest: "Vis felt til LH-test",
    trackLHTestHint:
      "Viser valgmuligheder for LH-test i registreringer på oversigten og i kalenderen.",
    trackLHTestStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    trackLHTestStateOff:
      "Er i øjeblikket skjult. LH-resultater, du allerede har gemt, bliver beholdt.",
    hideSexChip: "Vis sektionen Intimitet",
    hideSexChipHint:
      "Viser intimitet i nye registreringer på oversigten og i kalenderen.",
    hideSexChipStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    hideSexChipStateOff:
      "Er i øjeblikket skjult på oversigten og i kalenderens dagsredigering.",
    hideNotes: "Vis sektionen Noter",
    hideNotesHint:
      "Skjuler noter i registreringer på oversigten og i kalenderen uden at slette gemte noter.",
    hideNotesStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    hideNotesStateOff:
      "Er i øjeblikket skjult på oversigten og i kalenderens dagsredigering.",
    showHistoricalPhases: "Vis frugtbare vinduer for tidligere cyklusser",
    showHistoricalPhasesHint:
      "Viser ægløsning, frugtbar top og markeringer før det frugtbare vindue på tidligere afsluttede cyklusser i kalenderen, ud fra dine registrerede cyklusstarter.",
    showHistoricalPhasesStateOn:
      "Vises i øjeblikket for tidligere måneder i kalenderen.",
    showHistoricalPhasesStateOff:
      "Er i øjeblikket skjult. Kun kommende forudsagte cyklusser viser frugtbare vinduer.",
    hideCycleFactors: "Vis cyklusfaktorer",
    hideCycleFactorsHint:
      "Tilføjer mærker for cyklusfaktorer (stress, sygdom, rejse, ...) til registreringer på oversigten og i kalenderen uden at slette gemte mærker.",
    hideCycleFactorsStateOn:
      "Vises i øjeblikket på oversigten og i kalenderens dagsredigering.",
    hideCycleFactorsStateOff:
      "Er i øjeblikket skjult på oversigten og i kalenderens dagsredigering.",
    temperatureUnit: "Enhed for BBT",
    temperatureUnitHint: "Bruges, når BBT-feltet er synligt.",
    temperatureUnitCelsius: "Celsius",
    temperatureUnitFahrenheit: "Fahrenheit",
    save: "Gem registrering",
  },
  reminders: {
    title: "Påmindelser",
    subtitle:
      "Planlæg påmindelser på denne enhed. De virker uden konto og uden abonnement.",
    localOnlyHint:
      "Påmindelser på enheden bliver kun på denne enhed. De sender ikke dine helbredsdata til en server.",
    timeLabel: "Tidspunkt for påmindelse",
    timeHint:
      "Bruges til den daglige registrering og til de næste planlagte cykluspåmindelser på denne enhed.",
    leadDaysLabel: "Påmind mig (antal dage før)",
    leadDaysHint:
      "Hvor mange dage før den forventede menstruationsperiode denne enhed planlægger påmindelsen om kommende menstruation (0–14). 0 påminder dig samme dag.",
    dailyLog: "Mind mig om at registrere i dag",
    dailyLogHint:
      "Planlægger en daglig påmindelse om at åbne Ovumcy og opdatere dagens registrering.",
    dailyLogStateOn: "En daglig påmindelse på enheden er slået til.",
    dailyLogStateOff: "Ingen daglig påmindelse om registrering er planlagt.",
    upcomingPeriod: "Påmind mig før næste menstruationsperiode",
    upcomingPeriodHint:
      "Planlægger en lokal påmindelse før den næste forventede menstruationsperiode, når der er forudsigelser.",
    upcomingPeriodStateOn: "En påmindelse om kommende menstruation er slået til.",
    upcomingPeriodStateOff:
      "Ingen påmindelse om kommende menstruation er planlagt.",
    fertileWindow: "Påmind mig før det frugtbare vindue",
    fertileWindowHint:
      "Planlægger en lokal påmindelse før det næste forventede frugtbare vindue, når der er forudsigelser.",
    fertileWindowStateOn: "En påmindelse om det frugtbare vindue er slået til.",
    fertileWindowStateOff:
      "Ingen påmindelse om det frugtbare vindue er planlagt.",
    statusOn: "Til",
    statusOff: "Fra",
    cycleDay: {
      title: "Påmindelser om cyklusdag",
      hint: "Få en påmindelse på en valgt dag i den igangværende cyklus på et valgt tidspunkt. Den springes over, når forudsigelser er sat på pause, eller cyklussen er forsinket.",
      empty: "Ingen påmindelser om cyklusdag endnu.",
      add: "Tilføj en påmindelse om cyklusdag",
      limitReached: "Du kan have op til 10 påmindelser om cyklusdag.",
      ruleHeading: "Påmindelse",
      dayLabel: "Cyklusdag (1–90)",
      hourLabel: "Time (0–23)",
      labelLabel: "Etiket (valgfri)",
      labelHint:
        "En note til dig selv. Den bliver i appen, medmindre du slår valgmuligheden nedenfor til.",
      showLabel: "Vis etiketten i notifikationen",
      showLabelHint:
        "Slået fra som standard. Når den er slået til, vises etiketten på din låseskærm og i notifikationshistorikken på din enhed.",
      delete: "Slet påmindelse",
    },
    saved: "Påmindelsesindstillingerne er opdateret for denne enhed.",
    permissionDenied:
      "Tillad notifikationer i enhedens indstillinger for at få påmindelser på denne enhed.",
    unavailable: "Denne enhed kan ikke planlægge lokale påmindelser lige nu.",
    errors: {
      invalidTime: "Brug et gyldigt tidspunkt for påmindelsen i formatet TT:MM.",
      saveFailed:
        "Påmindelsesindstillingerne kunne ikke gemmes lige nu. Prøv igen.",
    },
  },
  interface: {
    title: "Brugerflade",
    subtitle: "Styr appens sprog og udseende på denne enhed.",
    languageLabel: "Sprog",
    languageHint: "Gemmes kun på denne enhed.",
    previewHint:
      "Sprog og tema vises med det samme som eksempel. Gem for at beholde dem på denne enhed.",
    themeLabel: "Tema",
    themeHint: "Gemmes kun på denne enhed.",
    cycleViewLabel: "Cykluskort",
    cycleViewHint: "Vælg, hvordan oversigten tegner din cyklus.",
    cycleViewRing: "Ring",
    cycleViewRibbon: "Bånd",
    screenCaptureProtectionLabel: "Beskyt skærmbilleder",
    screenCaptureProtectionHint:
      "Blokerer skærmbilleder og forhåndsvisninger i appskifteren på understøttede enheder.",
    screenCaptureProtectionStateOn:
      "Skærmbilleder er blokeret på understøttede enheder.",
    screenCaptureProtectionStateOff:
      "Skærmbilleder og appforhåndsvisninger kan optages på denne enhed.",
    discardChanges: "Forlad uden at gemme",
    save: "Gem brugerflade",
    saveBeforeLeave: "Gem og forlad",
    keepEditing: "Bliv",
    themeLight: "Lys",
    themeDark: "Mørk",
    themeSystem: "System",
    firstDayOfWeekLabel: "Ugens første dag",
    firstDayOfWeekHint: "Bestemmer, hvilken dag kalenderugen begynder på.",
    firstDayOfWeekSunday: "Søndag",
    firstDayOfWeekMonday: "Mandag",
    saved: "Brugerfladeindstillingerne er opdateret for denne enhed.",
    languageSaved: "Sproget er opdateret for denne enhed.",
    themeSaved: "Temaet er opdateret for denne enhed.",
    unsavedPrompt:
      "Du har ugemte ændringer i indstillingerne. Vil du gemme dem, før du forlader indstillingerne?",
  },
  privacy: {
    title: "Privatliv",
  },
  account: {
    title: "Backup og synkronisering",
    subtitle:
      "Beskyt først denne enhed, og forbind derefter enten Ovumcy Cloud eller din egen synkroniseringsserver.",
    backToSettingsLabel: "Tilbage til indstillinger",
    localStepTitle: "1. Beskyt denne enhed",
    localStepHint:
      "Opret en gendannelsesfrase på denne enhed. Gem den offline, hvis du en dag får brug for at gendanne dine data.",
    preparingTitle: "Forbereder din beskyttede backup...",
    preparingHint:
      "Ovumcy opretter lige nu en gendannelsesfrase på denne enhed.",
    accountStepTitle: "2. Forbind en konto",
    accountStepHintManaged:
      "Log ind på din Ovumcy Cloud-konto her. Dine helbredsdata synkroniseres stadig separat som en krypteret backup.",
    accountStepHintSelfHosted:
      "Opret en konto på din egen synkroniseringsserver, eller log ind på den.",
    planStepTitle: "3. Cloud-abonnement",
    planStepHint:
      "Cloud-adgang og betaling kontrolleres hver for sig. Synkronisering bliver først slået til, når kontoen har et aktivt Ovumcy Cloud-abonnement.",
    planSignInFirst: "Log ind først for at se status for dit abonnement.",
    planUnknown:
      "Ovumcy tjekker, om denne cloud-konto har et aktivt abonnement.",
    planInactive:
      "Du er logget ind på denne cloud-konto, men cloud-synkronisering er stadig låst, fordi der ikke blev fundet et aktivt abonnement.",
    planCheckFailed:
      "Ovumcy kunne ikke bekræfte dette cloud-abonnement lige nu. Prøv igen om et øjeblik.",
    planUnavailable:
      "Din Ovumcy Cloud-konto og betaling er adskilt fra den krypterede synkroniseringslagring.",
    planActive: "Ovumcy Cloud er aktivt for denne konto.",
    checkPlanAgain: "Tjek abonnement igen",
    advancedSectionLabel: "Avanceret",
    syncStepTitle: "4. Synkronisér denne backup",
    syncStepHintManaged:
      "Når denne cloud-konto har et aktivt abonnement, kan du uploade eller gendanne den beskyttede backup her.",
    syncStepHintSelfHosted:
      "Når du er logget ind på din egen server, kan du uploade eller gendanne den beskyttede backup her.",
    syncBlockedNoPlan:
      "Cloud-synkronisering forbliver låst, indtil kontoen har et aktivt Ovumcy Cloud-abonnement.",
    modeLabel: "Synkroniseringstilstand",
    modeManaged: "Ovumcy Cloud",
    modeSelfHosted: "Selvhostet",
    managedHint:
      "Ovumcy Cloud gemmer din krypterede backup på vores hostede tjeneste. Selvhostet holder synkroniseringen på din egen server.",
    selfHostedHint:
      "Brug en vært, IP:port eller en fuld URL. Offentlig http afvises. Localhost og http på private netværk er tilladt.",
    selfHostedHintAndroid:
      "Brug en vært, IP:port eller en fuld URL. På Android skal serveren bruge https. En privat adresse uden skema får https.",
    endpointLabel: "Serveradresse",
    endpointHint: "Kun nødvendig ved selvhostet synkronisering.",
    endpointPlaceholder: "sync.example.com eller 192.168.1.20:8080",
    deviceLabel: "Enhedsnavn",
    deviceHint:
      "Vises senere på lister over tilsluttede enheder og i krypterede gendannelsesforløb.",
    devicePlaceholder: "Skriv et enhedsnavn",
    stateLabel: "Status for gendannelsesfrase",
    stateReady: "Denne enhed har allerede en gendannelsesfrase.",
    stateMissing: "Denne enhed har endnu ikke en gendannelsesfrase.",
    connectionLabel: "Kontosession",
    connectionReady: "Denne enhed er logget ind på en synkroniseringskonto.",
    connectionMissing:
      "Denne enhed er endnu ikke logget ind på en synkroniseringskonto.",
    lastSyncLabel: "Seneste synkronisering",
    lastSyncNever: "Endnu ikke synkroniseret.",
    modeRowLabel: "Destination",
    endpointRowLabel: "Server",
    encryptionRowLabel: "Beskyttelse af enheden",
    encryptionReady: "Gendannelsesmaterialet gemmes kun på denne enhed.",
    encryptionMissing:
      "Der er endnu ikke oprettet en gendannelsesfrase på denne enhed.",
    loginLabel: "E-mail eller login",
    loginPlaceholder: "owner@example.com",
    managedLoginLabel: "Konto-ID",
    managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    managedLoginHint:
      "Kun til login. Når du opretter en konto, skal du kun bruge en adgangskode: Konto-ID'et bliver oprettet og vist til dig.",
    passwordLabel: "Adgangskode",
    passwordPlaceholder: "Skriv adgangskode",
    recoveryImportTitle: "Gendan adgang med en gendannelsesfrase",
    recoveryImportHint:
      "Brug dette, når denne enhed ikke har lokale synkroniseringsnøgler, men du stadig har kontoens adgangskode og gendannelsesfrasen på 12 ord.",
    recoveryPhraseInputLabel: "Gendannelsesfrase",
    recoveryPhraseInputPlaceholder: "tolv ord adskilt af mellemrum",
    recoveryPhraseInputHint:
      "Skriv de nøjagtige 12 ord, der beskytter din hovednøgle til synkronisering.",
    recoverAccessLabel: "Gendan adgang",
    registerLabel: "Opret konto",
    loginActionLabel: "Log ind",
    syncNowLabel: "Synkronisér nu",
    restoreLabel: "Gendan fra server",
    disconnectLabel: "Afbryd forbindelsen",
    restorePrompt:
      "Vil du gendanne den krypterede backupkopi fra serveren og erstatte de nuværende lokale data på denne enhed? Det, der kun er registreret på denne enhed, går tabt.",
    restoreAccept: "Gendan backupkopi",
    restoreDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at gendanne krypterede data fra synkroniseringsserveren.",
    syncTargetChangePrompt:
      "Hvis du ændrer synkroniseringstilstand eller server, fjernes denne enheds synkroniseringsnøgler, og du bliver logget ud. Dine data bliver på denne enhed, og din gendannelsesfrase kan stadig gendanne den gamle backup. En partner, du har inviteret, kan stadig læse den senest delte kopi, indtil du trækker adgangen tilbage. Vil du fortsætte?",
    syncTargetChangeAccept: "Skift og fjern nøgler",
    syncTargetChangeDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at fjerne denne enheds synkroniseringsnøgler.",
    accountChangePrompt:
      "Denne enheds synkroniseringsnøgle hører til den konto, den sidst blev synkroniseret med. Hvis du logger ind på en anden konto eller opretter en ny, erstatter det denne nøgle og dens gendannelsesfrase på denne enhed. Vil du fortsætte?",
    accountChangeAccept: "Fortsæt",
    accountChangeDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at logge ind med denne enheds synkroniseringsnøgle.",
    restoreOlderBackupPrompt:
      "Denne backup kan være ældre end de data, denne enhed sidst synkroniserede, eller også kan dens alder ikke kontrolleres. Hvis du gendanner den, kan ældre data komme tilbage og erstatte nyere data på denne enhed. Vil du gendanne den alligevel?",
    restoreOlderBackupAccept: "Gendan alligevel",
    uploadOverBackupPrompt:
      "Denne konto har allerede en krypteret backupkopi på serveren, men denne enhed har endnu ikke synkroniseret med sin nuværende synkroniseringsnøgle. Hvis du uploader nu, erstattes serverkopien med denne enheds data. Vil du erstatte den?",
    uploadOverBackupAccept: "Erstat serverkopi",
    withdrawalTitle: "Fortrydelsesret og refusion (EU/EØS)",
    withdrawalBody:
      "Hvis du køber et Ovumcy Cloud-abonnement som forbruger i EU eller EØS, har du 14 dages fortrydelsesret uden at skulle give en begrundelse. Cloud-adgangen starter med det samme på din anmodning, så fortrydelsesretten ophører, når tjenesten er leveret fuldt ud. Fortryder du tidligere, betaler du kun for den del, du allerede har brugt. Hvis du vil fortryde eller spørge om refusion, kan du skrive til support@ovumcy.app.",
    offerDismissLabel: "Afvis dette tilbud",
    offerPromoEyebrow: "Tilbud",
    offerAnnouncementEyebrow: "Nyt",
    disconnectPrompt:
      "Vil du afbryde denne enhed fra synkroniseringsserverens session? De lokale krypterede nøgler bliver på denne enhed.",
    disconnectPromptManaged:
      "Vil du afbryde denne enhed fra synkroniseringsserverens session? De lokale krypterede nøgler bliver på denne enhed, men nøglerne til partneradgang fjernes: Deling med en partner på denne enhed, også adgang, du har accepteret som gæst, kræver en ny invitation for at fortsætte. En partner, du har inviteret, kan stadig læse den senest delte kopi. Vil du ikke det, så træk adgangen tilbage først.",
    disconnectDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at afbryde denne enhed fra synkroniseringsserveren.",
    deleteAccountLabel: "Slet konto",
    deleteAccountPrompt:
      "Vil du slette din konto og alle dens data fra serveren for altid? Dagbogen, indstillingerne og synkroniseringsnøglerne på denne enhed slettes også. Det kan ikke fortrydes. Eksportér en backup først, hvis du vil beholde dine registreringer.",
    deleteAccountAccept: "Slet konto",
    deleteAccountMaybeDeletedPrompt:
      "Din konto er måske allerede slettet. Vil du slette dataene på denne enhed?",
    deleteAccountMaybeDeletedAccept: "Slet data på denne enhed",
    deleteAccountDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at slette din konto for altid.",
    deleteAccountSubscriptionWarningTitle:
      "Dit abonnement bliver ved med at trække penge",
    deleteAccountSubscriptionWarningMessage:
      "Når du sletter din konto, opsiges et aktivt Ovumcy Cloud-abonnement IKKE. Hvis du har tegnet abonnementet via en app store eller et websted, skal du opsige det dér, ellers kan du fortsat blive opkrævet penge. Bekræft kun nedenfor, hvis du har forstået det og stadig vil slette din konto for altid.",
    deleteAccountSubscriptionWarningAccept: "Jeg forstår det, slet alligevel",
    deleteAccountBillingUnknownWarningTitle:
      "Vi kunne ikke bekræfte status for dit abonnement",
    deleteAccountBillingUnknownWarningMessage:
      "Ovumcy kunne ikke tjekke, om du har et aktivt Ovumcy Cloud-abonnement. Når du sletter din konto, opsiges et abonnement IKKE. Hvis du har tegnet abonnementet via en app store eller et websted, skal du tjekke det og opsige det dér, ellers kan du fortsat blive opkrævet penge. Bekræft kun nedenfor, hvis du har forstået det og stadig vil slette din konto for altid.",
    recoveryTitle: "Gendannelsesfrase til denne enhed",
    recoveryHint:
      "Skriv de 12 ord ned præcis, som de står, og gem dem offline. Hvis du mister alle enheder og denne frase, kan synkroniserede data ikke gendannes.",
    recoveryNotice:
      "Denne skærm viser kun gendannelsesfrasen, når du forbereder eller genopretter lokale synkroniseringsnøgler.",
    recoveryShownOnce: "Vises kun én gang efter oprettelsen.",
    recoveryExportLabel: "Eksportér som tekst",
    recoveryCodeTitle: "Gendannelseskode til kontoen",
    recoveryCodeHint:
      "Gem denne kode et sikkert sted. Den vises kun én gang og giver dig mulighed for at nulstille adgangskoden til din synkroniseringskonto, hvis du glemmer den.",
    recoveryKitTitle: "Gem dit Konto-ID og din gendannelseskode",
    recoveryKitHint:
      "Gem begge dele et sikkert sted. Du logger ind med Konto-ID'et og din adgangskode, og du skal bruge gendannelseskoden for at nulstille en glemt adgangskode. Gendannelseskoden vises kun én gang.",
    recoveryKitAccountIdLabel: "Konto-ID",
    prepareLabel: "Opret gendannelsesfrase",
    regenerateLabel: "Opret en ny gendannelsesfrase",
    regeneratePrompt:
      "En ny gendannelsesfrase giver også nye synkroniseringsnøgler på denne enhed. Krypterede backups fra før kan ikke åbnes med den nye frase. Synkronisér igen med det samme, så serveren har en backup, som den nye frase åbner. Vil du fortsætte?",
    regenerateAccept: "Opret ny frase",
    regenerateDeviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at oprette en ny gendannelsesfrase til denne enhed.",
    discardChangesLabel: "Forlad uden at gemme",
    saveBeforeLeaveLabel: "Gem og forlad",
    keepEditingLabel: "Bliv",
    unsavedPrompt:
      "Du har ugemte ændringer i backup og synkronisering. Vil du gemme dem, før du forlader denne skærm?",
    prepared: "Gendannelsesfrasen er oprettet til denne enhed.",
    regenerated: "Der er oprettet en ny gendannelsesfrase til denne enhed.",
    connected: "Forbundet til synkroniseringsserveren på denne enhed.",
    connectedNoPlan:
      "Cloud-kontoen er forbundet. Synkroniseringen bliver slået til, når kontoen har et aktivt cloud-abonnement.",
    recovered: "Synkroniseringsadgangen er gendannet på denne enhed.",
    uploaded: "Den krypterede backupkopi er uploadet til synkroniseringsserveren.",
    restored: "Den krypterede backupkopi er gendannet fra synkroniseringsserveren.",
    restoredLeftOutTemplate: "Beskadigede registreringer udeladt: %d",
    disconnected: "Synkroniseringsserverens session er fjernet fra denne enhed.",
    disconnectedRemoteUnconfirmed:
      "Du er logget ud på denne enhed. Serveren bekræftede ikke udlogningen, så serversessionen slutter, når den udløber.",
    syncNotIncluded:
      "Dit Ovumcy Cloud-abonnement omfatter ikke cloud-synkronisering, så upload og gendannelse forbliver låst. Dine data bliver på denne enhed.",
    deleted: "Kontoen er slettet. Går tilbage til introduktionen.",
    errors: {
      loginRequired: "Login er påkrævet.",
      accountIdInvalid:
        "Skriv Konto-ID'et på 16 tegn (bogstaverne a-f og cifre).",
      passwordRequired: "Adgangskode er påkrævet.",
      passwordTooShort: "Adgangskoden skal være mindst 12 tegn.",
      deviceLabelRequired: "Enhedsnavn er påkrævet.",
      endpointRequired: "Skriv en adresse til synkroniseringsserveren.",
      invalidEndpoint: "Skriv en gyldig vært, IP-adresse eller fuld URL.",
      unsupportedScheme:
        "Kun https og godkendt http på lokale netværk understøttes.",
      insecurePublicHttp: "Offentlige synkroniseringsadresser skal bruge https.",
      cleartextNotPermitted: "På Android og iPhone skal synkroniseringsserveren bruge https.",
      appUpdateRequired:
        "Opdater Ovumcy for at fortsætte synkroniseringen. Denne version kan ikke længere oprette en sikker forbindelse til Ovumcy Cloud.",
      invalidRegistrationInput:
        "Vælg en anden adgangskode: Denne er almindelig eller indeholder appens navn eller dit login. På din egen server skal du også kontrollere, at dit login er gyldigt.",
      registrationFailed:
        "Der kunne ikke oprettes en synkroniseringskonto med disse oplysninger.",
      registrationUnconfirmed:
        "Serverens svar kom ikke frem, så kontoen findes måske allerede. Log ind med samme login og adgangskode. Opret derefter en ny gendannelseskode under Avanceret, Kontosikkerhed. Hvis login afvises, skal du oprette kontoen igen.",
      managedRegistrationUnconfirmed:
        "Serverens svar kom ikke frem, så du har ikke fået noget konto-ID. Der er måske oprettet en konto, men den kan ikke bruges uden dette ID. Opret kontoen igen. Dagbogen på denne telefon er uændret.",
      invalidCredentials: "Forkert login eller adgangskode.",
      recoveryPhraseRequired: "Gendannelsesfrase er påkrævet.",
      invalidRecoveryPhrase: "Skriv den nøjagtige gendannelsesfrase på 12 ord.",
      recoveryNotAvailable:
        "Denne synkroniseringsserver understøtter ikke import af gendannelsesfrase.",
      recoveryPackageNotFound:
        "Der er endnu ikke gemt en gendannelsespakke til denne konto.",
      tooManyDevices:
        "Denne konto har nået sin grænse for enheder. Åbn Backup og synkronisering på en enhed, der stadig er forbundet, og fjern en enhed, du ikke bruger mere, for at frigøre en plads.",
      syncNotPrepared: "Forbered først krypteret synkronisering på denne enhed.",
      signInSuperseded:
        "Dine nøgler eller din forbindelse blev ændret, mens du loggede ind. Log ind igen.",
      restoreIncomplete:
        "Den seneste gendannelse blev ikke færdig, så dataene på denne enhed kan være ufuldstændige. Gendan backuppen igen, før du uploader.",
      notConnected: "Forbind først denne enhed til en synkroniseringsserver.",
      recoveryKeyChangedElsewhere:
        "Denne enhed har ikke kontoens nuværende gendannelsesfrase, så intet blev uploadet. Frasen kan være blevet ændret, her eller på en anden enhed. Indtast den nuværende frase nedenfor. Dagbogen på denne enhed forbliver uændret.",
      recoveryKeyRotationConflict:
        "Din gendannelsesfrase er allerede blevet ændret et andet sted (på en anden enhed eller ved en tidligere ændring her, som aldrig blev bekræftet), så denne ændring blev ikke gemt, og den frase, der vises nu, blev aldrig aktiv. Indtast frasen fra den ændring nedenfor. Derefter kan du ændre den herfra.",
      blobNotFound:
        "Der findes endnu ingen krypteret backupkopi på denne server.",
      recoveryKeyReplacedOnServer:
        "En anden enhed har udskiftet kontoens gendannelsesnøgle på din synkroniseringsserver, så nøglen på denne enhed ikke længere passer. Indtast kontoens nuværende gendannelsesfrase nedenfor. Dagbogen på denne enhed forbliver uændret.",
      rekeyServerUnsupported:
        "Din synkroniseringsserver er for gammel til at udskifte kontoens gendannelsesnøgle sikkert, så intet blev uploadet, og din backup er uændret. Opdatér synkroniseringsserveren, eller indtast kontoens nuværende gendannelsesfrase nedenfor.",
      remoteBackupChanged:
        "Backuppen på serveren er blevet ændret af en anden enhed. Når du gendanner den, erstatter den dataene på denne enhed, så det, du har registreret her siden sidste synkronisering, går tabt. Vil du beholde dage, der kun er registreret her, så eksportér dem først som JSON i Indstillinger. Gendan derefter, importér filen, og upload igen.",
      invalidPayload:
        "Den krypterede backupkopi fra serveren kunne ikke læses.",
      backupFromNewerApp:
        "Denne backup er lavet af en nyere version af appen. Opdater appen, og gendan derefter igen. Intet på denne enhed er blevet ændret.",
      networkFailed: "Kan ikke nå synkroniseringsserveren lige nu.",
      recoveryExportUnavailable:
        "Denne enhed kan ikke eksportere gendannelsesfrasen lige nu.",
      recoveryExportFailed:
        "Gendannelsesfrasen kunne ikke eksporteres lige nu. Prøv igen.",
      deviceAuthUnavailable:
        "Opsæt en adgangskode eller biometri på enheden for at fortsætte.",
      deviceAuthUnavailableRecreateKeys:
        "Opsæt en adgangskode eller biometri på enheden, før du genopretter lokale synkroniseringsnøgler.",
      deviceAuthUnavailableRestore:
        "Opsæt en adgangskode eller biometri på enheden, før du gendanner data fra synkroniseringsserveren.",
      deviceAuthUnavailableDisconnect:
        "Opsæt en adgangskode eller biometri på enheden, før du afbryder den fra synkroniseringsserveren.",
      deviceAuthUnavailableDeleteAccount:
        "Opsæt en adgangskode eller biometri på enheden, før du sletter din konto.",
      deviceAuthFailed:
        "Enhedssikkerheden kunne ikke bekræftes lige nu. Prøv igen.",
      saveFailed:
        "Krypteret synkronisering kunne ikke forberedes lige nu. Prøv igen.",
      syncFailed:
        "Den krypterede backupkopi kunne ikke uploades lige nu. Prøv igen.",
      staleGeneration:
        "Backuppen på serveren er nyere end denne upload. Kontrollér, at dato og klokkeslæt på denne enhed er korrekte, og prøv igen.",
      invalidBlob:
        "Serveren accepterede ikke denne backup. Kontrollér, at dato og klokkeslæt på denne enhed er korrekte, og prøv igen.",
      consentRequired:
        "Synkronisering kræver dit samtykke til at dele data med denne destination. Accepter meddelelsen om datadeling, når den vises, og prøv igen.",
      restoreFailed:
        "Den krypterede backupkopi kunne ikke gendannes lige nu. Prøv igen.",
      deleteAccountFailed:
        "Din konto kunne ikke slettes lige nu. Intet er ændret. Prøv igen.",
      deleteAccountCleanupUnavailable:
        "Sletningen blev stoppet på en sikker måde. Serveren kan lige nu ikke bekræfte, at dine synkroniserede data også ville blive fjernet. Din konto og dine data er uændrede. Prøv igen senere.",
      deleteAccountServerErased:
        "Din Ovumcy Cloud-konto er blevet slettet, men dataene på denne enhed kunne ikke ryddes helt. Prøv igen for at rydde denne enhed færdig.",
      registrationDisabled:
        "Denne synkroniseringsserver tager ikke imod nye konti. Log i stedet ind på en eksisterende konto.",
      loginInvalidLength: "Brug et login på 3 til 254 tegn.",
      passwordTooLong:
        "Adgangskoden er for lang: Brug højst 72 tegn, færre med ikke-latinske bogstaver eller emojis.",
      deviceLabelInvalidLength:
        "Brug et enhedsnavn på 2 til 64 tegn, færre med ikke-latinske bogstaver eller emojis.",
      backupTooLarge:
        "Den krypterede backupkopi er større, end denne synkroniseringsserver tager imod. Intet blev uploadet.",
      serverBusy:
        "Synkroniseringsserveren er optaget lige nu. Intet er ændret. Prøv igen senere.",
      retryInSeconds: "Prøv igen om %s s.",
    },
  },
  symptoms: {
    title: "Egne symptomer",
    subtitle: "Lav korte private etiketter til mønstre, du vil registrere.",
    name: "Symptomnavn",
    namePlaceholder: "Skriv et symptomnavn",
    nameHint:
      "Navnet må højst være 40 tegn. Brug en note, hvis du vil skrive mere.",
    icon: "Ikon",
    add: "Tilføj symptom",
    save: "Gem symptom",
    hide: "Skjul",
    restore: "Gendan",
    activeHeading: "Vises i nye registreringer",
    activeHint:
      "Aktive egne symptomer vises, når du vælger symptomer på oversigten og i kalenderen.",
    activeItem: "Vises i nye registreringer",
    archivedHeading: "Arkiveret fra nye registreringer",
    archivedHint:
      "De står stadig i dine tidligere registreringer. Gendan et symptom, hvis du vil kunne vælge det igen.",
    archivedItem: "Skjult i nye registreringer",
    archivedBadge: "Skjult",
    empty:
      "Du har ikke lavet nogen symptomer endnu. Tilføj et ovenfor, så kan du vælge det, når du registrerer.",
    emptyActive:
      "Du har ingen synlige symptomer lige nu. Gendan et nedenfor, eller tilføj et nyt ovenfor.",
    created: "Eget symptom er tilføjet.",
    updated: "Eget symptom er opdateret.",
    archived: "Eget symptom er skjult.",
    restored: "Eget symptom er gendannet.",
    errors: {
      labelRequired: "Navn er påkrævet.",
      labelTooLong:
        "Navnet må højst være 40 tegn. Brug en note, hvis du vil skrive mere.",
      labelInvalidCharacters:
        "Brug kun almindelig tekst. Vinkelparenteser og kontroltegn er ikke tilladt.",
      duplicateLabel: "Du har allerede et symptom med det navn.",
      catalogFull: "Du har nået grænsen på 200 egne symptomer.",
      saveFailed: "Symptomet kunne ikke gemmes lige nu. Prøv igen.",
      notFound:
        "Symptomet kunne ikke findes mere. Genindlæs indstillingerne, og prøv igen.",
    },
  },
  export: {
    title: "Eksportér data",
    subtitle:
      "Lav en lokal backup eller en tabel, der er nem for lægen at læse, ud fra dine registreringer.",
    storageHint:
      "Eksporter indeholder kun det, du selv har registreret. Forudsigelser kommer ikke med.",
    sensitiveHint:
      "Eksporterede filer er følsomme. Gem og del dem kun et sted, hvor du stoler på enheden eller modtageren.",
    pdfCloudOnlyHint:
      "PDF-eksport er en fordel ved Ovumcy Cloud. CSV og JSON er stadig tilgængelige lokalt på denne enhed.",
    pdfPlanHint:
      "Denne Ovumcy Cloud-konto skal have et aktivt abonnement for at låse op for PDF-eksport.",
    pdfScopeHint:
      "PDF'en omfatter højst de seneste %d afsluttede cyklusser og de seneste %d graviditetstest i den valgte periode.",
    noData:
      "Ingen registreringer endnu. Når du registrerer dage på oversigten eller i kalenderen, kan du eksportere her.",
    presetLabel: "Forvalg",
    presetAll: "Hele perioden",
    preset30: "30 dage",
    preset90: "90 dage",
    preset365: "365 dage",
    fromLabel: "Fra dato",
    toLabel: "Til dato",
    datePlaceholder: "ÅÅÅÅ-MM-DD",
    summaryTotalTemplate: "Registreringer i alt: %d",
    summaryRangeTemplate: "Periode: %s til %s",
    summaryRangeEmpty: "Periode: -",
    csvAction: "Eksportér som CSV",
    jsonAction: "Eksportér som JSON",
    pdfAction: "Eksportér som PDF",
    csvStatus: "CSV-eksporten er klar.",
    jsonStatus:
      "JSON-backuppen er klar. Tjek, at filen blev gemt, før du regner med den.",
    pdfStatus: "PDF-rapporten er klar.",
    includeCyclesLabel: "Medtag opsummeringer af registrerede cyklusser",
    includeCyclesHint:
      "Tilføjer en opsummering af hver afsluttet cyklus ud fra dine registreringer og temperaturmålinger – i JSON-filen og som en ekstra CSV-fil. Forudsigelser kommer ikke med.",
    cyclesAction: "Cyklusopsummeringer som CSV",
    cyclesStatus: "CSV med cyklusopsummeringer er klar.",
    errors: {
      invalidFromDate: "Brug en gyldig startdato.",
      invalidToDate: "Brug en gyldig slutdato.",
      invalidRange: "Slutdatoen må ikke ligge før startdatoen.",
      pdfLocked:
        "PDF-eksport er kun tilgængelig med et aktivt Ovumcy Cloud-abonnement.",
      exportFailed: "Din eksport kunne ikke forberedes lige nu. Prøv igen.",
      deliveryUnavailable:
        "Denne enhed kan ikke åbne eksportdestinationen lige nu. Prøv igen fra en understøttet browser eller en enhed, der kan dele.",
      deliveryFailed:
        "Eksportfilen blev forberedt, men deling eller download mislykkedes. Prøv igen.",
    },
  },
  import: {
    title: "Gendan fra backup",
    subtitle:
      "Importér en JSON-fil, du har eksporteret fra denne app eller fra webversionen af Ovumcy. Dage, du ikke allerede har, bliver tilføjet. Dage, som Ovumcy selv har udfyldt, erstattes af dem i filen. Intet, du selv har registreret, bliver overskrevet eller slettet.",
    pickAction: "Vælg eksportfil",
    previewTitle: "Klar til at gendanne",
    previewCreatedTemplate: "Backup oprettet: %s",
    previewRangeTemplate: "Backupperiode: %s til %s",
    previewTotalTemplate: "Registreringer i backuppen: %d",
    previewAddTemplate: "Dage, der gendannes: %d",
    previewSkipTemplate:
      "Dage, der allerede findes på denne enhed (bliver uændrede): %d",
    previewRejectTemplate: "Registreringer, der ikke kan importeres: %d",
    previewUnrecognizedTemplate: "Dage med oplysninger, der ikke blev genkendt og er udeladt: %d",
    previewSymptomsTemplate: "Nye egne symptomer: %d",
    previewPregnanciesTemplate: "Nye graviditetsregistreringer: %d",
    previewKickSessionsTemplate: "Nye sessioner med sparketælling: %d",
    previewContractionSessionsTemplate: "Nye veer-sessioner: %d",
    previewPostpartumRecordsTemplate: "Nye registreringer efter fødslen: %d",
    previewScreeningResponsesTemplate: "Nye tjek-ind: %d",
    previewScreeningResponsesSkippedTemplate:
      "Sprungne tjek-ind (dubletter eller kan ikke læses): %d",
    previewStartsLeftOutTemplate:
      "Menstruationsstarter udeladt, fordi denne enhed har sin egen registrering for den dag eller menstruation: %d",
    previewRecordsLeftOutTemplate:
      "Graviditets-, efterfødsels- og timerregistreringer udeladt (kan ikke læses, eller der findes allerede en aktuel af samme slags her): %d",
    previewProfileRestore:
      "Cyklusindstillingerne fra backuppen bliver anvendt – denne enhed har stadig standardindstillingerne.",
    previewProfileKept: "Dine nuværende indstillinger forbliver uændrede.",
    previewSettingsOffered:
      "Denne backup har indstillinger, der ikke bliver anvendt, fordi denne enhed allerede er sat op.",
    previewSettingsOptIn:
      "Brug også backuppens indstillinger (cyklus, mål, felter du følger, udseende), hvor denne enhed stadig har standardværdierne",
    previewSettingsTaken:
      "Indstillinger, der stadig er standard her, bliver hentet fra backuppen. Det, du selv har indstillet, bliver stående, og det samme gør din seneste menstruationsstart, applåsen og skærmbeskyttelsen.",
    previewCrisisContactTemplate: "Kontakt til støtte, der bliver tilføjet: %s",
    successSettingsNote:
      "Indstillinger fra backuppen er anvendt, hvor denne enhed stadig havde standardværdierne.",
    previewSymptomsOverLimitTemplate:
      "Egne symptomer, der ikke er tilføjet, fordi din symptomliste er fuld: %d",
    previewRemindersOptIn:
      "Slå også de påmindelser til, der er gemt i denne backup",
    previewChanged:
      "Denne enhed er ændret siden eksemplet. Tjek de opdaterede tal, og bekræft igen.",
    previewNothingNew: "Alt i denne backup findes allerede på denne enhed.",
    previewNothingToAdd: "Der er intet at tilføje fra denne backup.",
    confirmAction: "Gendan nu",
    cancelAction: "Annullér",
    applyingLabel: "Gendanner...",
    successTemplate: "%d dage er gendannet (%d fandtes i forvejen, %d blev sprunget over).",
    successTemplateOne:
      "%d dag er gendannet (%d fandtes i forvejen, %d blev sprunget over).",
    successProfileNote: "Cyklusindstillingerne er gendannet fra backuppen.",
    errors: {
      malformed:
        "Filen kan ikke læses som en backup. Vælg en uændret JSON-eksport fra Ovumcy.",
      unrecognizedFormat: "Filen er ikke en gyldig Ovumcy-eksport.",
      newerVersion:
        "Denne backup er lavet af en nyere version af Ovumcy. Opdater appen, og prøv igen.",
      tooLarge: "Filen er for stor til at kunne importeres.",
      pickUnavailable: "Det er ikke muligt at vælge filer på denne enhed lige nu.",
      readFailed: "Den valgte fil kunne ikke læses. Prøv igen.",
      importInterrupted:
        "Gendannelsen stoppede, før den var færdig. Nogle poster kan allerede være tilføjet. Gendan den samme fil igen for at tilføje resten; intet tilføjes to gange.",
      importFailed: "Gendannelsen mislykkedes. Prøv igen.",
    },
  },
  danger: {
    title: "Farezone",
    subtitle:
      "Når du lukker appen, ryddes lokale data ikke. Brug dette kun, når du vil slette lokale helbredsregistreringer fra denne enhed.",
    clearTitle: "Ryd alle lokale data",
    clearSubtitle:
      "Fjerner introduktionen, profilindstillinger, daglige registreringer, registreringer om graviditet og tiden efter fødslen, tjek-ind, egne symptomer, lokal eksporttilstand, synkroniseringsnøgler og gendannelsesfrasen og sender dig derefter tilbage til introduktionen.",
    confirmationLabel: "Skriv CLEAR for at bekræfte",
    confirmationPlaceholder: "CLEAR",
    confirmationHint:
      "Det kan ikke fortrydes fra appen. Eksportér en backup først, hvis du vil beholde dine registreringer. En backup på en synkroniseringsserver bliver liggende, men kun den gendannelsesfrase, du har skrevet ned, kan åbne den. En partner, du har inviteret, kan stadig læse den senest delte kopi. Vil du ikke det, så træk adgangen tilbage først.",
    deviceAuthPrompt:
      "Bekræft med enhedssikkerhed for at slette lokale data fra denne enhed.",
    action: "Ryd lokale data",
    success: "Lokale data er ryddet. Går tilbage til introduktionen.",
    invalidConfirmation:
      "Skriv præcis CLEAR for at bekræfte, at de lokale data skal fjernes.",
    deviceAuthUnavailable:
      "Opsæt en adgangskode eller biometri på enheden, før du rydder lokale data.",
    deviceAuthFailed:
      "Enhedssikkerheden kunne ikke bekræftes lige nu. Prøv igen.",
    failed: "De lokale data kunne ikke ryddes lige nu. Prøv igen.",
  },
  status: {
    cycleSaved: "Cyklusindstillingerne er gemt. Forudsigelserne er opdateret.",
    cycleSavedStartFromLoggedDays:
      "Cyklusindstillingerne er gemt. Startdatoen for din seneste menstruation er taget fra dine registrerede dage, så den afviger fra den dato, du skrev.",
    trackingSaved: "Registreringsfelterne er opdateret for oversigten og kalenderen.",
    invalidLastPeriodStart:
      "Skriv en startdato for din seneste menstruation inden for det seneste år. Den må ikke ligge i fremtiden.",
    spottingLastPeriodStart:
      "Denne dag er registreret som pletblødning, så den kan ikke starte en menstruation. Ret først dagen i kalenderen.",
    saveFailed: "Dine indstillinger kunne ikke gemmes. Prøv igen.",
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Åbn Ovumcy Cloud",
    pdfExportTitle: "PDF, der er nem for lægen at læse",
  },
};

const settingsCopyMs: SettingsCopy = {
  title: "Tetapan",
  common: {
    cancelAction: "Batal",
    confirmAction: "Sahkan",
    saveChanges: "Simpan perubahan",
    daysShort: "h",
    changeDate: "Pilih tarikh",
    clearDate: "Kosongkan tarikh",
    notSet: "Belum ditetapkan",
    saving: "Menyimpan...",
  },
  cycle: {
    title: "Parameter kitaran",
    subtitle: "Panjang kitaran dan haid, haid terakhir dan matlamat.",
    decrease: "Kurangkan: %s",
    increase: "Tambah: %s",
    cycleLength: "Panjang kitaran biasa",
    periodLength: "Tempoh haid",
    lastPeriodStart: "Tarikh mula haid terakhir",
    lastPeriodStartHint:
      "Pilihan sandaran jika jurnal anda belum mempunyai permulaan kitaran yang ditanda.",
    errorIncompatible:
      "Tempoh haid tidak serasi dengan panjang kitaran. Haid tidak mungkin mengambil hampir seluruh kitaran.",
    warningApproximate:
      "Dengan nilai ini, ovulasi tidak dapat dikira dengan pasti. Ramalan akan bersifat anggaran.",
    infoAdjusted:
      "Tempoh haid dilaraskan secara automatik supaya sekurang-kurangnya 10 hari tinggal sebelum kitaran seterusnya.",
    infoPeriodLong:
      "Tempoh melebihi 8 hari mungkin menandakan kitaran tidak teratur; sila berbincang dengan doktor.",
    infoCycleLong:
      "Kitaran yang lebih panjang daripada 45 hari kurang lazim; sila berbincang dengan doktor.",
    infoCycleShort:
      "Kitaran yang lebih pendek daripada 24 hari kurang lazim; sila berbincang dengan doktor.",
    autoPeriodFill: "Isi hari haid secara automatik",
    autoPeriodFillHint:
      "Selepas tanda pertama, hari haid yang lain akan ditambah.",
    predictionModeLabel: "Mod ramalan",
    predictionModeHint: "Pilih cara Ovumcy memaparkan ramalan tarikh.",
    predictionModeRegular: "Teratur",
    predictionModeRegularHint:
      "Paparkan paparan ramalan standard daripada tetapan kitaran dan sejarah yang direkodkan.",
    predictionModeIrregular: "Tidak teratur",
    predictionModeIrregularHint:
      "Kekalkan ramalan kelihatan, tetapi baca ia sebagai panduan anggaran.",
    predictionModeFactsOnly: "Fakta sahaja",
    predictionModeFactsOnlyHint:
      "Matikan ramalan tarikh dan paparkan hanya fakta yang direkodkan serta penanda yang disimpan.",
    save: "Simpan perubahan",
  },
  ageGroup: {
    title: "Kumpulan umur",
    hint:
      "Pilihan. Disimpan bersama profil anda; ramalan hanya menggunakan sejarah kitaran anda sendiri.",
    unspecified: "Enggan menyatakan",
    under40: "Bawah 40",
    age40to45: "40-44",
    age45plus: "45+",
  },
  goal: {
    title: "Matlamat penggunaan",
    hint:
      "Pilihan. Ini mengubah cara hari subur dibingkaikan dalam antara muka. Ia tidak mengubah algoritma.",
    avoid: "Elak kehamilan",
    trying: "Cuba hamil",
    health: "Jejak kesihatan saya",
  },
  tracking: {
    title: "Penjejakan tambahan",
    subtitle:
      "Pilih ruangan tambahan untuk rekod harian. Nilai yang disimpan kekal dalam sejarah peribadi anda.",
    trackBBT: "Tunjukkan ruangan BBT",
    trackBBTHint:
      "Memaparkan ruangan suhu badan basal dalam entri papan pemuka dan kalendar.",
    trackBBTStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    trackBBTStateOff:
      "Kini disembunyikan daripada entri baharu papan pemuka dan kalendar.",
    trackBBTDetails: "Tunjukkan butiran ukuran BBT",
    trackBBTDetailsHint:
      "Menambah masa bacaan, tempat ia diambil dan penanda termometer baharu di sebelah suhu. Dipaparkan selagi ruangan BBT dihidupkan.",
    trackBBTDetailsStateOn:
      "Kini dipaparkan di sebelah suhu dalam penyunting hari.",
    trackBBTDetailsStateOff:
      "Kini disembunyikan. Butiran yang sudah anda simpan dikekalkan.",
    trackCervicalMucus: "Tunjukkan ruangan lendir serviks",
    trackCervicalMucusHint:
      "Memaparkan pilihan lendir serviks dalam entri papan pemuka dan kalendar.",
    trackCervicalMucusStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    trackCervicalMucusStateOff:
      "Kini disembunyikan daripada entri baharu papan pemuka dan kalendar.",
    trackLHTest: "Tunjukkan ruangan ujian LH",
    trackLHTestHint:
      "Memaparkan pilihan ujian LH dalam entri papan pemuka dan kalendar.",
    trackLHTestStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    trackLHTestStateOff:
      "Kini disembunyikan. Keputusan LH yang sudah anda simpan dikekalkan.",
    hideSexChip: "Tunjukkan bahagian keintiman",
    hideSexChipHint:
      "Memaparkan keintiman dalam entri baharu papan pemuka dan kalendar.",
    hideSexChipStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    hideSexChipStateOff:
      "Kini disembunyikan dalam penyunting hari papan pemuka dan kalendar.",
    hideNotes: "Tunjukkan bahagian nota",
    hideNotesHint:
      "Menyembunyikan nota dalam entri papan pemuka dan kalendar tanpa memadam nota yang disimpan.",
    hideNotesStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    hideNotesStateOff:
      "Kini disembunyikan dalam penyunting hari papan pemuka dan kalendar.",
    showHistoricalPhases: "Tunjukkan tempoh subur untuk kitaran lalu",
    showHistoricalPhasesHint:
      "Memaparkan penanda ovulasi, puncak subur dan pra-subur pada kitaran lalu yang telah selesai dalam kalendar, berdasarkan permulaan kitaran yang direkodkan.",
    showHistoricalPhasesStateOn:
      "Kini dipaparkan pada bulan-bulan lalu dalam kalendar.",
    showHistoricalPhasesStateOff:
      "Kini disembunyikan; hanya kitaran akan datang yang diramal memaparkan tempoh subur.",
    hideCycleFactors: "Tunjukkan faktor kitaran",
    hideCycleFactorsHint:
      "Menambah teg faktor kitaran (tekanan, penyakit, perjalanan, ...) pada entri papan pemuka dan kalendar tanpa memadam teg yang disimpan.",
    hideCycleFactorsStateOn:
      "Kini kelihatan dalam penyunting hari papan pemuka dan kalendar.",
    hideCycleFactorsStateOff:
      "Kini disembunyikan dalam penyunting hari papan pemuka dan kalendar.",
    temperatureUnit: "Unit BBT",
    temperatureUnitHint: "Digunakan apabila ruangan BBT kelihatan.",
    temperatureUnitCelsius: "Celsius",
    temperatureUnitFahrenheit: "Fahrenheit",
    save: "Simpan penjejakan",
  },
  reminders: {
    title: "Peringatan",
    subtitle:
      "Jadualkan peringatan pada peranti ini. Ia berfungsi tanpa akaun dan tanpa pelan.",
    localOnlyHint:
      "Peringatan pada peranti kekal pada peranti ini sahaja. Ia tidak menghantar data kesihatan anda ke pelayan.",
    timeLabel: "Masa peringatan",
    timeHint:
      "Digunakan untuk rekod harian dan untuk peringatan kitaran berjadual seterusnya pada peranti ini.",
    leadDaysLabel: "Tempoh awal peringatan (hari)",
    leadDaysHint:
      "Berapa hari sebelum tempoh haid yang diramal peranti ini menjadualkan peringatan haid akan datang (0–14). 0 mengingatkan anda pada hari itu sendiri.",
    dailyLog: "Ingatkan saya untuk merekod hari ini",
    dailyLogHint:
      "Menjadualkan peringatan harian untuk membuka Ovumcy dan mengemas kini entri hari ini.",
    dailyLogStateOn: "Peringatan harian pada peranti dihidupkan.",
    dailyLogStateOff: "Tiada peringatan rekod harian dijadualkan.",
    upcomingPeriod: "Ingatkan saya sebelum tempoh haid seterusnya",
    upcomingPeriodHint:
      "Menjadualkan peringatan setempat sebelum tempoh haid seterusnya yang diramal apabila ramalan tersedia.",
    upcomingPeriodStateOn: "Peringatan haid akan datang dihidupkan.",
    upcomingPeriodStateOff: "Tiada peringatan haid akan datang dijadualkan.",
    fertileWindow: "Ingatkan saya sebelum tempoh subur",
    fertileWindowHint:
      "Menjadualkan peringatan setempat sebelum tempoh subur seterusnya yang diramal apabila ramalan tersedia.",
    fertileWindowStateOn: "Peringatan tempoh subur dihidupkan.",
    fertileWindowStateOff: "Tiada peringatan tempoh subur dijadualkan.",
    statusOn: "Hidup",
    statusOff: "Mati",
    cycleDay: {
      title: "Peringatan hari kitaran",
      hint:
        "Terima peringatan pada hari yang dipilih dalam kitaran semasa, pada jam yang dipilih. Ia dilangkau apabila ramalan dijeda atau kitaran sudah lewat.",
      empty: "Belum ada peringatan hari kitaran.",
      add: "Tambah peringatan hari kitaran",
      limitReached: "Anda boleh menyimpan sehingga 10 peringatan hari kitaran.",
      ruleHeading: "Peringatan",
      dayLabel: "Hari kitaran (1–90)",
      hourLabel: "Jam (0–23)",
      labelLabel: "Label (pilihan)",
      labelHint:
        "Catatan untuk diri anda. Ia kekal dalam aplikasi melainkan anda menghidupkan pilihan di bawah.",
      showLabel: "Tunjukkan label dalam pemberitahuan",
      showLabelHint:
        "Mati secara lalai. Apabila dihidupkan, label muncul pada skrin kunci anda dan dalam sejarah pemberitahuan yang disimpan oleh peranti anda.",
      delete: "Padam peringatan",
    },
    saved: "Tetapan peringatan dikemas kini untuk peranti ini.",
    permissionDenied:
      "Benarkan pemberitahuan dalam tetapan peranti untuk menerima peringatan pada peranti ini.",
    unavailable:
      "Peranti ini tidak dapat menjadualkan peringatan setempat sekarang.",
    errors: {
      invalidTime: "Gunakan masa peringatan yang sah dalam format HH:MM.",
      saveFailed:
        "Tidak dapat menyimpan tetapan peringatan sekarang. Sila cuba lagi.",
    },
  },
  interface: {
    title: "Antara muka",
    subtitle: "Kawal bahasa dan penampilan aplikasi pada peranti ini.",
    languageLabel: "Bahasa",
    languageHint: "Disimpan pada peranti ini sahaja.",
    previewHint:
      "Bahasa dan tema dipratonton serta-merta. Simpan untuk mengekalkannya pada peranti ini.",
    themeLabel: "Tema",
    themeHint: "Disimpan pada peranti ini sahaja.",
    cycleViewLabel: "Peta kitaran",
    cycleViewHint: "Pilih cara papan pemuka melukis kitaran anda.",
    cycleViewRing: "Cincin",
    cycleViewRibbon: "Reben",
    screenCaptureProtectionLabel: "Lindungi tangkapan skrin",
    screenCaptureProtectionHint:
      "Menyekat tangkapan skrin dan pratonton aplikasi terkini pada peranti yang disokong.",
    screenCaptureProtectionStateOn:
      "Tangkapan skrin disekat pada peranti yang disokong.",
    screenCaptureProtectionStateOff:
      "Tangkapan skrin dan pratonton aplikasi boleh dirakam pada peranti ini.",
    discardChanges: "Keluar tanpa menyimpan",
    save: "Simpan antara muka",
    saveBeforeLeave: "Simpan dan keluar",
    keepEditing: "Kekal di sini",
    themeLight: "Cerah",
    themeDark: "Gelap",
    themeSystem: "Sistem",
    firstDayOfWeekLabel: "Hari pertama minggu",
    firstDayOfWeekHint: "Menetapkan hari permulaan minggu dalam kalendar.",
    firstDayOfWeekSunday: "Ahad",
    firstDayOfWeekMonday: "Isnin",
    saved: "Tetapan antara muka dikemas kini untuk peranti ini.",
    languageSaved: "Bahasa dikemas kini untuk peranti ini.",
    themeSaved: "Tema dikemas kini untuk peranti ini.",
    unsavedPrompt:
      "Anda ada perubahan tetapan yang belum disimpan. Simpan sebelum meninggalkan tetapan?",
  },
  privacy: {
    title: "Privasi",
  },
  account: {
    title: "Sandaran & segerak",
    subtitle:
      "Lindungi peranti ini dahulu, kemudian sambungkan Ovumcy Cloud atau pelayan segerak anda sendiri.",
    backToSettingsLabel: "Kembali ke tetapan",
    localStepTitle: "1. Lindungi peranti ini",
    localStepHint:
      "Cipta frasa pemulihan pada peranti ini. Simpan di luar talian sekiranya anda perlu memulihkan data anda.",
    preparingTitle: "Menyediakan sandaran terlindung anda...",
    preparingHint:
      "Ovumcy sedang menjana frasa pemulihan pada peranti ini sekarang.",
    accountStepTitle: "2. Sambungkan akaun",
    accountStepHintManaged:
      "Log masuk ke akaun Ovumcy Cloud anda di sini. Data kesihatan anda masih disegerakkan secara berasingan sebagai sandaran tersulit.",
    accountStepHintSelfHosted:
      "Cipta atau log masuk ke akaun pada pelayan segerak anda sendiri.",
    planStepTitle: "3. Pelan awan",
    planStepHint:
      "Akses awan dan pengebilan disemak secara berasingan. Segerak hanya dihidupkan selepas akaun ini mempunyai pelan Ovumcy Cloud yang aktif.",
    planSignInFirst: "Log masuk dahulu untuk menyemak status pelan anda.",
    planUnknown:
      "Ovumcy sedang menyemak sama ada akaun awan ini mempunyai pelan yang aktif.",
    planInactive:
      "Akaun awan ini sudah log masuk, tetapi segerak awan masih dikunci kerana tiada pelan aktif ditemui.",
    planCheckFailed:
      "Ovumcy tidak dapat mengesahkan pelan awan ini sekarang. Cuba lagi sebentar lagi.",
    planUnavailable:
      "Akaun Ovumcy Cloud dan pengebilan anda kekal berasingan daripada storan segerak tersulit.",
    planActive: "Ovumcy Cloud aktif untuk akaun ini.",
    checkPlanAgain: "Semak pelan semula",
    advancedSectionLabel: "Lanjutan",
    syncStepTitle: "4. Segerakkan sandaran ini",
    syncStepHintManaged:
      "Apabila akaun awan ini mempunyai pelan yang aktif, anda boleh memuat naik atau memulihkan sandaran terlindung di sini.",
    syncStepHintSelfHosted:
      "Selepas anda log masuk ke pelayan anda sendiri, anda boleh memuat naik atau memulihkan sandaran terlindung di sini.",
    syncBlockedNoPlan:
      "Segerak awan kekal dikunci sehingga akaun ini mempunyai pelan Ovumcy Cloud yang aktif.",
    modeLabel: "Mod segerak",
    modeManaged: "Ovumcy Cloud",
    modeSelfHosted: "Dihoskan sendiri",
    managedHint:
      "Ovumcy Cloud menyimpan sandaran tersulit anda pada perkhidmatan terhos kami. Dihoskan sendiri mengekalkan segerak pada pelayan anda sendiri.",
    selfHostedHint:
      "Gunakan hos, IP:port atau URL penuh. http awam ditolak; http localhost dan rangkaian peribadi dibenarkan.",
    selfHostedHintAndroid:
      "Gunakan hos, IP:port atau URL penuh. Pada Android pelayan mesti menggunakan https; alamat peribadi tanpa skema akan diberi https.",
    endpointLabel: "Titik akhir pelayan",
    endpointHint: "Diperlukan untuk segerak dihoskan sendiri sahaja.",
    endpointPlaceholder: "sync.example.com atau 192.168.1.20:8080",
    deviceLabel: "Label peranti",
    deviceHint:
      "Dipaparkan kemudian dalam senarai peranti yang disambungkan dan aliran pemulihan tersulit.",
    devicePlaceholder: "Masukkan nama peranti",
    stateLabel: "Status frasa pemulihan",
    stateReady: "Peranti ini sudah mempunyai frasa pemulihan.",
    stateMissing: "Peranti ini belum mempunyai frasa pemulihan.",
    connectionLabel: "Sesi akaun",
    connectionReady: "Peranti ini sudah log masuk ke akaun segerak.",
    connectionMissing: "Peranti ini belum log masuk ke akaun segerak.",
    lastSyncLabel: "Segerak terakhir",
    lastSyncNever: "Belum disegerakkan.",
    modeRowLabel: "Destinasi",
    endpointRowLabel: "Pelayan",
    encryptionRowLabel: "Perlindungan peranti",
    encryptionReady: "Bahan pemulihan disimpan pada peranti ini sahaja.",
    encryptionMissing: "Belum ada frasa pemulihan dicipta pada peranti ini.",
    loginLabel: "E-mel atau log masuk",
    loginPlaceholder: "owner@example.com",
    managedLoginLabel: "ID akaun",
    managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    managedLoginHint:
      "Hanya untuk log masuk. Mencipta akaun hanya memerlukan kata laluan: ID akaun dijana dan dipaparkan kepada anda.",
    passwordLabel: "Kata laluan",
    passwordPlaceholder: "Masukkan kata laluan",
    recoveryImportTitle: "Pulihkan akses dengan frasa pemulihan",
    recoveryImportHint:
      "Gunakan ini apabila peranti ini tiada kunci segerak setempat tetapi anda masih mempunyai kata laluan akaun dan frasa pemulihan 12 perkataan.",
    recoveryPhraseInputLabel: "Frasa pemulihan",
    recoveryPhraseInputPlaceholder:
      "dua belas perkataan dipisahkan dengan ruang",
    recoveryPhraseInputHint:
      "Masukkan tepat 12 perkataan yang melindungi kunci induk segerak anda.",
    recoverAccessLabel: "Pulihkan akses",
    registerLabel: "Cipta akaun",
    loginActionLabel: "Log masuk",
    syncNowLabel: "Segerak sekarang",
    restoreLabel: "Pulihkan daripada pelayan",
    disconnectLabel: "Putuskan sambungan",
    restorePrompt:
      "Pulihkan salinan sandaran tersulit daripada pelayan dan gantikan data setempat semasa pada peranti ini? Apa yang hanya direkodkan pada peranti ini akan hilang.",
    restoreAccept: "Pulihkan salinan sandaran",
    restoreDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk memulihkan data tersulit daripada pelayan segerak.",
    syncTargetChangePrompt:
      "Menukar mod segerak atau pelayan akan membuang kunci segerak peranti ini dan melog keluarnya. Data anda kekal pada peranti ini, dan frasa pemulihan anda masih boleh memulihkan sandaran lama. Pasangan yang anda jemput masih boleh membaca salinan terakhir yang dikongsi sehingga anda membatalkan aksesnya. Teruskan?",
    syncTargetChangeAccept: "Tukar dan buang kunci",
    syncTargetChangeDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk membuang kunci segerak peranti ini.",
    accountChangePrompt:
      "Kunci segerak peranti ini milik akaun yang terakhir disegerakkannya. Log masuk ke akaun lain, atau mencipta akaun baharu, akan menggantikan kunci ini dan frasa pemulihannya pada peranti ini. Teruskan?",
    accountChangeAccept: "Teruskan",
    accountChangeDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk log masuk dengan kunci segerak peranti ini.",
    restoreOlderBackupPrompt:
      "Sandaran ini mungkin lebih lama daripada data yang terakhir disegerakkan peranti ini, atau umurnya tidak dapat disemak. Memulihkannya mungkin mengembalikan data lama dan menggantikan data yang lebih baharu pada peranti ini. Pulihkan juga?",
    restoreOlderBackupAccept: "Pulihkan juga",
    uploadOverBackupPrompt:
      "Akaun ini sudah mempunyai salinan sandaran tersulit pada pelayan, tetapi peranti ini belum disegerakkan dengan kunci segeraknya yang semasa. Memuat naik sekarang akan menggantikan salinan pelayan itu dengan data peranti ini. Gantikan?",
    uploadOverBackupAccept: "Gantikan salinan pelayan",
    withdrawalTitle: "Hak penarikan balik dan bayaran balik (EU/EEA)",
    withdrawalBody:
      "Jika anda membeli pelan Ovumcy Cloud sebagai pengguna di EU atau EEA, anda mempunyai 14 hari untuk menarik diri tanpa memberi sebab. Akses awan bermula serta-merta atas permintaan anda, jadi hak penarikan balik tamat setelah perkhidmatan disediakan sepenuhnya; jika anda menarik diri lebih awal, anda hanya membayar bahagian yang sudah digunakan. Untuk menarik diri atau bertanya tentang bayaran balik, tulis kepada support@ovumcy.app.",
    offerDismissLabel: "Tutup tawaran ini",
    offerPromoEyebrow: "Tawaran",
    offerAnnouncementEyebrow: "Berita",
    disconnectPrompt:
      "Putuskan sambungan peranti ini daripada sesi pelayan segerak? Kunci tersulit setempat akan kekal pada peranti ini.",
    disconnectPromptManaged:
      "Putuskan sambungan peranti ini daripada sesi pelayan segerak? Kunci tersulit setempat akan kekal pada peranti ini, tetapi kunci akses pasangan dibuang: perkongsian pasangan pada peranti ini, termasuk akses yang diterima sebagai tetamu, memerlukan jemputan baharu untuk disambung semula. Pasangan yang anda jemput masih boleh membaca salinan terakhir yang dikongsi. Jika anda tidak mahu begitu, batalkan aksesnya dahulu.",
    disconnectDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk memutuskan sambungan peranti ini daripada pelayan segerak.",
    deleteAccountLabel: "Padam akaun",
    deleteAccountPrompt:
      "Padam akaun anda dan semua datanya daripada pelayan secara kekal? Diari, tetapan dan kunci segerak pada peranti ini turut dipadam. Ini tidak boleh dibatalkan. Eksport sandaran dahulu jika anda mahu menyimpan rekod anda.",
    deleteAccountAccept: "Padam akaun",
    deleteAccountMaybeDeletedPrompt:
      "Akaun anda mungkin sudah dipadam. Padam data pada peranti ini?",
    deleteAccountMaybeDeletedAccept: "Padam data pada peranti ini",
    deleteAccountDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk memadam akaun anda secara kekal.",
    deleteAccountSubscriptionWarningTitle: "Langganan anda akan terus dicaj",
    deleteAccountSubscriptionWarningMessage:
      "Memadam akaun anda TIDAK membatalkan langganan Ovumcy Cloud yang aktif. Jika anda melanggan melalui kedai aplikasi atau laman web, batalkannya di sana, atau anda mungkin terus dicaj. Sahkan di bawah hanya jika anda memahami perkara ini dan masih mahu memadam akaun anda secara kekal.",
    deleteAccountSubscriptionWarningAccept: "Saya faham, padam juga",
    deleteAccountBillingUnknownWarningTitle:
      "Kami tidak dapat mengesahkan status langganan anda",
    deleteAccountBillingUnknownWarningMessage:
      "Ovumcy tidak dapat menyemak sama ada anda mempunyai langganan Ovumcy Cloud yang aktif. Memadam akaun anda TIDAK membatalkan langganan. Jika anda melanggan melalui kedai aplikasi atau laman web, semak dan batalkannya di sana, atau anda mungkin terus dicaj. Sahkan di bawah hanya jika anda memahami perkara ini dan masih mahu memadam akaun anda secara kekal.",
    recoveryTitle: "Frasa pemulihan untuk peranti ini",
    recoveryHint:
      "Tulis 12 perkataan itu dengan tepat dan simpan di luar talian. Jika anda kehilangan setiap peranti dan frasa ini, data yang disegerakkan tidak dapat dipulihkan.",
    recoveryNotice:
      "Skrin ini memaparkan frasa pemulihan hanya apabila anda menyediakan atau mencipta semula kunci segerak setempat.",
    recoveryShownOnce: "Dipaparkan sekali sahaja selepas dijana.",
    recoveryExportLabel: "Eksport sebagai teks",
    recoveryCodeTitle: "Kod pemulihan akaun",
    recoveryCodeHint:
      "Simpan kod ini di tempat yang selamat. Ia dipaparkan sekali sahaja dan membolehkan anda menetapkan semula kata laluan akaun segerak anda jika anda terlupa.",
    recoveryKitTitle: "Simpan ID akaun dan kod pemulihan anda",
    recoveryKitHint:
      "Simpan kedua-duanya di tempat yang selamat. Anda log masuk dengan ID akaun dan kata laluan anda, dan anda memerlukan kod pemulihan untuk menetapkan semula kata laluan yang terlupa. Kod pemulihan dipaparkan sekali sahaja.",
    recoveryKitAccountIdLabel: "ID akaun",
    prepareLabel: "Cipta frasa pemulihan",
    regenerateLabel: "Cipta frasa pemulihan baharu",
    regeneratePrompt:
      "Frasa pemulihan baharu juga mencipta kunci segerak baharu pada peranti ini. Sandaran tersulit yang dibuat sebelum ini tidak boleh dibuka dengan frasa baharu. Segerakkan semula dengan segera supaya pelayan mempunyai sandaran yang boleh dibuka dengan frasa baharu. Teruskan?",
    regenerateAccept: "Cipta frasa baharu",
    regenerateDeviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk mencipta frasa pemulihan baharu bagi peranti ini.",
    discardChangesLabel: "Keluar tanpa menyimpan",
    saveBeforeLeaveLabel: "Simpan dan keluar",
    keepEditingLabel: "Kekal di sini",
    unsavedPrompt:
      "Anda ada perubahan sandaran dan segerak yang belum disimpan. Simpan sebelum meninggalkan skrin ini?",
    prepared: "Frasa pemulihan dicipta untuk peranti ini.",
    regenerated: "Frasa pemulihan baharu dicipta untuk peranti ini.",
    connected: "Disambungkan ke pelayan segerak pada peranti ini.",
    connectedNoPlan:
      "Akaun awan disambungkan. Segerak akan dihidupkan apabila akaun ini mempunyai pelan awan yang aktif.",
    recovered: "Akses segerak dipulihkan pada peranti ini.",
    uploaded: "Salinan sandaran tersulit dimuat naik ke pelayan segerak.",
    restored: "Salinan sandaran tersulit dipulihkan daripada pelayan segerak.",
    restoredLeftOutTemplate: "Catatan rosak yang ditinggalkan: %d",
    disconnected: "Sesi pelayan segerak dibuang daripada peranti ini.",
    disconnectedRemoteUnconfirmed:
      "Dilog keluar pada peranti ini. Pelayan tidak mengesahkan log keluar itu, jadi sesi pelayan tamat apabila ia tamat tempoh.",
    syncNotIncluded:
      "Pelan Ovumcy Cloud anda tidak termasuk segerak awan, jadi muat naik dan pemulihan kekal dikunci. Data anda kekal pada peranti ini.",
    deleted: "Akaun dipadam. Kembali ke pengenalan.",
    errors: {
      loginRequired: "Log masuk diperlukan.",
      accountIdInvalid: "Masukkan ID akaun 16 aksara (huruf a-f dan digit).",
      passwordRequired: "Kata laluan diperlukan.",
      passwordTooShort: "Kata laluan mestilah sekurang-kurangnya 12 aksara.",
      deviceLabelRequired: "Label peranti diperlukan.",
      endpointRequired: "Masukkan titik akhir pelayan segerak.",
      invalidEndpoint: "Masukkan hos, alamat IP atau URL penuh yang sah.",
      unsupportedScheme:
        "Hanya titik akhir https dan http rangkaian setempat yang diluluskan disokong.",
      insecurePublicHttp: "Titik akhir segerak awam mesti menggunakan https.",
      cleartextNotPermitted:
        "Pada Android dan iPhone, pelayan segerak mesti menggunakan https.",
      appUpdateRequired:
        "Kemas kini Ovumcy untuk terus menyegerak. Versi ini tidak lagi boleh bersambung dengan selamat ke Ovumcy Cloud.",
      invalidRegistrationInput:
        "Pilih kata laluan lain: kata laluan ini biasa digunakan, atau mengandungi nama aplikasi atau log masuk anda. Pada pelayan anda sendiri, semak juga sama ada log masuk itu sah.",
      registrationFailed:
        "Tidak dapat mencipta akaun segerak dengan butiran ini.",
      registrationUnconfirmed:
        "Jawapan pelayan tidak diterima, jadi akaun itu mungkin sudah wujud. Log masuk dengan log masuk dan kata laluan yang sama. Kemudian jana kod pemulihan baharu di Lanjutan, Keselamatan akaun. Jika log masuk ditolak, cipta akaun itu sekali lagi.",
      managedRegistrationUnconfirmed:
        "Jawapan pelayan tidak diterima, jadi anda tidak menerima ID akaun. Akaun mungkin telah dicipta, tetapi tidak boleh digunakan tanpa ID itu. Cipta akaun itu sekali lagi. Diari pada telefon ini tidak berubah.",
      invalidCredentials: "Log masuk atau kata laluan tidak sah.",
      recoveryPhraseRequired: "Frasa pemulihan diperlukan.",
      invalidRecoveryPhrase:
        "Masukkan frasa pemulihan 12 perkataan yang tepat.",
      recoveryNotAvailable:
        "Pelayan segerak ini tidak menyokong import frasa pemulihan.",
      recoveryPackageNotFound:
        "Belum ada pakej pemulihan disimpan untuk akaun ini.",
      tooManyDevices:
        "Akaun ini telah mencapai had peranti. Pada peranti yang masih disambungkan, buka Sandaran & segerak dan buang peranti yang tidak lagi anda gunakan untuk mengosongkan satu slot.",
      syncNotPrepared: "Sediakan segerak tersulit pada peranti ini dahulu.",
      signInSuperseded:
        "Kunci atau sambungan anda berubah semasa anda log masuk. Log masuk sekali lagi.",
      restoreIncomplete:
        "Pemulihan terakhir tidak selesai, jadi data pada peranti ini mungkin tidak lengkap. Pulihkan sandaran sekali lagi sebelum memuat naik.",
      notConnected: "Sambungkan peranti ini ke pelayan segerak dahulu.",
      recoveryKeyChangedElsewhere:
        "Peranti ini tidak memegang frasa pemulihan semasa akaun anda, jadi tiada apa-apa dimuat naik. Frasa itu mungkin telah ditukar, di sini atau pada peranti lain. Masukkan frasa semasa di bawah. Diari pada peranti ini kekal seperti sedia ada.",
      recoveryKeyRotationConflict:
        "Frasa pemulihan anda sudah ditukar di tempat lain (pada peranti lain, atau melalui perubahan terdahulu di sini yang tidak pernah disahkan), jadi perubahan ini tidak disimpan dan frasa yang dipaparkan sekarang tidak pernah menjadi aktif. Masukkan frasa daripada perubahan itu di bawah. Selepas itu anda boleh menukarnya dari sini.",
      blobNotFound: "Belum ada salinan sandaran tersulit pada pelayan ini.",
      recoveryKeyReplacedOnServer:
        "Peranti lain telah menggantikan kunci pemulihan akaun ini pada pelayan segerak anda, jadi kunci pada peranti ini tidak lagi sepadan. Masukkan frasa pemulihan semasa akaun itu di bawah. Diari pada peranti ini kekal seperti sedia ada.",
      rekeyServerUnsupported:
        "Pelayan segerak anda terlalu lama untuk menggantikan kunci pemulihan akaun ini dengan selamat, jadi tiada apa-apa dimuat naik dan sandaran anda tidak berubah. Kemas kini pelayan segerak, atau masukkan frasa pemulihan semasa akaun itu di bawah.",
      remoteBackupChanged:
        "Sandaran pada pelayan telah diubah oleh peranti lain. Memulihkannya akan menggantikan data pada peranti ini, jadi apa yang direkodkan di sini sejak segerak terakhir akan hilang. Untuk menyimpan hari yang hanya direkodkan di sini, eksport sebagai JSON dalam Tetapan dahulu. Kemudian pulihkan, import fail itu dan muat naik semula.",
      invalidPayload:
        "Salinan sandaran tersulit daripada pelayan tidak dapat dibaca.",
      backupFromNewerApp:
        "Sandaran ini dibuat oleh versi aplikasi yang lebih baharu. Kemas kini aplikasi, kemudian pulihkan semula. Tiada apa-apa pada peranti ini yang diubah.",
      networkFailed: "Tidak dapat menghubungi pelayan segerak sekarang.",
      recoveryExportUnavailable:
        "Peranti ini tidak dapat mengeksport frasa pemulihan sekarang.",
      recoveryExportFailed:
        "Frasa pemulihan tidak dapat dieksport sekarang. Sila cuba lagi.",
      deviceAuthUnavailable:
        "Sediakan kod laluan peranti atau biometrik pada peranti ini untuk meneruskan.",
      deviceAuthUnavailableRecreateKeys:
        "Sediakan kod laluan peranti atau biometrik sebelum mencipta semula kunci segerak setempat.",
      deviceAuthUnavailableRestore:
        "Sediakan kod laluan peranti atau biometrik sebelum memulihkan data daripada pelayan segerak.",
      deviceAuthUnavailableDisconnect:
        "Sediakan kod laluan peranti atau biometrik sebelum memutuskan sambungan peranti ini daripada pelayan segerak.",
      deviceAuthUnavailableDeleteAccount:
        "Sediakan kod laluan peranti atau biometrik sebelum memadam akaun anda.",
      deviceAuthFailed:
        "Tidak dapat mengesahkan keselamatan peranti sekarang. Sila cuba lagi.",
      saveFailed:
        "Tidak dapat menyediakan segerak tersulit sekarang. Sila cuba lagi.",
      syncFailed:
        "Tidak dapat memuat naik salinan sandaran tersulit sekarang. Sila cuba lagi.",
      staleGeneration:
        "Sandaran pada pelayan lebih baharu daripada muat naik ini. Semak bahawa tarikh dan masa peranti ini betul, kemudian cuba lagi.",
      invalidBlob:
        "Pelayan tidak menerima sandaran ini. Semak bahawa tarikh dan masa peranti ini betul, kemudian cuba lagi.",
      consentRequired:
        "Penyegerakan memerlukan persetujuan anda untuk berkongsi data dengan destinasi ini. Setuju dengan notis perkongsian data apabila dipaparkan, kemudian cuba lagi.",
      restoreFailed:
        "Tidak dapat memulihkan salinan sandaran tersulit sekarang. Sila cuba lagi.",
      deleteAccountFailed:
        "Tidak dapat memadam akaun anda sekarang. Tiada apa-apa yang diubah. Sila cuba lagi.",
      deleteAccountCleanupUnavailable:
        "Pemadaman dihentikan dengan selamat. Pelayan pada masa ini tidak dapat mengesahkan bahawa data anda yang disegerakkan juga akan dibuang. Akaun dan data anda tidak berubah. Sila cuba lagi nanti.",
      deleteAccountServerErased:
        "Akaun Ovumcy Cloud anda telah dipadam, tetapi data pada peranti ini tidak dapat dibersihkan sepenuhnya. Cuba lagi untuk menyelesaikan pembersihan peranti ini.",
      registrationDisabled:
        "Pelayan segerak ini tidak menerima akaun baharu. Log masuk ke akaun sedia ada sebagai gantinya.",
      loginInvalidLength: "Gunakan log masuk sepanjang 3 hingga 254 aksara.",
      passwordTooLong:
        "Kata laluan terlalu panjang: gunakan paling banyak 72 aksara, lebih sedikit dengan huruf bukan Latin atau emoji.",
      deviceLabelInvalidLength:
        "Gunakan label peranti sepanjang 2 hingga 64 aksara, lebih sedikit dengan huruf bukan Latin atau emoji.",
      backupTooLarge:
        "Salinan sandaran tersulit lebih besar daripada yang diterima pelayan segerak ini. Tiada apa-apa dimuat naik.",
      serverBusy:
        "Pelayan segerak sedang sibuk sekarang. Tiada apa-apa yang diubah. Sila cuba lagi nanti.",
      retryInSeconds: "Cuba lagi dalam %s s.",
    },
  },
  symptoms: {
    title: "Simptom tersuai",
    subtitle:
      "Cipta label peribadi yang ringkas untuk corak yang anda mahu rekodkan.",
    name: "Nama simptom",
    namePlaceholder: "Masukkan nama simptom",
    nameHint:
      "Gunakan 40 aksara atau kurang. Untuk butiran lebih panjang, gunakan nota.",
    icon: "Ikon",
    add: "Tambah simptom",
    save: "Simpan simptom",
    hide: "Sembunyikan",
    restore: "Pulihkan",
    activeHeading: "Dipaparkan dalam entri baharu",
    activeHint:
      "Simptom tersuai yang aktif muncul dalam pemilih hari papan pemuka dan kalendar.",
    activeItem: "Dipaparkan dalam entri baharu",
    archivedHeading: "Diarkibkan daripada entri baharu",
    archivedHint:
      "Log lalu tetap menyimpannya. Pulihkan satu apabila anda mahu ia kembali dalam pemilih.",
    archivedItem: "Disembunyikan daripada entri baharu",
    archivedBadge: "Disembunyikan",
    empty:
      "Belum ada simptom tersuai. Tambah satu di atas supaya ia tersedia dalam entri baharu.",
    emptyActive:
      "Tiada simptom tersuai yang dipaparkan sekarang. Pulihkan satu di bawah atau tambah yang baharu di atas.",
    created: "Simptom tersuai ditambah.",
    updated: "Simptom tersuai dikemas kini.",
    archived: "Simptom tersuai disembunyikan.",
    restored: "Simptom tersuai dipulihkan.",
    errors: {
      labelRequired: "Nama diperlukan.",
      labelTooLong:
        "Gunakan 40 aksara atau kurang. Untuk butiran lebih panjang, gunakan nota.",
      labelInvalidCharacters:
        "Gunakan teks biasa sahaja. Kurungan sudut dan aksara kawalan tidak dibenarkan.",
      duplicateLabel: "Nama simptom itu sudah ada dalam senarai anda.",
      catalogFull: "Anda telah mencapai had 200 simptom tersuai.",
      saveFailed: "Tidak dapat menyimpan simptom ini sekarang. Sila cuba lagi.",
      notFound:
        "Simptom ini tidak lagi ditemui. Muat semula tetapan dan cuba lagi.",
    },
  },
  export: {
    title: "Eksport data",
    subtitle:
      "Cipta sandaran setempat atau jadual yang mesra doktor daripada entri yang anda rekodkan.",
    storageHint:
      "Eksport hanya termasuk rekod yang dijejak secara manual. Ramalan tidak disertakan.",
    sensitiveHint:
      "Fail yang dieksport adalah sensitif. Simpan dan kongsikannya hanya pada peranti atau destinasi yang anda percayai.",
    pdfCloudOnlyHint:
      "Eksport PDF ialah kelebihan Ovumcy Cloud. CSV dan JSON kekal tersedia secara setempat pada peranti ini.",
    pdfPlanHint:
      "Akaun Ovumcy Cloud ini memerlukan pelan aktif untuk membuka eksport PDF.",
    pdfScopeHint:
      "PDF ini meliputi paling banyak %d kitaran lengkap terakhir dan %d ujian kehamilan terakhir dalam julat yang dipilih.",
    noData:
      "Belum ada entri yang dijejak. Setelah anda merekod hari dalam papan pemuka atau kalendar, eksport akan tersedia di sini.",
    presetLabel: "Praset",
    presetAll: "Sepanjang masa",
    preset30: "30 hari",
    preset90: "90 hari",
    preset365: "365 hari",
    fromLabel: "Dari tarikh",
    toLabel: "Hingga tarikh",
    datePlaceholder: "YYYY-MM-DD",
    summaryTotalTemplate: "Jumlah entri: %d",
    summaryRangeTemplate: "Julat tarikh: %s hingga %s",
    summaryRangeEmpty: "Julat tarikh: -",
    csvAction: "Eksport sebagai CSV",
    jsonAction: "Eksport sebagai JSON",
    pdfAction: "Eksport sebagai PDF",
    csvStatus: "Eksport CSV sudah sedia.",
    jsonStatus:
      "Sandaran JSON sudah sedia. Pastikan fail itu telah disimpan sebelum anda bergantung padanya.",
    pdfStatus: "Laporan PDF sudah sedia.",
    includeCyclesLabel: "Sertakan ringkasan kitaran yang dikesan",
    includeCyclesHint:
      "Menambah setiap kitaran yang selesai, seperti yang digambarkan oleh pemeriksaan peralihan suhu dan rekod anda, ke dalam fail JSON dan sebagai fail CSV berasingan. Tiada ramalan.",
    cyclesAction: "Ringkasan kitaran sebagai CSV",
    cyclesStatus: "CSV ringkasan kitaran sudah sedia.",
    errors: {
      invalidFromDate: "Gunakan tarikh mula yang sah.",
      invalidToDate: "Gunakan tarikh tamat yang sah.",
      invalidRange: "Tarikh tamat mesti pada atau selepas tarikh mula.",
      pdfLocked:
        "Eksport PDF hanya tersedia dengan pelan Ovumcy Cloud yang aktif.",
      exportFailed:
        "Tidak dapat menyediakan eksport anda sekarang. Sila cuba lagi.",
      deliveryUnavailable:
        "Peranti ini tidak dapat membuka destinasi eksport sekarang. Cuba lagi daripada pelayar yang disokong atau peranti yang boleh berkongsi.",
      deliveryFailed:
        "Fail eksport telah disediakan, tetapi perkongsian atau muat turun gagal. Sila cuba lagi.",
    },
  },
  import: {
    title: "Pulihkan daripada sandaran",
    subtitle:
      "Import eksport JSON daripada aplikasi ini atau daripada Ovumcy versi web. Hari yang belum ada akan ditambah. Hari yang diisi sendiri oleh Ovumcy digantikan dengan hari dalam fail. Tiada apa-apa yang anda masukkan ditulis ganti atau dipadam.",
    pickAction: "Pilih fail eksport",
    previewTitle: "Sedia untuk dipulihkan",
    previewCreatedTemplate: "Sandaran dicipta: %s",
    previewRangeTemplate: "Julat sandaran: %s hingga %s",
    previewTotalTemplate: "Entri dalam sandaran: %d",
    previewAddTemplate: "Hari untuk dipulihkan: %d",
    previewSkipTemplate:
      "Hari yang sudah ada pada peranti ini (dikekalkan tanpa perubahan): %d",
    previewRejectTemplate: "Entri yang tidak dapat diimport: %d",
    previewUnrecognizedTemplate: "Hari dengan data yang tidak dikenali dan ditinggalkan: %d",
    previewSymptomsTemplate: "Simptom tersuai baharu: %d",
    previewPregnanciesTemplate: "Rekod kehamilan baharu: %d",
    previewKickSessionsTemplate: "Sesi kiraan tendangan baharu: %d",
    previewContractionSessionsTemplate: "Sesi kontraksi baharu: %d",
    previewPostpartumRecordsTemplate: "Rekod lepas bersalin baharu: %d",
    previewScreeningResponsesTemplate: "Semakan kendiri baharu: %d",
    previewScreeningResponsesSkippedTemplate:
      "Semakan kendiri dilangkau (pendua atau tidak boleh dibaca): %d",
    previewStartsLeftOutTemplate:
      "Permulaan haid yang ditinggalkan kerana peranti ini mempunyai catatannya sendiri untuk hari atau haid itu: %d",
    previewRecordsLeftOutTemplate:
      "Rekod kehamilan, selepas bersalin dan pemasa yang ditinggalkan (tidak boleh dibaca, atau rekod semasa jenis itu sudah ada di sini): %d",
    previewProfileRestore:
      "Tetapan kitaran daripada sandaran akan digunakan - peranti ini masih mempunyai tetapan lalai.",
    previewProfileKept: "Tetapan semasa anda kekal tidak berubah.",
    previewSettingsOffered:
      "Sandaran ini mempunyai tetapan yang tidak akan digunakan kerana peranti ini sudah disediakan.",
    previewSettingsOptIn:
      "Gunakan juga tetapan sandaran (kitaran, matlamat, medan yang dijejak, paparan) di mana peranti ini masih mempunyai tetapan lalai",
    previewSettingsTaken:
      "Tetapan yang masih lalai di sini akan diambil daripada sandaran. Apa yang anda telah tetapkan akan kekal, begitu juga permulaan haid terakhir, kunci aplikasi dan perlindungan skrin.",
    previewCrisisContactTemplate: "Kenalan sokongan yang akan ditambah: %s",
    successSettingsNote:
      "Tetapan daripada sandaran telah digunakan di mana peranti ini masih mempunyai tetapan lalai.",
    previewSymptomsOverLimitTemplate:
      "Simptom tersuai tidak ditambah kerana senarai simptom anda penuh: %d",
    previewRemindersOptIn:
      "Hidupkan juga peringatan yang disimpan dalam sandaran ini",
    previewChanged:
      "Peranti ini berubah sejak pratonton. Semak nombor yang dikemas kini dan sahkan semula.",
    previewNothingNew:
      "Segala-galanya dalam sandaran ini sudah ada pada peranti ini.",
    previewNothingToAdd: "Tiada apa-apa untuk ditambah daripada sandaran ini.",
    confirmAction: "Pulihkan sekarang",
    cancelAction: "Batal",
    applyingLabel: "Memulihkan...",
    successTemplate: "%d hari dipulihkan (%d sudah ada, %d diabaikan).",
    successTemplateOne: "%d hari dipulihkan (%d sudah ada, %d diabaikan).",
    successProfileNote: "Tetapan kitaran telah dipulihkan daripada sandaran.",
    errors: {
      malformed:
        "Fail ini tidak dapat dibaca sebagai sandaran. Pilih eksport JSON Ovumcy yang tidak diubah suai.",
      unrecognizedFormat: "Fail ini bukan eksport Ovumcy yang sah.",
      newerVersion:
        "Sandaran ini dibuat oleh versi Ovumcy yang lebih baharu. Kemas kini aplikasi, kemudian cuba lagi.",
      tooLarge: "Fail itu terlalu besar untuk diimport.",
      pickUnavailable: "Memilih fail tidak tersedia pada peranti ini sekarang.",
      readFailed: "Fail yang dipilih tidak dapat dibaca. Sila cuba lagi.",
      importInterrupted:
        "Pemulihan terhenti sebelum selesai. Sesetengah entri mungkin telah ditambah. Pulihkan fail yang sama sekali lagi untuk menambah bakinya; tiada apa-apa ditambah dua kali.",
      importFailed: "Pemulihan gagal. Cuba lagi.",
    },
  },
  danger: {
    title: "Zon bahaya",
    subtitle:
      "Menutup aplikasi tidak mengosongkan data setempat. Gunakan ini hanya apabila anda mahu memadam rekod kesihatan setempat daripada peranti ini.",
    clearTitle: "Kosongkan semua data setempat",
    clearSubtitle:
      "Membuang pengenalan, tetapan profil, log harian, rekod kehamilan dan lepas bersalin, semakan kendiri, simptom tersuai, keadaan eksport setempat, kunci segerak dan frasa pemulihan, kemudian mengembalikan aplikasi ke pengenalan.",
    confirmationLabel: "Taip CLEAR untuk mengesahkan",
    confirmationPlaceholder: "CLEAR",
    confirmationHint:
      "Tindakan ini tidak boleh dibatalkan daripada aplikasi. Eksport sandaran dahulu jika anda mahu menyimpan rekod anda. Sandaran pada pelayan segerak kekal di sana, tetapi hanya frasa pemulihan yang anda catat boleh membukanya. Pasangan yang anda jemput masih boleh membaca salinan terakhir yang dikongsi. Jika anda tidak mahu begitu, batalkan aksesnya dahulu.",
    deviceAuthPrompt:
      "Sahkan dengan keselamatan peranti untuk memadam data setempat daripada peranti ini.",
    action: "Kosongkan data setempat",
    success: "Data setempat dikosongkan. Kembali ke pengenalan.",
    invalidConfirmation:
      "Taip CLEAR dengan tepat untuk mengesahkan pembuangan data setempat.",
    deviceAuthUnavailable:
      "Sediakan kod laluan peranti atau biometrik sebelum mengosongkan data setempat.",
    deviceAuthFailed:
      "Tidak dapat mengesahkan keselamatan peranti sekarang. Sila cuba lagi.",
    failed: "Tidak dapat mengosongkan data setempat sekarang. Sila cuba lagi.",
  },
  status: {
    cycleSaved: "Tetapan kitaran disimpan. Ramalan telah disegarkan.",
    cycleSavedStartFromLoggedDays:
      "Tetapan kitaran disimpan. Mula haid terakhir diambil daripada hari yang anda rekodkan, jadi ia berbeza daripada tarikh yang anda masukkan.",
    trackingSaved:
      "Ruangan penjejakan dikemas kini untuk papan pemuka dan kalendar.",
    invalidLastPeriodStart:
      "Masukkan tarikh mula haid terakhir dalam tempoh setahun yang lalu dan bukan pada masa hadapan.",
    spottingLastPeriodStart:
      "Hari ini direkodkan sebagai bintik darah, jadi ia tidak boleh memulakan haid. Ubah hari itu dalam kalendar dahulu.",
    saveFailed: "Tidak dapat menyimpan tetapan anda. Sila cuba lagi.",
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Buka Ovumcy Cloud",
    pdfExportTitle: "PDF mesra doktor",
  },
};

const settingsCopyCatalog: Record<InterfaceLanguage, SettingsCopy> = {
  en: settingsCopyEn,
  ru: {
    title: "Настройки",
    common: {
      cancelAction: "Отмена",
      confirmAction: "Подтвердить",
      saveChanges: "Сохранить изменения",
      daysShort: "д",
      changeDate: "Выбрать дату",
      clearDate: "Очистить дату",
      notSet: "Не задано",
      saving: "Сохранение...",
    },
    cycle: {
      title: "Параметры цикла",
      subtitle: "Длина цикла и месячных, последние месячные и цель.",
      decrease: "Уменьшить: %s",
      increase: "Увеличить: %s",
      cycleLength: "Обычная длина цикла",
      periodLength: "Длина месячных",
      lastPeriodStart: "Дата начала последних месячных",
      lastPeriodStartHint:
        "Необязательная запасная дата, если в журнале ещё нет отмеченного начала цикла.",
      errorIncompatible:
        "Длина месячных несовместима с длиной цикла. Месячные не могут занимать почти весь цикл.",
      warningApproximate:
        "С такими значениями овуляцию нельзя вычислить надёжно. Прогноз будет приблизительным.",
      infoAdjusted:
        "Длина месячных была автоматически ограничена, чтобы до следующего цикла оставалось минимум 10 дней.",
      infoPeriodLong:
        "Длительность более 8 дней может указывать на нерегулярность; обсудите это с врачом.",
      infoCycleLong:
        "Цикл длиннее 45 дней встречается реже; обсудите это с врачом.",
      infoCycleShort:
        "Цикл короче 24 дней встречается реже; обсудите это с врачом.",
      autoPeriodFill: "Автозаполнение дней месячных",
      autoPeriodFillHint:
        "После первой отметки добавятся остальные дни месячных.",
      predictionModeLabel: "Режим прогнозов",
      predictionModeHint: "Выберите, как Ovumcy должен показывать прогнозы дат.",
      predictionModeRegular: "Обычный",
      predictionModeRegularHint:
        "Показывать стандартные прогнозы по настройкам цикла и записанной истории.",
      predictionModeIrregular: "Нерегулярный",
      predictionModeIrregularHint:
        "Оставить прогнозы видимыми, но читать их как приблизительный ориентир.",
      predictionModeFactsOnly: "Только факты",
      predictionModeFactsOnlyHint:
        "Отключить прогнозы дат и показывать только записанные факты и сохранённые отметки.",
      save: "Сохранить изменения",
    },
    ageGroup: {
      title: "Возрастная группа",
      hint: "Необязательно. Сохраняется в профиле; прогнозы строятся только по Вашей истории циклов.",
      unspecified: "Не указывать",
      under40: "Младше 40",
      age40to45: "40-44",
      age45plus: "45+",
    },
    goal: {
      title: "Цель использования",
      hint: "Необязательно. Это меняет формулировки о фертильных днях в интерфейсе, но не алгоритм прогноза.",
      avoid: "Избежать беременности",
      trying: "Планирую беременность",
      health: "Слежу за здоровьем",
    },
    tracking: {
      title: "Дополнительное отслеживание",
      subtitle:
        "Выберите дополнительные поля для дневных записей. Сохранённые значения останутся в приватной истории.",
      trackBBT: "Показывать поле БТТ",
      trackBBTHint:
        "Показывает поле базальной температуры на панели и в записях календаря.",
      trackBBTStateOn: "Сейчас видно на панели и в редакторе дня календаря.",
      trackBBTStateOff: "Сейчас скрыто из новых записей на панели и в календаре.",
      trackBBTDetails: "Показывать подробности измерения температуры",
      trackBBTDetailsHint:
        "Добавляет рядом с температурой время измерения, место измерения и отметку о новом термометре. Видно, пока включено поле БТТ.",
      trackBBTDetailsStateOn: "Сейчас видно рядом с температурой в редакторе дня.",
      trackBBTDetailsStateOff: "Сейчас скрыто. Уже сохранённые подробности остаются.",
      trackCervicalMucus: "Показывать поле цервикальной слизи",
      trackCervicalMucusHint:
        "Показывает варианты цервикальной слизи на панели и в записях календаря.",
      trackCervicalMucusStateOn:
        "Сейчас видно на панели и в редакторе дня календаря.",
      trackCervicalMucusStateOff:
        "Сейчас скрыто из новых записей на панели и в календаре.",
      trackLHTest: "Показывать поле ЛГ-теста",
      trackLHTestHint:
        "Показывает варианты ЛГ-теста на панели и в записях календаря.",
      trackLHTestStateOn:
        "Сейчас видно на панели и в редакторе дня календаря.",
      trackLHTestStateOff:
        "Сейчас скрыто. Уже сохранённые результаты ЛГ-теста остаются.",
      hideSexChip: "Показывать раздел близости",
      hideSexChipHint:
        "Показывает раздел близости в новых записях на панели и в календаре.",
      hideSexChipStateOn:
        "Сейчас видно на панели и в редакторе дня календаря.",
      hideSexChipStateOff:
        "Сейчас скрыто на панели и в редакторе дня календаря.",
      hideNotes: "Показывать раздел заметок",
      hideNotesHint:
        "Скрывает заметки на панели и в записях календаря, не удаляя сохранённые заметки.",
      hideNotesStateOn:
        "Сейчас видно на панели и в редакторе дня календаря.",
      hideNotesStateOff:
        "Сейчас скрыто на панели и в редакторе дня календаря.",
      showHistoricalPhases: "Показывать фертильные окна для прошлых циклов",
      showHistoricalPhasesHint:
        "Показывает овуляцию, пик фертильности и предфертильные метки для прошлых завершённых циклов в календаре на основе сохранённых начал циклов.",
      showHistoricalPhasesStateOn:
        "Сейчас показывается для прошлых месяцев календаря.",
      showHistoricalPhasesStateOff:
        "Сейчас скрыто; фертильные окна показываются только для будущих прогнозируемых циклов.",
      hideCycleFactors: "Показывать факторы цикла",
      hideCycleFactorsHint:
        "Добавляет теги факторов цикла (стресс, болезнь, поездка, ...) на панель и в записи календаря, не удаляя сохранённые теги.",
      hideCycleFactorsStateOn:
        "Сейчас видно на панели и в редакторе дня календаря.",
      hideCycleFactorsStateOff:
        "Сейчас скрыто на панели и в редакторе дня календаря.",
      temperatureUnit: "Единица БТТ",
      temperatureUnitHint: "Используется, когда поле БТТ видно.",
      temperatureUnitCelsius: "Цельсий",
      temperatureUnitFahrenheit: "Фаренгейт",
      save: "Сохранить отслеживание",
    },
    reminders: {
      title: "Напоминания",
      subtitle:
        "Планируйте напоминания на этом устройстве. Они работают без аккаунта и без плана.",
      localOnlyHint:
        "Напоминания устройства остаются только на этом устройстве. Данные о здоровье не отправляются на сервер.",
      timeLabel: "Время напоминания",
      timeHint:
        "Используется для ежедневного напоминания и для ближайших запланированных напоминаний по циклу на этом устройстве.",
      leadDaysLabel: "Заблаговременность напоминания (дней)",
      leadDaysHint:
        "За сколько дней до прогнозируемого окна месячных устройство планирует напоминание (0–14). Значение 0 — напоминание в сам день.",
      dailyLog: "Напоминать заполнить запись за сегодня",
      dailyLogHint:
        "Планирует ежедневное напоминание открыть Ovumcy и обновить сегодняшнюю запись.",
      dailyLogStateOn:
        "Ежедневное локальное напоминание включено.",
      dailyLogStateOff:
        "Ежедневное напоминание о записи не запланировано.",
      upcomingPeriod: "Напоминать перед следующим окном месячных",
      upcomingPeriodHint:
        "Планирует локальное напоминание перед следующим прогнозируемым окном месячных, когда прогноз доступен.",
      upcomingPeriodStateOn:
        "Напоминание перед следующим окном месячных включено.",
      upcomingPeriodStateOff:
        "Напоминание перед следующим окном месячных не запланировано.",
      fertileWindow: "Напоминать перед фертильным окном",
      fertileWindowHint:
        "Планирует локальное напоминание перед следующим прогнозируемым фертильным окном, когда прогноз доступен.",
      fertileWindowStateOn:
        "Напоминание перед фертильным окном включено.",
      fertileWindowStateOff:
        "Напоминание перед фертильным окном не запланировано.",
      statusOn: "Вкл",
      statusOff: "Выкл",
      cycleDay: {
        title: "Напоминания по дню цикла",
        hint: "Получайте напоминание в выбранный день текущего цикла в выбранный час. Оно пропускается, когда прогнозы приостановлены или цикл задерживается.",
        empty: "Напоминаний по дню цикла пока нет.",
        add: "Добавить напоминание по дню цикла",
        limitReached: "Можно хранить до 10 напоминаний по дню цикла.",
        ruleHeading: "Напоминание",
        dayLabel: "День цикла (1–90)",
        hourLabel: "Час (0–23)",
        labelLabel: "Метка (необязательно)",
        labelHint:
          "Заметка для Вас. Она остаётся в приложении, пока Вы не включите опцию ниже.",
        showLabel: "Показывать метку в уведомлении",
        showLabelHint:
          "По умолчанию выключено. Если включить, метка появится на экране блокировки и в истории уведомлений устройства.",
        delete: "Удалить напоминание",
      },
      saved: "Настройки напоминаний обновлены для этого устройства.",
      permissionDenied:
        "Разрешите уведомления в настройках устройства, чтобы получать напоминания на этом устройстве.",
      unavailable:
        "Сейчас это устройство не может планировать локальные напоминания.",
      errors: {
        invalidTime:
          "Используйте корректное время напоминания в формате ЧЧ:ММ.",
        saveFailed:
          "Сейчас не удалось сохранить настройки напоминаний. Попробуйте ещё раз.",
      },
    },
    interface: {
      title: "Интерфейс",
      subtitle: "Управляйте языком приложения и темой на этом устройстве.",
      languageLabel: "Язык",
      languageHint: "Сохраняется только на этом устройстве.",
      previewHint:
        "Язык и тема меняются сразу в предпросмотре. Сохраните, чтобы оставить их на этом устройстве.",
      themeLabel: "Тема",
      themeHint: "Сохраняется только на этом устройстве.",
      cycleViewLabel: "Карта цикла",
      cycleViewHint: "Выберите, как панель показывает цикл.",
      cycleViewRing: "Кольцо",
      cycleViewRibbon: "Лента",
      screenCaptureProtectionLabel: "Защита скриншотов",
      screenCaptureProtectionHint:
        "Блокирует скриншоты и превью приложения в списке недавних на поддерживаемых устройствах.",
      screenCaptureProtectionStateOn:
        "Скриншоты заблокированы на поддерживаемых устройствах.",
      screenCaptureProtectionStateOff:
        "На этом устройстве можно делать скриншоты и получать превью приложения.",
      discardChanges: "Уйти без сохранения",
      save: "Сохранить интерфейс",
      saveBeforeLeave: "Сохранить и выйти",
      keepEditing: "Остаться",
      themeLight: "Светлая",
      themeDark: "Тёмная",
      themeSystem: "Системная",
      firstDayOfWeekLabel: "Первый день недели",
      firstDayOfWeekHint:
        "Задаёт, с какого дня начинается неделя в календаре.",
      firstDayOfWeekSunday: "Воскресенье",
      firstDayOfWeekMonday: "Понедельник",
      saved: "Настройки интерфейса обновлены для этого устройства.",
      languageSaved: "Язык обновлён для этого устройства.",
      themeSaved: "Тема обновлена для этого устройства.",
      unsavedPrompt:
        "Есть несохранённые изменения в настройках. Сохранить их перед выходом из настроек?",
    },
    privacy: {
      title: "Конфиденциальность",
    },
    account: {
      title: "Резервная копия и синхронизация",
      subtitle:
        "Сначала защитите данные на этом устройстве, затем подключите Ovumcy Cloud или свой сервер синхронизации.",
      backToSettingsLabel: "Назад в настройки",
      localStepTitle: "1. Защитить это устройство",
      localStepHint:
        "Создайте фразу восстановления на этом устройстве. Храните её офлайн на случай восстановления данных.",
      preparingTitle: "Подготавливаем защищённую копию...",
      preparingHint:
        "Ovumcy сейчас создаёт фразу восстановления на этом устройстве.",
      accountStepTitle: "2. Подключить аккаунт",
      accountStepHintManaged:
        "Войдите здесь в аккаунт Ovumcy Cloud. Данные здоровья всё равно синхронизируются отдельно как зашифрованная копия.",
      accountStepHintSelfHosted:
        "Создайте аккаунт на своём сервере синхронизации или войдите в уже существующий.",
      planStepTitle: "3. План Ovumcy Cloud",
      planStepHint:
        "Доступ к Ovumcy Cloud и оплата проверяются отдельно. Синхронизация включится только когда у этого аккаунта будет активный план Ovumcy Cloud.",
      planSignInFirst:
        "Сначала войдите в аккаунт, чтобы проверить статус плана.",
      planUnknown:
        "Ovumcy проверяет, есть ли у этого аккаунта Ovumcy Cloud активный план.",
      planInactive:
        "Этот аккаунт Ovumcy Cloud уже подключён, но синхронизация остаётся заблокированной, потому что активный план не найден.",
      planCheckFailed:
        "Сейчас Ovumcy не смог подтвердить план Ovumcy Cloud. Попробуйте ещё раз через минуту.",
      planUnavailable:
        "Аккаунт Ovumcy Cloud и оплата остаются отдельными от зашифрованного хранилища синхронизации.",
      planActive: "Для этого аккаунта Ovumcy Cloud уже активен.",
      checkPlanAgain: "Проверить план ещё раз",
      advancedSectionLabel: "Дополнительно",
      syncStepTitle: "4. Синхронизировать копию",
      syncStepHintManaged:
        "Когда у этого аккаунта Ovumcy Cloud будет активный план, здесь можно отправить или восстановить защищённую копию.",
      syncStepHintSelfHosted:
        "После входа на свой сервер здесь можно отправить или восстановить защищённую копию.",
      syncBlockedNoPlan:
        "Синхронизация остаётся заблокированной, пока у аккаунта нет активного плана Ovumcy Cloud.",
      modeLabel: "Режим синхронизации",
      modeManaged: "Ovumcy Cloud",
      modeSelfHosted: "Свой сервер",
      managedHint:
        "Ovumcy Cloud хранит Вашу зашифрованную копию в нашем облачном сервисе. «Свой сервер» оставляет синхронизацию на Вашем сервере.",
      selfHostedHint:
        "Укажите адрес сервера, IP:порт или полный URL. Публичный http отклоняется; localhost и http в локальной сети разрешены.",
      selfHostedHintAndroid:
        "Укажите адрес сервера, IP:порт или полный URL. На Android сервер должен работать по https; частный адрес без схемы получает https.",
      endpointLabel: "Адрес сервера",
      endpointHint: "Нужен только для синхронизации со своим сервером.",
      endpointPlaceholder: "sync.example.com или 192.168.1.20:8080",
      deviceLabel: "Название устройства",
      deviceHint:
        "Позже будет видно в списках устройств и при восстановлении доступа.",
      devicePlaceholder: "Введите название устройства",
      stateLabel: "Статус фразы восстановления",
      stateReady: "На этом устройстве уже есть фраза восстановления.",
      stateMissing: "На этом устройстве ещё нет фразы восстановления.",
      connectionLabel: "Сессия аккаунта",
      connectionReady: "Это устройство уже вошло в аккаунт синхронизации.",
      connectionMissing: "Это устройство ещё не вошло в аккаунт синхронизации.",
      lastSyncLabel: "Последняя синхронизация",
      lastSyncNever: "Синхронизации ещё не было.",
      modeRowLabel: "Назначение",
      endpointRowLabel: "Сервер",
      encryptionRowLabel: "Защита устройства",
      encryptionReady: "Материалы для восстановления хранятся только на этом устройстве.",
      encryptionMissing: "Фраза восстановления на этом устройстве ещё не создана.",
      loginLabel: "Email или имя для входа",
      loginPlaceholder: "owner@example.com",
      managedLoginLabel: "ID аккаунта",
      managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
      managedLoginHint: "Только для входа. Для нового аккаунта нужен только пароль: ID аккаунта создаётся автоматически и будет показан.",
      passwordLabel: "Пароль",
      passwordPlaceholder: "Введите пароль",
      recoveryImportTitle: "Восстановить доступ по фразе восстановления",
      recoveryImportHint:
        "Используйте это, если на устройстве больше нет локальных ключей синхронизации, но у Вас остались пароль аккаунта и фраза восстановления из 12 слов.",
      recoveryPhraseInputLabel: "Фраза восстановления",
      recoveryPhraseInputPlaceholder: "двенадцать слов через пробел",
      recoveryPhraseInputHint:
        "Введите точно те 12 слов, которые защищают Ваш главный ключ синхронизации.",
      recoverAccessLabel: "Восстановить доступ",
      registerLabel: "Создать аккаунт",
      loginActionLabel: "Войти",
      syncNowLabel: "Синхронизировать сейчас",
      restoreLabel: "Восстановить с сервера",
      disconnectLabel: "Отключить",
      restorePrompt:
        "Восстановить зашифрованную резервную копию с сервера и заменить текущие локальные данные на этом устройстве? Всё, что записано только на этом устройстве, пропадёт.",
      restoreAccept: "Восстановить копию",
      restoreDeviceAuthPrompt:
        "Подтвердите защитой устройства восстановление зашифрованных данных с сервера синхронизации.",
      syncTargetChangePrompt:
        "Смена режима синхронизации или сервера удалит ключи синхронизации на этом устройстве и завершит вход. Ваши данные останутся на устройстве, а фраза восстановления по-прежнему сможет восстановить старую резервную копию. Партнёр, которого Вы пригласили, сможет читать последнюю переданную копию, пока Вы не отзовёте доступ. Продолжить?",
      syncTargetChangeAccept:
        "Сменить и удалить ключи",
      syncTargetChangeDeviceAuthPrompt:
        "Подтвердите защитой устройства удаление ключей синхронизации на этом устройстве.",
      accountChangePrompt:
        "Ключ синхронизации этого устройства принадлежит аккаунту, с которым оно синхронизировалось в последний раз. Вход в другой аккаунт или создание нового заменит этот ключ и его фразу восстановления на этом устройстве. Продолжить?",
      accountChangeAccept:
        "Продолжить",
      accountChangeDeviceAuthPrompt:
        "Подтвердите защитой устройства вход с ключом синхронизации этого устройства.",
      restoreOlderBackupPrompt:
        "Эта копия может быть старше данных, которые это устройство синхронизировало последними, или её возраст нельзя проверить. Восстановление может вернуть старые данные и заменить более новые на этом устройстве. Всё равно восстановить?",
      restoreOlderBackupAccept: "Всё равно восстановить",
      uploadOverBackupPrompt:
        "На сервере уже есть зашифрованная резервная копия этого аккаунта, а это устройство ещё не синхронизировалось со своим текущим ключом синхронизации. Загрузка заменит серверную копию данными этого устройства. Заменить?",
      uploadOverBackupAccept: "Заменить копию на сервере",
      withdrawalTitle: "Право на отказ и возврат средств (ЕС/ЕЭЗ)",
      withdrawalBody:
        "Если Вы покупаете план Ovumcy Cloud как потребитель в ЕС или ЕЭЗ, у Вас есть 14 дней, чтобы отказаться от договора без объяснения причин. Доступ к облаку открывается сразу по Вашему запросу, поэтому право на отказ прекращается, как только услуга оказана полностью; при отказе раньше Вы платите только за уже использованную часть. Чтобы отказаться или запросить возврат, напишите на support@ovumcy.app.",
      offerDismissLabel: "Скрыть это предложение",
      offerPromoEyebrow: "Предложение",
      offerAnnouncementEyebrow: "Новости",
      disconnectPrompt:
        "Отключить это устройство от сессии сервера синхронизации? Локальные зашифрованные ключи останутся на устройстве.",
      disconnectPromptManaged:
        "Отключить это устройство от сессии сервера синхронизации? Локальные зашифрованные ключи останутся на устройстве, но ключи доступа партнёра будут удалены: для доступа партнёра на этом устройстве, в том числе принятого как гость, понадобится новое приглашение. Партнёр, которого Вы пригласили, по-прежнему сможет читать последнюю переданную копию. Если Вы этого не хотите, сначала отзовите доступ.",
      disconnectDeviceAuthPrompt:
        "Подтвердите защитой устройства отключение этого устройства от сервера синхронизации.",
      deleteAccountLabel: "Удалить аккаунт",
      deleteAccountPrompt:
        "Безвозвратно удалить Ваш аккаунт и все его данные с сервера? Дневник, настройки и ключи синхронизации на этом устройстве тоже будут удалены. Это действие нельзя отменить. Если хотите сохранить записи, сначала экспортируйте резервную копию.",
      deleteAccountAccept: "Удалить аккаунт",
      deleteAccountMaybeDeletedPrompt:
        "Возможно, Ваш аккаунт уже удалён. Удалить данные на этом устройстве?",
      deleteAccountMaybeDeletedAccept: "Удалить данные на устройстве",
      deleteAccountDeviceAuthPrompt:
        "Подтвердите защитой устройства безвозвратное удаление Вашего аккаунта.",
      deleteAccountSubscriptionWarningTitle: "Подписка продолжит списывать средства",
      deleteAccountSubscriptionWarningMessage:
        "Удаление аккаунта НЕ отменяет активную подписку Ovumcy Cloud. Если Вы оформили её через магазин приложений или сайт, отмените её там — иначе списания могут продолжиться. Подтверждайте ниже, только если Вы это понимаете и всё равно хотите безвозвратно удалить аккаунт.",
      deleteAccountSubscriptionWarningAccept: "Понимаю, всё равно удалить",
      deleteAccountBillingUnknownWarningTitle:
        "Не удалось подтвердить статус Вашей подписки",
      deleteAccountBillingUnknownWarningMessage:
        "Ovumcy не смог проверить, есть ли у Вас активная подписка Ovumcy Cloud. Удаление аккаунта НЕ отменяет подписку. Если Вы оформили её через магазин приложений или сайт, проверьте и отмените её там — иначе списания могут продолжиться. Подтверждайте ниже, только если Вы это понимаете и всё равно хотите безвозвратно удалить аккаунт.",
      recoveryTitle: "Фраза восстановления для этого устройства",
      recoveryHint:
        "Запишите все 12 слов точно и храните их офлайн. Если Вы потеряете все устройства и эту фразу, синхронизированные данные восстановить нельзя.",
      recoveryNotice:
        "Этот экран показывает фразу восстановления только когда Вы подготавливаете или пересоздаёте локальные ключи синхронизации.",
      recoveryShownOnce: "Показывается только один раз после генерации.",
      recoveryCodeTitle: "Код восстановления аккаунта",
      recoveryCodeHint:
        "Сохраните этот код в надёжном месте. Он показывается только один раз и позволяет сбросить пароль Вашего аккаунта синхронизации, если Вы его забудете.",
      recoveryKitTitle: "Сохраните ID аккаунта и код восстановления",
      recoveryKitHint:
        "Сохраните оба в надёжном месте. Вход выполняется по ID аккаунта и паролю, а код восстановления нужен, чтобы сбросить забытый пароль. Код восстановления показывается только один раз.",
      recoveryKitAccountIdLabel: "ID аккаунта",
      recoveryExportLabel: "Экспортировать как текст",
      prepareLabel: "Создать фразу восстановления",
      regenerateLabel: "Создать новую фразу восстановления",
      regeneratePrompt:
        "Вместе с новой фразой восстановления на этом устройстве появятся новые ключи синхронизации. Прежние зашифрованные резервные копии новой фразой не открыть. Сразу после этого выполните синхронизацию, чтобы на сервере была копия, которую открывает новая фраза. Продолжить?",
      regenerateAccept: "Создать новую фразу",
      regenerateDeviceAuthPrompt:
        "Подтвердите защитой устройства создание новой фразы восстановления для этого устройства.",
      discardChangesLabel: "Уйти без сохранения",
      saveBeforeLeaveLabel: "Сохранить и выйти",
      keepEditingLabel: "Остаться",
      unsavedPrompt:
        "Есть несохранённые изменения в резервной копии и синхронизации. Сохранить их перед выходом с экрана?",
      prepared: "Фраза восстановления создана для этого устройства.",
      regenerated: "Для этого устройства создана новая фраза восстановления.",
      connected: "Это устройство подключено к серверу синхронизации.",
      connectedNoPlan:
        "Аккаунт Ovumcy Cloud подключён. Синхронизация включится, когда у аккаунта появится активный план.",
      recovered: "Доступ к синхронизации восстановлен на этом устройстве.",
      uploaded: "Зашифрованная резервная копия отправлена на сервер синхронизации.",
      restored: "Зашифрованная резервная копия восстановлена с сервера синхронизации.",
      restoredLeftOutTemplate: "Повреждённых записей пропущено: %d",
      disconnected: "Сессия сервера синхронизации удалена с этого устройства.",
      disconnectedRemoteUnconfirmed:
        "Выход на этом устройстве выполнен. Сервер не подтвердил выход, поэтому сессия на сервере закончится, когда истечёт её срок.",
      syncNotIncluded:
        "Ваш план Ovumcy Cloud не включает облачную синхронизацию, поэтому выгрузка и восстановление недоступны. Ваши данные остаются на этом устройстве.",
      deleted: "Аккаунт удалён. Возврат к первоначальной настройке.",
      errors: {
        loginRequired: "Имя для входа обязательно.",
        accountIdInvalid: "Введите 16-символьный ID аккаунта (буквы a-f и цифры).",
        passwordRequired: "Пароль обязателен.",
        passwordTooShort: "Пароль должен содержать не менее 12 символов.",
        deviceLabelRequired: "Название устройства обязательно.",
        endpointRequired: "Введите адрес сервера синхронизации.",
        invalidEndpoint: "Введите корректный адрес сервера, IP-адрес или полный URL.",
        unsupportedScheme:
          "Поддерживаются только https и разрешённые адреса http в локальной сети.",
        insecurePublicHttp: "Публичные серверы синхронизации должны использовать https.",
        cleartextNotPermitted: "На Android и iPhone сервер синхронизации должен работать по https.",
        appUpdateRequired:
          "Обновите Ovumcy, чтобы продолжить синхронизацию. Эта версия больше не может безопасно подключаться к Ovumcy Cloud.",
        invalidRegistrationInput:
          "Выберите другой пароль: этот распространённый либо содержит название приложения или имя для входа. На своём сервере проверьте также, что имя для входа корректно.",
        registrationFailed: "Не удалось создать аккаунт синхронизации с этими данными.",
        registrationUnconfirmed:
          "Ответ сервера не пришёл, поэтому аккаунт мог уже появиться. Войдите с тем же логином и паролем. Затем создайте новый код восстановления: «Дополнительно», «Безопасность аккаунта». Если войти не получится, создайте аккаунт ещё раз.",
        managedRegistrationUnconfirmed:
          "Ответ сервера не пришёл, поэтому Вы не получили ID аккаунта. Аккаунт мог появиться, но без этого ID им нельзя пользоваться. Создайте аккаунт ещё раз. Дневник на этом телефоне не изменился.",
        invalidCredentials: "Неверное имя для входа или пароль.",
        recoveryPhraseRequired: "Фраза восстановления обязательна.",
        invalidRecoveryPhrase:
          "Введите точную фразу восстановления из 12 слов.",
        recoveryNotAvailable:
          "Этот сервер синхронизации не поддерживает восстановление по фразе.",
        recoveryPackageNotFound:
          "Для этого аккаунта ещё не сохранён пакет восстановления.",
        tooManyDevices:
          "Для этого аккаунта уже достигнут лимит устройств. На устройстве, которое ещё подключено, откройте «Резервная копия и синхронизация» и удалите неиспользуемое устройство, чтобы освободить место.",
        syncNotPrepared: "Сначала подготовьте зашифрованную синхронизацию на этом устройстве.",
        signInSuperseded:
          "Ваши ключи или подключение изменились во время входа. Войдите ещё раз.",
        restoreIncomplete:
          "Последнее восстановление не завершилось, поэтому данные на этом устройстве могут быть неполными. Восстановите резервную копию ещё раз перед отправкой.",
        notConnected: "Сначала подключите это устройство к серверу синхронизации.",
        recoveryKeyChangedElsewhere:
          "На этом устройстве нет текущей фразы восстановления Вашего аккаунта, поэтому ничего не отправлено. Возможно, фразу сменили здесь или на другом устройстве. Введите текущую фразу ниже. Дневник на этом устройстве останется без изменений.",
        recoveryKeyRotationConflict:
          "Фразу восстановления уже сменили в другом месте (на другом устройстве или прежней, так и не подтверждённой сменой здесь), поэтому эта смена не сохранена, а показанная сейчас фраза так и не стала активной. Введите ниже фразу из той смены. После этого её можно будет сменить здесь.",
        blobNotFound:
          "На этом сервере ещё нет зашифрованной резервной копии.",
        recoveryKeyReplacedOnServer:
          "Другое устройство заменило ключ восстановления аккаунта на Вашем сервере синхронизации, и ключ на этом устройстве больше не подходит. Введите ниже текущую фразу восстановления аккаунта. Дневник на этом устройстве останется без изменений.",
        rekeyServerUnsupported:
          "Ваш сервер синхронизации слишком старый, чтобы безопасно заменить ключ восстановления аккаунта, поэтому ничего не отправлено и резервная копия не изменилась. Обновите сервер синхронизации или введите ниже текущую фразу восстановления аккаунта.",
        remoteBackupChanged:
          "Резервную копию на сервере изменило другое устройство. При восстановлении она заменит данные на этом устройстве, и всё, что Вы записали здесь после последней синхронизации, пропадёт. Чтобы сохранить дни, записанные только здесь, сначала экспортируйте их в JSON в настройках. Затем восстановите копию, импортируйте файл и загрузите снова.",
        invalidPayload:
          "Не удалось прочитать зашифрованную резервную копию, полученную с сервера.",
        backupFromNewerApp:
          "Эта резервная копия создана более новой версией приложения. Обновите приложение и восстановите снова. На этом устройстве ничего не изменилось.",
        networkFailed: "Сейчас не удаётся связаться с сервером синхронизации.",
        recoveryExportUnavailable:
          "Сейчас это устройство не может экспортировать фразу восстановления.",
        recoveryExportFailed:
          "Сейчас не удалось экспортировать фразу восстановления. Попробуйте ещё раз.",
        deviceAuthUnavailable:
          "Чтобы продолжить, настройте блокировку экрана или биометрию на устройстве.",
        deviceAuthUnavailableRecreateKeys:
          "Перед пересозданием локальных ключей синхронизации настройте блокировку экрана или биометрию на устройстве.",
        deviceAuthUnavailableRestore:
          "Перед восстановлением данных с сервера синхронизации настройте блокировку экрана или биометрию на устройстве.",
        deviceAuthUnavailableDisconnect:
          "Перед отключением устройства от сервера синхронизации настройте блокировку экрана или биометрию на устройстве.",
        deviceAuthUnavailableDeleteAccount:
          "Перед удалением аккаунта настройте блокировку экрана или биометрию на устройстве.",
        deviceAuthFailed:
          "Сейчас не удалось подтвердить защиту устройства. Попробуйте ещё раз.",
        saveFailed:
          "Сейчас не удалось подготовить зашифрованную синхронизацию. Попробуйте ещё раз.",
        syncFailed:
          "Сейчас не удалось отправить зашифрованную резервную копию. Попробуйте ещё раз.",
        staleGeneration:
          "Резервная копия на сервере новее этой загрузки. Проверьте, что дата и время на этом устройстве указаны верно, и попробуйте ещё раз.",
        invalidBlob:
          "Сервер не принял эту резервную копию. Проверьте, что дата и время на этом устройстве указаны верно, и попробуйте ещё раз.",
        consentRequired:
          "Для синхронизации нужно Ваше согласие на передачу данных в это место назначения. Примите уведомление о передаче данных, когда оно появится, и попробуйте ещё раз.",
        restoreFailed:
          "Сейчас не удалось восстановить зашифрованную резервную копию. Попробуйте ещё раз.",
        deleteAccountFailed:
          "Сейчас не удалось удалить аккаунт. Ничего не изменилось. Попробуйте ещё раз.",
        deleteAccountCleanupUnavailable:
          "Удаление безопасно остановлено. Сервер сейчас не может подтвердить, что синхронизированные данные тоже будут удалены. Аккаунт и данные не изменились. Попробуйте позже.",
        deleteAccountServerErased:
          "Аккаунт Ovumcy Cloud удалён, но данные на этом устройстве очищены не полностью. Повторите попытку, чтобы завершить очистку этого устройства.",
        registrationDisabled:
          "Этот сервер синхронизации не принимает новые аккаунты. Войдите в существующий аккаунт.",
        loginInvalidLength:
          "Имя для входа должно содержать от 3 до 254 символов.",
        passwordTooLong:
          "Пароль слишком длинный: не более 72 латинских символов; кириллица и эмодзи занимают больше места.",
        deviceLabelInvalidLength:
          "Название устройства должно содержать от 2 до 64 латинских символов; кириллица и эмодзи занимают больше места.",
        backupTooLarge:
          "Зашифрованная резервная копия больше, чем принимает этот сервер синхронизации. Ничего не отправлено.",
        serverBusy:
          "Сервер синхронизации сейчас перегружен. Ничего не изменено. Повторите попытку позже.",
        retryInSeconds:
          "Повторите через %s с.",
      },
    },
    symptoms: {
      title: "Пользовательские симптомы",
      subtitle: "Создавайте короткие приватные названия для повторяющихся состояний, которые хотите отмечать.",
      name: "Название симптома",
      namePlaceholder: "Введите название симптома",
      nameHint: "Используйте не более 40 символов. Для длинных деталей используйте заметки.",
      icon: "Иконка",
      add: "Добавить симптом",
      save: "Сохранить симптом",
      hide: "Скрыть",
      restore: "Восстановить",
      activeHeading: "Видно в новых записях",
      activeHint: "Активные пользовательские симптомы появляются на панели и в календаре.",
      activeItem: "Видно в новых записях",
      archivedHeading: "Скрыто из новых записей",
      archivedHint: "Старые записи сохранят их. Восстановите симптом, когда захотите вернуть его в список выбора.",
      archivedItem: "Скрыто из новых записей",
      archivedBadge: "Скрыто",
      empty: "Пока нет пользовательских симптомов. Добавьте один выше, чтобы он появился в новых записях.",
      emptyActive:
        "Сейчас нет видимых пользовательских симптомов. Восстановите один ниже или добавьте новый выше.",
      created: "Пользовательский симптом добавлен.",
      updated: "Пользовательский симптом обновлён.",
      archived: "Пользовательский симптом скрыт.",
      restored: "Пользовательский симптом восстановлен.",
      errors: {
        labelRequired: "Название обязательно.",
        labelTooLong:
          "Используйте не более 40 символов. Для длинных деталей используйте заметки.",
        labelInvalidCharacters:
          "Используйте только обычный текст. Угловые скобки и управляющие символы запрещены.",
        duplicateLabel: "Такое название уже есть в Вашем списке.",
        catalogFull: "Своих симптомов уже 200, это предел.",
        saveFailed: "Сейчас не удалось сохранить симптом. Попробуйте ещё раз.",
        notFound: "Этот симптом больше не найден. Перезагрузите настройки и попробуйте снова.",
      },
    },
    export: {
      title: "Экспорт данных",
      subtitle:
        "Создайте локальную резервную копию или удобную для врача таблицу по записанным дням.",
      storageHint:
        "Экспорт включает только вручную записанные данные. Прогнозы не включаются.",
      sensitiveHint:
        "Экспортированные файлы чувствительны. Сохраняйте и отправляйте их только туда, где доверяете устройству или получателю.",
      pdfCloudOnlyHint:
        "PDF-экспорт входит в план Ovumcy Cloud. CSV и JSON по-прежнему доступны локально на этом устройстве.",
      pdfPlanHint:
        "Для этого аккаунта Ovumcy Cloud нужен активный план, чтобы открыть PDF-экспорт.",
      pdfScopeHint:
        "PDF охватывает не весь выбранный период, если записей много: завершённых циклов — не больше %d последних, тестов на беременность — не больше %d последних.",
      noData:
        "Пока нет записанных дней. После записей на панели или в календаре экспорт станет доступен здесь.",
      presetLabel: "Период",
      presetAll: "За всё время",
      preset30: "30 дней",
      preset90: "90 дней",
      preset365: "365 дней",
      fromLabel: "Дата начала",
      toLabel: "Дата конца",
      datePlaceholder: "ГГГГ-ММ-ДД",
      summaryTotalTemplate: "Всего записей: %d",
      summaryRangeTemplate: "Диапазон дат: %s — %s",
      summaryRangeEmpty: "Диапазон дат: -",
      csvAction: "Экспорт CSV",
      jsonAction: "Экспорт JSON",
      pdfAction: "Экспорт PDF",
      csvStatus: "CSV-экспорт готов.",
      jsonStatus:
        "JSON-копия готова. Проверьте, что файл сохранился, прежде чем на него полагаться.",
      pdfStatus: "PDF-отчёт готов.",
      includeCyclesLabel: "Добавить сводки по распознанным циклам",
      includeCyclesHint:
        "Добавляет каждый завершённый цикл — так, как его описывают проверка подъёма температуры и Ваши записи, — в файл JSON и отдельным файлом CSV. Без прогнозов.",
      cyclesAction: "Сводки циклов в CSV",
      cyclesStatus: "CSV со сводками циклов готов.",
      errors: {
        invalidFromDate: "Введите корректную начальную дату.",
        invalidToDate: "Введите корректную конечную дату.",
        invalidRange: "Дата окончания должна быть не раньше даты начала.",
        pdfLocked:
          "PDF-экспорт доступен только при активном плане Ovumcy Cloud.",
        exportFailed: "Не удалось подготовить экспорт. Попробуйте ещё раз.",
        deliveryUnavailable:
          "Это устройство сейчас не может открыть экспорт. Попробуйте из поддерживаемого браузера или на устройстве, которое умеет сохранять и отправлять файлы.",
        deliveryFailed:
          "Файл был подготовлен, но скачать или отправить его не удалось. Попробуйте ещё раз.",
      },
    },
    import: {
      title: "Восстановить из резервной копии",
      subtitle:
        "Импортируйте JSON-экспорт из этого приложения или с сайта Ovumcy. Добавляются дни, которых у Вас ещё нет. Дни, которые Ovumcy заполнил сам, заменяются днями из файла. То, что записали Вы, не перезаписывается и не удаляется.",
      pickAction: "Выбрать файл экспорта",
      previewTitle: "Готово к восстановлению",
      previewCreatedTemplate: "Копия создана: %s",
      previewRangeTemplate: "Диапазон копии: %s — %s",
      previewTotalTemplate: "Записей в копии: %d",
      previewAddTemplate: "Дней для восстановления: %d",
      previewSkipTemplate: "Дней уже есть на устройстве (останутся без изменений): %d",
      previewRejectTemplate: "Записей невозможно импортировать: %d",
      previewUnrecognizedTemplate: "Дней, где часть данных не распознана и не перенесена: %d",
      previewSymptomsTemplate: "Новых пользовательских симптомов: %d",
      previewPregnanciesTemplate: "Новых записей о беременности: %d",
      previewKickSessionsTemplate: "Новых сессий подсчёта шевелений: %d",
      previewContractionSessionsTemplate: "Новых сессий схваток: %d",
      previewPostpartumRecordsTemplate: "Новых послеродовых записей: %d",
      previewScreeningResponsesTemplate: "Новых проверок: %d",
      previewScreeningResponsesSkippedTemplate:
        "Пропущено проверок (повторы или не читаются): %d",
      previewStartsLeftOutTemplate:
        "Пропущено начал месячных, потому что на этом устройстве есть своя запись за этот день или эти месячные: %d",
      previewRecordsLeftOutTemplate:
        "Пропущено записей о беременности, послеродовом периоде и таймерах (не читаются, или текущая запись такого вида уже есть): %d",
      previewProfileRestore:
        "Настройки цикла из копии будут применены — на этом устройстве ещё стандартные настройки.",
      previewProfileKept: "Ваши текущие настройки останутся без изменений.",
      previewSettingsOffered:
        "В этой копии есть настройки, которые не будут применены, потому что это устройство уже настроено.",
      previewSettingsOptIn:
        "Также взять настройки из копии (цикл, цель, отслеживаемые поля, оформление) там, где на этом устройстве ещё стандартные значения",
      previewSettingsTaken:
        "Настройки, которые здесь ещё стандартные, будут взяты из копии. То, что Вы задали сами, останется, как и начало последних месячных, блокировка приложения и защита экрана.",
      previewCrisisContactTemplate: "Будет добавлен контакт для поддержки: %s",
      successSettingsNote:
        "Настройки из копии применены там, где на этом устройстве были стандартные значения.",
      previewSymptomsOverLimitTemplate:
        "Свои симптомы не добавлены — список симптомов заполнен: %d",
      previewRemindersOptIn:
        "Также включить напоминания из этой копии",
      previewChanged:
        "С момента предпросмотра на устройстве что-то изменилось. Проверьте обновлённые цифры и подтвердите снова.",
      previewNothingNew: "Всё из этой копии уже есть на этом устройстве.",
      previewNothingToAdd: "Из этой копии нечего добавить.",
      confirmAction: "Восстановить сейчас",
      cancelAction: "Отмена",
      applyingLabel: "Восстановление...",
      successTemplate: "Восстановлено дней: %d (уже было: %d, отклонено: %d).",
      successTemplateOne: "Восстановлено дней: %d (уже было: %d, отклонено: %d).",
      successProfileNote: "Настройки цикла восстановлены из копии.",
      errors: {
        malformed:
          "Не удалось прочитать этот файл как резервную копию. Выберите неизменённый JSON-экспорт, созданный в Ovumcy.",
        unrecognizedFormat: "Этот файл не является допустимым экспортом Ovumcy.",
        newerVersion:
          "Эта копия сделана более новой версией Ovumcy. Обновите приложение и попробуйте снова.",
        tooLarge: "Этот файл слишком большой для импорта.",
        pickUnavailable: "Выбор файлов сейчас недоступен на этом устройстве.",
        readFailed: "Не удалось прочитать выбранный файл. Попробуйте ещё раз.",
        importInterrupted:
          "Восстановление прервалось. Часть записей могла уже добавиться. Восстановите тот же файл ещё раз, чтобы добавить остальное: дважды ничего не добавится.",
        importFailed: "Не удалось восстановить данные. Попробуйте снова.",
      },
    },
    danger: {
      title: "Опасная зона",
      subtitle:
        "Закрытие приложения не очищает локальные данные. Используйте это только если хотите удалить локальные данные о здоровье с устройства.",
      clearTitle: "Очистить все локальные данные",
      clearSubtitle:
        "Удаляет первоначальную настройку, настройки профиля, дневные записи, записи о беременности и послеродовом периоде, проверки, пользовательские симптомы, локальное состояние экспорта, ключи синхронизации и фразу восстановления, затем возвращает приложение к первоначальной настройке.",
      confirmationLabel: "Введите CLEAR для подтверждения",
      confirmationPlaceholder: "CLEAR",
      confirmationHint:
        "Это действие нельзя отменить из приложения. Сначала экспортируйте резервную копию, если хотите сохранить записи. Копия на сервере синхронизации останется, но открыть её сможет только записанная Вами фраза восстановления. Партнёр, которого Вы пригласили, по-прежнему сможет читать последнюю переданную копию. Если Вы этого не хотите, сначала отзовите доступ.",
      deviceAuthPrompt:
        "Подтвердите защитой устройства удаление локальных данных с этого устройства.",
      action: "Очистить локальные данные",
      success: "Локальные данные очищены. Возвращаемся к первоначальной настройке.",
      invalidConfirmation: "Введите CLEAR точно, чтобы подтвердить удаление локальных данных.",
      deviceAuthUnavailable:
        "Перед очисткой локальных данных настройте блокировку экрана или биометрию на устройстве.",
      deviceAuthFailed:
        "Сейчас не удалось подтвердить защиту устройства. Попробуйте ещё раз.",
      failed:
        "Сейчас не удалось очистить локальные данные. Попробуйте ещё раз.",
    },
    status: {
      cycleSaved: "Настройки цикла сохранены. Прогнозы обновлены.",
      cycleSavedStartFromLoggedDays:
        "Настройки цикла сохранены. Начало последних месячных взято из отмеченных дней, поэтому оно отличается от введённой даты.",
      trackingSaved: "Дополнительное отслеживание обновлено для панели и календаря.",
      invalidLastPeriodStart:
        "Введите дату начала последних месячных за последний год, не в будущем.",
      spottingLastPeriodStart:
        "Этот день отмечен как мажущие выделения, поэтому не может начать месячные. Сначала измените день в календаре.",
      saveFailed: "Не удалось сохранить настройки. Попробуйте ещё раз.",
    },
    premiumLock: {
      eyebrowLabel: "Премиум",
      ctaLabel: "Открыть Ovumcy Cloud",
      pdfExportTitle: "PDF для врача",
    },
  },
  es: {
    title: "Ajustes",
    common: {
      cancelAction: "Cancelar",
      confirmAction: "Confirmar",
      saveChanges: "Guardar cambios",
      daysShort: "d",
      changeDate: "Elegir fecha",
      clearDate: "Borrar fecha",
      notSet: "Sin definir",
      saving: "Guardando...",
    },
    cycle: {
      title: "Parámetros del ciclo",
      subtitle: "Duración del ciclo y del periodo, último periodo y objetivo.",
      decrease: "Reducir: %s",
      increase: "Aumentar: %s",
      cycleLength: "Duración habitual del ciclo",
      periodLength: "Duración del período",
      lastPeriodStart: "Fecha de inicio del último período",
      lastPeriodStartHint:
        "Referencia opcional si tu diario todavía no tiene un inicio de ciclo marcado.",
      errorIncompatible:
        "La duración del período es incompatible con la duración del ciclo. La menstruación no puede ocupar casi todo el ciclo.",
      warningApproximate:
        "Con estos valores no se puede calcular la ovulación con fiabilidad. La predicción será aproximada.",
      infoAdjusted:
        "La duración del período se ajustó automáticamente para que queden al menos 10 días antes del siguiente ciclo.",
      infoPeriodLong:
        "Una duración superior a 8 días puede indicar irregularidades; coméntalo con un profesional de la salud.",
      infoCycleLong:
        "Un ciclo de más de 45 días es menos común; coméntalo con un profesional de la salud.",
      infoCycleShort:
        "Un ciclo de menos de 24 días es menos común; coméntalo con un profesional de la salud.",
      autoPeriodFill: "Autocompletar días de período",
      autoPeriodFillHint:
        "Tras la primera marca se añadirán los demás días del periodo.",
      predictionModeLabel: "Modo de predicción",
      predictionModeHint: "Elige cómo debe mostrar Ovumcy las predicciones de fechas.",
      predictionModeRegular: "Normal",
      predictionModeRegularHint:
        "Muestra la vista estándar de predicción según tus ajustes del ciclo y tu historial.",
      predictionModeIrregular: "Irregular",
      predictionModeIrregularHint:
        "Mantén visibles las predicciones, pero léelas como una guía aproximada.",
      predictionModeFactsOnly: "Solo hechos",
      predictionModeFactsOnlyHint:
        "Desactiva las predicciones de fechas y muestra solo hechos registrados y marcadores guardados.",
      save: "Guardar cambios",
    },
    ageGroup: {
      title: "Grupo de edad",
      hint: "Opcional. Se guarda con tu perfil; las predicciones usan solo tu propio historial de ciclos.",
      unspecified: "Prefiero no decirlo",
      under40: "Menos de 40",
      age40to45: "40-44",
      age45plus: "45+",
    },
    goal: {
      title: "Objetivo de uso",
      hint: "Opcional. Esto cambia cómo se explican los días fértiles en la UI. No cambia el algoritmo.",
      avoid: "Evitar embarazo",
      trying: "Intentar concebir",
      health: "Seguir mi salud",
    },
    tracking: {
      title: "Seguimiento adicional",
      subtitle:
        "Elige campos extra para el registro diario. Los valores guardados siguen en tu historial privado.",
      trackBBT: "Mostrar campo de TCB",
      trackBBTHint:
        "Muestra un campo de temperatura basal en el panel y en el calendario.",
      trackBBTStateOn: "Actualmente visible en el panel y en el editor diario del calendario.",
      trackBBTStateOff: "Actualmente oculto de las nuevas entradas del panel y del calendario.",
      trackBBTDetails: "Mostrar detalles de la medición de temperatura",
      trackBBTDetailsHint:
        "Añade junto a la temperatura la hora de la medición, el lugar donde se midió y una marca de termómetro nuevo. Se muestra mientras el campo TCB está activado.",
      trackBBTDetailsStateOn: "Actualmente visible junto a la temperatura en el editor del día.",
      trackBBTDetailsStateOff: "Actualmente oculto. Los detalles ya guardados se conservan.",
      trackCervicalMucus: "Mostrar campo de moco cervical",
      trackCervicalMucusHint:
        "Muestra opciones de moco cervical en el panel y en el calendario.",
      trackCervicalMucusStateOn:
        "Actualmente visible en el panel y en el editor diario del calendario.",
      trackCervicalMucusStateOff:
        "Actualmente oculto de las nuevas entradas del panel y del calendario.",
      trackLHTest: "Mostrar campo de test LH",
      trackLHTestHint:
        "Muestra opciones de test LH en el panel y en el calendario.",
      trackLHTestStateOn:
        "Actualmente visible en el panel y en el editor diario del calendario.",
      trackLHTestStateOff:
        "Actualmente oculto. Los resultados LH ya guardados se conservan.",
      hideSexChip: "Mostrar sección de intimidad",
      hideSexChipHint:
        "Muestra la sección de intimidad en nuevas entradas del panel y del calendario.",
      hideSexChipStateOn:
        "Actualmente visible en el panel y en el editor diario del calendario.",
      hideSexChipStateOff:
        "Actualmente oculta en el panel y en el editor diario del calendario.",
      hideNotes: "Mostrar sección de notas",
      hideNotesHint:
        "Oculta las notas en el panel y en las entradas del calendario sin borrar las notas guardadas.",
      hideNotesStateOn:
        "Actualmente visible en el panel y en el editor diario del calendario.",
      hideNotesStateOff:
        "Actualmente oculta en el panel y en el editor diario del calendario.",
      showHistoricalPhases: "Mostrar ventanas fértiles de ciclos pasados",
      showHistoricalPhasesHint:
        "Muestra la ovulación, el pico de fertilidad y los marcadores prefértiles en los ciclos pasados completados del calendario, según los inicios de ciclo registrados.",
      showHistoricalPhasesStateOn:
        "Actualmente se muestra en los meses pasados del calendario.",
      showHistoricalPhasesStateOff:
        "Actualmente oculto; solo los próximos ciclos previstos muestran ventanas fértiles.",
      hideCycleFactors: "Mostrar factores del ciclo",
      hideCycleFactorsHint:
        "Añade etiquetas de factores del ciclo (estrés, enfermedad, viaje, ...) al panel y a las entradas del calendario sin borrar las etiquetas guardadas.",
      hideCycleFactorsStateOn:
        "Actualmente visible en el panel y en el editor diario del calendario.",
      hideCycleFactorsStateOff:
        "Actualmente oculto en el panel y en el editor diario del calendario.",
      temperatureUnit: "Unidad de TCB",
      temperatureUnitHint: "Se usa cuando el campo de TCB está visible.",
      temperatureUnitCelsius: "Celsius",
      temperatureUnitFahrenheit: "Fahrenheit",
      save: "Guardar seguimiento",
    },
    reminders: {
      title: "Recordatorios",
      subtitle:
        "Programa recordatorios en este dispositivo. Funcionan sin cuenta ni plan.",
      localOnlyHint:
        "Los recordatorios del dispositivo se quedan solo en este dispositivo. No envían tus datos de salud a un servidor.",
      timeLabel: "Hora del recordatorio",
      timeHint:
        "Se usa para el recordatorio diario y para los próximos recordatorios del ciclo programados en este dispositivo.",
      leadDaysLabel: "Antelación del recordatorio (días)",
      leadDaysHint:
        "Con cuántos días de antelación este dispositivo programa el recordatorio antes de la ventana de período prevista (0–14). El valor 0 te recuerda el mismo día.",
      dailyLog: "Recuérdame registrar hoy",
      dailyLogHint:
        "Programa un recordatorio diario para abrir Ovumcy y actualizar la entrada de hoy.",
      dailyLogStateOn:
        "Hay un recordatorio diario del dispositivo activado.",
      dailyLogStateOff:
        "No hay recordatorio diario de registro programado.",
      upcomingPeriod: "Recuérdame antes de la próxima ventana del período",
      upcomingPeriodHint:
        "Programa un recordatorio local antes de la próxima ventana de período prevista cuando haya predicciones disponibles.",
      upcomingPeriodStateOn:
        "Un recordatorio antes del próximo período está activado.",
      upcomingPeriodStateOff:
        "No hay recordatorio antes del próximo período programado.",
      fertileWindow: "Recuérdame antes de la ventana fértil",
      fertileWindowHint:
        "Programa un recordatorio local antes de la próxima ventana fértil prevista cuando haya predicciones disponibles.",
      fertileWindowStateOn:
        "Un recordatorio antes de la ventana fértil está activado.",
      fertileWindowStateOff:
        "No hay recordatorio antes de la ventana fértil programado.",
      statusOn: "Activado",
      statusOff: "Desactivado",
      cycleDay: {
        title: "Recordatorios por día del ciclo",
        hint: "Recibe un recordatorio en un día elegido del ciclo en curso, a una hora elegida. Se omite cuando las predicciones están en pausa o el ciclo se retrasa.",
        empty: "Aún no hay recordatorios por día del ciclo.",
        add: "Añadir un recordatorio por día del ciclo",
        limitReached: "Puedes tener hasta 10 recordatorios por día del ciclo.",
        ruleHeading: "Recordatorio",
        dayLabel: "Día del ciclo (1–90)",
        hourLabel: "Hora (0–23)",
        labelLabel: "Etiqueta (opcional)",
        labelHint:
          "Una nota para ti. Se queda en la app salvo que actives la opción de abajo.",
        showLabel: "Mostrar la etiqueta en la notificación",
        showLabelHint:
          "Desactivado por defecto. Si lo activas, la etiqueta aparece en la pantalla de bloqueo y en el historial de notificaciones del dispositivo.",
        delete: "Eliminar recordatorio",
      },
      saved: "Los ajustes de recordatorios se actualizaron para este dispositivo.",
      permissionDenied:
        "Permite las notificaciones en los ajustes del dispositivo para recibir recordatorios en este dispositivo.",
      unavailable:
        "Este dispositivo no puede programar recordatorios locales ahora mismo.",
      errors: {
        invalidTime:
          "Usa una hora válida para el recordatorio con formato HH:MM.",
        saveFailed:
          "No se pudieron guardar los ajustes de recordatorios ahora. Inténtalo de nuevo.",
      },
    },
    interface: {
      title: "Interfaz",
      subtitle: "Controla el idioma y la apariencia de la app en este dispositivo.",
      languageLabel: "Idioma",
      languageHint: "Se guarda solo en este dispositivo.",
      previewHint:
        "Idioma y tema se previsualizan al instante. Guarda para conservarlos en este dispositivo.",
      themeLabel: "Tema",
      themeHint: "Se guarda solo en este dispositivo.",
      cycleViewLabel: "Mapa del ciclo",
      cycleViewHint: "Elige cómo muestra el panel tu ciclo.",
      cycleViewRing: "Anillo",
      cycleViewRibbon: "Cinta",
      screenCaptureProtectionLabel: "Proteger capturas de pantalla",
      screenCaptureProtectionHint:
        "Bloquea capturas de pantalla y la vista previa en apps recientes en dispositivos compatibles.",
      screenCaptureProtectionStateOn:
        "Las capturas de pantalla están bloqueadas en dispositivos compatibles.",
      screenCaptureProtectionStateOff:
        "Las capturas y vistas previas de la app se pueden capturar en este dispositivo.",
      discardChanges: "Salir sin guardar",
      save: "Guardar interfaz",
      saveBeforeLeave: "Guardar y salir",
      keepEditing: "Quedarme",
      themeLight: "Claro",
      themeDark: "Oscuro",
      themeSystem: "Sistema",
      firstDayOfWeekLabel: "Primer día de la semana",
      firstDayOfWeekHint:
        "Define con qué día empieza la semana del calendario.",
      firstDayOfWeekSunday: "Domingo",
      firstDayOfWeekMonday: "Lunes",
      saved: "La interfaz se actualizó para este dispositivo.",
      languageSaved: "Idioma actualizado para este dispositivo.",
      themeSaved: "Tema actualizado para este dispositivo.",
      unsavedPrompt:
        "Hay cambios de ajustes sin guardar. ¿Quieres guardarlos antes de salir de ajustes?",
    },
    privacy: {
      title: "Privacidad",
    },
    account: {
      title: "Copia y sync",
      subtitle:
        "Primero protege este dispositivo y luego conecta Ovumcy Cloud o tu propio servidor de sync.",
      backToSettingsLabel: "Volver a ajustes",
      localStepTitle: "1. Proteger este dispositivo",
      localStepHint:
        "Crea una frase de recuperación en este dispositivo. Guárdala fuera de línea por si alguna vez necesitas restaurar tus datos.",
      preparingTitle: "Preparando tu copia protegida...",
      preparingHint:
        "Ovumcy está creando una frase de recuperación en este dispositivo.",
      accountStepTitle: "2. Conectar una cuenta",
      accountStepHintManaged:
        "Inicia sesión aquí con tu cuenta de Ovumcy Cloud. Tus datos de salud siguen sincronizándose aparte como copia cifrada.",
      accountStepHintSelfHosted:
        "Crea o inicia sesión en la cuenta de tu propio servidor de sync.",
      planStepTitle: "3. Plan de Ovumcy Cloud",
      planStepHint:
        "El acceso cloud y la facturación se comprueban por separado. El sync solo se activa cuando esta cuenta tiene un plan activo de Ovumcy Cloud.",
      planSignInFirst:
        "Inicia sesión primero para comprobar el estado de tu plan.",
      planUnknown:
        "Ovumcy está comprobando si esta cuenta cloud tiene un plan activo.",
      planInactive:
        "Esta cuenta cloud ha iniciado sesión, pero el sync cloud sigue bloqueado porque no se encontró un plan activo.",
      planCheckFailed:
        "Ovumcy no pudo confirmar el plan cloud en este momento. Vuelve a intentarlo enseguida.",
      planUnavailable:
        "Tu cuenta de Ovumcy Cloud y la facturación permanecen separadas del almacenamiento de sync cifrado.",
      planActive: "Ovumcy Cloud está activo para esta cuenta.",
      checkPlanAgain: "Comprobar el plan de nuevo",
      advancedSectionLabel: "Avanzado",
      syncStepTitle: "4. Sincronizar esta copia",
      syncStepHintManaged:
        "Cuando esta cuenta cloud tenga un plan activo, aquí podrás subir o restaurar la copia protegida.",
      syncStepHintSelfHosted:
        "Después de iniciar sesión en tu propio servidor, aquí podrás subir o restaurar la copia protegida.",
      syncBlockedNoPlan:
        "El sync cloud sigue bloqueado hasta que esta cuenta tenga un plan activo de Ovumcy Cloud.",
      modeLabel: "Modo de sync",
      modeManaged: "Ovumcy Cloud",
      modeSelfHosted: "Autoalojado",
      managedHint:
        "Ovumcy Cloud guarda tu copia cifrada en nuestro servicio hospedado. Autoalojado mantiene el sync en tu propio servidor.",
      selfHostedHint:
        "Usa un host, IP:puerto o URL completa. El http público se rechaza; localhost y redes privadas sí se permiten.",
      selfHostedHintAndroid:
        "Usa un host, IP:puerto o URL completa. En Android el servidor debe usar https; una dirección privada sin esquema usa https.",
      endpointLabel: "Endpoint del servidor",
      endpointHint: "Solo es necesario para el sync autoalojado.",
      endpointPlaceholder: "sync.example.com o 192.168.1.20:8080",
      deviceLabel: "Etiqueta del dispositivo",
      deviceHint:
        "Más tarde aparecerá en las listas de dispositivos conectados y en los flujos de recuperación cifrada.",
      devicePlaceholder: "Introduce el nombre del dispositivo",
      stateLabel: "Estado de la frase de recuperación",
      stateReady: "Este dispositivo ya tiene una frase de recuperación.",
      stateMissing: "Este dispositivo todavía no tiene una frase de recuperación.",
      connectionLabel: "Sesión de la cuenta",
      connectionReady: "Este dispositivo ya inició sesión en una cuenta de sync.",
      connectionMissing: "Este dispositivo todavía no ha iniciado sesión en una cuenta de sync.",
      lastSyncLabel: "Último sync",
      lastSyncNever: "Todavía no se ha sincronizado.",
      modeRowLabel: "Destino",
      endpointRowLabel: "Servidor",
      encryptionRowLabel: "Protección del dispositivo",
      encryptionReady: "Los materiales de recuperación se guardan solo en este dispositivo.",
      encryptionMissing: "Todavía no se ha creado una frase de recuperación en este dispositivo.",
      loginLabel: "Correo o usuario",
      loginPlaceholder: "owner@example.com",
      managedLoginLabel: "ID de cuenta",
      managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
      managedLoginHint: "Solo para iniciar sesión. Para crear una cuenta basta una contraseña: el ID de cuenta se genera y se te muestra.",
      passwordLabel: "Contraseña",
      passwordPlaceholder: "Introduce la contraseña",
      recoveryImportTitle: "Restaurar acceso con una frase de recuperación",
      recoveryImportHint:
        "Úsalo cuando este dispositivo ya no tenga claves locales de sync, pero todavía conserves la contraseña de la cuenta y la frase de recuperación de 12 palabras.",
      recoveryPhraseInputLabel: "Frase de recuperación",
      recoveryPhraseInputPlaceholder: "doce palabras separadas por espacios",
      recoveryPhraseInputHint:
        "Introduce exactamente las 12 palabras que protegen tu clave maestra de sync.",
      recoverAccessLabel: "Restaurar acceso",
      registerLabel: "Crear cuenta",
      loginActionLabel: "Iniciar sesión",
      syncNowLabel: "Sincronizar ahora",
      restoreLabel: "Restaurar desde el servidor",
      disconnectLabel: "Desconectar",
      restorePrompt:
        "¿Restaurar la instantánea cifrada desde el servidor y sustituir los datos locales actuales de este dispositivo? Se pierde lo que esté registrado solo en este dispositivo.",
      restoreAccept: "Restaurar instantánea",
      restoreDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para restaurar datos cifrados desde el servidor de sync.",
      syncTargetChangePrompt:
        "Cambiar el modo de sincronización o el servidor elimina las claves de sincronización de este dispositivo y cierra la sesión. Tus datos se quedan en este dispositivo y tu frase de recuperación aún puede restaurar la copia anterior. La pareja que invitaste aún puede leer la última copia compartida hasta que revoques su acceso. ¿Continuar?",
      syncTargetChangeAccept:
        "Cambiar y eliminar claves",
      syncTargetChangeDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para eliminar las claves de sincronización de este dispositivo.",
      accountChangePrompt:
        "La clave de sincronización de este dispositivo pertenece a la cuenta con la que se sincronizó por última vez. Iniciar sesión en otra cuenta, o crear una nueva, reemplaza esta clave y su frase de recuperación en este dispositivo. ¿Continuar?",
      accountChangeAccept:
        "Continuar",
      accountChangeDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para iniciar sesión con la clave de sincronización de este dispositivo.",
      restoreOlderBackupPrompt:
        "Esta copia puede ser más antigua que los datos que este dispositivo sincronizó por última vez, o no se puede comprobar su antigüedad. Restaurarla puede traer de vuelta datos antiguos y sustituir datos más recientes de este dispositivo. ¿Restaurarla de todos modos?",
      restoreOlderBackupAccept: "Restaurar de todos modos",
      uploadOverBackupPrompt:
        "Esta cuenta ya tiene una copia de respaldo cifrada en el servidor, pero este dispositivo aún no ha sincronizado con su clave de sincronización actual. Subir ahora sustituirá esa copia del servidor por los datos de este dispositivo. ¿Sustituirla?",
      uploadOverBackupAccept: "Sustituir copia del servidor",
      withdrawalTitle: "Derecho de desistimiento y reembolsos (UE/EEE)",
      withdrawalBody:
        "Si compras un plan de Ovumcy Cloud como consumidor en la UE o el EEE, dispones de 14 días para desistir sin dar explicaciones. El acceso a la nube comienza de inmediato a petición tuya, por lo que el derecho de desistimiento se extingue una vez prestado el servicio por completo; si desistes antes, solo pagas la parte ya utilizada. Para desistir o solicitar un reembolso, escribe a support@ovumcy.app.",
      offerDismissLabel: "Descartar esta oferta",
      offerPromoEyebrow: "Oferta",
      offerAnnouncementEyebrow: "Novedades",
      disconnectPrompt:
        "¿Desconectar este dispositivo de la sesión del servidor de sync? Las claves cifradas locales permanecerán en este dispositivo.",
      disconnectPromptManaged:
        "¿Desconectar este dispositivo de la sesión del servidor de sync? Las claves cifradas locales permanecerán en este dispositivo, pero se eliminarán las claves del acceso de pareja: el acceso de pareja en este dispositivo, incluido el aceptado como invitado, necesitará una nueva invitación. La pareja que invitaste aún puede leer la última copia compartida. Si no lo quieres, revoca antes su acceso.",
      disconnectDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para desconectar este dispositivo del servidor de sync.",
      deleteAccountLabel: "Eliminar cuenta",
      deleteAccountPrompt:
        "¿Eliminar permanentemente tu cuenta y todos sus datos del servidor? También se borran el diario, los ajustes y las claves de sync de este dispositivo. Esta acción no se puede deshacer. Exporta una copia antes si quieres conservar los registros.",
      deleteAccountAccept: "Eliminar cuenta",
      deleteAccountMaybeDeletedPrompt:
        "Es posible que tu cuenta ya se haya eliminado. ¿Eliminar los datos de este dispositivo?",
      deleteAccountMaybeDeletedAccept: "Eliminar datos de este dispositivo",
      deleteAccountDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para eliminar permanentemente tu cuenta.",
      deleteAccountSubscriptionWarningTitle:
        "Tu suscripción seguirá cobrándose",
      deleteAccountSubscriptionWarningMessage:
        "Eliminar tu cuenta NO cancela una suscripción activa de Ovumcy Cloud. Si te suscribiste a través de una tienda o un sitio web, cancélala ahí, o es posible que se te siga cobrando. Confirma abajo solo si entiendes esto y aun así quieres eliminar permanentemente tu cuenta.",
      deleteAccountSubscriptionWarningAccept: "Entiendo, eliminar de todos modos",
      deleteAccountBillingUnknownWarningTitle:
        "No pudimos confirmar el estado de tu suscripción",
      deleteAccountBillingUnknownWarningMessage:
        "Ovumcy no pudo comprobar si tienes una suscripción activa de Ovumcy Cloud. Eliminar tu cuenta NO cancela una suscripción. Si te suscribiste a través de una tienda o un sitio web, revísala y cancélala ahí, o es posible que se te siga cobrando. Confirma abajo solo si entiendes esto y aun así quieres eliminar permanentemente tu cuenta.",
      recoveryTitle: "Frase de recuperación de este dispositivo",
      recoveryHint:
        "Escribe exactamente las 12 palabras y guárdalas fuera de línea. Si pierdes todos los dispositivos y esta frase, no se podrán recuperar los datos sincronizados.",
      recoveryNotice:
        "Esta pantalla muestra la frase de recuperación solo cuando preparas o recreas las claves locales de sync.",
      recoveryShownOnce: "Se muestra solo una vez después de generarse.",
      recoveryExportLabel: "Exportar como texto",
      recoveryCodeTitle: "Código de recuperación de la cuenta",
      recoveryCodeHint:
        "Guarda este código en un lugar seguro. Se muestra solo una vez y te permite restablecer la contraseña de tu cuenta de sync si la olvidas.",
      recoveryKitTitle: "Guarda tu ID de cuenta y tu código de recuperación",
      recoveryKitHint:
        "Guarda ambos en un lugar seguro. Inicias sesión con el ID de cuenta y tu contraseña, y necesitas el código de recuperación para restablecer una contraseña olvidada. El código de recuperación se muestra solo una vez.",
      recoveryKitAccountIdLabel: "ID de cuenta",
      prepareLabel: "Crear frase de recuperación",
      regenerateLabel: "Crear una nueva frase de recuperación",
      regeneratePrompt:
        "Una nueva frase de recuperación también crea nuevas claves de sync en este dispositivo. Las copias cifradas hechas hasta ahora no se pueden abrir con la nueva frase. Sincroniza justo después para que el servidor tenga una copia que la nueva frase abra. ¿Continuar?",
      regenerateAccept: "Crear nueva frase",
      regenerateDeviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para crear una nueva frase de recuperación para este dispositivo.",
      discardChangesLabel: "Salir sin guardar",
      saveBeforeLeaveLabel: "Guardar y salir",
      keepEditingLabel: "Quedarme",
      unsavedPrompt:
        "Hay cambios de copia y sync sin guardar. ¿Quieres guardarlos antes de salir de esta pantalla?",
      prepared: "La frase de recuperación quedó creada para este dispositivo.",
      regenerated: "Se creó una nueva frase de recuperación para este dispositivo.",
      connected: "Este dispositivo quedó conectado al servidor de sync.",
      connectedNoPlan:
        "La cuenta cloud quedó conectada. El sync se activará cuando esta cuenta tenga un plan cloud activo.",
      recovered: "El acceso de sync quedó restaurado en este dispositivo.",
      uploaded:
        "La copia de respaldo cifrada se subió al servidor de sync.",
      restored:
        "La copia de respaldo cifrada se restauró desde el servidor de sync.",
      restoredLeftOutTemplate: "Entradas dañadas omitidas: %d",
      disconnected: "La sesión del servidor de sync se eliminó de este dispositivo.",
      disconnectedRemoteUnconfirmed:
        "Sesión cerrada en este dispositivo. El servidor no confirmó el cierre, así que la sesión del servidor terminará cuando caduque.",
      syncNotIncluded:
        "Tu plan de Ovumcy Cloud no incluye la sincronización en la nube, así que la subida y la restauración siguen bloqueadas. Tus datos se quedan en este dispositivo.",
      deleted: "Cuenta eliminada. Volviendo al onboarding.",
      errors: {
        loginRequired: "El login es obligatorio.",
        accountIdInvalid: "Introduce el ID de cuenta de 16 caracteres (letras a-f y dígitos).",
        passwordRequired: "La contraseña es obligatoria.",
        passwordTooShort: "La contraseña debe tener al menos 12 caracteres.",
        deviceLabelRequired: "La etiqueta del dispositivo es obligatoria.",
        endpointRequired: "Introduce un endpoint del servidor de sync.",
        invalidEndpoint: "Introduce un host, una IP o una URL completa válidos.",
        unsupportedScheme:
          "Solo se admiten https y endpoints http aprobados para red local.",
        insecurePublicHttp: "Los endpoints públicos de sync deben usar https.",
        cleartextNotPermitted: "En Android y iPhone, el servidor de sync debe usar https.",
        appUpdateRequired:
          "Actualiza Ovumcy para seguir sincronizando. Esta versión ya no puede conectarse de forma segura a Ovumcy Cloud.",
        invalidRegistrationInput:
          "Elige otra contraseña: esta es muy común, o contiene el nombre de la aplicación o tu login. En tu propio servidor, comprueba también que el login sea válido.",
        registrationFailed:
          "No se pudo crear una cuenta de sync con estos datos.",
        registrationUnconfirmed:
          "La respuesta del servidor no llegó, así que la cuenta quizá ya exista. Inicia sesión con el mismo login y la misma contraseña. Después crea un nuevo código de recuperación en Avanzado, Seguridad de la cuenta. Si se rechaza el inicio de sesión, crea la cuenta otra vez.",
        managedRegistrationUnconfirmed:
          "La respuesta del servidor no llegó, así que no recibiste ningún ID de cuenta. Quizá se creó una cuenta, pero no se puede usar sin ese ID. Crea la cuenta otra vez. El diario de este teléfono no ha cambiado.",
        invalidCredentials: "Login o contraseña no válidos.",
        recoveryPhraseRequired: "La frase de recuperación es obligatoria.",
        invalidRecoveryPhrase:
          "Introduce la frase de recuperación exacta de 12 palabras.",
        recoveryNotAvailable:
          "Este servidor de sync no admite importar con frase de recuperación.",
        recoveryPackageNotFound:
          "Todavía no hay ningún paquete de recuperación guardado para esta cuenta.",
        tooManyDevices:
          "Esta cuenta ya alcanzó el límite de dispositivos. En un dispositivo que siga conectado, abre Copia y sync y quita un dispositivo que ya no uses para liberar una plaza.",
        syncNotPrepared:
          "Primero prepara el sync cifrado en este dispositivo.",
        signInSuperseded:
          "Tus claves o tu conexión cambiaron mientras iniciabas sesión. Vuelve a iniciar sesión.",
        restoreIncomplete:
          "La última restauración no terminó, así que los datos de este dispositivo pueden estar incompletos. Vuelve a restaurar la copia antes de subir.",
        notConnected:
          "Primero conecta este dispositivo a un servidor de sync.",
        recoveryKeyChangedElsewhere:
          "Este dispositivo no tiene la frase de recuperación actual de tu cuenta, así que no se subió nada. Es posible que la frase se haya cambiado, aquí o en otro dispositivo. Escribe abajo la frase actual. El diario de este dispositivo queda como está.",
        recoveryKeyRotationConflict:
          "Tu frase de recuperación ya se cambió en otro lugar (en otro dispositivo, o con un cambio anterior aquí que nunca se confirmó), así que este cambio no se guardó y la frase que se muestra ahora nunca llegó a estar activa. Escribe abajo la frase de ese cambio. Después podrás cambiarla desde aquí.",
        blobNotFound:
          "Todavía no existe una copia de respaldo cifrada en este servidor.",
        recoveryKeyReplacedOnServer:
          "Otro dispositivo reemplazó la clave de recuperación de esta cuenta en tu servidor de sync, y la clave de este dispositivo ya no coincide. Escribe abajo la frase de recuperación actual de la cuenta. El diario de este dispositivo queda como está.",
        rekeyServerUnsupported:
          "Tu servidor de sync es demasiado antiguo para reemplazar con seguridad la clave de recuperación de esta cuenta, así que no se subió nada y tu copia de respaldo no cambió. Actualiza el servidor de sync, o escribe abajo la frase de recuperación actual de la cuenta.",
        remoteBackupChanged:
          "Otro dispositivo cambió la copia de respaldo del servidor. Al restaurarla se sustituyen los datos de este dispositivo, y se pierde lo que registraste aquí desde la última sync. Para conservar los días registrados solo aquí, expórtalos primero como JSON en Ajustes. Después restaura, importa el archivo y vuelve a subir la copia.",
        invalidPayload:
          "No se pudo leer la copia de respaldo cifrada recibida del servidor.",
        backupFromNewerApp:
          "Esta copia de respaldo se creó con una versión más reciente de la app. Actualiza la app y vuelve a restaurar. No se cambió nada en este dispositivo.",
        networkFailed:
          "No se puede alcanzar el servidor de sync ahora mismo.",
        recoveryExportUnavailable:
          "Este dispositivo no puede exportar la frase de recuperación ahora mismo.",
        recoveryExportFailed:
          "No se pudo exportar la frase de recuperación ahora mismo. Inténtalo de nuevo.",
        deviceAuthUnavailable:
          "Configura un código o biometría en este dispositivo para continuar.",
        deviceAuthUnavailableRecreateKeys:
          "Configura un código o biometría en este dispositivo antes de recrear las claves locales de sync.",
        deviceAuthUnavailableRestore:
          "Configura un código o biometría en este dispositivo antes de restaurar datos desde el servidor de sync.",
        deviceAuthUnavailableDisconnect:
          "Configura un código o biometría en este dispositivo antes de desconectarlo del servidor de sync.",
        deviceAuthUnavailableDeleteAccount:
          "Configura un código o biometría en este dispositivo antes de eliminar tu cuenta.",
        deviceAuthFailed:
          "No se pudo confirmar la seguridad del dispositivo ahora mismo. Inténtalo de nuevo.",
        saveFailed:
          "No se pudo preparar el sync cifrado ahora. Inténtalo de nuevo.",
        syncFailed:
          "No se pudo subir la copia de respaldo cifrada ahora. Inténtalo de nuevo.",
        staleGeneration:
          "La copia de respaldo del servidor es más reciente que esta subida. Comprueba que la fecha y la hora de este dispositivo sean correctas e inténtalo de nuevo.",
        invalidBlob:
          "El servidor no aceptó esta copia de respaldo. Comprueba que la fecha y la hora de este dispositivo sean correctas e inténtalo de nuevo.",
        consentRequired:
          "La sincronización necesita tu consentimiento para compartir datos con este destino. Acepta el aviso de uso compartido de datos cuando aparezca e inténtalo de nuevo.",
        restoreFailed:
          "No se pudo restaurar la copia de respaldo cifrada ahora. Inténtalo de nuevo.",
        deleteAccountFailed:
          "No se pudo eliminar tu cuenta ahora. No se cambió nada. Inténtalo de nuevo.",
        deleteAccountCleanupUnavailable:
          "La eliminación se detuvo de forma segura. El servidor no puede confirmar ahora mismo que tus datos sincronizados también se eliminarían. Tu cuenta y tus datos siguen intactos. Inténtalo de nuevo más tarde.",
        deleteAccountServerErased:
          "Tu cuenta de Ovumcy Cloud se ha eliminado, pero los datos de este dispositivo no se borraron por completo. Inténtalo de nuevo para terminar de borrar este dispositivo.",
        registrationDisabled:
          "Este servidor de sync no acepta cuentas nuevas. Inicia sesión en una cuenta existente.",
        loginInvalidLength:
          "Usa un login de 3 a 254 caracteres.",
        passwordTooLong:
          "La contraseña es demasiado larga: 72 caracteres como máximo, menos con letras no latinas o emoji.",
        deviceLabelInvalidLength:
          "Usa una etiqueta del dispositivo de 2 a 64 caracteres, menos con letras no latinas o emoji.",
        backupTooLarge:
          "La copia de seguridad cifrada supera el tamaño que acepta este servidor de sync. No se ha subido nada.",
        serverBusy:
          "El servidor de sync está ocupado ahora mismo. No se ha cambiado nada. Inténtalo de nuevo más tarde.",
        retryInSeconds:
          "Vuelve a intentarlo en %s s.",
      },
    },
    symptoms: {
      title: "Síntomas personalizados",
      subtitle: "Crea etiquetas privadas y cortas para patrones que quieras registrar.",
      name: "Nombre del síntoma",
      namePlaceholder: "Escribe el nombre del síntoma",
      nameHint: "Usa 40 caracteres o menos. Para detalles largos, usa notas.",
      icon: "Icono",
      add: "Añadir síntoma",
      save: "Guardar síntoma",
      hide: "Ocultar",
      restore: "Restaurar",
      activeHeading: "Visible en nuevas entradas",
      activeHint: "Los síntomas personalizados activos aparecen en el panel y en el calendario.",
      activeItem: "Visible en nuevas entradas",
      archivedHeading: "Retirado de las nuevas entradas",
      archivedHint: "Los registros pasados los mantienen. Restaura uno cuando quieras devolverlo al selector.",
      archivedItem: "Oculto en nuevas entradas",
      archivedBadge: "Oculto",
      empty: "Todavía no hay síntomas personalizados. Añade uno arriba para usarlo en nuevas entradas.",
      emptyActive:
        "Ahora no hay síntomas personalizados visibles. Restaura uno abajo o añade uno nuevo arriba.",
      created: "Síntoma personalizado añadido.",
      updated: "Síntoma personalizado actualizado.",
      archived: "Síntoma personalizado ocultado.",
      restored: "Síntoma personalizado restaurado.",
      errors: {
        labelRequired: "El nombre es obligatorio.",
        labelTooLong:
          "Usa 40 caracteres o menos. Para detalles largos, usa notas.",
        labelInvalidCharacters:
          "Usa solo texto simple. No se permiten corchetes angulares ni caracteres de control.",
        duplicateLabel: "Ese nombre ya existe en tu lista.",
        catalogFull: "Has llegado al límite de 200 síntomas propios.",
        saveFailed: "No se pudo guardar este síntoma ahora. Inténtalo de nuevo.",
        notFound: "No se pudo encontrar este síntoma. Recarga ajustes e inténtalo de nuevo.",
      },
    },
    export: {
      title: "Exportar datos",
      subtitle:
        "Crea una copia local o una tabla útil para un profesional de la salud a partir de tus registros.",
      storageHint:
        "Las exportaciones incluyen solo registros introducidos manualmente. Las predicciones no se incluyen.",
      sensitiveHint:
        "Los archivos exportados son sensibles. Guárdalos y compártelos solo donde confíes en el dispositivo o destino.",
      pdfCloudOnlyHint:
        "La exportación en PDF es una ventaja de Ovumcy Cloud. CSV y JSON siguen disponibles localmente en este dispositivo.",
      pdfPlanHint:
        "Esta cuenta de Ovumcy Cloud necesita un plan activo para desbloquear la exportación en PDF.",
      pdfScopeHint:
        "El PDF incluye como máximo los últimos %d ciclos completos y las últimas %d pruebas de embarazo del intervalo elegido.",
      noData:
        "Todavía no hay entradas registradas. Cuando registres días en el panel o en el calendario, la exportación aparecerá aquí.",
      presetLabel: "Preajustes",
      presetAll: "Todo el tiempo",
      preset30: "30 días",
      preset90: "90 días",
      preset365: "365 días",
      fromLabel: "Desde",
      toLabel: "Hasta",
      datePlaceholder: "AAAA-MM-DD",
      summaryTotalTemplate: "Entradas totales: %d",
      summaryRangeTemplate: "Rango de fechas: %s a %s",
      summaryRangeEmpty: "Rango de fechas: -",
      csvAction: "Exportar CSV",
      jsonAction: "Exportar JSON",
      pdfAction: "Exportar PDF",
      csvStatus: "La exportación CSV está lista.",
      jsonStatus:
        "La copia JSON está lista. Comprueba que el archivo se haya guardado antes de confiar en ella.",
      pdfStatus: "El informe PDF está listo.",
      includeCyclesLabel: "Incluir resúmenes de ciclos detectados",
      includeCyclesHint:
        "Añade cada ciclo completado, tal como lo describen la comprobación del aumento de temperatura y tus registros, al archivo JSON y como un archivo CSV aparte. Sin predicciones.",
      cyclesAction: "Resúmenes de ciclos como CSV",
      cyclesStatus: "El CSV de resúmenes de ciclos está listo.",
      errors: {
        invalidFromDate: "Usa una fecha inicial válida.",
        invalidToDate: "Usa una fecha final válida.",
        invalidRange: "La fecha final debe ser igual o posterior a la inicial.",
        pdfLocked:
          "La exportación en PDF solo está disponible con un plan activo de Ovumcy Cloud.",
        exportFailed: "No se pudo preparar la exportación. Inténtalo de nuevo.",
        deliveryUnavailable:
          "Este dispositivo no puede abrir el destino de exportación ahora. Inténtalo desde un navegador compatible o un dispositivo que pueda compartir o guardar archivos.",
        deliveryFailed:
          "El archivo se preparó, pero la descarga o el compartir fallaron. Inténtalo de nuevo.",
      },
    },
    import: {
      title: "Restaurar desde copia de seguridad",
      subtitle:
        "Importa una exportación JSON de esta app o de la versión web de Ovumcy. Se añaden los días que aún no tienes. Los días que Ovumcy rellenó por su cuenta se sustituyen por los del archivo. No se sobrescribe ni se elimina nada de lo que has registrado.",
      pickAction: "Elegir archivo de exportación",
      previewTitle: "Todo listo para restaurar",
      previewCreatedTemplate: "Copia creada: %s",
      previewRangeTemplate: "Rango de la copia: %s a %s",
      previewTotalTemplate: "Registros en la copia: %d",
      previewAddTemplate: "Días para restaurar: %d",
      previewSkipTemplate:
        "Días que ya están en este dispositivo (se conservan sin cambios): %d",
      previewRejectTemplate: "Registros que no se pueden importar: %d",
      previewUnrecognizedTemplate: "Días con datos no reconocidos que se han omitido: %d",
      previewSymptomsTemplate: "Síntomas personalizados nuevos: %d",
      previewPregnanciesTemplate: "Nuevos registros de embarazo: %d",
      previewKickSessionsTemplate: "Nuevas sesiones de conteo de pataditas: %d",
      previewContractionSessionsTemplate: "Nuevas sesiones de contracciones: %d",
      previewPostpartumRecordsTemplate: "Nuevos registros posparto: %d",
      previewScreeningResponsesTemplate: "Nuevas pausas: %d",
      previewScreeningResponsesSkippedTemplate:
        "Pausas omitidas (duplicadas o ilegibles): %d",
      previewStartsLeftOutTemplate:
        "Inicios de periodo omitidos porque este dispositivo ya tiene su propio registro para ese día o periodo: %d",
      previewRecordsLeftOutTemplate:
        "Registros de embarazo, posparto y temporizadores omitidos (ilegibles, o ya hay aquí uno actual de ese tipo): %d",
      previewProfileRestore:
        "Se aplicarán los ajustes de ciclo de la copia — este dispositivo aún tiene los ajustes predeterminados.",
      previewProfileKept: "Tus ajustes actuales se mantienen sin cambios.",
      previewSettingsOffered:
        "Esta copia tiene ajustes que no se aplicarán porque este dispositivo ya está configurado.",
      previewSettingsOptIn:
        "Usar también los ajustes de la copia (ciclo, objetivo, campos registrados, apariencia) donde este dispositivo aún tiene los predeterminados",
      previewSettingsTaken:
        "Los ajustes que aquí siguen siendo los predeterminados se tomarán de la copia. Lo que hayas configurado se mantiene, igual que el inicio de tu último periodo, el bloqueo de la app y la protección de pantalla.",
      previewCrisisContactTemplate: "Contacto de apoyo que se añadirá: %s",
      successSettingsNote:
        "Los ajustes de la copia se aplicaron donde este dispositivo aún tenía los predeterminados.",
      previewSymptomsOverLimitTemplate:
        "Síntomas propios sin añadir porque tu lista está llena: %d",
      previewRemindersOptIn:
        "Activar también los recordatorios guardados en esta copia",
      previewChanged:
        "Este dispositivo cambió desde la vista previa. Revisa las cifras actualizadas y confirma de nuevo.",
      previewNothingNew: "Todo lo de esta copia ya está en este dispositivo.",
      previewNothingToAdd: "No hay nada que añadir de esta copia.",
      confirmAction: "Restaurar ahora",
      cancelAction: "Cancelar",
      applyingLabel: "Restaurando...",
      successTemplate: "Se restauraron %d días (%d ya existentes, %d ignorados).",
      successTemplateOne: "Se restauró %d día (%d ya existentes, %d ignorados).",
      successProfileNote: "Los ajustes de ciclo se restauraron desde la copia.",
      errors: {
        malformed:
          "Este archivo no se pudo leer como copia de seguridad. Elige una exportación JSON sin modificar creada por Ovumcy.",
        unrecognizedFormat: "Este archivo no es una exportación válida de Ovumcy.",
        newerVersion:
          "Esta copia se hizo con una versión más reciente de Ovumcy. Actualiza la aplicación y vuelve a intentarlo.",
        tooLarge: "Ese archivo es demasiado grande para importarlo.",
        pickUnavailable:
          "Elegir archivos no está disponible en este dispositivo ahora mismo.",
        readFailed: "No se pudo leer el archivo seleccionado. Inténtalo de nuevo.",
        importInterrupted:
          "La restauración se detuvo antes de terminar. Es posible que algunas entradas ya se hayan añadido. Restaura el mismo archivo otra vez para añadir el resto; nada se añade dos veces.",
        importFailed: "No se pudo restaurar. Inténtalo de nuevo.",
      },
    },
    danger: {
      title: "Zona de peligro",
      subtitle:
        "Cerrar la app no borra los datos locales. Usa esto solo si quieres borrar los registros de salud de este dispositivo.",
      clearTitle: "Borrar todos los datos locales",
      clearSubtitle:
        "Elimina onboarding, ajustes del perfil, registros diarios, registros de embarazo y posparto, pausas, síntomas personalizados, estado local de exportación, claves de sync y la frase de recuperación, y devuelve la app al onboarding.",
      confirmationLabel: "Escribe CLEAR para confirmar",
      confirmationPlaceholder: "CLEAR",
      confirmationHint:
        "Esta acción no se puede deshacer desde la app. Exporta una copia antes si quieres conservar los registros. Una copia en un servidor de sync se queda allí, pero solo la abre la frase de recuperación que anotaste. La pareja que invitaste aún puede leer la última copia compartida. Si no lo quieres, revoca antes su acceso.",
      deviceAuthPrompt:
        "Confirma con la seguridad del dispositivo para borrar los datos locales de este dispositivo.",
      action: "Borrar datos locales",
      success: "Datos locales borrados. Volviendo al onboarding.",
      invalidConfirmation:
        "Escribe CLEAR exactamente para confirmar la eliminación de datos locales.",
      deviceAuthUnavailable:
        "Configura un código o biometría en este dispositivo antes de borrar los datos locales.",
      deviceAuthFailed:
        "No se pudo confirmar la seguridad del dispositivo ahora mismo. Inténtalo de nuevo.",
      failed:
        "No se pudieron borrar los datos locales ahora. Inténtalo de nuevo.",
    },
    status: {
      cycleSaved: "Ajustes del ciclo guardados. Las predicciones se actualizaron.",
      cycleSavedStartFromLoggedDays:
        "Ajustes del ciclo guardados. El inicio del último período se tomó de tus días registrados, por eso difiere de la fecha que introdujiste.",
      trackingSaved: "Los campos de seguimiento se actualizaron para el panel y el calendario.",
      invalidLastPeriodStart:
        "Introduce una fecha de inicio del último período dentro del último año y que no esté en el futuro.",
      spottingLastPeriodStart:
        "Este día está registrado como manchado, así que no puede iniciar un período. Cambia primero el día en el calendario.",
      saveFailed: "No se pudieron guardar los ajustes. Inténtalo de nuevo.",
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Abrir Ovumcy Cloud",
      pdfExportTitle: "PDF para tu profesional de la salud",
    },
  },
  it: {
    title: "Impostazioni",
    common: {
      cancelAction: "Annulla",
      confirmAction: "Conferma",
      saveChanges: "Salva modifiche",
      daysShort: "g",
      changeDate: "Scegli data",
      clearDate: "Cancella data",
      notSet: "Non impostato",
      saving: "Salvataggio...",
    },
    cycle: {
      title: "Parametri del ciclo",
      subtitle: "Durata del ciclo e delle mestruazioni, ultime mestruazioni e obiettivo.",
      decrease: "Diminuisci: %s",
      increase: "Aumenta: %s",
      cycleLength: "Lunghezza tipica del ciclo",
      periodLength: "Durata delle mestruazioni",
      lastPeriodStart: "Data di inizio dell'ultimo ciclo",
      lastPeriodStartHint:
        "Riferimento facoltativo quando il tuo diario non ha ancora un inizio ciclo segnato.",
      errorIncompatible:
        "La durata delle mestruazioni è incompatibile con la lunghezza del ciclo. La mestruazione non può occupare quasi tutto il ciclo.",
      warningApproximate:
        "Con questi valori, l'ovulazione non può essere calcolata in modo affidabile. La previsione sarà approssimativa.",
      infoAdjusted:
        "La durata delle mestruazioni è stata regolata automaticamente in modo che rimangano almeno 10 giorni prima del ciclo successivo.",
      infoPeriodLong:
        "Una durata superiore a 8 giorni può indicare irregolarità; parlane con un medico.",
      infoCycleLong:
        "Un ciclo più lungo di 45 giorni è meno comune; parlane con un medico.",
      infoCycleShort:
        "Un ciclo più corto di 24 giorni è meno comune; parlane con un medico.",
      autoPeriodFill: "Compila automaticamente i giorni di ciclo",
      autoPeriodFillHint:
        "Dopo il primo segno, vengono aggiunti gli altri giorni del periodo.",
      predictionModeLabel: "Modalità di previsione",
      predictionModeHint: "Scegli come Ovumcy deve mostrare le previsioni delle date.",
      predictionModeRegular: "Normale",
      predictionModeRegularHint:
        "Mostra la vista standard delle previsioni in base alle tue impostazioni del ciclo e alla cronologia.",
      predictionModeIrregular: "Irregolare",
      predictionModeIrregularHint:
        "Mantieni visibili le previsioni, ma leggile come un'indicazione approssimativa.",
      predictionModeFactsOnly: "Solo fatti",
      predictionModeFactsOnlyHint:
        "Disattiva le previsioni delle date e mostra solo i fatti registrati e i marcatori salvati.",
      save: "Salva modifiche",
    },
    ageGroup: {
      title: "Fascia d'età",
      hint: "Opzionale. Memorizzata nel profilo; le previsioni usano solo la tua cronologia del ciclo.",
      unspecified: "Preferisco non indicarlo",
      under40: "Sotto i 40",
      age40to45: "40-44",
      age45plus: "45+",
    },
    goal: {
      title: "Obiettivo d'uso",
      hint: "Opzionale. Cambia come i giorni fertili sono spiegati nell'interfaccia. Non modifica l'algoritmo.",
      avoid: "Evitare una gravidanza",
      trying: "Cercare una gravidanza",
      health: "Monitorare la mia salute",
    },
    tracking: {
      title: "Tracciamento aggiuntivo",
      subtitle:
        "Scegli campi extra per il registro giornaliero. I valori salvati restano nella tua cronologia privata.",
      trackBBT: "Mostra campo BBT",
      trackBBTHint:
        "Mostra un campo temperatura basale nel cruscotto e nel calendario.",
      trackBBTStateOn: "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      trackBBTStateOff: "Attualmente nascosto dalle nuove voci del cruscotto e del calendario.",
      trackBBTDetails: "Mostra i dettagli della rilevazione della temperatura",
      trackBBTDetailsHint:
        "Aggiunge accanto alla temperatura l'ora della rilevazione, il punto di rilevazione e un segno per un termometro nuovo. Visibile finché il campo BBT è attivo.",
      trackBBTDetailsStateOn: "Attualmente visibile accanto alla temperatura nell'editor del giorno.",
      trackBBTDetailsStateOff: "Attualmente nascosto. I dettagli già salvati restano.",
      trackCervicalMucus: "Mostra campo muco cervicale",
      trackCervicalMucusHint:
        "Mostra le opzioni per il muco cervicale nel cruscotto e nel calendario.",
      trackCervicalMucusStateOn:
        "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      trackCervicalMucusStateOff:
        "Attualmente nascosto dalle nuove voci del cruscotto e del calendario.",
      trackLHTest: "Mostra campo test LH",
      trackLHTestHint:
        "Mostra le opzioni per il test LH nel cruscotto e nel calendario.",
      trackLHTestStateOn:
        "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      trackLHTestStateOff:
        "Attualmente nascosto. I risultati LH già salvati restano.",
      hideSexChip: "Mostra sezione intimità",
      hideSexChipHint:
        "Mostra la sezione intimità nelle nuove voci del cruscotto e del calendario.",
      hideSexChipStateOn:
        "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      hideSexChipStateOff:
        "Attualmente nascosta nel cruscotto e nell'editor giornaliero del calendario.",
      hideNotes: "Mostra sezione note",
      hideNotesHint:
        "Nasconde le note nel cruscotto e nelle voci del calendario senza eliminare le note salvate.",
      hideNotesStateOn:
        "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      hideNotesStateOff:
        "Attualmente nascosta nel cruscotto e nell'editor giornaliero del calendario.",
      showHistoricalPhases: "Mostra finestre fertili dei cicli passati",
      showHistoricalPhasesHint:
        "Mostra ovulazione, picco di fertilità e marcatori pre-fertili sui cicli passati completati nel calendario, in base agli inizi ciclo registrati.",
      showHistoricalPhasesStateOn:
        "Attualmente mostrato nei mesi passati del calendario.",
      showHistoricalPhasesStateOff:
        "Attualmente nascosto; solo i prossimi cicli previsti mostrano le finestre fertili.",
      hideCycleFactors: "Mostra fattori del ciclo",
      hideCycleFactorsHint:
        "Aggiunge le etichette dei fattori del ciclo (stress, malattia, viaggio, ...) al cruscotto e alle voci del calendario senza eliminare le etichette salvate.",
      hideCycleFactorsStateOn:
        "Attualmente visibile nel cruscotto e nell'editor giornaliero del calendario.",
      hideCycleFactorsStateOff:
        "Attualmente nascosto nel cruscotto e nell'editor giornaliero del calendario.",
      temperatureUnit: "Unità BBT",
      temperatureUnitHint: "Usata quando il campo BBT è visibile.",
      temperatureUnitCelsius: "Celsius",
      temperatureUnitFahrenheit: "Fahrenheit",
      save: "Salva tracciamento",
    },
    reminders: {
      title: "Promemoria",
      subtitle:
        "Pianifica promemoria su questo dispositivo. Funzionano senza account né piano.",
      localOnlyHint:
        "I promemoria del dispositivo restano solo su questo dispositivo. Non inviano i tuoi dati sulla salute a un server.",
      timeLabel: "Ora del promemoria",
      timeHint:
        "Usata per il promemoria giornaliero e per i prossimi promemoria del ciclo programmati su questo dispositivo.",
      leadDaysLabel: "Anticipo del promemoria (giorni)",
      leadDaysHint:
        "Con quanti giorni di anticipo questo dispositivo programma il promemoria prima della finestra del ciclo prevista (0–14). Il valore 0 ti ricorda il giorno stesso.",
      dailyLog: "Ricordami di registrare oggi",
      dailyLogHint:
        "Programma un promemoria giornaliero per aprire Ovumcy e aggiornare la voce di oggi.",
      dailyLogStateOn:
        "È attivo un promemoria giornaliero del dispositivo.",
      dailyLogStateOff:
        "Nessun promemoria giornaliero di registrazione programmato.",
      upcomingPeriod: "Ricordami prima della prossima finestra del ciclo",
      upcomingPeriodHint:
        "Programma un promemoria locale prima della prossima finestra del ciclo prevista quando sono disponibili previsioni.",
      upcomingPeriodStateOn:
        "Un promemoria prima del prossimo ciclo è attivo.",
      upcomingPeriodStateOff:
        "Nessun promemoria prima del prossimo ciclo programmato.",
      fertileWindow: "Ricordami prima della finestra fertile",
      fertileWindowHint:
        "Programma un promemoria locale prima della prossima finestra fertile prevista quando sono disponibili previsioni.",
      fertileWindowStateOn:
        "Un promemoria prima della finestra fertile è attivo.",
      fertileWindowStateOff:
        "Nessun promemoria prima della finestra fertile programmato.",
      statusOn: "Attivo",
      statusOff: "Disattivato",
      cycleDay: {
        title: "Promemoria per giorno del ciclo",
        hint: "Ricevi un promemoria in un giorno scelto del ciclo in corso, a un’ora scelta. Viene saltato quando le previsioni sono in pausa o il ciclo è in ritardo.",
        empty: "Ancora nessun promemoria per giorno del ciclo.",
        add: "Aggiungi un promemoria per giorno del ciclo",
        limitReached: "Puoi tenere fino a 10 promemoria per giorno del ciclo.",
        ruleHeading: "Promemoria",
        dayLabel: "Giorno del ciclo (1–90)",
        hourLabel: "Ora (0–23)",
        labelLabel: "Etichetta (facoltativa)",
        labelHint:
          "Una nota per te. Resta nell’app a meno che tu non attivi l’opzione qui sotto.",
        showLabel: "Mostra l’etichetta nella notifica",
        showLabelHint:
          "Disattivato per impostazione predefinita. Se attivo, l’etichetta compare nella schermata di blocco e nella cronologia delle notifiche del dispositivo.",
        delete: "Elimina promemoria",
      },
      saved: "Le impostazioni dei promemoria sono state aggiornate per questo dispositivo.",
      permissionDenied:
        "Consenti le notifiche nelle impostazioni del dispositivo per ricevere promemoria su questo dispositivo.",
      unavailable:
        "Questo dispositivo non può programmare promemoria locali in questo momento.",
      errors: {
        invalidTime:
          "Usa un'ora valida per il promemoria nel formato HH:MM.",
        saveFailed:
          "Impossibile salvare le impostazioni dei promemoria in questo momento. Riprova.",
      },
    },
    interface: {
      title: "Interfaccia",
      subtitle: "Controlla la lingua e l'aspetto dell'app su questo dispositivo.",
      languageLabel: "Lingua",
      languageHint: "Salvata solo su questo dispositivo.",
      previewHint:
        "Lingua e tema si visualizzano in anteprima all'istante. Salva per conservarli su questo dispositivo.",
      themeLabel: "Tema",
      themeHint: "Salvato solo su questo dispositivo.",
      cycleViewLabel: "Mappa del ciclo",
      cycleViewHint: "Scegli come il cruscotto mostra il tuo ciclo.",
      cycleViewRing: "Anello",
      cycleViewRibbon: "Nastro",
      screenCaptureProtectionLabel: "Proteggi screenshot",
      screenCaptureProtectionHint:
        "Blocca gli screenshot e l'anteprima nelle app recenti sui dispositivi compatibili.",
      screenCaptureProtectionStateOn:
        "Gli screenshot sono bloccati sui dispositivi compatibili.",
      screenCaptureProtectionStateOff:
        "Gli screenshot e le anteprime dell'app possono essere acquisiti su questo dispositivo.",
      discardChanges: "Esci senza salvare",
      save: "Salva interfaccia",
      saveBeforeLeave: "Salva ed esci",
      keepEditing: "Resta",
      themeLight: "Chiaro",
      themeDark: "Scuro",
      themeSystem: "Sistema",
      firstDayOfWeekLabel: "Primo giorno della settimana",
      firstDayOfWeekHint:
        "Definisce con quale giorno inizia la settimana del calendario.",
      firstDayOfWeekSunday: "Domenica",
      firstDayOfWeekMonday: "Lunedì",
      saved: "L'interfaccia è stata aggiornata per questo dispositivo.",
      languageSaved: "Lingua aggiornata per questo dispositivo.",
      themeSaved: "Tema aggiornato per questo dispositivo.",
      unsavedPrompt:
        "Ci sono modifiche alle impostazioni non salvate. Vuoi salvarle prima di uscire dalle impostazioni?",
    },
    privacy: {
      title: "Privacy",
    },
    account: {
      title: "Backup & sync",
      subtitle:
        "Prima proteggi questo dispositivo, poi collega Ovumcy Cloud o il tuo server di sync.",
      backToSettingsLabel: "Torna alle impostazioni",
      localStepTitle: "1. Proteggi questo dispositivo",
      localStepHint:
        "Crea una frase di recupero su questo dispositivo. Conservala offline nel caso dovessi mai ripristinare i tuoi dati.",
      preparingTitle: "Preparazione del tuo backup protetto...",
      preparingHint:
        "Ovumcy sta creando una frase di recupero su questo dispositivo.",
      accountStepTitle: "2. Collega un account",
      accountStepHintManaged:
        "Accedi qui con il tuo account Ovumcy Cloud. I tuoi dati sulla salute continuano a sincronizzarsi a parte come backup cifrato.",
      accountStepHintSelfHosted:
        "Crea o accedi all'account del tuo server di sync.",
      planStepTitle: "3. Piano Ovumcy Cloud",
      planStepHint:
        "L'accesso cloud e la fatturazione vengono verificati separatamente. Il sync si attiva solo quando questo account ha un piano Ovumcy Cloud attivo.",
      planSignInFirst:
        "Accedi prima per verificare lo stato del tuo piano.",
      planUnknown:
        "Ovumcy sta verificando se questo account cloud ha un piano attivo.",
      planInactive:
        "Questo account cloud ha effettuato l'accesso, ma il sync cloud resta bloccato perché non è stato trovato un piano attivo.",
      planCheckFailed:
        "Ovumcy non è riuscito a confermare il piano cloud in questo momento. Riprova a breve.",
      planUnavailable:
        "Il tuo account Ovumcy Cloud e la fatturazione restano separati dall'archiviazione di sync cifrata.",
      planActive: "Ovumcy Cloud è attivo per questo account.",
      checkPlanAgain: "Verifica di nuovo il piano",
      advancedSectionLabel: "Avanzate",
      syncStepTitle: "4. Sincronizza questo backup",
      syncStepHintManaged:
        "Quando questo account cloud avrà un piano attivo, qui potrai caricare o ripristinare il backup protetto.",
      syncStepHintSelfHosted:
        "Dopo aver effettuato l'accesso al tuo server, qui potrai caricare o ripristinare il backup protetto.",
      syncBlockedNoPlan:
        "Il sync cloud resta bloccato finché questo account non ha un piano Ovumcy Cloud attivo.",
      modeLabel: "Modalità di sync",
      modeManaged: "Ovumcy Cloud",
      modeSelfHosted: "Auto-ospitato",
      managedHint:
        "Ovumcy Cloud conserva il tuo backup cifrato nel nostro servizio ospitato. Auto-ospitato mantiene il sync sul tuo server.",
      selfHostedHint:
        "Usa un host, IP:porta o URL completo. L'http pubblico viene rifiutato; localhost e reti private sono consentiti.",
      selfHostedHintAndroid:
        "Usa un host, IP:porta o URL completo. Su Android il server deve usare https; un indirizzo privato senza schema usa https.",
      endpointLabel: "Endpoint del server",
      endpointHint: "Necessario solo per il sync auto-ospitato.",
      endpointPlaceholder: "sync.example.com o 192.168.1.20:8080",
      deviceLabel: "Etichetta del dispositivo",
      deviceHint:
        "Comparirà in seguito negli elenchi dei dispositivi connessi e nei flussi di recupero cifrato.",
      devicePlaceholder: "Inserisci il nome del dispositivo",
      stateLabel: "Stato della frase di recupero",
      stateReady: "Questo dispositivo ha già una frase di recupero.",
      stateMissing: "Questo dispositivo non ha ancora una frase di recupero.",
      connectionLabel: "Sessione dell'account",
      connectionReady: "Questo dispositivo ha già effettuato l'accesso a un account sync.",
      connectionMissing: "Questo dispositivo non ha ancora effettuato l'accesso a un account sync.",
      lastSyncLabel: "Ultimo sync",
      lastSyncNever: "Non ancora sincronizzato.",
      modeRowLabel: "Destinazione",
      endpointRowLabel: "Server",
      encryptionRowLabel: "Protezione del dispositivo",
      encryptionReady: "I materiali di recupero sono conservati solo su questo dispositivo.",
      encryptionMissing: "Non è ancora stata creata una frase di recupero su questo dispositivo.",
      loginLabel: "Email o nome utente",
      loginPlaceholder: "owner@example.com",
      managedLoginLabel: "ID account",
      managedLoginPlaceholder: "xxxx-xxxx-xxxx-xxxx",
      managedLoginHint: "Solo per accedere. Per creare un account basta una password: l'ID account viene generato e mostrato.",
      passwordLabel: "Password",
      passwordPlaceholder: "Inserisci la password",
      recoveryImportTitle: "Ripristina l'accesso con una frase di recupero",
      recoveryImportHint:
        "Usalo quando questo dispositivo non ha più le chiavi locali di sync, ma conservi ancora la password dell'account e la frase di recupero di 12 parole.",
      recoveryPhraseInputLabel: "Frase di recupero",
      recoveryPhraseInputPlaceholder: "dodici parole separate da spazi",
      recoveryPhraseInputHint:
        "Inserisci esattamente le 12 parole che proteggono la tua chiave master di sync.",
      recoverAccessLabel: "Ripristina accesso",
      registerLabel: "Crea account",
      loginActionLabel: "Accedi",
      syncNowLabel: "Sincronizza ora",
      restoreLabel: "Ripristina dal server",
      disconnectLabel: "Disconnetti",
      restorePrompt:
        "Ripristinare l'istantanea cifrata dal server e sostituire i dati locali attuali di questo dispositivo? Ciò che è registrato solo su questo dispositivo va perso.",
      restoreAccept: "Ripristina istantanea",
      restoreDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per ripristinare i dati cifrati dal server di sync.",
      syncTargetChangePrompt:
        "Cambiare la modalità di sincronizzazione o il server rimuove le chiavi di sincronizzazione di questo dispositivo e lo disconnette. I tuoi dati restano su questo dispositivo e la frase di recupero può ancora ripristinare il backup precedente. Il partner che hai invitato può ancora leggere l'ultima copia condivisa finché non revochi l'accesso. Continuare?",
      syncTargetChangeAccept:
        "Cambia e rimuovi le chiavi",
      syncTargetChangeDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per rimuovere le chiavi di sincronizzazione di questo dispositivo.",
      accountChangePrompt:
        "La chiave di sincronizzazione di questo dispositivo appartiene all'account con cui è stato sincronizzato l'ultima volta. Accedere a un altro account, o crearne uno nuovo, sostituisce questa chiave e la sua frase di recupero su questo dispositivo. Continuare?",
      accountChangeAccept:
        "Continua",
      accountChangeDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per accedere con la chiave di sincronizzazione di questo dispositivo.",
      restoreOlderBackupPrompt:
        "Questo backup potrebbe essere più vecchio dei dati sincronizzati per ultimi da questo dispositivo, oppure non è possibile verificarne l'età. Ripristinarlo può riportare dati più vecchi e sostituire dati più recenti su questo dispositivo. Ripristinarlo comunque?",
      restoreOlderBackupAccept: "Ripristina comunque",
      uploadOverBackupPrompt:
        "Questo account ha già un backup cifrato sul server, ma questo dispositivo non ha ancora sincronizzato con la sua chiave di sincronizzazione attuale. Caricando ora sostituirai quel backup del server con i dati di questo dispositivo. Sostituirlo?",
      uploadOverBackupAccept: "Sostituisci backup del server",
      withdrawalTitle: "Diritto di recesso e rimborsi (UE/SEE)",
      withdrawalBody:
        "Se acquisti un piano Ovumcy Cloud come consumatore nell'UE o nel SEE, hai 14 giorni per recedere senza doverne indicare il motivo. L'accesso al cloud inizia subito su tua richiesta, quindi il diritto di recesso si estingue una volta che il servizio è stato interamente fornito; se recedi prima, paghi solo la parte già utilizzata. Per recedere o chiedere un rimborso, scrivi a support@ovumcy.app.",
      offerDismissLabel: "Ignora questa offerta",
      offerPromoEyebrow: "Offerta",
      offerAnnouncementEyebrow: "Novità",
      disconnectPrompt:
        "Disconnettere questo dispositivo dalla sessione del server di sync? Le chiavi cifrate locali resteranno su questo dispositivo.",
      disconnectPromptManaged:
        "Disconnettere questo dispositivo dalla sessione del server di sync? Le chiavi cifrate locali resteranno su questo dispositivo, ma le chiavi dell'accesso partner verranno rimosse: l'accesso partner su questo dispositivo, compreso quello accettato come ospite, richiederà un nuovo invito. Il partner che hai invitato può ancora leggere l'ultima copia condivisa. Se non lo vuoi, revoca prima l'accesso.",
      disconnectDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per disconnettere questo dispositivo dal server di sync.",
      deleteAccountLabel: "Elimina account",
      deleteAccountPrompt:
        "Eliminare definitivamente il tuo account e tutti i suoi dati dal server? Vengono eliminati anche il diario, le impostazioni e le chiavi di sync su questo dispositivo. Questa operazione non può essere annullata. Esporta prima una copia se vuoi conservare i registri.",
      deleteAccountAccept: "Elimina account",
      deleteAccountMaybeDeletedPrompt:
        "Il tuo account potrebbe essere già stato eliminato. Eliminare i dati su questo dispositivo?",
      deleteAccountMaybeDeletedAccept: "Elimina i dati su questo dispositivo",
      deleteAccountDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per eliminare definitivamente il tuo account.",
      deleteAccountSubscriptionWarningTitle:
        "Il tuo abbonamento continuerà a essere addebitato",
      deleteAccountSubscriptionWarningMessage:
        "L'eliminazione del tuo account NON annulla un abbonamento Ovumcy Cloud attivo. Se ti sei abbonata tramite uno store o un sito web, annullalo lì, altrimenti i costi potrebbero continuare a esserti addebitati. Conferma qui sotto solo se hai capito e vuoi comunque eliminare definitivamente il tuo account.",
      deleteAccountSubscriptionWarningAccept: "Ho capito, elimina comunque",
      deleteAccountBillingUnknownWarningTitle:
        "Non è stato possibile confermare lo stato del tuo abbonamento",
      deleteAccountBillingUnknownWarningMessage:
        "Ovumcy non ha potuto verificare se hai un abbonamento Ovumcy Cloud attivo. L'eliminazione del tuo account NON annulla un abbonamento. Se ti sei abbonata tramite uno store o un sito web, controllalo e annullalo lì, altrimenti i costi potrebbero continuare a esserti addebitati. Conferma qui sotto solo se hai capito e vuoi comunque eliminare definitivamente il tuo account.",
      recoveryTitle: "Frase di recupero di questo dispositivo",
      recoveryHint:
        "Trascrivi esattamente le 12 parole e conservale offline. Se perdi tutti i dispositivi e questa frase, i dati sincronizzati non potranno essere recuperati.",
      recoveryNotice:
        "Questa schermata mostra la frase di recupero solo quando prepari o ricrei le chiavi locali di sync.",
      recoveryShownOnce: "Mostrata solo una volta dopo la generazione.",
      recoveryExportLabel: "Esporta come testo",
      recoveryCodeTitle: "Codice di recupero dell'account",
      recoveryCodeHint:
        "Conserva questo codice in un luogo sicuro. Viene mostrato solo una volta e ti permette di reimpostare la password del tuo account sync se la dimentichi.",
      recoveryKitTitle: "Conserva l'ID account e il codice di recupero",
      recoveryKitHint:
        "Conserva entrambi in un luogo sicuro. Accedi con l'ID account e la tua password, e ti serve il codice di recupero per reimpostare una password dimenticata. Il codice di recupero viene mostrato solo una volta.",
      recoveryKitAccountIdLabel: "ID account",
      prepareLabel: "Crea frase di recupero",
      regenerateLabel: "Crea una nuova frase di recupero",
      regeneratePrompt:
        "Una nuova frase di recupero crea anche nuove chiavi di sync su questo dispositivo. I backup cifrati fatti finora non si aprono con la nuova frase. Sincronizza subito dopo, così il server avrà un backup che la nuova frase apre. Continuare?",
      regenerateAccept: "Crea nuova frase",
      regenerateDeviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per creare una nuova frase di recupero per questo dispositivo.",
      discardChangesLabel: "Esci senza salvare",
      saveBeforeLeaveLabel: "Salva ed esci",
      keepEditingLabel: "Resta",
      unsavedPrompt:
        "Ci sono modifiche a backup & sync non salvate. Vuoi salvarle prima di uscire da questa schermata?",
      prepared: "La frase di recupero è stata creata per questo dispositivo.",
      regenerated: "È stata creata una nuova frase di recupero per questo dispositivo.",
      connected: "Questo dispositivo è stato collegato al server di sync.",
      connectedNoPlan:
        "L'account cloud è stato collegato. Il sync si attiverà quando questo account avrà un piano cloud attivo.",
      recovered: "L'accesso di sync è stato ripristinato su questo dispositivo.",
      uploaded:
        "Il backup cifrato è stato caricato sul server di sync.",
      restored:
        "Il backup cifrato è stato ripristinato dal server di sync.",
      restoredLeftOutTemplate: "Voci danneggiate tralasciate: %d",
      disconnected: "La sessione del server di sync è stata rimossa da questo dispositivo.",
      disconnectedRemoteUnconfirmed:
        "Disconnesso su questo dispositivo. Il server non ha confermato la disconnessione, quindi la sessione del server terminerà alla sua scadenza.",
      syncNotIncluded:
        "Il tuo piano Ovumcy Cloud non include la sincronizzazione cloud, quindi caricamento e ripristino restano bloccati. I tuoi dati restano su questo dispositivo.",
      deleted: "Account eliminato. Ritorno alla configurazione iniziale.",
      errors: {
        loginRequired: "Il login è obbligatorio.",
        accountIdInvalid: "Inserisci l'ID account di 16 caratteri (lettere a-f e cifre).",
        passwordRequired: "La password è obbligatoria.",
        passwordTooShort: "La password deve contenere almeno 12 caratteri.",
        deviceLabelRequired: "L'etichetta del dispositivo è obbligatoria.",
        endpointRequired: "Inserisci un endpoint del server di sync.",
        invalidEndpoint: "Inserisci un host, un IP o un URL completo validi.",
        unsupportedScheme:
          "Sono supportati solo https e gli endpoint http approvati per la rete locale.",
        insecurePublicHttp: "Gli endpoint pubblici di sync devono usare https.",
        cleartextNotPermitted: "Su Android e iPhone il server di sync deve usare https.",
        appUpdateRequired:
          "Aggiorna Ovumcy per continuare a sincronizzare. Questa versione non può più connettersi in modo sicuro a Ovumcy Cloud.",
        invalidRegistrationInput:
          "Scegli un'altra password: questa è molto comune, oppure contiene il nome dell'app o il tuo login. Sul tuo server, controlla anche che il login sia valido.",
        registrationFailed:
          "Impossibile creare un account sync con questi dati.",
        registrationUnconfirmed:
          "La risposta del server non è arrivata, quindi l'account potrebbe già esistere. Accedi con lo stesso login e la stessa password. Poi crea un nuovo codice di recupero in Avanzate, Sicurezza dell'account. Se l'accesso viene rifiutato, crea di nuovo l'account.",
        managedRegistrationUnconfirmed:
          "La risposta del server non è arrivata, quindi non hai ricevuto un ID account. Forse un account è stato creato, ma non si può usare senza quell'ID. Crea di nuovo l'account. Il diario su questo telefono non è cambiato.",
        invalidCredentials: "Login o password non validi.",
        recoveryPhraseRequired: "La frase di recupero è obbligatoria.",
        invalidRecoveryPhrase:
          "Inserisci l'esatta frase di recupero di 12 parole.",
        recoveryNotAvailable:
          "Questo server di sync non supporta l'importazione con frase di recupero.",
        recoveryPackageNotFound:
          "Non c'è ancora alcun pacchetto di recupero salvato per questo account.",
        tooManyDevices:
          "Questo account ha raggiunto il limite di dispositivi. Su un dispositivo ancora collegato, apri Backup & sync e rimuovi un dispositivo che non usi più per liberare uno slot.",
        syncNotPrepared:
          "Prepara prima il sync cifrato su questo dispositivo.",
        signInSuperseded:
          "Le tue chiavi o la connessione sono cambiate durante l'accesso. Accedi di nuovo.",
        restoreIncomplete:
          "L'ultimo ripristino non è stato completato, quindi i dati su questo dispositivo potrebbero essere incompleti. Ripristina di nuovo il backup prima di caricare.",
        notConnected:
          "Collega prima questo dispositivo a un server di sync.",
        recoveryKeyChangedElsewhere:
          "Questo dispositivo non ha la frase di recupero attuale del tuo account, quindi non è stato caricato nulla. La frase potrebbe essere stata cambiata, qui o su un altro dispositivo. Inserisci qui sotto la frase attuale. Il diario su questo dispositivo resta com'è.",
        recoveryKeyRotationConflict:
          "La frase di recupero è già stata cambiata altrove (su un altro dispositivo, o da una modifica precedente qui mai confermata), quindi questa modifica non è stata salvata e la frase mostrata ora non è mai diventata attiva. Inserisci qui sotto la frase di quella modifica. Dopo potrai cambiarla da qui.",
        blobNotFound:
          "Non esiste ancora un backup cifrato su questo server.",
        recoveryKeyReplacedOnServer:
          "Un altro dispositivo ha sostituito la chiave di recupero di questo account sul tuo server di sync, e la chiave su questo dispositivo non corrisponde più. Inserisci qui sotto la frase di recupero attuale dell'account. Il diario su questo dispositivo resta com'è.",
        rekeyServerUnsupported:
          "Il tuo server di sync è troppo vecchio per sostituire in sicurezza la chiave di recupero di questo account, quindi non è stato caricato nulla e il tuo backup è invariato. Aggiorna il server di sync, oppure inserisci qui sotto la frase di recupero attuale dell'account.",
        remoteBackupChanged:
          "Il backup sul server è stato modificato da un altro dispositivo. Ripristinarlo sostituisce i dati di questo dispositivo, quindi ciò che hai registrato qui dopo l'ultima sync va perso. Per conservare i giorni registrati solo qui, esportali prima come JSON nelle Impostazioni. Poi ripristina, importa il file e carica di nuovo.",
        invalidPayload:
          "Impossibile leggere il backup cifrato ricevuto dal server.",
        backupFromNewerApp:
          "Questo backup è stato creato da una versione più recente dell'app. Aggiorna l'app, poi ripristina di nuovo. Su questo dispositivo non è stato modificato nulla.",
        networkFailed:
          "Impossibile raggiungere il server di sync in questo momento.",
        recoveryExportUnavailable:
          "Questo dispositivo non può esportare la frase di recupero in questo momento.",
        recoveryExportFailed:
          "Impossibile esportare la frase di recupero in questo momento. Riprova.",
        deviceAuthUnavailable:
          "Imposta un codice o la biometria su questo dispositivo per continuare.",
        deviceAuthUnavailableRecreateKeys:
          "Imposta un codice o la biometria su questo dispositivo prima di ricreare le chiavi locali di sync.",
        deviceAuthUnavailableRestore:
          "Imposta un codice o la biometria su questo dispositivo prima di ripristinare i dati dal server di sync.",
        deviceAuthUnavailableDisconnect:
          "Imposta un codice o la biometria su questo dispositivo prima di disconnetterlo dal server di sync.",
        deviceAuthUnavailableDeleteAccount:
          "Imposta un codice o la biometria su questo dispositivo prima di eliminare il tuo account.",
        deviceAuthFailed:
          "Impossibile confermare la sicurezza del dispositivo in questo momento. Riprova.",
        saveFailed:
          "Impossibile preparare il sync cifrato in questo momento. Riprova.",
        syncFailed:
          "Impossibile caricare il backup cifrato in questo momento. Riprova.",
        staleGeneration:
          "Il backup sul server è più recente di questo caricamento. Controlla che data e ora di questo dispositivo siano corrette, poi riprova.",
        invalidBlob:
          "Il server non ha accettato questo backup. Controlla che data e ora di questo dispositivo siano corrette, poi riprova.",
        consentRequired:
          "La sincronizzazione richiede il tuo consenso a condividere dati con questa destinazione. Accetta l'informativa sulla condivisione dei dati quando compare, poi riprova.",
        restoreFailed:
          "Impossibile ripristinare il backup cifrato in questo momento. Riprova.",
        deleteAccountFailed:
          "Impossibile eliminare il tuo account in questo momento. Nulla è stato modificato. Riprova.",
        deleteAccountCleanupUnavailable:
          "L'eliminazione è stata interrotta per sicurezza. Il server non può confermare in questo momento che anche i tuoi dati sincronizzati verrebbero rimossi. Il tuo account e i tuoi dati restano intatti. Riprova più tardi.",
        deleteAccountServerErased:
          "Il tuo account Ovumcy Cloud è stato eliminato, ma i dati su questo dispositivo non sono stati cancellati del tutto. Riprova per finire di cancellare questo dispositivo.",
        registrationDisabled:
          "Questo server di sync non accetta nuovi account. Accedi invece a un account esistente.",
        loginInvalidLength:
          "Usa un login da 3 a 254 caratteri.",
        passwordTooLong:
          "La password è troppo lunga: al massimo 72 caratteri, meno con lettere non latine o emoji.",
        deviceLabelInvalidLength:
          "Usa un'etichetta del dispositivo da 2 a 64 caratteri, meno con lettere non latine o emoji.",
        backupTooLarge:
          "Il backup cifrato supera la dimensione accettata da questo server di sync. Non è stato caricato nulla.",
        serverBusy:
          "Il server di sync è occupato in questo momento. Non è stato modificato nulla. Riprova più tardi.",
        retryInSeconds:
          "Riprova tra %s s.",
      },
    },
    symptoms: {
      title: "Sintomi personalizzati",
      subtitle: "Crea etichette private e brevi per pattern che vuoi registrare.",
      name: "Nome del sintomo",
      namePlaceholder: "Scrivi il nome del sintomo",
      nameHint: "Usa 40 caratteri o meno. Per dettagli lunghi, usa le note.",
      icon: "Icona",
      add: "Aggiungi sintomo",
      save: "Salva sintomo",
      hide: "Nascondi",
      restore: "Ripristina",
      activeHeading: "Visibile nelle nuove voci",
      activeHint: "I sintomi personalizzati attivi appaiono nel cruscotto e nel calendario.",
      activeItem: "Visibile nelle nuove voci",
      archivedHeading: "Escluso dalle nuove voci",
      archivedHint: "I registri passati li mantengono. Ripristinane uno quando vuoi che torni nel selettore.",
      archivedItem: "Nascosto nelle nuove voci",
      archivedBadge: "Nascosto",
      empty: "Ancora nessun sintomo personalizzato. Aggiungine uno sopra per usarlo nelle nuove voci.",
      emptyActive:
        "Al momento non ci sono sintomi personalizzati visibili. Ripristinane uno sotto o aggiungine uno nuovo sopra.",
      created: "Sintomo personalizzato aggiunto.",
      updated: "Sintomo personalizzato aggiornato.",
      archived: "Sintomo personalizzato nascosto.",
      restored: "Sintomo personalizzato ripristinato.",
      errors: {
        labelRequired: "Il nome è obbligatorio.",
        labelTooLong:
          "Usa 40 caratteri o meno. Per dettagli lunghi, usa le note.",
        labelInvalidCharacters:
          "Usa solo testo semplice. Parentesi angolari e caratteri di controllo non sono consentiti.",
        duplicateLabel: "Quel nome esiste già nella tua lista.",
        catalogFull: "Hai raggiunto il limite di 200 sintomi personalizzati.",
        saveFailed: "Impossibile salvare questo sintomo in questo momento. Riprova.",
        notFound: "Impossibile trovare questo sintomo. Ricarica le impostazioni e riprova.",
      },
    },
    export: {
      title: "Esporta dati",
      subtitle:
        "Crea una copia locale o una tabella utile per un professionista sanitario a partire dai tuoi registri.",
      storageHint:
        "Le esportazioni includono solo le voci inserite manualmente. Le previsioni non sono incluse.",
      sensitiveHint:
        "I file esportati sono sensibili. Salvali e condividili solo dove ti fidi del dispositivo o della destinazione.",
      pdfCloudOnlyHint:
        "L'esportazione in PDF è un vantaggio di Ovumcy Cloud. CSV e JSON restano disponibili localmente su questo dispositivo.",
      pdfPlanHint:
        "Questo account Ovumcy Cloud richiede un piano attivo per sbloccare l'esportazione in PDF.",
      pdfScopeHint:
        "Il PDF contiene al massimo gli ultimi %d cicli completi e gli ultimi %d test di gravidanza dell'intervallo scelto.",
      noData:
        "Ancora nessuna voce registrata. Quando registrerai i giorni nel cruscotto o nel calendario, l'esportazione apparirà qui.",
      presetLabel: "Preimpostazioni",
      presetAll: "Tutto il periodo",
      preset30: "30 giorni",
      preset90: "90 giorni",
      preset365: "365 giorni",
      fromLabel: "Da",
      toLabel: "A",
      datePlaceholder: "AAAA-MM-GG",
      summaryTotalTemplate: "Voci totali: %d",
      summaryRangeTemplate: "Intervallo date: %s a %s",
      summaryRangeEmpty: "Intervallo date: -",
      csvAction: "Esporta CSV",
      jsonAction: "Esporta JSON",
      pdfAction: "Esporta PDF",
      csvStatus: "L'esportazione CSV è pronta.",
      jsonStatus:
        "La copia JSON è pronta. Controlla che il file sia stato salvato prima di farci affidamento.",
      pdfStatus: "Il report PDF è pronto.",
      includeCyclesLabel: "Includi i riepiloghi dei cicli rilevati",
      includeCyclesHint:
        "Aggiunge ogni ciclo completato, come lo descrivono il controllo del rialzo termico e le tue registrazioni, al file JSON e in un file CSV separato. Nessuna previsione.",
      cyclesAction: "Riepiloghi dei cicli come CSV",
      cyclesStatus: "Il CSV dei riepiloghi dei cicli è pronto.",
      errors: {
        invalidFromDate: "Usa una data di inizio valida.",
        invalidToDate: "Usa una data di fine valida.",
        invalidRange: "La data di fine deve essere uguale o successiva alla data di inizio.",
        pdfLocked:
          "L'esportazione in PDF è disponibile solo con un piano Ovumcy Cloud attivo.",
        exportFailed: "Impossibile preparare l'esportazione. Riprova.",
        deliveryUnavailable:
          "Questo dispositivo non può aprire la destinazione di esportazione in questo momento. Prova da un browser compatibile o da un dispositivo con condivisione/salvataggio.",
        deliveryFailed:
          "Il file è stato preparato, ma il download o la condivisione non è riuscito. Riprova.",
      },
    },
    import: {
      title: "Ripristina da backup",
      subtitle:
        "Importa un'esportazione JSON di questa app o della versione web di Ovumcy. Vengono aggiunti i giorni che non hai ancora. I giorni compilati da Ovumcy in automatico vengono sostituiti da quelli del file. Nulla di ciò che hai inserito viene sovrascritto o cancellato.",
      pickAction: "Scegli file di esportazione",
      previewTitle: "Pronto per il ripristino",
      previewCreatedTemplate: "Backup creato: %s",
      previewRangeTemplate: "Periodo del backup: %s a %s",
      previewTotalTemplate: "Voci nel backup: %d",
      previewAddTemplate: "Giorni da ripristinare: %d",
      previewSkipTemplate:
        "Giorni già su questo dispositivo (restano invariati): %d",
      previewRejectTemplate: "Voci che non possono essere importate: %d",
      previewUnrecognizedTemplate: "Giorni con dati non riconosciuti e tralasciati: %d",
      previewSymptomsTemplate: "Nuovi sintomi personalizzati: %d",
      previewPregnanciesTemplate: "Nuove gravidanze registrate: %d",
      previewKickSessionsTemplate: "Nuove sessioni di conteggio dei calci: %d",
      previewContractionSessionsTemplate: "Nuove sessioni di contrazioni: %d",
      previewPostpartumRecordsTemplate: "Nuovi record post-partum: %d",
      previewScreeningResponsesTemplate: "Nuovi momenti: %d",
      previewScreeningResponsesSkippedTemplate:
        "Momenti saltati (duplicati o non leggibili): %d",
      previewStartsLeftOutTemplate:
        "Inizi delle mestruazioni esclusi perché questo dispositivo ha già una propria registrazione per quel giorno o quelle mestruazioni: %d",
      previewRecordsLeftOutTemplate:
        "Dati di gravidanza, post parto e timer esclusi (non leggibili, o qui ce n'è già uno attuale dello stesso tipo): %d",
      previewProfileRestore:
        "Le impostazioni del ciclo del backup verranno applicate — questo dispositivo ha ancora le impostazioni predefinite.",
      previewProfileKept: "Le tue impostazioni attuali restano invariate.",
      previewSettingsOffered:
        "Questo backup contiene impostazioni che non verranno applicate, perché questo dispositivo è già configurato.",
      previewSettingsOptIn:
        "Usa anche le impostazioni del backup (ciclo, obiettivo, campi monitorati, aspetto) dove questo dispositivo ha ancora quelle predefinite",
      previewSettingsTaken:
        "Le impostazioni che qui sono ancora predefinite verranno prese dal backup. Ciò che hai impostato resta, così come l'inizio delle ultime mestruazioni, il blocco dell'app e la protezione dello schermo.",
      previewCrisisContactTemplate: "Contatto di supporto che verrà aggiunto: %s",
      successSettingsNote:
        "Le impostazioni del backup sono state applicate dove questo dispositivo aveva ancora quelle predefinite.",
      previewSymptomsOverLimitTemplate:
        "Sintomi personalizzati non aggiunti perché la lista è piena: %d",
      previewRemindersOptIn:
        "Attiva anche i promemoria salvati in questo backup",
      previewChanged:
        "Questo dispositivo è cambiato dopo l'anteprima. Controlla i numeri aggiornati e conferma di nuovo.",
      previewNothingNew:
        "Tutto il contenuto di questo backup è già su questo dispositivo.",
      previewNothingToAdd: "Non c'è nulla da aggiungere da questo backup.",
      confirmAction: "Ripristina ora",
      cancelAction: "Annulla",
      applyingLabel: "Ripristino in corso...",
      successTemplate: "Ripristinati %d giorni (%d già presenti, %d ignorati).",
      successTemplateOne: "Ripristinato %d giorno (%d già presenti, %d ignorati).",
      successProfileNote:
        "Le impostazioni del ciclo sono state ripristinate dal backup.",
      errors: {
        malformed:
          "Questo file non può essere letto come backup. Scegli un'esportazione JSON non modificata creata da Ovumcy.",
        unrecognizedFormat: "Questo file non è un'esportazione Ovumcy valida.",
        newerVersion:
          "Questo backup è stato creato da una versione più recente di Ovumcy. Aggiorna l'app e riprova.",
        tooLarge: "Quel file è troppo grande per l'importazione.",
        pickUnavailable:
          "La scelta dei file non è disponibile su questo dispositivo al momento.",
        readFailed: "Impossibile leggere il file selezionato. Riprova.",
        importInterrupted:
          "Il ripristino si è interrotto prima della fine. Alcune voci potrebbero essere già state aggiunte. Ripristina di nuovo lo stesso file per aggiungere il resto; nulla viene aggiunto due volte.",
        importFailed: "Ripristino fallito. Riprova.",
      },
    },
    danger: {
      title: "Zona pericolosa",
      subtitle:
        "Chiudere l'app non elimina i dati locali. Usa questa opzione solo se vuoi eliminare i registri sulla salute di questo dispositivo.",
      clearTitle: "Elimina tutti i dati locali",
      clearSubtitle:
        "Elimina configurazione iniziale, impostazioni del profilo, registri giornalieri, dati di gravidanza e post-partum, momenti di check-in, sintomi personalizzati, stato locale di esportazione, chiavi di sync e frase di recupero, e riporta l'app alla configurazione iniziale.",
      confirmationLabel: "Scrivi CLEAR per confermare",
      confirmationPlaceholder: "CLEAR",
      confirmationHint:
        "Questa operazione non può essere annullata dall'app. Esporta prima una copia se vuoi conservare i registri. Un backup su un server di sync resta lì, ma lo apre solo la frase di recupero che hai annotato. Il partner che hai invitato può ancora leggere l'ultima copia condivisa. Se non lo vuoi, revoca prima l'accesso.",
      deviceAuthPrompt:
        "Conferma con la sicurezza del dispositivo per eliminare i dati locali di questo dispositivo.",
      action: "Elimina dati locali",
      success: "Dati locali eliminati. Ritorno alla configurazione iniziale.",
      invalidConfirmation:
        "Scrivi esattamente CLEAR per confermare l'eliminazione dei dati locali.",
      deviceAuthUnavailable:
        "Imposta un codice o la biometria su questo dispositivo prima di eliminare i dati locali.",
      deviceAuthFailed:
        "Impossibile confermare la sicurezza del dispositivo in questo momento. Riprova.",
      failed:
        "Impossibile eliminare i dati locali in questo momento. Riprova.",
    },
    status: {
      cycleSaved: "Impostazioni del ciclo salvate. Le previsioni sono state aggiornate.",
      cycleSavedStartFromLoggedDays:
        "Impostazioni del ciclo salvate. L'inizio dell'ultimo ciclo è stato preso dai giorni registrati, quindi è diverso dalla data inserita.",
      trackingSaved: "I campi di tracciamento sono stati aggiornati per il cruscotto e il calendario.",
      invalidLastPeriodStart:
        "Inserisci una data di inizio dell'ultimo ciclo compresa nell'ultimo anno e non nel futuro.",
      spottingLastPeriodStart:
        "Questo giorno è registrato come spotting, quindi non può iniziare un ciclo. Modifica prima il giorno nel calendario.",
      saveFailed: "Impossibile salvare le impostazioni. Riprova.",
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Apri Ovumcy Cloud",
      pdfExportTitle: "PDF per il tuo professionista sanitario",
    },
  },
  da: settingsCopyDa,
  ms: settingsCopyMs,
  de: settingsCopyDe,
  fr: settingsCopyFr,
};

export function getSettingsCopy(language: string | null | undefined) {
  return settingsCopyCatalog[resolveCopyLanguage(language)];
}
