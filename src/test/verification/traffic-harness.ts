import { utf8ToBytes } from "@noble/hashes/utils.js";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type CapturedRequest = {
  method: string;
  url: string;
  path: string;
  headers: Record<string, string>;
  body: Uint8Array;
};

export type CapturedExchange = CapturedRequest & {
  status: number | null;
  responseBody: Uint8Array;
  tampered: boolean;
};

// Stands where a hostile operator stands: sees the request after TLS, may
// forward it, rewrite the upstream answer, or answer without forwarding.
// Null passes the upstream answer through, so its body must stay unread.
export type Interceptor = (
  request: CapturedRequest,
  forward: () => Promise<Response>,
) => Promise<Response | null>;

export type TrafficHarness = {
  fetch: FetchLike;
  exchanges: CapturedExchange[];
  // Requests to an origin outside the allowlist; each is refused unsent.
  refusedOrigins: string[];
  setInterceptor(interceptor: Interceptor | null): void;
};

function originOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}`;
}

function headersToRecord(headers: HeadersInit | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  new Headers(headers ?? {}).forEach((value, key) => {
    record[key] = value;
  });
  return record;
}

function bodyBytes(body: BodyInit | null | undefined): Uint8Array {
  if (body === undefined || body === null) {
    return new Uint8Array();
  }
  if (typeof body === "string") {
    return utf8ToBytes(body);
  }
  if (body instanceof Uint8Array) {
    return body;
  }
  if (body instanceof ArrayBuffer) {
    return new Uint8Array(body);
  }
  throw new Error("traffic harness: unsupported request body type");
}

export function createTrafficHarness(input: {
  upstream: FetchLike;
  allowedOrigins: readonly string[];
}): TrafficHarness {
  const allowed = new Set(input.allowedOrigins.map(originOf));
  const exchanges: CapturedExchange[] = [];
  const refusedOrigins: string[] = [];
  let interceptor: Interceptor | null = null;

  const harnessFetch: FetchLike = async (url, init) => {
    const origin = originOf(url);
    if (!allowed.has(origin)) {
      refusedOrigins.push(origin);
      throw new TypeError("traffic harness: origin outside the allowlist");
    }
    const request: CapturedRequest = {
      method: (init?.method ?? "GET").toUpperCase(),
      url,
      path: new URL(url).pathname,
      headers: headersToRecord(init?.headers),
      body: bodyBytes(init?.body),
    };
    const exchange: CapturedExchange = {
      ...request,
      status: null,
      responseBody: new Uint8Array(),
      tampered: false,
    };
    exchanges.push(exchange);

    let forwarded: Response | null = null;
    const forward = async () => {
      forwarded = await input.upstream(url, init);
      return forwarded;
    };
    const response = interceptor ? await interceptor(request, forward) : await forward();
    const final = response ?? (forwarded as Response | null) ?? (await forward());
    if (final.bodyUsed) {
      throw new Error("traffic harness: interceptor read the answer and returned null");
    }
    exchange.tampered = final !== forwarded;

    const buffer = new Uint8Array(await final.arrayBuffer());
    exchange.status = final.status;
    exchange.responseBody = buffer;
    const copy = new Response(buffer.byteLength === 0 ? null : buffer, {
      status: final.status,
      headers: final.headers,
    });
    if (final.redirected || final.url) {
      Object.defineProperty(copy, "redirected", { value: final.redirected });
      Object.defineProperty(copy, "url", { value: final.url });
    }
    return copy;
  };

  return {
    fetch: harnessFetch,
    exchanges,
    refusedOrigins,
    setInterceptor(next) {
      interceptor = next;
    },
  };
}

export async function readJSON<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export function jsonResponse(status: number, payload: unknown, from?: Response): Response {
  const headers = new Headers(from?.headers ?? {});
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Response(JSON.stringify(payload), { status, headers });
}
