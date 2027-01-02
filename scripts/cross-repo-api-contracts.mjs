import {
  extractClientCalls,
  extractGoRoutes,
  findOperation,
  openAPIRouteSet,
  rawTypeFields,
  reachableProperties,
  readOpenAPI,
  stripComments,
  switchCaseKeys,
  topLevelShape,
} from "./cross-repo-openapi.mjs";

/**
 * The API-surface and signer contracts of `check-cross-repo-contracts.mjs`
 * (APP-121 guard gaps): sync routes, openapi vs the Go route tables, request
 * and response fields, error keys, and the composite-signature construction.
 * Same `evaluate(load)` shape as the contracts in the main script.
 */

const APP_REPO = "ovumcy-app";

const sorted = (iterable) => [...iterable].sort();

const PEERS = {
  managed: {
    repo: "ovumcy-managed",
    openapi: "docs/openapi.yaml",
    server: "internal/api/server.go",
    registrars: ["public", "operator"],
    client: "src/sync/managed-cloud-api-client.ts",
    errorReader: "readErrorCode",
  },
  sync: {
    repo: "ovumcy-sync-community",
    openapi: "openapi.yaml",
    server: "internal/api/server.go",
    registrars: ["handleRoute"],
    client: "src/sync/sync-api-client.ts",
    errorReader: "mapServerErrorKey",
  },
};

/**
 * Error keys the app reads that its peer's openapi does not name, each with the
 * reason it is kept. A key here is never a peer contract; one that stops being
 * needed is deleted from the app and from this list together.
 */
const APP_ONLY_ERROR_KEYS = {
  managed: {
    // The app refuses an oversized partner projection before sending it, and
    // maps a bare 413 to it; managed itself answers 413 without this key.
    payload_too_large: "app-local refusal",
  },
  sync: {},
};

/**
 * Required response fields the app deliberately never reads, as
 * `Schema.field`, each with the reason. Any other unread required field is
 * drift: it may carry a state the app would otherwise report wrongly.
 */
const IGNORED_RESPONSE_FIELDS = {
  managed: {
    "AccountBillingSnapshot.account_id": "own account; read from the session",
    "AccountBillingSnapshot.login": "own account; read from the session",
    "AccountBillingSnapshot.created_at": "bookkeeping",
    "AccountBillingSnapshot.updated_at": "bookkeeping",
    "AccountBillingSnapshot.sync_entitlement":
      "sync access is read from the session, never from plan status",
    "StatePermission.expires_at":
      "used at once; the sync server says when it was too old, and the app asks for a new one",
  },
  sync: {
    "CapabilityDocument.premium_active":
      "premium comes only from the managed billing snapshot",
    "AccountSessionView.account_id": "own account; nothing to compare it to",
    "AccountSessionView.login": "own account; the user typed it to sign in",
    "DELETE /account/pending-reset response.status":
      "one constant value; the 200 already says it",
  },
};

function drift(lines, problems, okLine) {
  if (problems.length === 0) {
    lines.push(okLine);
    return { status: "in-sync", lines };
  }
  for (const problem of problems) {
    lines.push(`    -> ${problem}`);
  }
  return { status: "drift", lines };
}

async function loadPeer(load, peer) {
  const [openapi, server, client] = await Promise.all([
    load({ repo: peer.repo, path: peer.openapi }),
    load({ repo: peer.repo, path: peer.server }),
    load({ repo: APP_REPO, path: peer.client }),
  ]);
  return {
    api: readOpenAPI(openapi.text),
    serverRoutes: extractGoRoutes(server.text, peer.registrars),
    clientText: client.text,
  };
}

/** What keeps the body of a call from fitting the request schema `name`. */
function bodyProblems(call, schemas, name) {
  const known = reachableProperties(schemas, name);
  const unknown = sorted(call.bodyKeys).filter((key) => !known.has(key));
  const missing = sorted(topLevelShape(schemas, name).required).filter(
    (key) => !call.bodyKeys.has(key) && !call.optionalKeys?.has(key),
  );
  return [
    ...(unknown.length > 0
      ? [`${call.route}: app sends ${unknown.join(", ")}, not in ${name}`]
      : []),
    ...(missing.length > 0
      ? [
          `${call.route}: app never sends required ${missing.join(", ")} of ${name}`,
        ]
      : []),
  ];
}

