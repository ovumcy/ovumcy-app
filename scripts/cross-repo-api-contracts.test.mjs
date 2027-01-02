// Run with: node --test scripts/cross-repo-api-contracts.test.mjs
// Each contract runs against small in-memory peers: in sync first, then with
// one seeded mismatch that must turn it to drift.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import test from "node:test";

import { API_CONTRACTS, clientFieldProblems } from "./cross-repo-api-contracts.mjs";
import { extractClientCalls, extractStatedCalls, readOpenAPI } from "./cross-repo-openapi.mjs";

const OPENAPI = `openapi: 3.1.0
info:
  description: |
    Free text with a colon: here.
paths:
  /auth/login:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CredentialsRequest' }
      responses:
        '200':
          description: >-
            Signed in.
          content:
            application/json:
              schema: { $ref: '#/components/schemas/AuthResult' }
        '401':
          description: Wrong password (\`invalid_credentials\`).
          content:
            application/json:
              example: { error: "invalid_credentials" }
  /sync/devices/{device_id}:
    delete:
      parameters:
        - name: device_id
          in: path
      responses:
        '204':
          description: Removed.
components:
  schemas:
    CredentialsRequest:
      type: object
      required: [login, password]
      additionalProperties: false
      properties:
        login: { type: string }
        password:
          type: string
    AuthResult:
      type: object
      required:
        - account_id
      properties:
        account_id:
          type: string
        sync_entitlement:
          $ref: '#/components/schemas/Entitlement'
    Entitlement:
      type: object
      properties:
        sync_allowed:
          type: boolean
`;

const CLIENT = `
type RawSyncAuthResult = {
  account_id: string; // comment: ignored
  sync_entitlement: { sync_allowed: boolean };
};
async function requestAuthResult(fetchImpl, baseURL, path, input: { login: string; password: string }) {}
function readErrorCode(r) { switch (r) { case "invalid_credentials": return r; } }
function mapServerErrorKey(r) { switch (r) { case "invalid_credentials": return r; } }
const client = {
  login(input) {
    return requestAuthResult(fetchImpl, normalizedBaseURL, "/auth/login", input);
  },
  remove(id) {
    return requestNoPayload(fetchImpl, normalizedBaseURL, \`/sync/devices/${"$"}{id}\`, {
      method: "DELETE",
    });
  },
};
`;

const MANAGED_SERVER = `
	s.public("POST /auth/login", s.handleLogin)
	s.operator("DELETE /sync/devices/{device_id}", s.handleRemove)
`;
const SYNC_SERVER = `
	s.handleRoute("POST /auth/login", "auth_login", http.HandlerFunc(s.handleLogin))
	s.handleRoute("DELETE /sync/devices/{device_id}", "x", http.HandlerFunc(s.handleRemove))
`;

async function signerFiles() {
  const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
  return {
    "ovumcy-app:src/security/composite-mldsa65-ed25519.ts": await read(
      "src/security/composite-mldsa65-ed25519.ts",
    ),
    "ovumcy-app:src/security/entitlement-token.ts": await read(
      "src/security/entitlement-token.ts",
    ),
    "ovumcy-managed:internal/security/entitlement_token.go": `
	compositePrefix = "CompositeAlgorithmSignatures2025"
	compositeLabel  = "COMPSIG-MLDSA65-Ed25519-SHA512"
	mldsa65PublicKeySize = 1952
	mldsa65SignatureSize = 3309
	pub = append(pub, k.mldsa.PublicKey().Bytes()...)
	return append(pub, k.ed25519[ed25519.SeedSize:]...)
	mldsaSig, err := k.mldsa.SignDeterministic(mPrime, &mldsa.Options{Context: compositeLabel})
	sig = append(sig, mldsaSig...)
	return append(sig, ed25519.Sign(k.ed25519, mPrime)...), nil
	if err := mldsa.Verify(mpk, mPrime, sig[:mldsa65SignatureSize], &mldsa.Options{Context: compositeLabel}); err != nil {
	signature, err := key.sign([]byte(signingInput), nil)
`,
  };
}

async function peers(overrides = {}) {
  return {
    "ovumcy-managed:docs/openapi.yaml": OPENAPI,
    "ovumcy-managed:internal/api/server.go": MANAGED_SERVER,
    "ovumcy-sync-community:openapi.yaml": OPENAPI,
    "ovumcy-sync-community:internal/api/server.go": SYNC_SERVER,
    "ovumcy-app:src/sync/managed-cloud-api-client.ts": CLIENT,
    "ovumcy-app:src/sync/sync-api-client.ts": CLIENT,
    ...(await signerFiles()),
    ...overrides,
  };
}

