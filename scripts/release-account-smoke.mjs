/**
 * Release account-contour smoke (P2.14).
 *
 * Exercises the end-to-end managed account lifecycle at the HTTP/API level
 * against a LOCALLY-RUN managed cloud (+ optional community-sync) started with a
 * throwaway/test config. It is the server-level counterpart to the per-repo unit
 * suites: those prove each repo in isolation, this proves the account contour
 * actually works across the wire.
 *
 * Contour:
 *   1. owner registers, signs in again -> issues a partner invite
 *   2. GUEST partner invite accept (unauthenticated) -> guest session + grant
 *   3. GUEST upgrade (POST /account/upgrade) -> the guest becomes a full account
 *   4. premium lapse (entitlement / retention) -> admin grants an active plan,
 *      billing reflects it, admin lapses it, billing reflects the lapse
 *      (best-effort: SKIPPED with a clear note when no ADMIN_TOKEN is set)
 *   5. account deletion (DELETE /account) -> session no longer resolves
 *
 * No password is sent: each is proven by the code that the app ships
 * (src/sync/password-proof.ts), loaded here by Node itself. That needs the
 * packages of `npm ci` and Node 24.
 *
 * HONEST BY CONSTRUCTION: every step asserts a real HTTP status / payload. A
 * server that is not reachable, or a step that does not behave, FAILS the smoke
 * (exit 1) — it never fabricates a pass.
 *
 * Config (env):
 *   OVUMCY_MANAGED_SMOKE_BASE_URL  managed base URL (default http://127.0.0.1:8090)
 *   OVUMCY_SYNC_SMOKE_BASE_URL     community-sync base URL (optional; health-checked when set)
 *   OVUMCY_MANAGED_SMOKE_ADMIN_TOKEN  admin bearer for the premium-lapse step (optional)
 *   OVUMCY_MANAGED_SMOKE_ADMIN_BASE_URL  address of /admin (default: the managed base URL)
 *
 * See docs/cross-repo-contracts.md (Release smoke) for how to stand up the
 * servers. The RN-app-inclusive UI smoke is device-gated and out of scope here.
 */

import { randomInt } from "node:crypto";
import { registerHooks } from "node:module";

const LOG = "account-smoke:";
const readURL = (name) => process.env[name]?.trim()?.replace(/\/+$/, "") || null;
const MANAGED_BASE = readURL("OVUMCY_MANAGED_SMOKE_BASE_URL") ?? "http://127.0.0.1:8090";
const SYNC_BASE = readURL("OVUMCY_SYNC_SMOKE_BASE_URL");
const ADMIN_BASE = readURL("OVUMCY_MANAGED_SMOKE_ADMIN_BASE_URL") ?? MANAGED_BASE;
const ADMIN_TOKEN = process.env.OVUMCY_MANAGED_SMOKE_ADMIN_TOKEN?.trim() || null;

const STRONG_PASSWORD = `quiet-lantern-harbour-${randomInt(1e9)}`;

// The app's modules name no file extension, and two of them stand for the phone.
const EXPO_CRYPTO =
  'data:text/javascript,export { randomBytes as getRandomBytes } from "node:crypto";';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "expo-crypto") return { url: EXPO_CRYPTO, shortCircuit: true };
    if (!specifier.startsWith(".") || !context.parentURL?.includes("/src/")) {
      return next(specifier, context);
    }
    if (specifier.endsWith(".json")) {
      return { ...next(specifier, context), importAttributes: { type: "json" } };
    }
    return next(`${specifier}${specifier.endsWith("/platform-scrypt") ? ".web" : ""}.ts`, context);
  },
});
const { sendWithNewRecord, sendWithPasswordProof } = await import("../src/sync/password-proof.ts");

class SmokeError extends Error {}

async function request(base, path, { method = "GET", token, body, proof, actor } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (proof) headers["Ovumcy-Proof"] = proof;
  if (actor) headers["X-Admin-Actor"] = actor;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  try {
    return await fetch(`${base}${path}`, { method, headers, body, redirect: "error" });
  } catch (cause) {
    throw new SmokeError(`network error on ${method} ${path}: ${cause.message}`);
  }
}

async function readAnswer(response) {
  const text = await response.text();
  let payload = null;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }
  return { status: response.status, payload };
}

async function call(base, path, { body, ...options } = {}) {
  const sent = body === undefined ? options : { ...options, body: JSON.stringify(body) };
  return readAnswer(await request(base, path, sent));
}

/** As the app's API client gives it to the code of the proof. */
const send = ({ method, path, sessionToken, body, proof }) =>
  request(MANAGED_BASE, path, { method, token: sessionToken, body, proof });

