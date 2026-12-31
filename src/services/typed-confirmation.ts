/** Whether the word that a destructive action asks for was typed, in any case, alone. */
export function isTypedWord(typed: string, word: string): boolean {
  return typed.trim().toUpperCase() === word.toUpperCase();
}
