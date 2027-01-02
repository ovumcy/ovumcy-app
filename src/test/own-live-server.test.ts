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

  it("shows what it has written: its files, its log and the rows of its tables", async () => {
    const program = `
      const { DatabaseSync } = require("node:sqlite");
      const { createServer } = require("node:http");
      const database = new DatabaseSync(process.env.DB_PATH);
      database.exec("CREATE TABLE days (day TEXT); CREATE TABLE names (name TEXT)");
      database.exec("INSERT INTO days VALUES ('first'), ('second')");
      console.log("said aloud");
      console.error("said as a fault");
      const [host, port] = process.env.BIND_ADDR.split(":");
      createServer((_, answer) => answer.end()).listen(Number(port), host);
    `;
    const server = await startOwnServer({
      binary: process.execPath,
      settings: {},
      prepare: null,
      serve: ["-e", program],
      healthPath: "/",
    });
    try {
      expect(server.countRows()).toEqual({ days: 2, names: 0 });
      const written = server
        .readWritten()
        .map(({ name, bytes }) => [name, Buffer.from(bytes).toString("latin1")] as const);
      const { log, "server.sqlite": database } = Object.fromEntries(written);
      expect(database).toContain("second");
      expect(log).toContain("said aloud");
      expect(log).toContain("said as a fault");
    } finally {
      await server.stop();
    }
  });

  it("has one row changed while it runs, and never none or several", async () => {
    const program = `
      const { DatabaseSync } = require("node:sqlite");
      const { createServer } = require("node:http");
      const database = new DatabaseSync(process.env.DB_PATH);
      database.exec("CREATE TABLE days (day TEXT)");
      database.exec("INSERT INTO days VALUES ('first'), ('second')");
      const [host, port] = process.env.BIND_ADDR.split(":");
      createServer((_, answer) => {
        const days = database.prepare("SELECT day FROM days ORDER BY rowid").all();
        answer.end(days.map(({ day }) => day).join());
      }).listen(Number(port), host);
    `;
    const server = await startOwnServer({
      binary: process.execPath,
      settings: {},
      prepare: null,
      serve: ["-e", program],
      healthPath: "/",
    });
    try {
      server.changeRow("UPDATE days SET day = ? WHERE day = ?", "third", "first");
      expect(await readDatabase(server)).toEqual(["third,second"]);
      for (const day of ["first", "%"]) {
        expect(() =>
          server.changeRow("UPDATE days SET day = day WHERE day LIKE ?", day),
        ).toThrow("the statement did not change one row");
      }
    } finally {
      await server.stop();
    }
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
