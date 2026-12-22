import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import { createCanaryScanner, makeCanaryToken } from "./canary";
import { createTrafficHarness, jsonResponse, readJSON } from "./traffic-harness";

describe("canary scanner", () => {
  const value = "CANARY-note-5f1e0c2b9a";
  const scanner = createCanaryScanner([{ label: "note", value }]);
  const encodings = (data: Uint8Array | string) =>
    scanner.scan("sample", data).map((hit) => hit.encoding);

  it("mints distinct tokens under the prefix", () => {
    const first = makeCanaryToken("CANARY");
    expect(first).toMatch(/^CANARY-[0-9a-f]{24}$/);
    expect(makeCanaryToken("CANARY")).not.toBe(first);
  });

  it("finds the value in plain text, percent-encoding, hex and UTF-16", () => {
    expect(encodings(`{"notes":"${value}"}`)).toContain("plain");
    expect(encodings(`q=${encodeURIComponent(value)}`)).toContain("plain");
    expect(encodings(bytesToHex(utf8ToBytes(value)))).toContain("hex");
    expect(encodings(bytesToHex(utf8ToBytes(value)).toUpperCase())).toContain(
      "hex-upper",
    );
    const wide = new Uint8Array(value.length * 2);
    [...value].forEach((char, index) => {
      wide[index * 2] = char.charCodeAt(0);
    });
    expect(encodings(wide)).toContain("utf16le");
  });

  it.each([0, 1, 2, 5])(
    "finds the value base64-encoded at stream offset %i, standard and URL-safe",
    (offset) => {
      const prefix = "x".repeat(offset);
      const encoded = fromByteArray(utf8ToBytes(`${prefix}${value}!tail`));
      expect(encodings(encoded)).toContain("base64");
      const urlSafe = encoded.replace(/\+/g, "-").replace(/\//g, "_");
      expect(encodings(urlSafe)).toContain("base64");
    },
  );

  it("finds a bare SHA-256 of the value in hex, base64 and raw bytes", () => {
    const digest = sha256(utf8ToBytes(value));
    expect(encodings(bytesToHex(digest))).toContain("sha256-hex");
    expect(encodings(fromByteArray(digest))).toContain("sha256-base64");
    expect(encodings(digest)).toContain("sha256-raw");
  });

  it("reports nothing for unrelated or encrypted-looking data", () => {
    const random = new Uint8Array(4096);
    globalThis.crypto.getRandomValues(random);
    expect(scanner.scan("random", random)).toEqual([]);
    expect(scanner.scan("base64", fromByteArray(random))).toEqual([]);
    expect(scanner.scan("other", '{"notes":"CANARY-note-000000"}')).toEqual([]);
  });

  it("finds a byte canary raw, as hex and as base64 of its bytes", () => {
    const key = Uint8Array.from({ length: 32 }, (_, index) => (index * 37 + 11) & 0xff);
    const keyScanner = createCanaryScanner([{ label: "key", value: key }]);
    const found = (data: Uint8Array | string) =>
      keyScanner.scan("sample", data).map((hit) => hit.encoding);
    expect(found(key)).toContain("raw");
    expect(found(bytesToHex(key))).toContain("hex");
    expect(found(`{"k":"${fromByteArray(key)}"}`)).toContain("base64");
    expect(found("unrelated")).toEqual([]);
  });

  it("does not take the seconds of a timestamp for a numeric canary", () => {
    const numeric = createCanaryScanner([{ label: "bbt", value: "36.79" }]);
    const session = '{"expires_at":"2026-12-22T14:36:36.791234567Z"}';
    expect(numeric.scan("response", session)).toEqual([]);
    expect(numeric.scan("wal", utf8ToBytes(session))).toEqual([]);
  });

  it.each([
    '{"expires_at":"2026-12-22T14:36:36.791234567Z","bbt":36.79}',
    "2026-12-22T14:36:05.123456789Z36.79",
    "2026-12-22T14:36:05.12345678936.79",
    "/sync/blob?t=36.79",
    "14:36.79",
    "36.7912",
  ])("still finds a numeric canary leaked in %s", (leak) => {
    const numeric = createCanaryScanner([{ label: "bbt", value: "36.79" }]);
    expect(numeric.scan("sample", leak).map((hit) => hit.encoding)).toContain("plain");
    expect(numeric.scan("sample", utf8ToBytes(leak))).not.toEqual([]);
  });

  it("names the label and source of every hit", () => {
    expect(scanner.scan("PUT /sync/blob", value)).toContainEqual({
      label: "note",
      encoding: "plain",
      source: "PUT /sync/blob",
    });
  });
});

describe("traffic harness", () => {
  const base = "https://sync.example.test";

  function upstreamReturning(status: number, body: string | null) {
    return jest.fn(async () => new Response(body, { status }));
  }

  it("records the request and the upstream answer", async () => {
    const upstream = upstreamReturning(200, '{"ok":true}');
    const harness = createTrafficHarness({ upstream, allowedOrigins: [base] });
    const response = await harness.fetch(`${base}/sync/blob?x=1`, {
      method: "put",
      headers: { Authorization: "Bearer t" },
      body: '{"a":1}',
    });

    await expect(readJSON(response)).resolves.toEqual({ ok: true });
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(harness.exchanges).toHaveLength(1);
    const [exchange] = harness.exchanges;
    expect(exchange).toMatchObject({
      method: "PUT",
      path: "/sync/blob",
      status: 200,
      tampered: false,
      headers: { authorization: "Bearer t" },
    });
    expect(new TextDecoder().decode(exchange!.body)).toBe('{"a":1}');
    expect(new TextDecoder().decode(exchange!.responseBody)).toBe('{"ok":true}');
  });

  it("captures byte bodies and empty responses", async () => {
    const harness = createTrafficHarness({
      upstream: upstreamReturning(204, null),
      allowedOrigins: [base],
    });
    const bytes = Uint8Array.from([1, 2, 3]);
    const response = await harness.fetch(`${base}/a`, { method: "POST", body: bytes });
    expect(response.status).toBe(204);
    expect(harness.exchanges[0]!.body).toEqual(bytes);
    await harness.fetch(`${base}/b`, { method: "POST", body: bytes.buffer });
    expect(harness.exchanges[1]!.body).toEqual(bytes);
    await harness.fetch(`${base}/c`);
    expect(harness.exchanges[2]!.method).toBe("GET");
    expect(harness.exchanges[2]!.body).toEqual(new Uint8Array());
  });

  it("refuses an unsupported body type", async () => {
    const harness = createTrafficHarness({
      upstream: upstreamReturning(200, null),
      allowedOrigins: [base],
    });
    await expect(
      harness.fetch(`${base}/a`, { method: "POST", body: new URLSearchParams("a=1") }),
    ).rejects.toThrow("unsupported request body type");
  });

  it("refuses an origin outside the allowlist without sending", async () => {
    const upstream = upstreamReturning(200, null);
    const harness = createTrafficHarness({ upstream, allowedOrigins: [base] });
    await expect(harness.fetch("https://collector.example.test/v1")).rejects.toThrow(
      "outside the allowlist",
    );
    expect(upstream).not.toHaveBeenCalled();
    expect(harness.refusedOrigins).toEqual(["https://collector.example.test"]);
    expect(harness.exchanges).toEqual([]);
  });

  it("lets an interceptor rewrite, replace or pass the upstream answer", async () => {
    const upstream = upstreamReturning(200, '{"generation":2}');
    const harness = createTrafficHarness({ upstream, allowedOrigins: [base] });

    harness.setInterceptor(async (_request, forward) => {
      const original = await forward();
      const payload = await readJSON<{ generation: number }>(original);
      return jsonResponse(200, { generation: payload.generation - 1 }, original);
    });
    await expect(readJSON(await harness.fetch(`${base}/sync/blob`))).resolves.toEqual({
      generation: 1,
    });
    expect(harness.exchanges[0]!.tampered).toBe(true);

    harness.setInterceptor(async () => jsonResponse(404, { error: "x" }));
    const replaced = await harness.fetch(`${base}/sync/blob`);
    expect(replaced.status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);

    harness.setInterceptor(async () => null);
    await harness.fetch(`${base}/sync/blob`);
    expect(harness.exchanges[2]!.tampered).toBe(false);
    expect(upstream).toHaveBeenCalledTimes(2);

    harness.setInterceptor(null);
    await harness.fetch(`${base}/sync/blob`);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it("fails loudly when an interceptor reads the answer and passes it through", async () => {
    const harness = createTrafficHarness({
      upstream: upstreamReturning(200, "{}"),
      allowedOrigins: [base],
    });
    harness.setInterceptor(async (_request, forward) => {
      await (await forward()).text();
      return null;
    });
    await expect(harness.fetch(`${base}/sync/blob`)).rejects.toThrow(
      "interceptor read the answer",
    );
  });

  it("keeps the redirect markers of a forged answer", async () => {
    const harness = createTrafficHarness({
      upstream: upstreamReturning(200, null),
      allowedOrigins: [base],
    });
    harness.setInterceptor(async () => {
      const forged = new Response("{}", { status: 200 });
      Object.defineProperty(forged, "redirected", { value: true });
      Object.defineProperty(forged, "url", { value: "https://evil.example.test/x" });
      return forged;
    });
    const response = await harness.fetch(`${base}/sync/blob`);
    expect(response.redirected).toBe(true);
    expect(response.url).toBe("https://evil.example.test/x");
  });
});