function loader(files) {
  return async (ref) => {
    const text = files[`${ref.repo}:${ref.path}`];
    if (text === undefined) {
      throw new Error(`no fixture for ${ref.repo}:${ref.path}`);
    }
    return { text, buffer: Buffer.from(text) };
  };
}

async function run(id, overrides) {
  const contract = API_CONTRACTS.find((entry) => entry.id === id);
  return contract.evaluate(loader(await peers(overrides)));
}

for (const contract of API_CONTRACTS) {
  test(`${contract.id} is in sync on matching peers`, async () => {
    const result = await run(contract.id, {});
    assert.equal(result.status, "in-sync", result.lines.join("\n"));
  });
}

const SEEDED = [
  [
    "sync-client-routes-vs-server",
    "a sync route the server does not register",
    {
      "ovumcy-sync-community:internal/api/server.go": SYNC_SERVER.replace(
        "DELETE /sync/devices",
        "DELETE /sync/device",
      ),
    },
  ],
  [
    "openapi-vs-server-routes",
    "a served route the openapi does not list",
    {
      "ovumcy-managed:internal/api/server.go": `${MANAGED_SERVER}\n\ts.public("GET /extra", h)`,
    },
  ],
  [
    "openapi-vs-server-routes",
    "an openapi operation no server serves",
    {
      "ovumcy-sync-community:internal/api/server.go": SYNC_SERVER.split("\n")
        .slice(0, 2)
        .join("\n"),
    },
  ],
  [
    "client-request-response-fields",
    "a body key the request schema does not declare",
    {
      "ovumcy-app:src/sync/sync-api-client.ts": CLIENT.replace(
        "input: { login: string; password: string }",
        "input: { login: string; password: string; device: string }",
      ),
    },
  ],
  [
    "client-request-response-fields",
    "a required request field the app never sends",
    {
      "ovumcy-app:src/sync/sync-api-client.ts": CLIENT.replace(
        "input: { login: string; password: string }",
        "input: { login: string }",
      ),
    },
  ],
  [
    "client-request-response-fields",
    "a response field the schema does not declare",
    {
      "ovumcy-app:src/sync/managed-cloud-api-client.ts": CLIENT.replace(
        "account_id: string;",
        "account_id: string; login: string;",
      ),
    },
  ],
  [
    "client-request-response-fields",
    "a required response field the app never reads",
    {
      "ovumcy-managed:docs/openapi.yaml": OPENAPI.replace(
        "        - account_id\n      properties:\n",
        "        - account_id\n        - reset_state\n      properties:\n        reset_state:\n          type: string\n",
      ),
    },
  ],
  [
    "client-request-response-fields",
    "a nested response field renamed on the peer",
    {
      "ovumcy-managed:docs/openapi.yaml": OPENAPI.replace(
        "sync_allowed:",
        "allowed:",
      ),
    },
  ],
  [
    "client-error-keys-documented",
    "an app error key the peer never documents",
    {
      "ovumcy-app:src/sync/sync-api-client.ts": CLIENT.replace(
        "function mapServerErrorKey(r) { switch (r) {",
        'function mapServerErrorKey(r) { switch (r) { case "invalid_login":',
      ),
    },
  ],
  [
    "entitlement-signer-construction",
    "a different composite Label",
    async () => ({
      "ovumcy-managed:internal/security/entitlement_token.go": (
        await signerFiles()
      )["ovumcy-managed:internal/security/entitlement_token.go"].replace(
        'compositeLabel  = "COMPSIG-MLDSA65-Ed25519-SHA512"',
        'compositeLabel  = "COMPSIG-MLDSA65-Ed25519"',
      ),
    }),
  ],
  [
    "entitlement-signer-construction",
    "Ed25519 placed first in the signature",
    async () => ({
      "ovumcy-managed:internal/security/entitlement_token.go": (
        await signerFiles()
      )["ovumcy-managed:internal/security/entitlement_token.go"].replace(
        "sig = append(sig, mldsaSig...)",
        "sig = append(sig, edSig...)",
      ),
    }),
  ],
  [
    "entitlement-signer-construction",
    "a non-empty application ctx",
    async () => ({
      "ovumcy-managed:internal/security/entitlement_token.go": (
        await signerFiles()
      )["ovumcy-managed:internal/security/entitlement_token.go"].replace(
        "key.sign([]byte(signingInput), nil)",
        'key.sign([]byte(signingInput), []byte("ovumcy"))',
      ),
    }),
  ],
];

