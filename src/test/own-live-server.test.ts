import { readdirSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";

import {
  createRunKey,
  findFreeAddress,
  type OwnServer,
  startOwnAccountService,
  startOwnServer,
  startOwnSyncServer,
} from "./own-live-server";

jest.setTimeout(60_000);

/** Stands in for a server: its "database" is a file with one line for each command. */
const PROGRAM = `
  const { appendFileSync, readFileSync } = require("node:fs");
  const { createServer } = require("node:http");
  const { BIND_ADDR, DB_PATH, SETTING } = process.env;
  const command = process.argv[1];
  if (command === "refused") process.exit(1);
  appendFileSync(DB_PATH, command + SETTING + "\\n");
  if (command === "serve") {
    const [host, port] = BIND_ADDR.split(":");
    createServer((_, answer) => answer.end(readFileSync(DB_PATH))).listen(Number(port), host);
  }
`;
const command = (name: string) => ["-e", PROGRAM, name];

const readDatabase = ({ baseURL }: OwnServer): Promise<string[]> =>
  new Promise((resolve, reject) => {
    get(baseURL, (answer) => {
      let text = "";
      answer.on("data", (part: Buffer) => (text += part.toString()));
      answer.on("end", () => resolve(text.trim().split("\n")));
    }).on("error", reject);
  });
const foldersOfServers = () =>
  readdirSync(tmpdir()).filter((name) => name.startsWith("ovumcy-server-"));

describe("a server that a test starts by itself", () => {
  it("has a database that is copied, put back and made anew, at one address", async () => {
    const before = foldersOfServers();
    const address = await findFreeAddress();
    const server = await startOwnServer({
      binary: process.execPath,
      settings: { BIND_ADDR: address, SETTING: "!" },
      prepare: command("migrate"),
      serve: command("serve"),
      healthPath: "/",
    });
    try {
      expect(server.baseURL).toBe(`http://${address}`);
      const first = ["migrate!", "serve!"];
      expect(await readDatabase(server)).toEqual(first);
      await server.copyDatabase("first");
      server.run(...command("extra"));
      expect(await readDatabase(server)).toEqual([...first, ...first, "extra!"]);
      await server.putDatabaseBack("first");
      expect(await readDatabase(server)).toEqual([...first, ...first]);
      await server.putDatabaseBack(null);
      expect(await readDatabase(server)).toEqual(first);
      expect(() => server.run(...command("refused"))).toThrow("the server refused the command");
    } finally {
      await server.stop();
    }
    await expect(readDatabase(server)).rejects.toThrow();
    await server.stop();
    expect(foldersOfServers()).toEqual(before);
  });

  it("leaves nothing behind when it does not start", async () => {
    const before = foldersOfServers();
    // Node by itself is neither of the two programs.
    await expect(startOwnSyncServer(process.execPath)).rejects.toThrow(
      "the server refused the command migrate",
    );
    await expect(startOwnAccountService(process.execPath, {})).rejects.toThrow(
      "the server did not start",
    );
    expect(foldersOfServers()).toEqual(before);
  });

  it("gets keys that no other run has", () => {
    expect(createRunKey()).toMatch(/^[0-9a-f]{64}$/);
    expect(createRunKey()).not.toBe(createRunKey());
  });
});
