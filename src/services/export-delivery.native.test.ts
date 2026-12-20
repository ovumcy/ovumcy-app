import * as Sharing from "expo-sharing";

import { createPlatformExportDeliveryClient } from "./export-delivery.native";

const mockFileState = {
  exists: false,
  uri: "file:///cache/ovumcy-export-2026-03-19.pdf",
  create: jest.fn(),
  write: jest.fn(),
  delete: jest.fn(() => {
    mockFileState.exists = false;
  }),
};

jest.mock("expo-file-system", () => {
  return {
    Paths: {
      cache: "/cache",
    },
    File: jest.fn().mockImplementation(() => {
      mockFileState.exists = false;

      return {
        get exists() {
          return mockFileState.exists;
        },
        get uri() {
          return mockFileState.uri;
        },
        create: jest.fn(() => {
          mockFileState.exists = true;
          mockFileState.create();
        }),
        write: mockFileState.write,
        delete: mockFileState.delete,
      };
    }),
  };
});

jest.mock("expo-sharing", () => {
  return {
    isAvailableAsync: jest.fn(),
    shareAsync: jest.fn(),
  };
});

describe("export-delivery.native", () => {
  beforeEach(() => {
    mockFileState.exists = false;
    mockFileState.create.mockReset();
    mockFileState.write.mockReset();
    mockFileState.delete.mockReset();
    mockFileState.delete.mockImplementation(() => {
      mockFileState.exists = false;
    });
  });

  it("writes every artifact under the exports subdirectory of the cache, never the cache root", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockResolvedValue(undefined);
    const { File } = jest.requireMock("expo-file-system") as { File: jest.Mock };
    File.mockClear();

    await createPlatformExportDeliveryClient().deliver({
      filename: "ovumcy-private-export-2026-03-19.txt",
      mimeType: "text/plain",
      content: "phrase\n",
    });

    expect(File).toHaveBeenCalledWith(
      "/cache",
      "exports",
      "ovumcy-private-export-2026-03-19.txt",
    );
  });

  it("deletes the temporary export file after a successful share", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockResolvedValue(undefined);
    const deliveryClient = createPlatformExportDeliveryClient();

    const result = await deliveryClient.deliver({
      filename: "ovumcy-export-2026-03-19.pdf",
      mimeType: "application/pdf",
      content: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    });

    expect(result).toEqual({ ok: true });
    expect(Sharing.shareAsync).toHaveBeenCalledWith(mockFileState.uri, {
      mimeType: "application/pdf",
      dialogTitle: "Export Ovumcy data",
    });
    expect(mockFileState.create).toHaveBeenCalledTimes(1);
    expect(mockFileState.write).toHaveBeenCalledWith(
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    );
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("reports delivery_unavailable instead of rejecting when the availability probe throws", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockRejectedValue(new Error("probe failed"));
    const deliveryClient = createPlatformExportDeliveryClient();

    await expect(
      deliveryClient.deliver({
        filename: "ovumcy-export-2026-03-19.pdf",
        mimeType: "application/pdf",
        content: "test",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "delivery_unavailable" });
    expect(mockFileState.create).not.toHaveBeenCalled();
  });

  it("deletes the temporary export file after a failed share", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockRejectedValue(new Error("share failed"));
    const deliveryClient = createPlatformExportDeliveryClient();

    const result = await deliveryClient.deliver({
      filename: "ovumcy-export-2026-03-19.pdf",
      mimeType: "application/pdf",
      content: "test",
    });

    expect(result).toEqual({
      ok: false,
      errorCode: "delivery_failed",
    });
    expect(mockFileState.create).toHaveBeenCalledTimes(1);
    expect(mockFileState.write).toHaveBeenCalledWith("test");
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("deletes the temporary export file and skips the share when the write fails", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockClear();
    mockFileState.write.mockRejectedValue(new Error("disk full"));
    const deliveryClient = createPlatformExportDeliveryClient();

    const result = await deliveryClient.deliver({
      filename: "ovumcy-export-2026-03-19.pdf",
      mimeType: "application/pdf",
      content: "test",
    });

    expect(result).toEqual({ ok: false, errorCode: "delivery_failed" });
    expect(mockFileState.create).toHaveBeenCalledTimes(1);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
    expect(mockFileState.exists).toBe(false);
  });

  it("keeps a successful share successful when the cleanup delete throws", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockResolvedValue(undefined);
    mockFileState.delete.mockImplementation(() => {
      throw new Error("delete failed");
    });
    const deliveryClient = createPlatformExportDeliveryClient();

    await expect(
      deliveryClient.deliver({
        filename: "ovumcy-export-2026-03-19.pdf",
        mimeType: "application/pdf",
        content: "test",
      }),
    ).resolves.toEqual({ ok: true });
    expect(mockFileState.delete).toHaveBeenCalledTimes(1);
  });

  it("reports delivery_failed without sharing when clearing a stale file throws", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockClear();
    mockFileState.delete.mockImplementation(() => {
      throw new Error("delete failed");
    });
    const { File } = jest.requireMock("expo-file-system") as { File: jest.Mock };
    File.mockImplementationOnce(() => ({
      exists: true,
      uri: mockFileState.uri,
      create: mockFileState.create,
      write: mockFileState.write,
      delete: mockFileState.delete,
    }));
    const deliveryClient = createPlatformExportDeliveryClient();

    const result = await deliveryClient.deliver({
      filename: "ovumcy-export-2026-03-19.pdf",
      mimeType: "application/pdf",
      content: "test",
    });

    expect(result).toEqual({ ok: false, errorCode: "delivery_failed" });
    expect(mockFileState.create).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });
});