async function readProven(result, label) {
  assert(result.ok, `${label}: the password was not proven (${result.problem})`);
  return readAnswer(result.response);
}

/** A request that sets the first password of an account, which the service names. */
async function setPassword(path, { token, body = {} }, label) {
  const result = await sendWithNewRecord(send, {
    newPassword: STRONG_PASSWORD,
    ...(token ? { sessionToken: token } : {}),
    register: {},
    isNamedByServer: true,
    action: {
      method: "POST",
      path,
      buildBody: ({ login, ticket, registrationRecord }) => ({
        ...body,
        login,
        ticket,
        registration_record: registrationRecord,
      }),
    },
  });
  return readProven(result, label);
}

const provePassword = (purpose, account, action, password = STRONG_PASSWORD) =>
  sendWithPasswordProof(send, {
    server: "account",
    serverUrl: MANAGED_BASE,
    purpose,
    password,
    account,
    action,
  });

const signIn = (login, password) =>
  provePassword(
    "sign-in",
    { login },
    { method: "POST", path: "/auth/login", buildBody: () => ({ login }) },
    password,
  );

const deleteAccount = async (token, label) =>
  readProven(
    await provePassword(
      "delete-account",
      { sessionToken: token },
      { method: "DELETE", path: "/account", buildBody: () => ({}) },
    ),
    label,
  );

function assert(condition, message) {
  if (!condition) throw new SmokeError(message);
}

/** The keys of an answer, and its error: the values may be tokens. */
const describeAnswer = (payload) =>
  payload?.error ? String(payload.error) : `fields: ${Object.keys(payload ?? {}).join(", ")}`;

function expectStatus(result, expected, label) {
  assert(
    result.status === expected,
    `${label}: expected HTTP ${expected}, got ${result.status} (${describeAnswer(result.payload)})`,
  );
  return result.payload;
}

async function preflight() {
  console.log(`${LOG} preflight: managed=${MANAGED_BASE}${SYNC_BASE ? ` sync=${SYNC_BASE}` : " (sync not configured)"}`);
  const managed = await call(MANAGED_BASE, "/healthz");
  assert(
    managed.status === 200,
    `managed /healthz not OK (${managed.status}). Start the managed server first — this smoke needs a running managed(+sync) environment; it does not stub it.`,
  );
  if (SYNC_BASE) {
    const sync = await call(SYNC_BASE, "/healthz");
    assert(sync.status === 200, `community-sync /healthz not OK (${sync.status}).`);
  }
  console.log(`${LOG} preflight OK`);
}

function inviteTokenFromURL(inviteURL) {
  assert(typeof inviteURL === "string" && inviteURL.length > 0, "invite_url missing from issue response");
  // ovumcy://backup-sync?invite_token=<token> — parse the query without needing
  // a hierarchical URL parser for the custom scheme.
  const match = /[?&]invite_token=([^&]+)/.exec(inviteURL);
  assert(match, "invite_url has no invite_token query param");
  return decodeURIComponent(match[1]);
}

