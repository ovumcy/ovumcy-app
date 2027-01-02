import type { InterfaceLanguage } from "../models/profile";
import type { SyncProofCopy } from "./sync-proof-copy";

export type RecoveryKeyStepUpCopy = {
  title: string;
  explanation: string;
  passwordLabel: string;
  codeLabel: string;
  confirmLabel: string;
  cancelLabel: string;
  // Managed recovery-phrase rotation only: shown while the change is in flight.
  inProgressLabel?: string;
  // Managed recovery-phrase rotation only: the candidate phrase shown before
  // the request.
  candidate?: {
    title: string;
    notice: string;
    acknowledgeLabel: string;
  };
  errors: {
    invalidCurrentPassword: string;
    totpInvalidCode: string;
    totpReplayed: string;
    rateLimited: string;
    // Managed recovery-phrase rotation only.
    rotationUnconfirmed?: string;
    rotationFailed?: string;
    totpNotConfigured?: string;
    syncNotConfigured?: string;
    serverUpdateRequired?: string;
    totpFreshCodeRequired?: string;
    proof?: SyncProofCopy;
  };
};

const en: RecoveryKeyStepUpCopy = {
  title: "Confirm with your password",
  explanation:
    "This upload replaces your account's recovery key. Confirm with your account password.",
  passwordLabel: "Account password",
  codeLabel: "6-digit code",
  confirmLabel: "Confirm",
  cancelLabel: "Cancel",
  errors: {
    invalidCurrentPassword: "Wrong password. Try again.",
    totpInvalidCode: "Wrong code. Try again.",
    totpReplayed: "That code was already used. Wait for the next one.",
    rateLimited: "Too many attempts. Try again later.",
  },
};

const de: RecoveryKeyStepUpCopy = {
  title: "Mit Passwort bestätigen",
  explanation:
    "Dieser Upload ersetzt den Wiederherstellungsschlüssel Ihres Kontos. Bestätigen Sie mit Ihrem Kontopasswort.",
  passwordLabel: "Kontopasswort",
  codeLabel: "6-stelliger Code",
  confirmLabel: "Bestätigen",
  cancelLabel: "Abbrechen",
  errors: {
    invalidCurrentPassword: "Falsches Passwort. Versuchen Sie es erneut.",
    totpInvalidCode: "Falscher Code. Versuchen Sie es erneut.",
    totpReplayed: "Dieser Code wurde bereits verwendet. Warten Sie auf den nächsten.",
    rateLimited: "Zu viele Versuche. Versuchen Sie es später erneut.",
  },
};

const fr: RecoveryKeyStepUpCopy = {
  title: "Confirmer avec votre mot de passe",
  explanation:
    "Cet envoi remplace la clé de récupération de votre compte. Confirmez avec le mot de passe du compte.",
  passwordLabel: "Mot de passe du compte",
  codeLabel: "Code à 6 chiffres",
  confirmLabel: "Confirmer",
  cancelLabel: "Annuler",
  errors: {
    invalidCurrentPassword: "Mot de passe incorrect. Réessayez.",
    totpInvalidCode: "Code incorrect. Réessayez.",
    totpReplayed: "Ce code a déjà été utilisé. Attendez le suivant.",
    rateLimited: "Trop de tentatives. Réessayez plus tard.",
  },
};

const ru: RecoveryKeyStepUpCopy = {
  title: "Подтвердите паролем",
  explanation:
    "Эта загрузка заменит ключ восстановления Вашего аккаунта. Подтвердите паролем от аккаунта.",
  passwordLabel: "Пароль аккаунта",
  codeLabel: "6-значный код",
  confirmLabel: "Подтвердить",
  cancelLabel: "Отмена",
  errors: {
    invalidCurrentPassword: "Неверный пароль. Попробуйте ещё раз.",
    totpInvalidCode: "Неверный код. Попробуйте ещё раз.",
    totpReplayed: "Этот код уже использован. Дождитесь следующего.",
    rateLimited: "Слишком много попыток. Попробуйте позже.",
  },
};

const es: RecoveryKeyStepUpCopy = {
  title: "Confirma con tu contraseña",
  explanation:
    "Esta subida sustituye la clave de recuperación de tu cuenta. Confirma con la contraseña de la cuenta.",
  passwordLabel: "Contraseña de la cuenta",
  codeLabel: "Código de 6 dígitos",
  confirmLabel: "Confirmar",
  cancelLabel: "Cancelar",
  errors: {
    invalidCurrentPassword: "Contraseña incorrecta. Inténtalo de nuevo.",
    totpInvalidCode: "Código incorrecto. Inténtalo de nuevo.",
    totpReplayed: "Ese código ya se usó. Espera al siguiente.",
    rateLimited: "Demasiados intentos. Inténtalo más tarde.",
  },
};

const it: RecoveryKeyStepUpCopy = {
  title: "Conferma con la password",
  explanation:
    "Questo caricamento sostituisce la chiave di recupero del tuo account. Conferma con la password dell'account.",
  passwordLabel: "Password dell'account",
  codeLabel: "Codice a 6 cifre",
  confirmLabel: "Conferma",
  cancelLabel: "Annulla",
  errors: {
    invalidCurrentPassword: "Password errata. Riprova.",
    totpInvalidCode: "Codice errato. Riprova.",
    totpReplayed: "Quel codice è già stato usato. Attendi quello nuovo.",
    rateLimited: "Troppi tentativi. Riprova più tardi.",
  },
};

const da: RecoveryKeyStepUpCopy = {
  title: "Bekræft med din adgangskode",
  explanation:
    "Denne upload erstatter gendannelsesnøglen til din konto. Bekræft med din kontos adgangskode.",
  passwordLabel: "Kontoens adgangskode",
  codeLabel: "6-cifret kode",
  confirmLabel: "Bekræft",
  cancelLabel: "Annullér",
  errors: {
    invalidCurrentPassword: "Forkert adgangskode. Prøv igen.",
    totpInvalidCode: "Forkert kode. Prøv igen.",
    totpReplayed: "Den kode er allerede brugt. Vent på den næste.",
    rateLimited: "For mange forsøg. Prøv igen senere.",
  },
};

const ms: RecoveryKeyStepUpCopy = {
  title: "Sahkan dengan kata laluan anda",
  explanation:
    "Muat naik ini menggantikan kunci pemulihan akaun anda. Sahkan dengan kata laluan akaun anda.",
  passwordLabel: "Kata laluan akaun",
  codeLabel: "Kod 6 digit",
  confirmLabel: "Sahkan",
  cancelLabel: "Batal",
  errors: {
    invalidCurrentPassword: "Kata laluan salah. Cuba lagi.",
    totpInvalidCode: "Kod salah. Cuba lagi.",
    totpReplayed: "Kod itu sudah digunakan. Tunggu kod yang seterusnya.",
    rateLimited: "Terlalu banyak percubaan. Cuba lagi nanti.",
  },
};

const COPY: Record<InterfaceLanguage, RecoveryKeyStepUpCopy> = {
  en,
  de,
  fr,
  ru,
  es,
  it,
  da,
  ms,
};

export function selectRecoveryKeyStepUpCopy(
  language: InterfaceLanguage,
): RecoveryKeyStepUpCopy {
  return COPY[language] ?? en;
}
