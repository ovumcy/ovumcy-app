import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MANAGED_CLOUD_ENDPOINTS } from "../test/managed-cloud-endpoint-sweep";
import { answerFirstSteps } from "../test/opaque-server";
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

/** The methods that send the password, and those that begin a proof or a record of it. */
async function findPasswordUses<Client>(
  endpoints: Record<string, (client: Client) => Promise<unknown>>,
  createClient: (fetch: Fetch) => Client,
  createAnswer: () => Fetch = () => answerNothing,
): Promise<{ senders: string[]; provers: string[] }> {
  const senders: string[] = [];
  const provers: string[] = [];
  for (const [method, call] of Object.entries(endpoints)) {
    const sent: Sent[] = [];
    const answer = createAnswer();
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
    if (isProver) provers.push(method);
  }
  return { senders: senders.sort(), provers: provers.sort() };
}

/** The methods in the first column of the table under this heading. */
function readListedMethods(heading: string): string[] {
  const section = DATA_FLOW_MAP.split(`\n### ${heading}\n`)[1]?.split(/\n##/)[0] ?? "";
  return [...section.matchAll(/^\| `(\w+)` \|/gm)].map(([, method]) => method!).sort();
}

describe("the table of the places that use the account password", () => {
  it("lists every request of the sync client that proves or sets a password, and none sends one", async () => {
    const { senders, provers } = await findPasswordUses(
      SYNC_ENDPOINTS,
      (fetch) => createSyncAPIClient("https://sync.example.test", fetch),
      () => answerFirstSteps(answerNothing),
    );
    expect(senders).toEqual([]);
    expect(provers).toHaveLength(13);
    expect(readListedMethods("Self-hosted sync server")).toEqual(provers);
  });

  it("lists every request of the cloud client that carries a password", async () => {
    const { senders } = await findPasswordUses(MANAGED_CLOUD_ENDPOINTS, (fetch) =>
      createManagedCloudAPIClient("https://cloud.example.test", fetch),
    );
    expect(senders).toHaveLength(12);
    expect(readListedMethods("Ovumcy Cloud account service")).toEqual(senders);
  });
});
