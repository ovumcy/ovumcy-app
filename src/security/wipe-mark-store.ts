const WIPE_MARK_STORE_KEY = "ovumcy.wipe-in-progress";

/**
 * What a wipe that was begun still has to delete: "all" the diary and the
 * secrets, "secrets" only the secrets. The entry holds nothing else.
 */
export type WipeMark = "all" | "secrets";

export interface WipeMarkStoreBackend {
  deleteItem(key: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface WipeMarkStore {
  clearWipeMark(): Promise<void>;
  readWipeMark(): Promise<WipeMark | null>;
  writeWipeMark(mark: WipeMark): Promise<void>;
}

export function createWipeMarkStore(backend: WipeMarkStoreBackend): WipeMarkStore {
  return {
    async clearWipeMark(): Promise<void> {
      await backend.deleteItem(WIPE_MARK_STORE_KEY);
    },

    // An unknown value asks for no deletion.
    async readWipeMark(): Promise<WipeMark | null> {
      const value = await backend.getItem(WIPE_MARK_STORE_KEY);
      return value === "all" || value === "secrets" ? value : null;
    },

    async writeWipeMark(mark: WipeMark): Promise<void> {
      await backend.setItem(WIPE_MARK_STORE_KEY, mark);
    },
  };
}