for (const [id, seeded, overrides] of SEEDED) {
  test(`${id} drifts on ${seeded}`, async () => {
    const result = await run(
      id,
      typeof overrides === "function" ? await overrides() : overrides,
    );
    assert.equal(result.status, "drift", result.lines.join("\n"));
  });
}

test("a schema written inline is checked like a named one", () => {
  const inline = (fields) => `
              schema:
                type: object
                required: [${fields}]
                properties:
                  account_id: { type: string }
                  recovery_code:
                    type: string
        '401':`;
  const withInline = (fields) =>
    readOpenAPI(
      OPENAPI.replace(
        "\n              schema: { $ref: '#/components/schemas/AuthResult' }\n        '401':",
        inline(fields),
      ),
    );
  const client = CLIENT.replace(
    "sync_entitlement: { sync_allowed: boolean };",
    "",
  );
  assert.deepEqual(
    clientFieldProblems(client, withInline("account_id")).problems,
    [],
  );
  assert.match(
    clientFieldProblems(client, withInline("account_id, recovery_code"))
      .problems[0],
    /never reads required recovery_code of POST \/auth\/login response/,
  );
  assert.match(
    clientFieldProblems(CLIENT, withInline("account_id")).problems[0],
    /reads sync_allowed, sync_entitlement, not in/,
  );
});

test("a body has to fit one whole alternative of a oneOf", () => {
  const withChoice = (second) =>
    readOpenAPI(
      OPENAPI.replace(
        "            schema: { $ref: '#/components/schemas/CredentialsRequest' }",
        `            schema:
              oneOf:
                - $ref: '#/components/schemas/CredentialsRequest'
                - ${second}`,
      ).replace(
        "    AuthResult:\n",
        `    RecordRequest:
      type: object
      required: [login, record]
      properties:
        login: { type: string }
        record: { type: string }
    AuthResult:\n`,
      ),
    );
  const problemsOf = (input, api) =>
    clientFieldProblems(
      CLIENT.replace("input: { login: string; password: string }", input),
      api,
    ).problems;
  const choice = withChoice("$ref: '#/components/schemas/RecordRequest'");
  for (const input of [
    "input: { login: string; password: string }",
    "input: { login: string; record: string }",
  ]) {
    assert.deepEqual(problemsOf(input, choice), []);
  }
  for (const input of [
    "input: { login: string }",
    "input: { login: string; password: string; record: string }",
  ]) {
    assert.equal(problemsOf(input, choice).length, 2, input);
  }
  const unread = withChoice("type: object");
  assert.match(
    problemsOf("input: { login: string; password: string }", unread)[0] ?? "",
    /names 1 request schema/,
  );
});

test("an unread required response field passes only when it is listed as ignored", () => {
  const api = readOpenAPI(OPENAPI);
  const client = CLIENT.replace("account_id: string; // comment: ignored", "");
  const { problems } = clientFieldProblems(client, api);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /never reads required account_id of AuthResult/);
  assert.deepEqual(
    clientFieldProblems(client, api, { "AuthResult.account_id": "reason" }).problems,
    [],
  );
});

test("a body the guard cannot read is drift, not a pass", async () => {
  const result = await run("client-request-response-fields", {
    "ovumcy-app:src/sync/sync-api-client.ts": CLIENT.replace(
      'method: "DELETE",',
      'method: "DELETE", body: makeBody(),',
    ),
  });
  assert.equal(result.status, "drift");
  assert.match(result.lines.join("\n"), /not an object literal/);
});

test("request bodies are read through ternaries, spreads, comments and a shorthand const", () => {
  const calls = extractClientCalls(`
    const body = { a: 1, b: 2 };
    requestJSON<RawX>(fetchImpl, normalizedBaseURL, "/one", {
      method: "PUT",
      // a comment with a quote ' and key: value
      body,
    }, isX);
    requestJSON<RawX>(fetchImpl, normalizedBaseURL, "/two", {
      method: "POST",
      body: code ? { current_password: p, code } : { current_password: p },
    }, isX);
    requestNoPayload(fetchImpl, normalizedBaseURL, "/three", {
      method: "DELETE",
      ...(stepUp ? { body: { current_password: p, ...(c ? { code: c } : {}) } } : {}),
    });
  `);
  assert.deepEqual(
    calls.map((call) => [call.route, call.rawType, [...call.bodyKeys].sort()]),
    [
      ["PUT /one", "RawX", ["a", "b"]],
      ["POST /two", "RawX", ["code", "current_password"]],
      ["DELETE /three", null, ["code", "current_password"]],
    ],
  );
});