/** Per-call field problems for one client against its peer's openapi. */
export function clientFieldProblems(clientText, api, ignored = {}) {
  const problems = [];
  const calls = extractClientCalls(clientText);
  for (const call of calls) {
    const op = findOperation(api.operations, call.route);
    if (!op) {
      problems.push(`${call.route}: not an openapi operation`);
      continue;
    }
    if (call.bodyKeys === null) {
      problems.push(
        `${call.route}: request body is not an object literal the guard can read`,
      );
    } else if (call.bodyKeys.size > 0 || op.requestSchemas.length > 0) {
      if (op.requestSchemas.length === 0) {
        problems.push(
          `${call.route}: app sends {${sorted(call.bodyKeys).join(", ")}} but the operation names ${op.requestRefCount} request schema(s)`,
        );
      } else {
        const perSchema = op.requestSchemas.map((name) =>
          bodyProblems(call, api.schemas, name),
        );
        if (perSchema.every((found) => found.length > 0)) {
          problems.push(...perSchema.flat());
        }
      }
    }
    if (call.rawType !== null) {
      if (op.responseSchemas.length === 0) {
        problems.push(
          `${call.route}: app reads ${call.rawType} but the success response (${op.successStatus ?? "none"}) has no schema`,
        );
      } else {
        const known = new Set(
          op.responseSchemas.flatMap((name) => [
            ...reachableProperties(api.schemas, name),
          ]),
        );
        const read = new Set(rawTypeFields(clientText, call.rawType));
        for (const name of op.responseSchemas) {
          for (const field of sorted(topLevelShape(api.schemas, name).required)) {
            const accepted = `${name}.${field}` in ignored;
            if (!read.has(field) && !accepted) {
              problems.push(
                `${call.route}: ${call.rawType} never reads required ${field} of ${name}; read it, or list it in IGNORED_RESPONSE_FIELDS with the reason`,
              );
            }
          }
        }
        const unknown = sorted(read).filter((field) => !known.has(field));
        if (unknown.length > 0) {
          problems.push(
            `${call.route}: ${call.rawType} reads ${unknown.join(", ")}, not in ${op.responseSchemas.join("/")}`,
          );
        }
      }
    }
  }
  return { calls, problems };
}

