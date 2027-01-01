import { createAccountServer } from "../account-server";
import { createAccount, dayOf } from "../app-device";
import { createCanaryScanner } from "./canary";
import { createSecretCollector, scanExchanges } from "./device-secrets";

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.setTimeout(60_000);

it("keeps every key and phrase that a device had, also those that a change replaced", async () => {
  const phone = createAccountServer().createDevice("Phone");
  const secrets = createSecretCollector();
  const labels = () => secrets.read().map(({ label }) => label).sort();
  await secrets.keep([phone]);
  expect(labels()).toEqual([]);
  await phone.register(createAccount());
  await phone.writeDay(dayOf("2026-03-01", "first day"));
  expect(await phone.killDuring(phone.upload, "writeState", "before")).toBe(true);
  await secrets.keep([phone]);
  expect(labels()).toContain("signing key of a device");
  expect(labels()).not.toContain("key of the backup");

  expect(await phone.upload()).toMatchObject({ ok: true });
  await secrets.keep([phone]);
  const kinds = [
    "key of protocol 1",
    "key of the backup",
    "phrase",
    "sealing key of a device",
    "sealing key of the phrase",
    "signing key of a device",
    "signing key of the phrase",
  ];
  expect(labels()).toEqual(kinds);
  await secrets.keep([phone]);
  expect(labels()).toEqual(kinds);

  expect(await phone.changePhrase()).toMatchObject({ ok: true });
  await secrets.keep([phone]);
  const ofPhrase = ["phrase", "sealing key of the phrase", "signing key of the phrase"];
  for (const label of [...ofPhrase, "key of the backup"]) {
    expect([label, labels().filter((each) => each === label).length]).toEqual([label, 2]);
  }
});

it("looks at the address, the headers, the request and the answer", () => {
  const scanner = createCanaryScanner([{ label: "note", value: "a made-up note" }]);
  const bytes = (text: string) => new TextEncoder().encode(text);
  const exchange = {
    method: "PUT",
    url: "https://sync.example.test/a made-up note",
    path: "/sync/blob",
    headers: { "x-note": "a made-up note" },
    body: bytes("a made-up note"),
    status: 200,
    responseBody: bytes("a made-up note"),
    tampered: false,
  };
  const sources = scanExchanges(scanner, [exchange]).map(({ source }) => source);
  expect([...new Set(sources)]).toEqual([
    "PUT /sync/blob url",
    "PUT /sync/blob headers",
    "PUT /sync/blob request",
    "PUT /sync/blob response",
  ]);
  const clean = { ...exchange, url: "", headers: {}, body: bytes(""), responseBody: bytes("") };
  expect(scanExchanges(scanner, [clean])).toEqual([]);
});
