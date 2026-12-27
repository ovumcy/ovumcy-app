import type { InterfaceLanguage } from "../models/profile";

export type ExistingBackupCopy = {
  // Under step 1, while the device holds no key: a phrase created here would
  // hide "Restore access" and could not open a backup made before.
  restoreInsteadHint: string;
  otherPhraseError: string;
};

const STRINGS: Record<InterfaceLanguage, ExistingBackupCopy> = {
  en: {
    restoreInsteadHint:
      "Already have a backup? Do not create a new phrase. Choose “Restore access” in the next step and enter the phrase you saved.",
    otherPhraseError:
      "This backup was made with another recovery phrase, so this device cannot open it. Nothing was changed. To restore it, enter its recovery phrase below. A backup sent from here can replace it.",
  },
  ru: {
    restoreInsteadHint:
      "Уже есть резервная копия? Не создавайте новую фразу. Выберите «Восстановить доступ» на следующем шаге и введите сохранённую фразу.",
    otherPhraseError:
      "Эта резервная копия сделана с другой фразой восстановления, поэтому это устройство не может её открыть. Ничего не изменено. Чтобы восстановить её, введите её фразу ниже. Копия, отправленная отсюда, может её заменить.",
  },
  es: {
    restoreInsteadHint:
      "¿Ya tienes una copia de respaldo? No crees una frase nueva. Elige «Restaurar acceso» en el paso siguiente e introduce la frase que guardaste.",
    otherPhraseError:
      "Esta copia de respaldo se hizo con otra frase de recuperación, por lo que este dispositivo no puede abrirla. No se cambió nada. Para restaurarla, introduce su frase de recuperación abajo. Una copia subida desde aquí puede reemplazarla.",
  },
  de: {
    restoreInsteadHint:
      "Sie haben schon eine Sicherung? Erstellen Sie keine neue Phrase. Wählen Sie im nächsten Schritt „Zugriff wiederherstellen“ und geben Sie die aufbewahrte Phrase ein.",
    otherPhraseError:
      "Diese Sicherung wurde mit einer anderen Wiederherstellungsphrase erstellt, daher kann dieses Gerät sie nicht öffnen. Es wurde nichts geändert. Um sie wiederherzustellen, geben Sie unten ihre Wiederherstellungsphrase ein. Eine von hier hochgeladene Sicherung kann sie ersetzen.",
  },
  fr: {
    restoreInsteadHint:
      "Vous avez déjà une sauvegarde ? Ne créez pas de nouvelle phrase. Choisissez « Restaurer l'accès » à l'étape suivante et saisissez la phrase que vous avez conservée.",
    otherPhraseError:
      "Cette sauvegarde a été faite avec une autre phrase de récupération, cet appareil ne peut donc pas l'ouvrir. Rien n'a été modifié. Pour la restaurer, saisissez sa phrase de récupération ci-dessous. Une sauvegarde envoyée d'ici peut la remplacer.",
  },
  it: {
    restoreInsteadHint:
      "Hai già un backup? Non creare una nuova frase. Scegli «Ripristina accesso» nel passaggio successivo e inserisci la frase che hai conservato.",
    otherPhraseError:
      "Questo backup è stato creato con un'altra frase di recupero, quindi questo dispositivo non può aprirlo. Non è stato modificato nulla. Per ripristinarlo, inserisci qui sotto la sua frase di recupero. Un backup caricato da qui può sostituirlo.",
  },
  da: {
    restoreInsteadHint:
      "Har du allerede en backup? Opret ikke en ny frase. Vælg “Gendan adgang” i næste trin, og indtast den frase, du har gemt.",
    otherPhraseError:
      "Denne backup er lavet med en anden gendannelsesfrase, så denne enhed kan ikke åbne den. Intet er ændret. For at gendanne den skal du indtaste dens gendannelsesfrase nedenfor. En backup sendt herfra kan erstatte den.",
  },
  ms: {
    restoreInsteadHint:
      "Sudah ada sandaran? Jangan cipta frasa baharu. Pilih “Pulihkan akses” dalam langkah seterusnya dan masukkan frasa yang anda simpan.",
    otherPhraseError:
      "Sandaran ini dibuat dengan frasa pemulihan lain, jadi peranti ini tidak dapat membukanya. Tiada apa-apa diubah. Untuk memulihkannya, masukkan frasa pemulihannya di bawah. Sandaran yang dimuat naik dari sini boleh menggantikannya.",
  },
};

export function getExistingBackupCopy(language: InterfaceLanguage): ExistingBackupCopy {
  return STRINGS[language];
}