export const API_CONTRACTS = [
  {
    id: "sync-client-routes-vs-server",
    title: "Sync client routes vs sync-community route table",
    impact:
      "an app call to a method+path the sync server does not register is a runtime 404 on a backup, restore or device flow.",
    async evaluate(load) {
      const peer = PEERS.sync;
      const { serverRoutes, clientText } = await loadPeer(load, peer);
      const appRoutes = new Set(
        extractClientCalls(clientText).map((call) => call.route),
      );
      const missing = sorted(appRoutes).filter(
        (route) => !serverRoutes.has(route),
      );
      return drift(
        [
          `    app client:  ${APP_REPO}/${peer.client} calls ${appRoutes.size} route(s)`,
          `    sync server: ${peer.repo}/${peer.server} registers ${serverRoutes.size} route(s)`,
        ],
        missing.map(
          (route) =>
            `app calls ${route}, which the sync server does not register`,
        ),
        "    every sync client route is served.",
      );
    },
  },
  {
    id: "openapi-vs-server-routes",
    title: "Peer openapi operations vs the routes their servers register",
    impact:
      "the request/response field and error-key checks read the openapi document; an operation it lists that the server does not serve (or the reverse) makes those checks vouch for a surface that does not exist.",
    async evaluate(load) {
      const lines = [];
      const problems = [];
      for (const peer of Object.values(PEERS)) {
        const { api, serverRoutes } = await loadPeer(load, peer);
        const documented = openAPIRouteSet(api.operations);
        lines.push(
          `    ${peer.repo}: openapi ${documented.size} operation(s), ${peer.server} ${serverRoutes.size} route(s)`,
        );
        for (const route of sorted(serverRoutes)) {
          if (!documented.has(route)) {
            problems.push(
              `${peer.repo}: ${route} is served but not in ${peer.openapi}`,
            );
          }
        }
        for (const route of sorted(documented)) {
          if (!serverRoutes.has(route)) {
            problems.push(
              `${peer.repo}: ${route} is in ${peer.openapi} but not served`,
            );
          }
        }
      }
      return drift(
        lines,
        problems,
        "    both openapi documents list exactly the served routes.",
      );
    },
  },
  {
    id: "client-request-response-fields",
    title: "App request bodies and response types vs peer openapi schemas",
    impact:
      "a field the app sends that the schema does not declare is a 400 under additionalProperties: false; a required field it never sends is a 400; a response field it reads that the server does not send is undefined at runtime; a required response field it never reads can hide a state it then reports wrongly.",
    async evaluate(load) {
      const lines = [];
      const problems = [];
      for (const [name, peer] of Object.entries(PEERS)) {
        const { api, clientText } = await loadPeer(load, peer);
        const result = clientFieldProblems(
          clientText,
          api,
          IGNORED_RESPONSE_FIELDS[name],
        );
        lines.push(
          `    ${peer.client}: ${result.calls.length} call(s) checked against ${peer.repo}/${peer.openapi}`,
        );
        problems.push(
          ...result.problems.map((problem) => `${peer.repo}: ${problem}`),
        );
      }
      return drift(
        lines,
        problems,
        "    every body key, required field and read response field is declared.",
      );
    },
  },
  {
    id: "client-error-keys-documented",
    title: "Error keys the app clients map vs the keys peer openapi documents",
    impact:
      "an app mapping for a key the peer never sends is dead (often a renamed key the app no longer recognises, which then reads as a generic failure).",
    async evaluate(load) {
      const lines = [];
      const problems = [];
      for (const [name, peer] of Object.entries(PEERS)) {
        const { api, clientText } = await loadPeer(load, peer);
        const appKeys = switchCaseKeys(clientText, peer.errorReader);
        const allowed = APP_ONLY_ERROR_KEYS[name];
        lines.push(
          `    ${peer.client} ${peer.errorReader}: ${appKeys.size} key(s); ${peer.repo} openapi names ${api.errorKeys.size}`,
        );
        for (const key of sorted(appKeys)) {
          if (!api.errorKeys.has(key) && !(key in allowed)) {
            problems.push(
              `${peer.repo}: app maps "${key}", which ${peer.openapi} never names`,
            );
          }
        }
        for (const key of Object.keys(allowed)) {
          if (api.errorKeys.has(key)) {
            problems.push(
              `${peer.repo}: "${key}" is now documented; drop it from APP_ONLY_ERROR_KEYS`,
            );
          }
        }
      }
      return drift(
        lines,
        problems,
        "    every mapped error key is documented by its peer.",
      );
    },
  },
  {
    id: "entitlement-signer-construction",
    title: "Composite signature construction (app verifier vs managed signer)",
    impact:
      "a different Prefix, Label, ML-DSA context, application ctx, component order or size makes every managed-issued token fail verification, so premium silently stays locked.",
    async evaluate(load) {
      const appRef = {
        repo: APP_REPO,
        path: "src/security/composite-mldsa65-ed25519.ts",
      };
      const appTokenRef = {
        repo: APP_REPO,
        path: "src/security/entitlement-token.ts",
      };
      const managedRef = {
        repo: "ovumcy-managed",
        path: "internal/security/entitlement_token.go",
      };
      const [app, appToken, managed] = await Promise.all([
        load(appRef),
        load(appTokenRef),
        load(managedRef),
      ]);
      const appSigner = extractAppSignerConstruction(
        stripComments(app.text),
        stripComments(appToken.text),
      );
      const managedSigner = extractManagedSignerConstruction(managed.text);
      const problems = [];
      for (const key of Object.keys(managedSigner)) {
        if (appSigner[key] !== managedSigner[key]) {
          problems.push(
            `${key}: app ${JSON.stringify(appSigner[key])} vs managed ${JSON.stringify(managedSigner[key])}`,
          );
        }
      }
      // Agreement on "unreadable" is not agreement on the construction.
      for (const [side, facts] of [
        ["app", appSigner],
        ["managed", managedSigner],
      ]) {
        if (
          !facts.mldsaContextIsLabel ||
          !facts.mldsaFirst ||
          facts.ctx !== ""
        ) {
          problems.push(
            `${side}: the ML-DSA context, component order or empty ctx is not in the form the guard reads`,
          );
        }
      }
      return drift(
        [
          `    app verifier:   ${appRef.path} ${JSON.stringify(appSigner)}`,
          `    managed signer: ${managedRef.path} ${JSON.stringify(managedSigner)}`,
        ],
        problems,
        "    both sides build M' and split the composite identically.",
      );
    },
  },
];

