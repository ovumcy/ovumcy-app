import {
  exceedsBlobUploadLimit,
  MAX_DOWNLOADABLE_BLOB_BYTES,
  MAX_RESPONSE_BYTES,
  readBoundedResponseText,
} from "./bounded-response-body";

describe("exceedsBlobUploadLimit", () => {
  it("refuses a blob this client could not download again, whatever the server allows", () => {
    expect(exceedsBlobUploadLimit(MAX_DOWNLOADABLE_BLOB_BYTES + 1, 0)).toBe(true);
    expect(exceedsBlobUploadLimit(MAX_DOWNLOADABLE_BLOB_BYTES + 1, 1 << 30)).toBe(true);
    expect(exceedsBlobUploadLimit(MAX_DOWNLOADABLE_BLOB_BYTES, 0)).toBe(false);
  });

  it("keeps the server's own smaller limit", () => {
    expect(exceedsBlobUploadLimit(17, 16)).toBe(true);
    expect(exceedsBlobUploadLimit(16, 16)).toBe(false);
  });

  it("leaves the largest downloadable blob's base64 under the response bound", () => {
    expect(Math.ceil(MAX_DOWNLOADABLE_BLOB_BYTES / 3) * 4).toBeLessThan(MAX_RESPONSE_BYTES);
  });
});

function streamedResponse(chunks: Uint8Array[], headers: Record<string, string> = {}) {
  let index = 0;
  const pulled: number[] = [];
  const cancel = jest.fn();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled.push(index);
      const chunk = chunks[index];
      index += 1;
      if (chunk === undefined) {
        controller.close();
      } else {
        controller.enqueue(chunk);
      }
    },
    cancel,
  });
  return { response: new Response(body, { status: 200, headers }), pulled, cancel };
}

describe("readBoundedResponseText", () => {
  it("refuses a declared oversize body before reading it and aborts the request", async () => {
    const { response } = streamedResponse([new Uint8Array(4)], {
      "Content-Length": "11",
    });
    const getReader = jest.spyOn(response.body as ReadableStream<Uint8Array>, "getReader");
    const abort = jest.fn();

    await expect(readBoundedResponseText(response, 10, abort)).resolves.toBeNull();
    expect(abort).toHaveBeenCalledTimes(1);
    expect(getReader).not.toHaveBeenCalled();
  });

  it("stops reading an undeclared body at the bound, aborts and cancels the stream", async () => {
    const chunk = new Uint8Array(6).fill(0x61);
    const { response, cancel } = streamedResponse([chunk, chunk, chunk, chunk]);
    const abort = jest.fn();

    await expect(readBoundedResponseText(response, 10, abort)).resolves.toBeNull();
    expect(abort).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("decodes a body within the bound, a multi-byte character split across chunks included", async () => {
    const bytes = new TextEncoder().encode('{"a":"Ø"}');
    const split = bytes.indexOf(0xc3) + 1;
    const { response } = streamedResponse([bytes.slice(0, split), bytes.slice(split)]);
    const abort = jest.fn();

    await expect(readBoundedResponseText(response, bytes.length, abort)).resolves.toBe(
      '{"a":"Ø"}',
    );
    expect(abort).not.toHaveBeenCalled();
  });

  it("counts bytes, not characters, when the platform offers no body stream", async () => {
    const response = new Response(null, { status: 200 });
    Object.defineProperty(response, "body", { value: null });
    jest.spyOn(response, "text").mockResolvedValue("ØØØØØØ");

    await expect(readBoundedResponseText(response, 11, jest.fn())).resolves.toBeNull();
    await expect(
      readBoundedResponseText(
        Object.assign(new Response(null), { text: async () => "ØØØØØ" }),
        11,
        jest.fn(),
      ),
    ).resolves.toBe("ØØØØØ");
  });
});
