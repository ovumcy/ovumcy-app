// Run with: node --test scripts/check-cross-repo-contracts.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { extractAppManagedRoutes, extractGoFuncErrorSinks } from "./check-cross-repo-contracts.mjs";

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
  const { keys, mappers } = extractGoFuncErrorSinks(go, "handleDeleteAccount");
  assert.deepEqual([...keys], ["sync_purge_unavailable"]);
  assert.deepEqual([...mappers], ["mapTOTPError"]);
});

test("a missing Go func is refused", () => {
  assert.throws(() => extractGoFuncErrorSinks("func a() {}", "handleDeleteAccount"), /not found/);
});
