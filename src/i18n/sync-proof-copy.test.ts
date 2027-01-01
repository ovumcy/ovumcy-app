import { syncProofCopy } from "./sync-proof-copy";

const LANGUAGES = Object.entries(syncProofCopy);
const CODES = Object.keys(syncProofCopy.en).sort();

const WRONG =
  /wrong|incorrect|invalid|falsch|ungültig|sbagliat|errat[oa]|inválid|неверн|неправильн|невірн|nieprawidłow|błędn/i;

describe("the sentences about a proof of the password", () => {
  it.each(LANGUAGES)("are all there in %s, each one different", (_language, copy) => {
    expect(Object.keys(copy).sort()).toEqual(CODES);
    expect(new Set(Object.values(copy)).size).toBe(CODES.length);
    for (const sentence of Object.values(copy)) expect(sentence.trim().length).toBeGreaterThan(10);
  });

  it.each(LANGUAGES)("never say in %s that something typed is wrong", (_language, copy) => {
    for (const sentence of Object.values(copy)) expect(sentence).not.toMatch(WRONG);
  });

  it.each(LANGUAGES)("name in %s the setting that the operator has to change", (_language, copy) => {
    expect(copy.server_name_not_allowed).toContain("ALLOWED_HOSTS");
  });

  it.each(LANGUAGES)("do not promise in %s that a used proof changed nothing", (_language, copy) => {
    // The sentence that the harmless endings share, whatever the language.
    const sentences = (text: string) => text.split(/(?<=[.!])\s+/);
    const unchanged = sentences(copy.server_not_proven).filter((sentence) =>
      sentences(copy.cancelled).includes(sentence),
    );
    expect(unchanged).toHaveLength(1);
    expect(copy.server_update_required).toContain(unchanged[0]);
    expect(copy.proof_used).not.toContain(unchanged[0]);
  });
});
