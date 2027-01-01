import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MANAGED_CLOUD_ENDPOINTS } from "../test/managed-cloud-endpoint-sweep";
import { SYNC_ENDPOINTS } from "../test/sync-api-endpoint-sweep";
import { NEW_TYPED_PASSWORD, TYPED_PASSWORD } from "../test/typed-passwords";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import { createSyncAPIClient } from "./sync-api-client";

// Holds the table "Where the app uses the account password" of the data flow map
// to what the two API clients send.

const DATA_FLOW_MAP = readFileSync(
  join(__dirname, "../../docs/security/protocol/DATA_FLOW_MAP.md"),
  "utf8",
);

type Sent = { url: string; init: RequestInit };

async function findPasswordSenders<Client>(
  endpoints: Record<string, (client: Client) => Promise<unknown>>,
  createClient: (fetch: (url: string, init: RequestInit) => Promise<Response>) => Client,
): Promise<string[]> {
  const senders: string[] = [];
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
  }
  return senders.sort();
}

/** The methods in the first column of the table under this heading. */
function readListedMethods(heading: string): string[] {
  const section = DATA_FLOW_MAP.split(`\n### ${heading}\n`)[1]?.split(/\n##/)[0] ?? "";
  return [...section.matchAll(/^\| `(\w+)` \|/gm)].map(([, method]) => method!).sort();
}

describe("the table of the places that use the account password", () => {
  it("lists every request of the sync client that carries a password", async () => {
    const senders = await findPasswordSenders(SYNC_ENDPOINTS, (fetch) =>
      createSyncAPIClient("https://sync.example.test", fetch),
    );
    expect(senders).toHaveLength(13);
    expect(readListedMethods("Self-hosted sync server")).toEqual(senders);
  });

  it("lists every request of the cloud client that carries a password", async () => {
    const senders = await findPasswordSenders(MANAGED_CLOUD_ENDPOINTS, (fetch) =>
      createManagedCloudAPIClient("https://cloud.example.test", fetch),
    );
    expect(senders).toHaveLength(12);
    expect(readListedMethods("Ovumcy Cloud account service")).toEqual(senders);
  });
});