function must(match, what) {
  if (!match) {
    throw new Error(`${what} not found`);
  }
  return match[1];
}

/**
 * The facts both sides must share. `mldsaFirst` is true when the ML-DSA half
 * leads both the signature and the public key; `ctx` is the application context
 * the token path signs/verifies with ("" = empty).
 */
export function extractAppSignerConstruction(compositeText, tokenText) {
  const label = must(
    /const LABEL\s*=\s*utf8\("([^"]+)"\)/.exec(compositeText),
    "app composite LABEL",
  );
  const labelConst = "LABEL";
  return {
    prefix: must(
      /const PREFIX\s*=\s*utf8\("([^"]+)"\)/.exec(compositeText),
      "app composite PREFIX",
    ),
    label,
    mldsaContextIsLabel: new RegExp(
      `ml_dsa65\\.verify\\([\\s\\S]*?\\{\\s*context:\\s*${labelConst}\\s*\\}`,
    ).test(compositeText),
    mldsaFirst:
      /ml_dsa65\.verify\(\s*signature\.subarray\(0,\s*MLDSA65_SIGNATURE_BYTES\)[\s\S]*?publicKey\.subarray\(0,\s*MLDSA65_PUBLIC_KEY_BYTES\)/.test(
        compositeText,
      ) &&
      /ed25519\.verify\(\s*signature\.subarray\(MLDSA65_SIGNATURE_BYTES\)[\s\S]*?publicKey\.subarray\(MLDSA65_PUBLIC_KEY_BYTES\)/.test(
        compositeText,
      ),
    mldsaPublicKeyBytes: Number(
      must(
        /MLDSA65_PUBLIC_KEY_BYTES\s*=\s*(\d+)/.exec(compositeText),
        "app ML-DSA public key size",
      ),
    ),
    mldsaSignatureBytes: Number(
      must(
        /MLDSA65_SIGNATURE_BYTES\s*=\s*(\d+)/.exec(compositeText),
        "app ML-DSA signature size",
      ),
    ),
    // The token path passes no ctx, so the default empty one applies.
    ctx: /verifyCompositeMldsa65Ed25519\(\s*publicKey\s*,\s*signingInput\s*,\s*signature\s*,?\s*\)/.test(
      tokenText,
    )
      ? ""
      : "<non-empty or unreadable>",
  };
}

export function extractManagedSignerConstruction(text) {
  return {
    prefix: must(
      /compositePrefix\s*=\s*"([^"]+)"/.exec(text),
      "managed compositePrefix",
    ),
    label: must(
      /compositeLabel\s*=\s*"([^"]+)"/.exec(text),
      "managed compositeLabel",
    ),
    mldsaContextIsLabel:
      /SignDeterministic\([^)]*Options\{Context:\s*compositeLabel\}/.test(
        text,
      ) &&
      /mldsa\.Verify\([^)]*Options\{Context:\s*compositeLabel\}/.test(text),
    mldsaFirst:
      /sig\s*=\s*append\(sig,\s*mldsaSig\.\.\.\)\s*\n\s*return append\(sig,\s*ed25519\.Sign\(/.test(
        text,
      ) &&
      /pub\s*=\s*append\(pub,\s*k\.mldsa\.PublicKey\(\)\.Bytes\(\)\.\.\.\)\s*\n\s*return append\(pub,\s*k\.ed25519\[ed25519\.SeedSize:\]\.\.\.\)/.test(
        text,
      ),
    mldsaPublicKeyBytes: Number(
      must(
        /mldsa65PublicKeySize\s*=\s*(\d+)/.exec(text),
        "managed ML-DSA public key size",
      ),
    ),
    mldsaSignatureBytes: Number(
      must(
        /mldsa65SignatureSize\s*=\s*(\d+)/.exec(text),
        "managed ML-DSA signature size",
      ),
    ),
    ctx: /key\.sign\(\[\]byte\(signingInput\),\s*nil\)/.test(text)
      ? ""
      : "<non-empty or unreadable>",
  };
}
