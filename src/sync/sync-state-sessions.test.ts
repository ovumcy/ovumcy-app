import { removeDevices } from "../security/protocol-v2-registry-builder";
import { keysOf, read } from "../test/epoch-change-fixture";
import { built } from "../test/registry-fixture";
import { FIRST_PHRASE, isListed, NOW, saveAs, type Setup, setUp } from "../test/state-run-fixture";
import {
  createPhone,
  joinWithPhrase,
  LOST,
  type Phone,
  registryOf,
  writeEntry,
} from "../test/sync-state-server";
import { runStateRestore, runStateUpload } from "./sync-state-run";
import { endLeftSessions } from "./sync-state-sessions";

const REFUSED = { ok: false, errorCode: "invalid_current_password" };
const ALL_ENDED = { sessions: "ended", openSessions: [] };

const upload = ({ input }: Setup) =>
  runStateUpload({
    ...input,
    now: NOW,
    uploadOverBackupGuard: { confirmUploadOverExistingBackup: async () => true },
  });

const ended = ({ client }: Setup) =>
  client.removeDevice.mock.calls.map(([, { deviceID }]) => deviceID);

/** The laptop joins and takes the tablet out, and `alsoOut` with it. */
async function removeFromLaptop(setup: Setup, alsoOut: readonly Phone[] = []) {
  const { server, tablet, epochKey } = setup;
  const laptop = createPhone(server, "laptop");
  await joinWithPhrase(laptop, server, FIRST_PHRASE);
  const signer = await keysOf(laptop);
  const registry = registryOf(server.state.entries)!;
  const deviceIDs = [tablet, ...alsoOut].map(({ context }) => context.deviceID);
  await writeEntry(server, built(removeDevices({ registry, signer, deviceIDs, epochKey })), signer);
  return laptop;
}

/** A third device that has a session, to be taken out with the tablet. */
async function addWatch(setup: Setup) {
  const watch = createPhone(setup.server, "watch");
  await joinWithPhrase(watch, setup.server, FIRST_PHRASE);
  setup.attached.add(watch.context.deviceID);
  return watch;
}

describe("the session of a device that has left the list", () => {
  it("ends with the next backup, when a removal had landed without an answer", async () => {
    const setup = await setUp();
    await saveAs(setup.tablet, "kept");
    setup.server.intercept("writeState", async (send) => {
      await send();
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.remove()).toMatchObject({ ok: false });
    expect(isListed(setup, setup.tablet)).toBe(false);
    expect(setup.client.removeDevice).not.toHaveBeenCalled();

    setup.screen.isOpen = true;
    expect(await upload(setup)).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
    expect(ended(setup)).toEqual([setup.tablet.context.deviceID]);
  });

  it("ends with the next backup, when another phone has removed the device", async () => {
    const setup = await setUp();
    await removeFromLaptop(setup);
    expect(await upload(setup)).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
    expect(ended(setup)).toEqual([setup.tablet.context.deviceID]);
  });

  it("ends with the next restore too", async () => {
    const setup = await setUp();
    await removeFromLaptop(setup);
    setup.client.removeDevice.mockResolvedValueOnce(LOST);
    // A backup under the new key, which a restore can take.
    expect(await upload(setup)).toMatchObject({ leftSessions: { sessions: "unknown" } });
    const restored = await runStateRestore({ ...setup.input, reminderScheduler: undefined });
    expect(restored).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
    expect(setup.attached.has(setup.tablet.context.deviceID)).toBe(false);
  });

  it("is named when the server asks for the password, and the backup stands", async () => {
    const setup = await setUp();
    await removeFromLaptop(setup);
    setup.client.removeDevice.mockResolvedValueOnce(REFUSED);
    expect(await upload(setup)).toMatchObject({
      ok: true,
      leftSessions: {
        sessions: "needs_credentials",
        openSessions: [setup.tablet.context.deviceID],
      },
    });
  });

  it.each(["listDevices", "attachDevice", "removeDevice"] as const)(
    "is not said to have ended when %s gets no answer, and ends the next time",
    async (method) => {
      const setup = await setUp();
      await removeFromLaptop(setup);
      (setup.client[method] as jest.Mock).mockResolvedValueOnce(LOST);
      expect(await upload(setup)).toMatchObject({
        ok: true,
        leftSessions: { sessions: "unknown", openSessions: [] },
      });
      expect(setup.attached.has(setup.tablet.context.deviceID)).toBe(true);
      expect(await upload(setup)).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
      expect(setup.attached.has(setup.tablet.context.deviceID)).toBe(false);
    },
  );
});

describe("the session of this phone", () => {
  it("stays when it is bound to an id that the phone had before, and is not offered", async () => {
    const setup = await setUp();
    const watch = await addWatch(setup);
    await removeFromLaptop(setup, [watch]);
    const earlierID = setup.tablet.context.deviceID;
    setup.session.boundTo = earlierID;

    setup.client.removeDevice.mockResolvedValueOnce(REFUSED);
    expect(await upload(setup)).toMatchObject({
      leftSessions: {
        sessions: "needs_credentials",
        openSessions: [watch.context.deviceID],
      },
    });
    expect(await upload(setup)).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
    expect(ended(setup)).toEqual([watch.context.deviceID, watch.context.deviceID]);
    expect(setup.attached.has(earlierID)).toBe(true);
  });

  const FAULT = { ok: false, errorCode: "generic" };
  const BOUND = { ok: false, errorCode: "session_device_bound" };
  it.each([
    ["no answer for the earlier id", [BOUND, LOST]],
    ["a fault for the earlier id", [BOUND, FAULT]],
    ["a fault for the own id", [FAULT]],
  ])("is not risked when the server gives %s", async (_, answers) => {
    const setup = await setUp();
    const watch = await addWatch(setup);
    await removeFromLaptop(setup, [watch]);
    setup.session.boundTo = setup.tablet.context.deviceID;
    for (const answer of answers) {
      setup.client.attachDevice.mockResolvedValueOnce(answer);
    }
    expect(await upload(setup)).toMatchObject({ leftSessions: { sessions: "unknown" } });
    expect(setup.client.removeDevice).not.toHaveBeenCalled();
  });
});

it("asks the server nothing while nobody has left the list", async () => {
  const setup = await setUp();
  expect(await upload(setup)).toMatchObject({ ok: true, leftSessions: ALL_ENDED });
  expect(setup.client.listDevices).not.toHaveBeenCalled();
  expect(setup.client.attachDevice).not.toHaveBeenCalled();
});

it("is no business of a phone that is not in the list itself", async () => {
  const setup = await setUp();
  const watch = await addWatch(setup);
  await removeFromLaptop(setup, [watch]);
  const { registry } = await read(setup.phone);
  const { context } = setup.tablet;
  expect(await endLeftSessions({ context, client: setup.client as never }, registry)).toEqual(
    ALL_ENDED,
  );
  expect(setup.client.removeDevice).not.toHaveBeenCalled();
});
