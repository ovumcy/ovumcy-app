import type { InterfaceLanguage } from "../models/profile";

import { getSettingsCopy } from "./settings-copy";

// Each question or advice names what the person loses, in every language: the
// words below are the ones that carry it.
type LossWords = {
  diaryHere: RegExp;
  exportFirst: RegExp;
  lost: RegExp;
  newPhraseOpensNothingOld: RegExp;
  partnerStillReads: RegExp;
  phrase: RegExp;
  pregnancy: RegExp;
  revoke: RegExp;
  syncKeys: RegExp;
};

const WORDS: Record<InterfaceLanguage, LossWords> = {
  en: {
    diaryHere: /diary.*on this device are erased/,
    exportFirst: /[Ee]xport/,
    lost: /is lost/,
    newPhraseOpensNothingOld: /cannot be opened with the new phrase/,
    partnerStillReads: /can still read the last shared copy/,
    phrase: /recovery phrase/,
    pregnancy: /pregnancy and postpartum/,
    revoke: /revoke their access/,
    syncKeys: /sync keys/,
  },
  de: {
    diaryHere: /Tagebuch.*auf diesem Gerät werden gelöscht/,
    exportFirst: /[Ee]xportieren Sie/,
    lost: /geht (dabei )?verloren/,
    newPhraseOpensNothingOld: /mit der neuen Phrase nicht öffnen/,
    partnerStillReads: /kann die zuletzt geteilte Kopie weiterhin lesen/,
    phrase: /Wiederherstellungsphrase/,
    pregnancy: /Schwangerschafts- und Wochenbett/,
    revoke: /widerrufen/,
    syncKeys: /Sync-Schlüssel/,
  },
  fr: {
    diaryHere: /journal.*de cet appareil sont aussi effacés/,
    exportFirst: /[Ee]xportez/,
    lost: /est perdu/,
    newPhraseOpensNothingOld: /ne s'ouvrent pas avec la nouvelle phrase/,
    partnerStillReads: /peut toujours lire la dernière copie partagée/,
    phrase: /phrase de récupération/,
    pregnancy: /grossesse et de post-partum/,
    revoke: /retire[rz]/,
    syncKeys: /clés de sync/,
  },
  ru: {
    diaryHere: /Дневник.*на этом устройстве тоже будут удалены/,
    exportFirst: /экспортируйте/,
    lost: /пропадёт/,
    newPhraseOpensNothingOld: /новой фразой не открыть/,
    partnerStillReads: /сможет читать последнюю переданную копию/,
    phrase: /фраз[ау] восстановления/,
    pregnancy: /беременности и послеродовом/,
    revoke: /отзов[иё]те/,
    syncKeys: /ключи синхронизации/,
  },
  es: {
    diaryHere: /borran el diario.*de este dispositivo/,
    exportFirst: /[Ee]xp(orta|órtalos)/,
    lost: /se pierde/i,
    newPhraseOpensNothingOld: /no se pueden abrir con la nueva frase/,
    partnerStillReads: /aún puede leer la última copia compartida/,
    phrase: /frase de recuperación/,
    pregnancy: /embarazo y posparto/,
    revoke: /revo(ca|ques)/,
    syncKeys: /claves de sync/,
  },
  it: {
    diaryHere: /eliminati anche il diario.*su questo dispositivo/,
    exportFirst: /[Ee]sporta/,
    lost: /va perso/,
    newPhraseOpensNothingOld: /non si aprono con la nuova frase/,
    partnerStillReads: /può ancora leggere l'ultima copia condivisa/,
    phrase: /frase di recupero/,
    pregnancy: /gravidanza e post-partum/,
    revoke: /revo(ca|chi)/,
    syncKeys: /chiavi di sync/,
  },
  da: {
    diaryHere: /Dagbogen.*på denne enhed slettes også/,
    exportFirst: /eksportér/i,
    lost: /går tabt/,
    newPhraseOpensNothingOld: /kan ikke åbnes med den nye frase/,
    partnerStillReads: /kan stadig læse den senest delte kopi/,
    phrase: /gendannelsesfrase/,
    pregnancy: /graviditet og tiden efter fødslen/,
    revoke: /træk/,
    syncKeys: /synkroniseringsnøgler/,
  },
  ms: {
    diaryHere: /Diari.*pada peranti ini turut dipadam/,
    exportFirst: /eksport/i,
    lost: /akan hilang/,
    newPhraseOpensNothingOld: /tidak boleh dibuka dengan frasa baharu/,
    partnerStillReads: /masih boleh membaca salinan terakhir yang dikongsi/,
    phrase: /frasa pemulihan/,
    pregnancy: /kehamilan dan lepas bersalin/,
    revoke: /batalkan/,
    syncKeys: /kunci segerak/,
  },
};

describe.each(Object.entries(WORDS))("data-loss wording in %s", (language, words) => {
  const { account, danger } = getSettingsCopy(language);

  it("says that deleting the account erases the diary on this device", () => {
    expect(account.deleteAccountPrompt).toMatch(words.diaryHere);
    expect(account.deleteAccountPrompt).toMatch(words.exportFirst);
  });

  it("says that a restore loses what is recorded only on this device", () => {
    expect(account.restorePrompt).toMatch(words.lost);
    expect(account.errors.remoteBackupChanged).toMatch(words.lost);
    expect(account.errors.remoteBackupChanged).toMatch(words.exportFirst);
    expect(account.errors.remoteBackupChanged).toContain("JSON");
  });

  it("does not promise older backups back with a new recovery phrase", () => {
    expect(account.regeneratePrompt).toMatch(words.newPhraseOpensNothingOld);
  });

  it("names the pregnancy records, sync keys and recovery phrase a local wipe removes", () => {
    expect(danger.clearSubtitle).toMatch(words.pregnancy);
    expect(danger.clearSubtitle).toMatch(words.syncKeys);
    expect(danger.clearSubtitle).toMatch(words.phrase);
    expect(danger.confirmationHint).toMatch(words.phrase);
  });

  it("says that a partner still reads the last shared copy until access is revoked", () => {
    for (const text of [
      danger.confirmationHint,
      account.disconnectPromptManaged,
      account.syncTargetChangePrompt,
    ]) {
      expect(text).toMatch(words.partnerStillReads);
      expect(text).toMatch(words.revoke);
    }
  });
});
