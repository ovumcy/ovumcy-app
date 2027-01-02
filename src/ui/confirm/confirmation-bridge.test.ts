import {
  __resetConfirmationListenerForTesting,
  type ConfirmationOutcome,
  NEXT_DIALOG_PAUSE_MS,
  registerConfirmationListener,
  requestConfirmation,
  requestNotice,
} from "./confirmation-bridge";

describe("confirmation-bridge", () => {
  beforeEach(() => {
    __resetConfirmationListenerForTesting();
  });

  it("resolves to false when no listener has registered", async () => {
    await expect(
      requestConfirmation("message", "OK", "Cancel"),
    ).resolves.toBe(false);
  });

  it("forwards requests to the registered listener and resolves with the listener's choice", async () => {
    const seen: Omit<ConfirmationRequestForTest, "resolve">[] = [];
    registerConfirmationListener((request) => {
      seen.push({
        acceptLabel: request.acceptLabel,
        cancelLabel: request.cancelLabel,
        message: request.message,
      });
      request.resolve("accept");
    });

    await expect(
      requestConfirmation("Discard changes?", "Discard", "Keep"),
    ).resolves.toBe(true);
    expect(seen).toEqual([
      { acceptLabel: "Discard", cancelLabel: "Keep", message: "Discard changes?" },
    ]);
  });

  it("falls back to false after the listener unregisters", async () => {
    const unregister = registerConfirmationListener((request) => {
      request.resolve("accept");
    });
    unregister();
    await expect(
      requestConfirmation("anything", "OK", "Cancel"),
    ).resolves.toBe(false);
  });

  it("auto-dismisses a concurrent request without delivering it, instead of leaving it pending", async () => {
    const delivered: string[] = [];
    let firstRequest: ConfirmationRequestForTest | null = null;
    registerConfirmationListener((request) => {
      delivered.push(request.message);
      if (firstRequest === null) {
        firstRequest = request;
      }
    });

    const first = requestConfirmation("first?", "OK", "Cancel");
    const second = requestConfirmation("second?", "OK", "Cancel");

    // The concurrent request is never delivered to the listener (the visible
    // dialog stays put), but it must settle deterministically to the safe
    // dismiss outcome (false) rather than dangle forever.
    await expect(second).resolves.toBe(false);
    expect(delivered).toEqual(["first?"]);

    firstRequest!.resolve("accept");
    await expect(first).resolves.toBe(true);
  });

  it("accepts a new request after the previous one is resolved", async () => {
    const delivered: ConfirmationRequestForTest[] = [];
    registerConfirmationListener((request) => {
      delivered.push(request);
    });

    const first = requestConfirmation("first?", "OK", "Cancel");
    delivered[0]!.resolve("accept");
    await expect(first).resolves.toBe(true);

    const second = requestConfirmation("second?", "OK", "Cancel");
    expect(delivered).toHaveLength(2);
    expect(delivered[1]!.message).toBe("second?");
    delivered[1]!.resolve("reject");
    await expect(second).resolves.toBe(false);
  });

  describe("a notice", () => {
    function listen() {
      const delivered: ConfirmationRequestForTest[] = [];
      registerConfirmationListener((request) => {
        delivered.push(request);
      });
      return delivered;
    }
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const nextTurn = () => jest.advanceTimersByTimeAsync(NEXT_DIALOG_PAUSE_MS);

    it("has one button and ends with it", async () => {
      const delivered = listen();
      const notice = requestNotice("The device was removed.", "OK");
      expect(delivered).toEqual([
        expect.objectContaining({
          message: "The device was removed.",
          acceptLabel: "OK",
          cancelLabel: null,
        }),
      ]);
      delivered[0]!.resolve("dismiss");
      await expect(notice).resolves.toBeUndefined();
    });

    it("waits for an open question, and for one that follows it at once", async () => {
      const delivered = listen();
      const messages = () => delivered.map(({ message }) => message);
      const asking = requestConfirmation("first?", "OK", "Cancel").then(() =>
        requestConfirmation("second?", "OK", "Cancel"),
      );
      const notices = [requestNotice("one", "Done"), requestNotice("two", "Done")];
      expect(messages()).toEqual(["first?"]);

      for (const expected of [
        ["first?", "second?"],
        ["first?", "second?", "one"],
        ["first?", "second?", "one", "two"],
      ]) {
        delivered.at(-1)!.resolve("accept");
        await nextTurn();
        expect(messages()).toEqual(expected);
      }
      delivered.at(-1)!.resolve("accept");
      await expect(asking).resolves.toBe(true);
      await Promise.all(notices);
    });

    it("keeps back a question until it is closed, and never answers it", async () => {
      const delivered = listen();
      const notice = requestNotice("one", "Done");
      const later = requestNotice("two", "Done");
      const asking = requestConfirmation("sure?", "Yes", "No");
      expect(delivered.map(({ message }) => message)).toEqual(["one"]);

      delivered[0]!.resolve("accept");
      await notice;
      // The second tap of a double tap finds nothing.
      await jest.advanceTimersByTimeAsync(NEXT_DIALOG_PAUSE_MS - 1);
      expect(delivered).toHaveLength(1);
      await nextTurn();
      expect(delivered.map(({ message }) => message)).toEqual(["one", "sure?"]);
      delivered[1]!.resolve("accept");
      await expect(asking).resolves.toBe(true);
      await nextTurn();
      delivered[2]!.resolve("accept");
      await later;
    });

    it("leaves nothing hanging when nobody can show it", async () => {
      await expect(requestNotice("message", "Done")).resolves.toBeUndefined();
    });
  });
});

type ConfirmationRequestForTest = {
  message: string;
  acceptLabel: string;
  cancelLabel: string | null;
  resolve: (outcome: ConfirmationOutcome) => void;
};
