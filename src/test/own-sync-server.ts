import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * A sync server of the test's own, from the program `binary` (ovumcy-sync-community), on
 * this machine and with a database that goes with it. The database can be copied and put
 * back, as an operator does it with a backup: while the server stands still.
 */

const START_TRIES = 100;

export type OwnSyncServer = {
  baseURL: string;
  /** Keeps the database as it is now, under this name. */
  copyDatabase: (name: string) => Promise<void>;
  /** The database is again as in that copy; without a name there is a new one. */
  putDatabaseBack: (name: string | null) => Promise<void>;
  stop: () => Promise<void>;
};

async function findFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

export async function startOwnSyncServer(binary: string): Promise<OwnSyncServer> {
  const folder = mkdtempSync(join(tmpdir(), "ovumcy-sync-"));
  const present = join(folder, "present");
  const address = `127.0.0.1:${await findFreePort()}`;
  const baseURL = `http://${address}`;
  const env = {
    ...process.env,
    BIND_ADDR: address,
    DB_PATH: join(present, "sync.sqlite"),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    // One run of the tests asks for more than one person does in the time of the limits.
    AUTH_RATE_LIMIT_COUNT: "1000",
    SYNC_RATE_LIMIT_COUNT: "1000",
  };
  let server: ChildProcess | null = null;

  const start = async () => {
    mkdirSync(present, { recursive: true });
    const migrated = spawnSync(binary, ["migrate"], { env, stdio: "ignore" });
    if (migrated.status !== 0) {
      throw new Error("the sync server could not make its database");
    }
    const next = spawn(binary, ["serve"], { env, stdio: "ignore" });
    server = next;
    for (let tries = 0; tries < START_TRIES; tries += 1) {
      if (next.exitCode !== null) {
        break;
      }
      if (await isHealthy(baseURL)) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("the sync server did not start");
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
    stop,
  };
}

function isHealthy(baseURL: string): Promise<boolean> {
  return new Promise((resolve) => {
    get(`${baseURL}/healthz`, (answer) => {
      answer.resume();
      resolve(answer.statusCode === 200);
    }).on("error", () => resolve(false));
  });
}