async function run() {
  await preflight();

  // --- 1. owner registers, signs in, issues a partner invite ---------------
  const register = expectStatus(
    await setPassword("/auth/register", {}, "owner register"),
    201,
    "owner register",
  );
  assert(register.session_token && register.login, "owner register returned no session or Account ID");
  const wrong = await signIn(register.login, `${STRONG_PASSWORD}!`);
  assert(
    !wrong.ok && wrong.problem === "password_wrong" && !wrong.actionSent,
    "a wrong password was not found before the sign-in was sent",
  );
  const signedIn = expectStatus(
    await readProven(await signIn(register.login), "owner sign-in"),
    200,
    "owner sign-in",
  );
  const ownerToken = signedIn.session_token;
  assert(ownerToken, "owner sign-in returned no session_token");
  console.log(`${LOG} 1/5 owner registered and signed in (${register.account_id})`);

  const issued = expectStatus(
    await call(MANAGED_BASE, "/account/partner/invites", {
      method: "POST",
      token: ownerToken,
      body: { access_level: "summary" },
    }),
    201,
    "issue partner invite",
  );
  const inviteToken = inviteTokenFromURL(issued.invite_url);
  console.log(`${LOG}     partner invite issued (${issued.invite?.id})`);

  // --- 2. guest partner invite accept (unauthenticated) --------------------
  const guestAccept = expectStatus(
    await call(MANAGED_BASE, "/auth/partner/invites/accept", {
      method: "POST",
      body: { invite_token: inviteToken },
    }),
    201,
    "guest partner accept",
  );
  const guestToken = guestAccept.session_token;
  const guestAccountID = guestAccept.account_id;
  assert(guestToken && guestAccountID, "guest accept returned no session/account");
  console.log(`${LOG} 2/5 guest accepted invite (${guestAccountID}, grant ${guestAccept.grant?.id})`);

  // --- 3. guest upgrade to a full account ----------------------------------
  const upgrade = expectStatus(
    await setPassword("/account/upgrade", { token: guestToken }, "guest upgrade"),
    200,
    "guest upgrade",
  );
  assert(upgrade.account_id === guestAccountID, "upgrade changed the account id (should keep it)");
  assert(typeof upgrade.recovery_code === "string" && upgrade.recovery_code.length > 0, "upgrade returned no recovery_code");
  // The guest's existing session must stay valid (upgrade issues no new token).
  expectStatus(await call(MANAGED_BASE, "/auth/session", { token: guestToken }), 200, "post-upgrade session still valid");
  console.log(`${LOG} 3/5 guest upgraded to full account (session preserved)`);

  // --- 4. premium lapse (entitlement / retention) --------------------------
  let premiumStep = "SKIPPED";
  if (!ADMIN_TOKEN) {
    console.log(`${LOG} 4/5 premium lapse SKIPPED (set OVUMCY_MANAGED_SMOKE_ADMIN_TOKEN to exercise it)`);
  } else {
    const now = new Date();
    const plus30 = new Date(now.getTime() + 30 * 864e5);
    const minus60 = new Date(now.getTime() - 60 * 864e5);
    const minus1 = new Date(now.getTime() - 864e5);
    // Enum values must match the managed billing rules: billing_interval
    // month|year, source manual_admin, status active (a status in
    // {trialing,active,grace_period} is what makes has_active_plan true), and
    // the period must strictly advance (ends after starts). reason is required.
    const setPlan = (plan) =>
      call(ADMIN_BASE, `/admin/accounts/${encodeURIComponent(guestAccountID)}/billing/subscription`, {
        method: "PUT",
        token: ADMIN_TOKEN,
        actor: "release-smoke",
        body: {
          billing_interval: "month",
          source: "manual_admin",
          currency: "usd",
          amount_minor: 500,
          ...plan,
        },
      });
    expectStatus(
      await setPlan({
        status: "active",
        current_period_starts_at: now.toISOString(),
        current_period_ends_at: plus30.toISOString(),
        cancel_at_period_end: false,
        reason: "release-smoke grant",
      }),
      200,
      "admin grant active subscription",
    );
    const active = expectStatus(await call(MANAGED_BASE, "/account/billing", { token: guestToken }), 200, "billing after grant");
    assert(active.has_active_plan === true, "billing did not reflect active plan after grant");
    // Lapse it: an "expired" status leaves has_active_plan false. The period
    // still advances within itself (past window).
    expectStatus(
      await setPlan({
        status: "expired",
        current_period_starts_at: minus60.toISOString(),
        current_period_ends_at: minus1.toISOString(),
        cancel_at_period_end: true,
        reason: "release-smoke lapse",
      }),
      200,
      "admin lapse subscription",
    );
    const lapsed = expectStatus(await call(MANAGED_BASE, "/account/billing", { token: guestToken }), 200, "billing after lapse");
    assert(lapsed.has_active_plan === false, "billing still active after lapse");
    premiumStep = "PASS";
    console.log(`${LOG} 4/5 premium lapse verified (has_active_plan true -> false)`);
  }

  // --- 5. account deletion -------------------------------------------------
  // Both accounts hold a password now (the guest was upgraded), so deletion is
  // a step-up action: without a proof the server must refuse it.
  const deleteWithoutProof = await call(MANAGED_BASE, "/account", { method: "DELETE", token: guestToken });
  assert(
    deleteWithoutProof.status >= 400 && deleteWithoutProof.status < 500,
    `DELETE /account without a proof of the password was not refused (got ${deleteWithoutProof.status})`,
  );
  expectStatus(
    await deleteAccount(guestToken, "delete upgraded account"),
    200,
    "delete upgraded account",
  );
  const afterDelete = await call(MANAGED_BASE, "/auth/session", { token: guestToken });
  assert(afterDelete.status === 401, `session still resolves after deletion (got ${afterDelete.status})`);
  // Clean up the owner account too.
  expectStatus(await deleteAccount(ownerToken, "delete owner account"), 200, "delete owner account");
  console.log(`${LOG} 5/5 account deleted; session no longer resolves`);

  console.log("");
  console.log(`${LOG} SMOKE PASSED (premium-lapse step: ${premiumStep})`);
}

run()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((cause) => {
    if (cause instanceof SmokeError) {
      console.error(`${LOG} SMOKE FAILED: ${cause.message}`);
    } else {
      console.error(`${LOG} SMOKE FATAL: ${cause.stack ?? cause.message}`);
    }
    process.exitCode = 1;
  });
