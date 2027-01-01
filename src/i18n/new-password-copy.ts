import type { InterfaceLanguage } from "../models/profile";
import type { NewPasswordErrorCode } from "../sync/new-password-check";
import { resolveCopyLanguage } from "./runtime";

// Why a new password was refused, one sentence for each reason. The account,
// settings and partner catalogs all carry these.
export type NewPasswordCopy = Record<NewPasswordErrorCode, string>;

const newPasswordCopy: Record<InterfaceLanguage, NewPasswordCopy> = {
  en: {
    password_too_short:
      "Password must be at least 12 characters, not counting spaces at the start or end.",
    password_too_long: "This password is too long. Use a shorter one.",
    password_unreadable_text:
      "This password contains a character that cannot be stored. Type it again.",
    password_too_common:
      "This password is too common and easy to guess. Choose another.",
    password_has_product_name:
      "The password must not contain the name Ovumcy. Choose another.",
    password_has_sign_in_name:
      "The password must not contain your login or Account ID. Choose another.",
    new_password_must_differ: "New password must be different from the current one.",
  },
  de: {
    password_too_short:
      "Das Passwort muss mindestens 12 Zeichen lang sein; Leerzeichen am Anfang und am Ende zählen nicht.",
    password_too_long: "Dieses Passwort ist zu lang. Verwenden Sie ein kürzeres.",
    password_unreadable_text:
      "Dieses Passwort enthält ein Zeichen, das nicht gespeichert werden kann. Geben Sie es erneut ein.",
    password_too_common:
      "Dieses Passwort ist weit verbreitet und leicht zu erraten. Wählen Sie ein anderes.",
    password_has_product_name:
      "Das Passwort darf den Namen Ovumcy nicht enthalten. Wählen Sie ein anderes.",
    password_has_sign_in_name:
      "Das Passwort darf Ihren Login oder Ihre Account-ID nicht enthalten. Wählen Sie ein anderes.",
    new_password_must_differ:
      "Das neue Passwort muss sich vom aktuellen unterscheiden.",
  },
  fr: {
    password_too_short:
      "Le mot de passe doit comporter au moins 12 caractères, sans compter les espaces au début et à la fin.",
    password_too_long: "Ce mot de passe est trop long. Utilisez-en un plus court.",
    password_unreadable_text:
      "Ce mot de passe contient un caractère qui ne peut pas être enregistré. Saisissez-le à nouveau.",
    password_too_common:
      "Ce mot de passe est très courant et facile à deviner. Choisissez-en un autre.",
    password_has_product_name:
      "Le mot de passe ne doit pas contenir le nom Ovumcy. Choisissez-en un autre.",
    password_has_sign_in_name:
      "Le mot de passe ne doit pas contenir votre login ni votre ID de compte. Choisissez-en un autre.",
    new_password_must_differ:
      "Le nouveau mot de passe doit être différent de l'actuel.",
  },
  ru: {
    password_too_short:
      "Пароль должен содержать не менее 12 символов, не считая пробелов в начале и конце.",
    password_too_long: "Этот пароль слишком длинный. Выберите покороче.",
    password_unreadable_text:
      "В пароле есть символ, который нельзя сохранить. Введите пароль ещё раз.",
    password_too_common:
      "Этот пароль слишком распространён, его легко угадать. Выберите другой.",
    password_has_product_name:
      "Пароль не должен содержать название Ovumcy. Выберите другой.",
    password_has_sign_in_name:
      "Пароль не должен содержать имя для входа или ID аккаунта. Выберите другой.",
    new_password_must_differ: "Новый пароль должен отличаться от текущего.",
  },
  es: {
    password_too_short:
      "La contraseña debe tener al menos 12 caracteres, sin contar los espacios al principio y al final.",
    password_too_long: "Esta contraseña es demasiado larga. Usa una más corta.",
    password_unreadable_text:
      "Esta contraseña contiene un carácter que no se puede guardar. Escríbela de nuevo.",
    password_too_common:
      "Esta contraseña es muy común y fácil de adivinar. Elige otra.",
    password_has_product_name:
      "La contraseña no debe contener el nombre Ovumcy. Elige otra.",
    password_has_sign_in_name:
      "La contraseña no debe contener tu login ni tu ID de cuenta. Elige otra.",
    new_password_must_differ: "La nueva contraseña debe ser distinta de la actual.",
  },
  it: {
    password_too_short:
      "La password deve contenere almeno 12 caratteri, senza contare gli spazi all'inizio e alla fine.",
    password_too_long: "Questa password è troppo lunga. Usane una più corta.",
    password_unreadable_text:
      "Questa password contiene un carattere che non può essere salvato. Digitala di nuovo.",
    password_too_common:
      "Questa password è molto comune e facile da indovinare. Scegline un'altra.",
    password_has_product_name:
      "La password non deve contenere il nome Ovumcy. Scegline un'altra.",
    password_has_sign_in_name:
      "La password non deve contenere il tuo login o il tuo ID account. Scegline un'altra.",
    new_password_must_differ:
      "La nuova password deve essere diversa da quella corrente.",
  },
  da: {
    password_too_short:
      "Adgangskoden skal være mindst 12 tegn, mellemrum i starten og slutningen ikke medregnet.",
    password_too_long: "Denne adgangskode er for lang. Brug en kortere.",
    password_unreadable_text:
      "Denne adgangskode indeholder et tegn, der ikke kan gemmes. Skriv den igen.",
    password_too_common:
      "Denne adgangskode er meget almindelig og let at gætte. Vælg en anden.",
    password_has_product_name:
      "Adgangskoden må ikke indeholde navnet Ovumcy. Vælg en anden.",
    password_has_sign_in_name:
      "Adgangskoden må ikke indeholde dit login eller dit konto-ID. Vælg en anden.",
    new_password_must_differ:
      "Den nye adgangskode skal være en anden end den nuværende.",
  },
  ms: {
    password_too_short:
      "Kata laluan mestilah sekurang-kurangnya 12 aksara, tidak termasuk ruang di permulaan dan di hujung.",
    password_too_long: "Kata laluan ini terlalu panjang. Gunakan yang lebih pendek.",
    password_unreadable_text:
      "Kata laluan ini mengandungi aksara yang tidak boleh disimpan. Taip semula.",
    password_too_common:
      "Kata laluan ini terlalu biasa dan mudah diteka. Pilih yang lain.",
    password_has_product_name:
      "Kata laluan tidak boleh mengandungi nama Ovumcy. Pilih yang lain.",
    password_has_sign_in_name:
      "Kata laluan tidak boleh mengandungi log masuk atau ID akaun anda. Pilih yang lain.",
    new_password_must_differ:
      "Kata laluan baharu mesti berbeza daripada kata laluan semasa.",
  },
};

export function getNewPasswordCopy(language: string): NewPasswordCopy {
  return newPasswordCopy[resolveCopyLanguage(language)];
}
