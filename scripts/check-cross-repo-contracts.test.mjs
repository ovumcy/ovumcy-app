// Run with: node --test scripts/check-cross-repo-contracts.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  collectGoErrorKeys,
  CONTRACTS,
  extractAppManagedRoutes,
  extractGoFuncErrorSinks,
} from "./check-cross-repo-contracts.mjs";

test("register and login (object-literal fourth argument) are extracted as POST", () => {
  const routes = extractAppManagedRoutes(`
    return requestAuthResult(fetchImpl, normalizedBaseURL, "/auth/register", {
      password: input.password,
    });
    return requestAuthResult(fetchImpl, normalizedBaseURL, "/auth/login", {
      login: input.login,
      password: input.password,
    });
    return requestNoPayload(fetchImpl, normalizedBaseURL, "/auth/session", {
      method: "DELETE",
    });
  `);
  assert.deepEqual(
    [...routes].sort(),
    ["DELETE /auth/session", "POST /auth/login", "POST /auth/register"],
  );
});

test("a requestJSON call whose options do not open with a method is refused", () => {
  assert.throws(
    () =>
      extractAppManagedRoutes(`
        requestNoPayload(fetchImpl, normalizedBaseURL, "/account", { method: "DELETE" });
        requestJSON<X>(fetchImpl, normalizedBaseURL, "/a/b", { body: {} }, isX);
      `),
    /cannot classify/,
  );
});

test("the real managed client yields register and login", async () => {
  const text = await readFile(
    new URL("../src/sync/managed-cloud-api-client.ts", import.meta.url),
    "utf8",
  );
  const routes = extractAppManagedRoutes(text);
  assert.ok(routes.has("POST /auth/register"));
  assert.ok(routes.has("POST /auth/login"));
});

test("Go func error keys are read from that function's body only", () => {
  const go = `
func (s *Server) handleDeleteAccount(
	writer http.ResponseWriter,
) {
	if err != nil {
		writeError(writer, http.StatusServiceUnavailable, "sync_purge_unavailable")
		mapTOTPError(writer, request, err)
	}
}

func (s *Server) handleOther(writer http.ResponseWriter) {
	writeError(writer, http.StatusNotFound, "account_not_found")
}
`;
  const { keys, helpers } = extractGoFuncErrorSinks(go, "handleDeleteAccount");
  assert.deepEqual([...keys], ["sync_purge_unavailable"]);
  assert.deepEqual([...helpers], ["mapTOTPError"]);
});

test("a missing Go func is refused", () => {
  assert.throws(() => extractGoFuncErrorSinks("func a() {}", "handleDeleteAccount"), /not found/);
});

test("error keys are followed through every helper the writer reaches", () => {
  const handler = `
func (s *Server) handleDeleteAccount(
	writer http.ResponseWriter,
) {
	if !s.allowAuthRequestForSession(writer, request, session) {
		return
	}
	request.Body = http.MaxBytesReader(writer, request.Body, 10)
	mapTOTPError(writer, request, err)
}
`;
  const server = `
func (s *Server) allowAuthRequestForSession(writer http.ResponseWriter) bool {
	writeRateLimited(writer)
	return false
}

func writeRateLimited(writer http.ResponseWriter) {
	writeError(writer, http.StatusTooManyRequests, "rate_limited")
}
`;
  const { keys, unread } = collectGoErrorKeys([handler, server], "handleDeleteAccount");
  assert.deepEqual([...keys], ["rate_limited"]);
  assert.deepEqual([...unread], ["mapTOTPError"]);
});

test("a helper that is handed on as an argument is followed to what it stands for", () => {
  const source = `
func (s *Server) handleDeleteAccount(writer http.ResponseWriter, request *http.Request) {
	s.readStepUp(writer, request, decodeJSON, 4<<10)
	writeDirect(writer)
}

func (s *Server) readStepUp(
	writer http.ResponseWriter,
	request *http.Request,
	decode func(http.ResponseWriter, *http.Request) bool,
	maxBytes int64,
) bool {
	readBody(writer, decode, s.writeStepUpError, writeElsewhere)
	return true
}

func readBody(writer http.ResponseWriter, decode decoder, refuse, other refusal) {
	decode(writer, nil)
	refuse(writer, nil)
	other(writer, nil)
}

func decodeJSON(writer http.ResponseWriter, request *http.Request) bool {
	writeError(writer, http.StatusBadRequest, "invalid_json")
	return false
}

func (s *Server) writeStepUpError(writer http.ResponseWriter, request *http.Request) {
	writeError(writer, http.StatusConflict, "proof_expired")
}

func decode(writer http.ResponseWriter) {
	writeError(writer, http.StatusConflict, "never_reached")
}

func writeDirect(writer http.ResponseWriter) {
	writeError(writer, http.StatusUnauthorized, "unauthorized")
}
`;
  const { keys, unread } = collectGoErrorKeys([source], "handleDeleteAccount");
  assert.deepEqual([...keys].sort(), ["invalid_json", "proof_expired", "unauthorized"]);
  assert.deepEqual([...unread], ["writeElsewhere"]);
});

test("a quote inside a Go string is no end of it, and an open one is refused", () => {
  const go = (argument) => String.raw`
func a(writer http.ResponseWriter) {
	b(writer, ${argument}, c)
}
`;
  const { calls } = extractGoFuncErrorSinks(go(String.raw`"x \", y"`), "a");
  assert.deepEqual(calls[0].args, ["writer", String.raw`"x \", y"`, "c"]);
  assert.throws(() => extractGoFuncErrorSinks(go('"x'), "a"), /closing bracket/);
});

test("the app's common passwords have to be those of both servers", async () => {
  const contract = CONTRACTS.find(({ id }) => id === "common-passwords");
  const evaluate = (app, managed, sync) =>
    contract.evaluate(async ({ repo }) => {
      const texts = { "ovumcy-app": app, "ovumcy-managed": managed, "ovumcy-sync-community": sync };
      return { text: texts[repo], buffer: Buffer.from(texts[repo]) };
    });
  const app = JSON.stringify(["first-entry", "second-entry"]);
  const same = "first-entry\nsecond-entry\n";
  assert.equal((await evaluate(app, same, same)).status, "in-sync");
  for (const other of ["first-entry\n", "second-entry\nfirst-entry\n", `${same}third\n`]) {
    assert.equal((await evaluate(app, other, same)).status, "drift");
    assert.equal((await evaluate(app, same, other)).status, "drift");
  }
  await assert.rejects(evaluate("[]", "", ""), /no common passwords/);
});
