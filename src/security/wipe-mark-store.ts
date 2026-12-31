const WIPE_MARK_STORE_KEY = "ovumcy.wipe-in-progress";
const MARK_SET = "wipe";
const MARK_SPENT = "none";

export interface WipeMarkStoreBackend {
  deleteItem(key: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/**
 * Notes that a wipe of this device was begun and has not come to its end. The
 * entry holds nothing else.
 */
export interface WipeMarkStore {
  clearWipeMark(): Promise<void>;
  isWipeMarked(): Promise<boolean>;
  markWipe(): Promise<void>;
}

export function createWipeMarkStore(backend: WipeMarkStoreBackend): WipeMarkStore {
  return {
    // A mark that cannot be deleted is overwritten, so that it never asks for
    // what is stored after the wipe. The failed delete is still reported.
    async clearWipeMark(): Promise<void> {
      try {
        await backend.deleteItem(WIPE_MARK_STORE_KEY);
      } catch (error) {
        await backend.setItem(WIPE_MARK_STORE_KEY, MARK_SPENT);
        throw error;
      }
    },

    async isWipeMarked(): Promise<boolean> {
      return (await backend.getItem(WIPE_MARK_STORE_KEY)) === MARK_SET;
    },

    async markWipe(): Promise<void> {
      await backend.setItem(WIPE_MARK_STORE_KEY, MARK_SET);
    },
  };
}
