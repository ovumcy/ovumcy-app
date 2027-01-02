import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Real servers that a test starts by itself, from programs that were built before: on
 * this machine only, with keys made for the run and a database in a folder of their own.
 */

const START_TRIES = 100;

export type OwnServer = {
  baseURL: string;
  /** Keeps the database as it is now, under this name. */
  copyDatabase: (name: string) => Promise<void>;
  /** The database is again as in that copy; without a name there is a new one. */
  putDatabaseBack: (name: string | null) => Promise<void>;
  /** Everything that it has written: each file of the database, and its log. */
  readWritten: () => { name: string; bytes: Uint8Array }[];
  /** How many rows each table of an SQLite database has. */
  countRows: () => Record<string, number>;
  /** Changes one row of an SQLite database while the server runs. */
  changeRow: (statement: string, ...values: string[]) => void;
  /** Runs a command of the same program over the same settings. */
  run: (...args: string[]) => void;
  stop: () => Promise<void>;
};

export async function findFreeAddress(): Promise<string> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return `127.0.0.1:${port}`;
}

/** A key or a token that lives as long as the run. */
export const createRunKey = () => randomBytes(32).toString("hex");

type ServerProgram = {
  binary: string;
  settings: Record<string, string>;
  /** Run before each start. */
  prepare: string[] | null;
  serve: string[];
  /** Answers 200 once the server is up. */
  healthPath: string;
};

/** A server whose database is copied and put back while it stands still. */
export async function startOwnServer(
  { binary, settings, prepare, serve, healthPath }: ServerProgram,
): Promise<OwnServer> {
  const folder = mkdtempSync(join(tmpdir(), "ovumcy-server-"));
  const present = join(folder, "present");
  const address = settings.BIND_ADDR ?? (await findFreeAddress());
  const baseURL = `http://${address}`;
  const env = {
    ...process.env,
    FIELD_ENCRYPTION_KEY: createRunKey(),
    ...settings,
    BIND_ADDR: address,
    DB_PATH: join(present, "server.sqlite"),
  };
  let server: ChildProcess | null = null;
  const log: Buffer[] = [];

  const run = (...args: string[]) => {
    if (spawnSync(binary, args, { env, stdio: "ignore" }).status !== 0) {
      throw new Error(`the server refused the command ${args[0]}`);
    }
  };
  const start = async () => {
    mkdirSync(present, { recursive: true });
    if (prepare) {
      run(...prepare);
    }
    const next = spawn(binary, serve, { env, stdio: ["ignore", "pipe", "pipe"] });
    for (const output of [next.stdout, next.stderr]) {
      output.on("data", (part: Buffer) => log.push(part));
    }
    server = next;
    for (let tries = 0; tries < START_TRIES; tries += 1) {
      if (next.exitCode !== null) {
        break;
      }
      if (await isHealthy(`${baseURL}${healthPath}`)) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("the server did not start");
  };
  const halt = async () => {
    const running = server;
    server = null;
    if (running && running.exitCode === null) {
      const ended = new Promise((resolve) => running.once("exit", resolve));
      running.kill();
      await ended;
    }
  };
  const stop = async () => {
    await halt();
    rmSync(folder, { recursive: true, force: true });
  };

  try {
    await start();
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    baseURL,
    copyDatabase: async (name) => {
      await halt();
      cpSync(present, join(folder, `copy-${name}`), { recursive: true });
      await start();
    },
    putDatabaseBack: async (name) => {
      await halt();
      rmSync(present, { recursive: true, force: true });
      if (name !== null) {
        cpSync(join(folder, `copy-${name}`), present, { recursive: true });
      }
      await start();
    },
    readWritten: () => [
      ...readdirSync(present).map((name) => ({ name, bytes: readFileSync(join(present, name)) })),
      { name: "log", bytes: Buffer.concat(log) },
    ],
    countRows: () => {
      const database = new DatabaseSync(env.DB_PATH, { readOnly: true });
      try {
        const tables = database
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
          .all() as { name: string }[];
        return Object.fromEntries(
          tables.map(({ name }) => {
            const row = database.prepare(`SELECT COUNT(*) AS rows FROM "${name}"`).get();
            return [name, Number((row as { rows: number }).rows)];
          }),
        );
      } finally {
        database.close();
      }
    },
    changeRow: (statement, ...values) => {
      const database = new DatabaseSync(env.DB_PATH, { timeout: 5_000 });
      try {
        if (Number(database.prepare(statement).run(...values).changes) !== 1) {
          throw new Error("the statement did not change one row");
        }
      } finally {
        database.close();
      }
    },
    run,
    stop,
  };
}

function isHealthy(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    get(url, (answer) => {
      answer.resume();
      resolve(answer.statusCode === 200);
    }).on("error", () => resolve(false));
  });
}

export function startOwnSyncServer(
  binary: string,
  settings: Record<string, string> = {},
): Promise<OwnServer> {
  return startOwnServer({
    binary,
    settings: {
      // One run of the tests asks for more than one person does in the time of the limits.
      AUTH_RATE_LIMIT_COUNT: "1000",
      SYNC_RATE_LIMIT_COUNT: "1000",
      ...settings,
    },
    prepare: ["migrate"],
    serve: ["serve"],
    healthPath: "/healthz",
  });
}

export function startOwnAccountService(
  binary: string,
  settings: Record<string, string>,
): Promise<OwnServer> {
  return startOwnServer({
    binary,
    // It takes proofs only for the names in this list, and the app reaches it here.
    settings: { SERVER_NAMES: "127.0.0.1", ...settings },
    prepare: null,
    serve: [],
    healthPath: "/readyz",
  });
}
