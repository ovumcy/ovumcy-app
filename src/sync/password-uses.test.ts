import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MANAGED_CLOUD_ENDPOINTS } from "../test/managed-cloud-endpoint-sweep";
import { SYNC_ENDPOINTS } from "../test/sync-api-endpoint-sweep";
import { NEW_TYPED_PASSWORD, TYPED_PASSWORD } from "../test/typed-passwords";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import { createSyncAPIClient } from "./sync-api-client";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));

// Holds the table "Where the app uses the account password" of the data flow map
// to what the two API clients send.

const DATA_FLOW_MAP = readFileSync(
  join(__dirname, "../../docs/security/protocol/DATA_FLOW_MAP.md"),
  "utf8",
);

type Sent = { url: string; init: RequestInit };

/** The methods that send the password, and those that begin a proof or a record of it. */
async function findPasswordUses<Client>(
  endpoints: Record<string, (client: Client) => Promise<unknown>>,
  createClient: (fetch: (url: string, init: RequestInit) => Promise<Response>) => Client,
): Promise<{ senders: string[]; provers: string[] }> {
  const senders: string[] = [];
  const provers: string[] = [];
  for (const [method, call] of Object.entries(endpoints)) {
    const sent: Sent[] = [];
    await call(
      createClient(async (url, init) => {
        sent.push({ url, init });
        return new Response("{}", { status: 200 });
      }),
    );
    expect(sent).toHaveLength(1);
    const { url, init } = sent[0]!;
    // The URL and the headers never carry one, whichever method it is.
    const outsideTheBody = `${decodeURIComponent(url)} ${JSON.stringify([
      ...new Headers(init.headers),
    ])}`;
    for (const password of [TYPED_PASSWORD, NEW_TYPED_PASSWORD]) {
      expect(outsideTheBody).not.toContain(password);
    }
    const body = String(init.body ?? "");
    if (body.includes(TYPED_PASSWORD) || body.includes(NEW_TYPED_PASSWORD)) senders.push(method);
    if (new URL(url).pathname.startsWith("/auth/opaque/")) provers.push(method);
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
    const { senders, provers } = await findPasswordUses(SYNC_ENDPOINTS, (fetch) =>
      createSyncAPIClient("https://sync.example.test", fetch),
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
