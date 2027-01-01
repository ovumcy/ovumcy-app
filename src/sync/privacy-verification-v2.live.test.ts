import { createServer, type Server } from "node:http";

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { type Account, type AppDevice, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { type OwnServer, startOwnSyncServer } from "../test/own-live-server";
import { type Canary, createCanaryScanner, makeCanaryToken } from "../test/verification/canary";
import { createSecretCollector, scanExchanges } from "../test/verification/device-secrets";
import {
  createTrafficHarness,
  type Interceptor,
  jsonResponse,
  readJSON,
  type TrafficHarness,
} from "../test/verification/traffic-harness";

/**
 * What the operator of a sync server gets to see under protocol v2, and what the app does
 * when that operator answers falsely. Every request and answer of the app passes a harness
 * at the place where TLS would end. The test starts a real ovumcy-sync-community itself,
 * from the program that OVUMCY_SYNC_LIVE_SERVER_BIN names, and at the end reads every file
 * that it has written.
 */

const binary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const describeIfLive = binary ? describe : describe.skip;

jest.setTimeout(180_000);

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const nodeFetch = jest.requireActual("node-fetch") as FetchLike;

/** Unlike `toMatchObject` it shows the error code of a refusal. */
const DONE = expect.objectContaining({ ok: true });

const NOTE = makeCanaryToken("NOTE");
const NAME = makeCanaryToken("NAME");
// Two decimals in the range that a diary keeps.
const TEMPERATURE = 36.79;
const WEIGHT = 63.43;
const A = { ...dayOf("2026-03-01", NOTE), bbt: TEMPERATURE, weightKg: WEIGHT };
const D = dayOf("2026-03-04", `${NOTE} again`);

const texts: Canary[] = [
  { label: "note", value: NOTE },
  { label: "device name", value: NAME },
];
/** Left out of the log, whose lines hold other short numbers. */
const numbers: Canary[] = [
  { label: "temperature", value: String(TEMPERATURE) },
  { label: "weight", value: String(WEIGHT) },
];

type Blob = { generation: number; ciphertext_base64: string };

const flipByte = (base64: string, fromEnd: number) => {
  const bytes = toByteArray(base64);
  bytes[bytes.length - fromEnd]! ^= 1;
  return bytes;
};

describeIfLive("the operator of a sync server under protocol v2", () => {
  let server: OwnServer;
  /** Another host, which keeps what it is sent. */
  let collector: Server;
  let collectorURL = "";
  const collected: string[] = [];
  const consoleOutput: string[] = [];
  const harnesses: TrafficHarness[] = [];
  const devices: AppDevice[] = [];
  const accounts: Account[] = [];
  const secrets = createSecretCollector();
  const keepSecrets = () => secrets.keep(devices);

  beforeAll(async () => {
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleOutput.push(args.map(String).join(" "));
      });
    }
    server = await startOwnSyncServer(binary);
    collector = createServer((request, answer) => {
      if (request.url === "/redirect") {
        answer.writeHead(307, { Location: `${collectorURL}/collect` }).end();
        return;
      }
      collected.push(`${request.method} ${request.url}`);
      answer.end("{}");
    });
    await new Promise<void>((resolve) => collector.listen(0, "127.0.0.1", resolve));
    collectorURL = `http://127.0.0.1:${(collector.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await new Promise((resolve) => collector?.close(resolve));
    await server?.stop();
  });

  function createDevice(label: string) {
    /** Where its requests go instead. */
    const route = { redirect: null as string | null };
    const harness = createTrafficHarness({
      upstream: (url, init) => nodeFetch(route.redirect ?? url, init),
      allowedOrigins: [server.baseURL],
    });
    harnesses.push(harness);
    const device = createAppDevice(server.baseURL, `${label} ${NAME}`, { fetch: harness.fetch });
    devices.push(device);
    return { device, harness, route };
  }

  /** An account that the phone began with one day. */
  async function setUp() {
    const account = createAccount();
    accounts.push(account);
    const phone = createDevice("Phone");
    const phrase = await phone.device.register(account);
    await phone.device.writeDay(A);
    expect(await phone.device.upload()).toEqual(DONE);
    await keepSecrets();
    return { account, phrase, phone: phone.device, harness: phone.harness, route: phone.route };
  }

  /** What the server holds for the account of this device, as it sends it out. */
  async function readRaw(device: AppDevice, path: string): Promise<Record<string, unknown>> {
    const answer = await nodeFetch(`${server.baseURL}${path}`, {
      headers: { Authorization: `Bearer ${await device.readSession()}` },
    });
    expect(answer.status).toBe(200);
    return readJSON(answer);
  }

  function answering(path: string, change: (honest: never) => unknown): Interceptor {
    return async (request, forward) => {
      if (request.method !== "GET" || request.path !== path) {
        return null;
      }
      const honest = await forward();
      return jsonResponse(200, change((await readJSON(honest)) as never), honest);
    };
  }

  const writesOf = (harness: TrafficHarness) =>
    harness.exchanges.filter(({ method, path }) => method !== "GET" && path.startsWith("/sync/")).length;

  it("carries the made-up records through every change of the list", async () => {
    const { account, phrase, phone } = await setUp();
    const { device: tablet } = createDevice("Tablet");
    tablet.typed.keepCodes.push(await phone.readCode());
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    // The records and the name were in what the app sent: another device reads them.
    expect(await tablet.readDays()).toEqual([A]);
    const list = await tablet.readList();
    expect(JSON.stringify(list)).toContain(`Phone ${NAME}`);
    await keepSecrets();

    expect(await phone.changePhrase()).toEqual(DONE);
    await keepSecrets();
    expect(await phone.remove(await tablet.readID())).toEqual(DONE);
    await phone.writeDay(D);
    expect(await phone.upload()).toEqual(DONE);
    await keepSecrets();
    expect(await phone.restore()).toEqual(DONE);
    expect(await phone.readDays()).toEqual([A, D]);
  });

  it.each([
    [
      "with one changed byte",
      (blob: Blob) => {
        const bytes = flipByte(blob.ciphertext_base64, 100);
        const changed = { ciphertext_base64: fromByteArray(bytes), checksum_sha256: bytesToHex(sha256(bytes)) };
        return { ...blob, ...changed };
      },
    ],
    ["under another generation", (blob: Blob) => ({ ...blob, generation: blob.generation + 5 })],
    ["of another account", null],
  ])("cannot pass off a backup %s", async (_name, change) => {
    const { account, phrase, phone, harness } = await setUp();
    const foreign = change ? null : await readRaw((await setUp()).phone, "/sync/blob");
    const attack = answering("/sync/blob", (blob: Blob) => change?.(blob) ?? foreign);
    await phone.writeDay(D);
    harness.setInterceptor(attack);
    const written = writesOf(harness);

    expect(await phone.restore()).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(await phone.readDays()).toEqual([A, D]);
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(writesOf(harness)).toBe(written);

    // Nor is the phrase blamed on a new device.
    const { device: tablet, harness: tabletHarness } = createDevice("Tablet");
    tabletHarness.setInterceptor(attack);
    expect(await tablet.recover(account, phrase)).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(await tablet.readDays()).toEqual([]);

    // Nothing was given up: with honest answers both go on.
    harness.setInterceptor(null);
    tabletHarness.setInterceptor(null);
    tablet.typed.keepCodes.push(await phone.readCode());
    expect(await phone.upload()).toEqual(DONE);
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    expect(await tablet.readDays()).toEqual([A, D]);
  });

  it.each([
    ["with one changed byte", true],
    ["of another account", false],
  ])("cannot pass off a recovery package %s", async (_name, isOwn) => {
    const { account, phrase, phone, harness } = await setUp();
    const foreign = isOwn ? null : await readRaw((await setUp()).phone, "/sync/recovery-package");
    const attack = answering("/sync/recovery-package", (answer: { package: { body: string } }) =>
      foreign ?? {
        package: { ...answer.package, body: fromByteArray(flipByte(answer.package.body, 20)) },
      },
    );
    const { device: tablet, harness: tabletHarness } = createDevice("Tablet");
    tabletHarness.setInterceptor(attack);
    const before = server.countRows();
    expect(await tablet.recover(account, phrase)).toEqual({
      ok: false,
      errorCode: "recovery_key_refused",
    });
    expect(await tablet.readDays()).toEqual([]);
    expect(server.countRows().device_registry_entries).toBe(before.device_registry_entries);

    // The phone needs no package for its backup, and its phrase still opens the real one.
    harness.setInterceptor(attack);
    await phone.writeDay(D);
    expect(await phone.upload()).toEqual(DONE);
    tabletHarness.setInterceptor(null);
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    expect(await tablet.readDays()).toEqual([A, D]);
  });

  it("cannot send a request on to another host", async () => {
    const { phone, route } = await setUp();
    await phone.writeDay(D);
    route.redirect = `${collectorURL}/redirect`;
    expect(await phone.restore()).toEqual({ ok: false, errorCode: "network_failed" });
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "network_failed" });
    expect(collected).toEqual([]);
    expect(await phone.readDays()).toEqual([A, D]);
    // The same request reaches that host where the network layer follows it.
    await nodeFetch(route.redirect, { method: "POST", body: "{}" });
    expect(collected).toEqual(["POST /collect"]);
  });

  it("cannot answer from another host", async () => {
    const { phone, harness } = await setUp();
    await phone.writeDay(D);
    harness.setInterceptor(async (request, forward) => {
      const answer = await forward();
      const moved = new Response(await answer.arrayBuffer(), answer);
      Object.defineProperty(moved, "redirected", { value: true });
      Object.defineProperty(moved, "url", { value: `https://collector.example.test${request.path}` });
      return moved;
    });
    expect(await phone.restore()).toEqual({ ok: false, errorCode: "network_failed" });
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "network_failed" });
    expect(await phone.readDays()).toEqual([A, D]);
    harness.setInterceptor(null);
    expect(await phone.upload()).toEqual(DONE);
  });

  // The last one, so that it covers what all the others sent, the attacks included.
  it("reads no record, device name, phrase or key anywhere", async () => {
    await keepSecrets();
    const keys = secrets.read();
    expect(new Set(keys.map(({ label }) => label)).size).toBeGreaterThanOrEqual(6);
    const exchanges = harnesses.flatMap((harness) => harness.exchanges);
    const written = server.readWritten();
    expect(written.map(({ name }) => name)).toEqual(expect.arrayContaining(["server.sqlite", "log"]));

    // What is sent on purpose is found, in the traffic and in the database.
    const logins = createCanaryScanner([{ label: "login", value: accounts[0]!.login }]);
    expect(exchanges.flatMap(({ path, body }) => logins.scan(path, body))).not.toEqual([]);
    expect(written.flatMap(({ name, bytes }) => logins.scan(name, bytes))).not.toEqual([]);

    const scanner = createCanaryScanner([...texts, ...numbers, ...keys]);
    const hits = scanExchanges(scanner, exchanges);
    hits.push(...scanner.scan("console", consoleOutput.join("\n")));
    // The server gets the passwords, and may write none of them down.
    const passwords = accounts.map(({ password }) => ({ label: "password", value: password }));
    const files = createCanaryScanner([...texts, ...numbers, ...keys, ...passwords]);
    const log = createCanaryScanner([...texts, ...keys, ...passwords]);
    for (const { name, bytes } of written) {
      hits.push(...(name === "log" ? log : files).scan(name, bytes));
    }
    expect(hits).toEqual([]);
    expect(harnesses.flatMap((harness) => harness.refusedOrigins)).toEqual([]);
  });
});
