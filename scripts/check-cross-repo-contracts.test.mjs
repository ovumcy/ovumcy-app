// Run with: node --test scripts/check-cross-repo-contracts.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { extractAppManagedRoutes } from "./check-cross-repo-contracts.mjs";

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
