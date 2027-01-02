import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MANAGED_CLOUD_ENDPOINTS } from "../test/managed-cloud-endpoint-sweep";
import {
  answerFirstSteps,
  createCloudOpaqueServer,
  createOpaqueServer,
  type OpaqueServer,
} from "../test/opaque-server";
import { SYNC_ENDPOINTS } from "../test/sync-api-endpoint-sweep";
import { NEW_TYPED_PASSWORD, TYPED_PASSWORD } from "../test/typed-passwords";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import { createSyncAPIClient } from "./sync-api-client";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));

jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: (input: Uint8Array) =>
    jest
      .requireActual<typeof import("../test/opaque-server")>("../test/opaque-server")
      .stretchForTest(input),
}));

// Holds the table "Where the app uses the account password" of the data flow map
// to what the two API clients send.

const DATA_FLOW_MAP = readFileSync(
  join(__dirname, "../../docs/security/protocol/DATA_FLOW_MAP.md"),
  "utf8",
);

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Sent = { url: string; init: RequestInit };
const answerNothing: Fetch = async () => new Response("{}", { status: 200 });
const isFirstStep = ({ url }: Sent) => new URL(url).pathname.startsWith("/auth/opaque/");

/** The name of every field of a request body, at any depth. */
function readFieldNames(body: RequestInit["body"]): string[] {
  const names: string[] = [];
  JSON.parse(String(body ?? "{}"), (name, value: unknown) => {
    names.push(name);
    return value;
  });
  return names;
}

/** The methods that begin a proof or a record of the password. None may send it. */
async function findPasswordProvers<Client>(
  endpoints: Record<string, (client: Client) => Promise<unknown>>,
  createClient: (fetch: Fetch) => Client,
  createServer: () => OpaqueServer,
): Promise<string[]> {
  const senders: string[] = [];
  const passwordFields: string[] = [];
  const provers: string[] = [];
  for (const [method, call] of Object.entries(endpoints)) {
    const sent: Sent[] = [];
    const answer = answerFirstSteps(answerNothing, createServer());
    await call(
      createClient((url, init) => {
        sent.push({ url, init });
        return answer(url, init);
      }),
    );
    const isProver = isFirstStep(sent[0]!);
    // A first step is followed by the request that it is for.
    expect(sent.map(isFirstStep)).toEqual(isProver ? [true, false] : [false]);
    for (const { url, init } of sent) {
      // The URL and the headers never carry one, whichever method it is.
      const outsideTheBody = `${decodeURIComponent(url)} ${JSON.stringify([
        ...new Headers(init.headers),
      ])}`;
      for (const password of [TYPED_PASSWORD, NEW_TYPED_PASSWORD]) {
        expect(outsideTheBody).not.toContain(password);
      }
    }
    const bodies = sent.map(({ init }) => String(init.body ?? "")).join("\n");
    if (bodies.includes(TYPED_PASSWORD) || bodies.includes(NEW_TYPED_PASSWORD)) senders.push(method);
    for (const { init } of sent) {
      const fields = readFieldNames(init.body).filter((name) => /password/i.test(name));
      passwordFields.push(...fields.map((name) => `${method}: ${name}`));
    }
    if (isProver) provers.push(method);
  }
  expect(senders).toEqual([]);
  expect(passwordFields).toEqual([]);
  return provers.sort();
}

/** The methods in the first column of the table under this heading. */
function readListedMethods(heading: string): string[] {
  const section = DATA_FLOW_MAP.split(`\n### ${heading}\n`)[1]?.split(/\n##/)[0] ?? "";
  return [...section.matchAll(/^\| `(\w+)` \|/gm)].map(([, method]) => method!).sort();
}

describe("the table of the places that use the account password", () => {
  it("lists every request of the sync client that proves or sets a password, and none sends one", async () => {
    const provers = await findPasswordProvers(
      SYNC_ENDPOINTS,
      (fetch) => createSyncAPIClient("https://sync.example.test", fetch),
      createOpaqueServer,
    );
    expect(provers).toHaveLength(13);
    expect(readListedMethods("Self-hosted sync server")).toEqual(provers);
  });

  it("lists every request of the cloud client that proves or sets a password, and none sends one", async () => {
    const provers = await findPasswordProvers(
      MANAGED_CLOUD_ENDPOINTS,
      (fetch) => createManagedCloudAPIClient("https://cloud.example.test", fetch),
      createCloudOpaqueServer,
    );
    expect(provers).toHaveLength(12);
    expect(readListedMethods("Ovumcy Cloud account service")).toEqual(provers);
  });
});
