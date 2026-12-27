import * as DocumentPicker from "expo-document-picker";

import { createPlatformImportFilePickerClient } from "./import-file-picker.native";
import { MAX_IMPORT_FILE_BYTES } from "./import-limits";

const mockFileState = {
  exists: false,
  bytes: new Uint8Array(0),
  offset: 0,
  bytesRead: 0,
  readError: null as Error | null,
  open: jest.fn(),
  close: jest.fn(),
  delete: jest.fn(() => {
    mockFileState.exists = false;
  }),
};

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///var/mobile/Containers/Data/Application/A1/Library/Caches/" } },
  FileMode: { ReadOnly: "r" },
  File: jest.fn().mockImplementation(() => ({
    get exists() {
      return mockFileState.exists;
    },
    open: (mode: string) => {
      mockFileState.open(mode);
      return {
        readBytes: (length: number) => {
          if (mockFileState.readError) {
            return Promise.reject(mockFileState.readError);
          }
          const chunk = mockFileState.bytes.slice(
            mockFileState.offset,
            mockFileState.offset + length,
          );
          mockFileState.offset += chunk.length;
          mockFileState.bytesRead += chunk.length;
          return Promise.resolve(chunk);
        },
        close: mockFileState.close,
      };
    },
    delete: mockFileState.delete,
  })),
}));

const mockGetDocumentAsync = jest.mocked(DocumentPicker.getDocumentAsync);

const IOS_COPY =
  "file:///private/var/mobile/Containers/Data/Application/A1/tmp/com.ovumcy.app-Inbox/backup.json";

function pickedAsset(size?: number, uri = IOS_COPY) {
  return {
    canceled: false as const,
    assets: [
      {
        name: "backup.json",
        uri,
        lastModified: 0,
        ...(size === undefined ? {} : { size }),
      },
    ],
  };
}

function setContent(text: string) {
  mockFileState.bytes = new TextEncoder().encode(text);
}

describe("import-file-picker.native", () => {
  beforeEach(() => {
    mockGetDocumentAsync.mockReset();
    mockFileState.exists = true;
    mockFileState.offset = 0;
    mockFileState.bytesRead = 0;
    mockFileState.readError = null;
    setContent('{"app":"ovumcy"}');
    mockFileState.open.mockReset();
    mockFileState.close.mockReset();
    mockFileState.delete.mockClear();
  });

  it("restricts the picker to JSON documents and asks for no cache copy on iOS", async () => {
    mockGetDocumentAsync.mockResolvedValue({ canceled: true, assets: null });

    await createPlatformImportFilePickerClient("ios").pick();

    expect(mockGetDocumentAsync).toHaveBeenCalledWith({
      type: ["application/json", "text/json"],
      copyToCacheDirectory: false,
      multiple: false,
    });
  });

  it("reads the picked file in place on Android and never deletes it", async () => {
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(64));

    const result = await createPlatformImportFilePickerClient("android").pick();

    expect(mockGetDocumentAsync).toHaveBeenCalledWith(
      expect.objectContaining({ copyToCacheDirectory: false }),
    );
    expect(result).toEqual({ status: "picked", content: '{"app":"ovumcy"}' });
    expect(mockFileState.open).toHaveBeenCalledWith("r");
    expect(mockFileState.close).toHaveBeenCalledTimes(1);
    expect(mockFileState.delete).not.toHaveBeenCalled();
  });

  it("never deletes a file outside the app's temporary directory", async () => {
    for (const uri of [
      "file:///private/var/mobile/Library/Mobile%20Documents/com~apple~CloudDocs/backup.json",
      "file:///private/var/mobile/Containers/Data/Application/B2/tmp/backup.json",
      "file:///private/var/mobile/Containers/Data/Application/A1/Documents/backup.json",
    ]) {
      mockFileState.offset = 0;
      mockGetDocumentAsync.mockResolvedValue(pickedAsset(64, uri));

      const result = await createPlatformImportFilePickerClient("ios").pick();

      expect(result.status).toBe("picked");
    }
    expect(mockFileState.delete).not.toHaveBeenCalled();
  });

  it("returns the file content and deletes the iOS copy after a successful read", async () => {
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(64));

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result).toEqual({ status: "picked", content: '{"app":"ovumcy"}' });
    expect(mockFileState.close).toHaveBeenCalledTimes(1);
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("reassembles a file read over several chunks", async () => {
    const text = `"${"a".repeat(1024 * 1024 + 512)}"`;
    setContent(text);
    mockGetDocumentAsync.mockResolvedValue(pickedAsset());

    const result = await createPlatformImportFilePickerClient("android").pick();

    expect(result).toEqual({ status: "picked", content: text });
  });

  it("deletes the iOS copy and closes the handle even when reading fails", async () => {
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(64));
    mockFileState.readError = new Error("io failure");

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result).toEqual({ status: "failed", errorCode: "read_failed" });
    expect(mockFileState.close).toHaveBeenCalledTimes(1);
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("rejects a file the provider reports oversized without opening it, still deleting the copy", async () => {
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(MAX_IMPORT_FILE_BYTES + 1));

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result).toEqual({ status: "failed", errorCode: "too_large" });
    expect(mockFileState.open).not.toHaveBeenCalled();
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("stops reading one byte past the cap when the provider reports no size", async () => {
    mockFileState.bytes = new Uint8Array(MAX_IMPORT_FILE_BYTES + 4096);
    mockGetDocumentAsync.mockResolvedValue(pickedAsset());

    const result = await createPlatformImportFilePickerClient("android").pick();

    expect(result).toEqual({ status: "failed", errorCode: "too_large" });
    expect(mockFileState.bytesRead).toBe(MAX_IMPORT_FILE_BYTES + 1);
    expect(mockFileState.close).toHaveBeenCalledTimes(1);
  });

  it("rejects an oversized file even when the provider understates its size", async () => {
    mockFileState.bytes = new Uint8Array(MAX_IMPORT_FILE_BYTES + 1);
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(64));

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result).toEqual({ status: "failed", errorCode: "too_large" });
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
  });

  it("accepts a file of exactly the cap", async () => {
    mockFileState.bytes = new Uint8Array(MAX_IMPORT_FILE_BYTES).fill(0x20);
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(MAX_IMPORT_FILE_BYTES));

    const result = await createPlatformImportFilePickerClient("android").pick();

    expect(result.status).toBe("picked");
  });

  it("skips the delete when the cache copy is already gone", async () => {
    mockFileState.exists = false;
    mockGetDocumentAsync.mockResolvedValue(pickedAsset(64));

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result.status).toBe("picked");
    expect(mockFileState.delete).not.toHaveBeenCalled();
  });

  it("maps a cancelled picker to a quiet cancelled result", async () => {
    mockGetDocumentAsync.mockResolvedValue({ canceled: true, assets: null });

    const result = await createPlatformImportFilePickerClient("ios").pick();

    expect(result).toEqual({ status: "cancelled" });
    expect(mockFileState.delete).not.toHaveBeenCalled();
  });

  it("maps a picker launch failure to pick_unavailable", async () => {
    mockGetDocumentAsync.mockRejectedValue(new Error("no activity"));

    const result = await createPlatformImportFilePickerClient().pick();

    expect(result).toEqual({ status: "failed", errorCode: "pick_unavailable" });
    expect(mockFileState.delete).not.toHaveBeenCalled();
  });
});