const STATED = `
  const EXTRA = { refresh: true };

  async function runAction(request, read) {
    const result = await sendWithPasswordProof(send, {
      action: {
        ...action,
        buildBody: (record) => ({
          ...body,
          always: 1,
          ...(record ? { registration_record: record } : {}),
        }),
      },
    });
  }

  async function setPassword(request, read) {
    return sendWithNewRecord(send, {
      action: {
        method: "POST",
        path: request.path,
        buildBody: ({ login, ticket }) => ({ login, ticket }),
      },
    });
  }

  return {
    async one(token, { id, ...stepUp }) {
      return runAction(
        {
          method: "PUT",
          path: \`/one/\${encodeURIComponent(id)}\`,
          stepUp,
          body: buildOne(id),
        },
        (response) => readJSONAnswer(response, isRawOne),
      );
    },

    async two(input) {
      return setPassword({ path: "/two", password: input.password }, readTwo);
    },

    async three(login) {
      const result = await sendWithPasswordProof(send, {
        action: { method: "POST", path: "/three", buildBody: () => ({ login, ...EXTRA }) },
      });
      return readProvenAnswer(result, readAs(isRawOne, (payload: RawThree) => ({})));
    },

    async four() {
      return readNothing(await send({ method: "DELETE", path: "/four" }));
    },

    async five(body) {
      return runAction({ method: "POST", path: "/five", body }, readNothing);
    },
  };

function buildOne(id) {
  return { id, nested: { deep: 1 } };
}

function isRawOne(value: unknown): value is RawOne {
  return true;
}

async function readTwo(response) {
  return readJSONAnswer(response, isRawTwo);
}
`;

test("requests stated as objects are read through their helpers, builders and consts", () => {
  const keys = (found) => found && [...found].sort();
  assert.deepEqual(
    extractClientCalls(STATED).map((call) => [
      call.route,
      call.rawType,
      keys(call.bodyKeys),
      keys(call.optionalKeys),
    ]),
    [
      ["PUT /one/{}", "RawOne", ["always", "deep", "id", "nested"], ["registration_record"]],
      ["POST /two", "RawTwo", ["login", "ticket"], []],
      ["POST /three", "RawThree", ["login", "refresh"], []],
      ["DELETE /four", null, [], []],
      // A body that only a caller knows stays unread, which the field contract reports.
      ["POST /five", null, null, ["registration_record"]],
    ],
  );
});

test("a stated request without a literal method is refused", () => {
  assert.throws(
    () => extractClientCalls(`return send({ method, path: "/x", sessionToken });`),
    /no literal method/,
  );
});

test("every request of the real clients that proves a password is read whole", async () => {
  for (const [client, count] of [
    ["managed-cloud-api-client", 13],
    ["sync-api-client", 14],
  ]) {
    const text = await readFile(new URL(`../src/sync/${client}.ts`, import.meta.url), "utf8");
    const calls = extractStatedCalls(text);
    assert.equal(calls.length, count, client);
    assert.deepEqual(calls.filter((call) => call.bodyKeys === null), []);
  }
});

test("the openapi outline reads flow refs, block lists and composed schemas", () => {
  const api = readOpenAPI(OPENAPI);
  const op = api.operations.get("POST /auth/login");
  assert.equal(op.requestSchema, "CredentialsRequest");
  assert.deepEqual(op.responseSchemas, ["AuthResult"]);
  assert.deepEqual([...api.schemas.get("AuthResult").required], ["account_id"]);
  assert.ok(api.errorKeys.has("invalid_credentials"));
  assert.equal(
    api.operations.get("DELETE /sync/devices/{device_id}").successStatus,
    "204",
  );
});

test("a call with a composite generic is read, and an unreadable call shape throws", () => {
  const [call] = extractClientCalls(`
    requestJSON<RawX | null>(fetchImpl, normalizedBaseURL, "/x", { method: "GET" }, isX);
  `);
  assert.equal(call.rawType, "RawX");
  assert.throws(
    () =>
      extractClientCalls(`
        requestJSON(fetchImpl, normalizedBaseURL, "/y", opts, isY);
      `),
    /cannot read|literal method/,
  );
});
