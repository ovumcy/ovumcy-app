// Upper bound on a sync or managed-cloud response body. The sync server's blob
// cap (max_blob_bytes, 16 MiB by default) is only known from a response this
// bound also covers, so it is fixed: four times that default leaves room for
// base64 expansion and several blobs in one listing.
export const MAX_RESPONSE_BYTES = 64 << 20;

// Largest raw blob whose base64 download, plus its JSON envelope, still fits
// under MAX_RESPONSE_BYTES. An upload above it could never be restored here.
export const MAX_DOWNLOADABLE_BLOB_BYTES = Math.floor(
  ((MAX_RESPONSE_BYTES - (64 << 10)) * 3) / 4,
);

// The server refuses a blob over its limit only after the package write; a
// blob this client could not download again is refused whatever the server says.
export function exceedsBlobUploadLimit(byteLength: number, serverMaxBlobBytes: number): boolean {
  return (
    byteLength > MAX_DOWNLOADABLE_BLOB_BYTES ||
    (serverMaxBlobBytes > 0 && byteLength > serverMaxBlobBytes)
  );
}

/**
 * Reads a response body as text, refusing (null) once it exceeds `maxBytes`.
 * A declared Content-Length is checked before the read; otherwise the stream
 * is counted chunk by chunk and `abort` stops the transfer at the bound, so a
 * chunked or transparently decompressed body is never buffered past it.
 */
export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  abort: () => void,
): Promise<string | null> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    abort();
    return null;
  }

  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    return new TextEncoder().encode(text).byteLength > maxBytes ? null : text;
  }

  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      abort();
      void reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
