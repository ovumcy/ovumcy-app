/**
 * Readers for the API-surface contracts of `check-cross-repo-contracts.mjs`:
 * the peers' openapi documents, their Go route tables, and the app clients'
 * request call sites. Built-ins only — the guard runs without `npm ci` — so the
 * openapi reader is an outline of the YAML (keys, nesting, raw scalar values),
 * not a YAML parser. It reads the subset both openapi files use; any route or
 * schema it cannot resolve is an error, never a silent pass.
 */

const SCHEMA_REF_RE = /\$ref:\s*['"]?#\/components\/schemas\/([A-Za-z0-9_]+)/g;
const KEY_LINE_RE = /^('[^']*'|"[^"]*"|[^\s:'"#-][^:]*?|\$ref):(?:\s+(.*))?$/;
const HTTP_METHODS = new Set(["get", "put", "post", "delete", "patch"]);

function unquote(key) {
  return /^(['"]).*\1$/.test(key) ? key.slice(1, -1) : key;
}

/**
 * A tree of `{ key, value, children }` by indentation. A list item (`- x`) is a
 * child keyed "-" holding its inline content; block scalars (`|`, `>`) are
 * skipped whole. Lines that are not `key: value` (wrapped plain scalars) are
 * kept as their parent's value text so `$ref`s inside flow maps still match.
 */
export function parseYamlOutline(text) {
  const root = { key: null, value: "", indent: -1, children: [], parent: null };
  const stack = [root];
  let blockIndent = null;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "" || /^\s*#/.test(raw)) {
      continue;
    }
    let indent = raw.length - raw.trimStart().length;
    if (blockIndent !== null) {
      if (indent > blockIndent) {
        continue;
      }
      blockIndent = null;
    }
    let line = raw.trim();
    const push = (key, value, at) => {
      while (stack.at(-1).indent >= at) {
        stack.pop();
      }
      const parent = stack.at(-1);
      const node = { key, value, indent: at, children: [], parent };
      parent.children.push(node);
      stack.push(node);
      return node;
    };
    while (line.startsWith("- ") || line === "-") {
      const rest = line.slice(1).trimStart();
      const keyed = KEY_LINE_RE.exec(rest);
      push("-", keyed ? "" : rest, indent);
      line = rest;
      indent += 2;
      if (!keyed) {
        line = "";
        break;
      }
    }
    if (line === "") {
      continue;
    }
    const match = KEY_LINE_RE.exec(line);
    if (!match) {
      stack.at(-1).value += ` ${line}`;
      continue;
    }
    const value = (match[2] ?? "").trim();
    push(unquote(match[1]), value, indent);
    if (/^[|>][-+]?$/.test(value)) {
      blockIndent = indent;
    }
  }
  return root;
}

function child(node, key) {
  return node?.children.find((entry) => entry.key === key) ?? null;
}

function* walk(node) {
  for (const entry of node.children) {
    yield entry;
    yield* walk(entry);
  }
}

function schemaRefsIn(node) {
  const refs = new Set();
  const scan = (text) => {
    for (const m of text.matchAll(SCHEMA_REF_RE)) {
      refs.add(m[1]);
    }
  };
  scan(`${node.key === "$ref" ? "$ref: " : ""}${node.value}`);
  for (const entry of walk(node)) {
    scan(`${entry.key === "$ref" ? "$ref: " : ""}${entry.value}`);
  }
  return refs;
}

function inlineListValues(node) {
  if (!node) {
    return [];
  }
  const flow = /^\[(.*)\]$/.exec(node.value);
  if (flow) {
    return flow[1]
      .split(",")
      .map((item) => unquote(item.trim()))
      .filter(Boolean);
  }
  return node.children
    .filter((entry) => entry.key === "-")
    .map((entry) => unquote(entry.value.trim()));
}

function readSchema(schemaNode) {
  const top = child(schemaNode, "properties");
  const allProperties = new Set();
  for (const entry of walk(schemaNode)) {
    if (entry.key === "properties") {
      for (const prop of entry.children) {
        allProperties.add(prop.key);
      }
    }
  }
  const composed = new Set();
  for (const key of ["allOf", "oneOf", "anyOf"]) {
    for (const ref of child(schemaNode, key)
      ? schemaRefsIn(child(schemaNode, key))
      : []) {
      composed.add(ref);
    }
  }
  return {
    topProperties: new Set(top ? top.children.map((entry) => entry.key) : []),
    allProperties,
    required: new Set(inlineListValues(child(schemaNode, "required"))),
    refs: schemaRefsIn(schemaNode),
    composed,
  };
}

/**
 * The openapi facts the guard compares: every operation ("METHOD /path") with
 * the schema of its request body and the schema of its lowest 2xx response,
 * the schemas' property names, and every error key the document names (example
 * values, `code`-quoted words, and the word after a status code in prose).
 */
export function readOpenAPI(text) {
  const root = parseYamlOutline(text);
  const paths = child(root, "paths");
  const schemasNode = child(child(root, "components"), "schemas");
  if (!paths || !schemasNode) {
    throw new Error("openapi document has no paths or components.schemas");
  }

  const schemas = new Map(
    schemasNode.children.map((node) => [node.key, readSchema(node)]),
  );
  // The names a body's schema goes by: its `$ref`s, or, for an object schema
  // written inline, `inlineName`, registered beside the named schemas.
  const bodySchemas = (node, inlineName) => {
    const schemaNode = child(
      child(child(node, "content"), "application/json"),
      "schema",
    );
    if (!child(schemaNode, "properties")) {
      return [...schemaRefsIn(node)];
    }
    schemas.set(inlineName, readSchema(schemaNode));
    return [inlineName];
  };

  const operations = new Map();
  for (const pathNode of paths.children) {
    if (!pathNode.key.startsWith("/")) {
      continue;
    }
    for (const opNode of pathNode.children) {
      if (!HTTP_METHODS.has(opNode.key)) {
        continue;
      }
      const operation = `${opNode.key.toUpperCase()} ${pathNode.key}`;
      const requestBody = child(opNode, "requestBody");
      const requestRefs = requestBody
        ? bodySchemas(requestBody, `${operation} request`)
        : [];
      const oneOf = child(
        child(
          child(child(requestBody, "content"), "application/json"),
          "schema",
        ),
        "oneOf",
      );
      // An item without a `$ref` of its own cannot be checked by name.
      const readable = oneOf
        ? oneOf.children.length === requestRefs.length &&
          oneOf.children.every((item) => child(item, "$ref"))
        : requestRefs.length === 1;
      const responses = child(opNode, "responses");
      const success = (responses?.children ?? [])
        .filter((entry) => /^2\d\d$/.test(entry.key))
        .sort((a, b) => a.key.localeCompare(b.key))[0];
      operations.set(operation, {
        requestSchema: requestRefs.length === 1 ? requestRefs[0] : null,
        // The body has to fit one of these; empty when they cannot be read.
        requestSchemas: readable ? requestRefs : [],
        requestRefCount: requestRefs.length,
        hasRequestBody: requestBody !== null,
        successStatus: success?.key ?? null,
        responseSchemas: success
          ? bodySchemas(success, `${operation} response`)
          : [],
      });
    }
  }
  if (operations.size === 0) {
    throw new Error("openapi document declares no operations");
  }

  const errorKeys = new Set();
  for (const m of text.matchAll(/\berror:\s*["']?([a-z][a-z0-9_]*)/g)) {
    errorKeys.add(m[1]);
  }
  for (const m of text.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/g)) {
    errorKeys.add(m[1]);
  }
  for (const m of text.matchAll(
    /\b[1-5]\d\d `?([a-z][a-z0-9]*(?:_[a-z0-9]+)+)/g,
  )) {
    errorKeys.add(m[1]);
  }
  return { operations, schemas, errorKeys };
}

/** Property names reachable from a schema through every nested `$ref`. */
export function reachableProperties(schemas, name) {
  const seen = new Set();
  const names = new Set();
  const visit = (schemaName) => {
    if (seen.has(schemaName)) {
      return;
    }
    seen.add(schemaName);
    const schema = schemas.get(schemaName);
    if (!schema) {
      throw new Error(
        `openapi schema ${schemaName} is referenced but not defined`,
      );
    }
    for (const prop of schema.allProperties) {
      names.add(prop);
    }
    for (const ref of schema.refs) {
      visit(ref);
    }
  };
  visit(name);
  return names;
}

/** A schema's own top-level properties and required list, through allOf/oneOf/anyOf. */
export function topLevelShape(schemas, name) {
  const schema = schemas.get(name);
  if (!schema) {
    throw new Error(`openapi schema ${name} is referenced but not defined`);
  }
  const properties = new Set(schema.topProperties);
  const required = new Set(schema.required);
  for (const ref of schema.composed) {
    const part = topLevelShape(schemas, ref);
    for (const prop of part.properties) {
      properties.add(prop);
    }
    for (const prop of part.required) {
      required.add(prop);
    }
  }
  return { properties, required };
}

// -- Go route tables ---------------------------------------------------------

function normalizePath(rawPath) {
  return rawPath.replace(/\$\{[^}]*\}/g, "{}").replace(/\{[^}]*\}/g, "{}");
}

/** `s.public(...)` / `s.operator(...)` (managed) or `s.handleRoute(...)` (sync). */
export function extractGoRoutes(text, registrars) {
  const routes = new Set();
  const re = new RegExp(
    `\\bs\\.(?:${registrars.join("|")})\\(\\s*"(GET|POST|PUT|DELETE|PATCH)\\s+([^"]+)"`,
    "g",
  );
  for (const m of text.matchAll(re)) {
    routes.add(`${m[1]} ${normalizePath(m[2])}`);
  }
  if (routes.size === 0) {
    throw new Error(
      `no s.${registrars.join("/s.")}("METHOD /path", ...) registrations found`,
    );
  }
  return routes;
}

export function openAPIRouteSet(operations) {
  return new Set([...operations.keys()].map((key) => normalizePath(key)));
}

export function findOperation(operations, route) {
  for (const [key, op] of operations) {
    if (normalizePath(key) === route) {
      return op;
    }
  }
  return null;
}

// -- app client call sites ---------------------------------------------------

/** Index just past the bracket that closes the one at `open`, skipping strings. */
function closingIndex(text, open) {
  const pairs = { "(": ")", "{": "}", "[": "]" };
  const stack = [];
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = text.indexOf(ch, i + 1);
      if (end < 0) {
        break;
      }
      i = end;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      i = text.indexOf("\n", i);
      if (i < 0) {
        break;
      }
      continue;
    }
    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (ch === ")" || ch === "}" || ch === "]") {
      if (stack.pop() !== ch) {
        break;
      }
      if (stack.length === 0) {
        return i + 1;
      }
    }
  }
  throw new Error(`unbalanced brackets from offset ${open}`);
}

/** Splits `text` at depth-0 commas. */
function topLevelParts(text) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if ("([{\"'`".includes(ch)) {
      i =
        ch === '"' || ch === "'" || ch === "`"
          ? text.indexOf(ch, i + 1)
          : closingIndex(text, i) - 1;
      continue;
    }
    if (ch === ",") {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((part) => part !== "");
}

/** Keys of every object literal in an expression (both arms of a ternary). */
/** The expression starting at `from`, up to a depth-0 comma or an unmatched closer. */
function expressionAt(text, from) {
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = text.indexOf(ch, i + 1);
      continue;
    }
    if ("([{".includes(ch)) {
      i = closingIndex(text, i) - 1;
      continue;
    }
    if (",;)}]".includes(ch)) {
      return text.slice(from, i);
    }
  }
  return text.slice(from);
}

function objectLiteralKeys(expr) {
  // A spread is readable only when it spreads object literals (`...(c ? {} : { k })`).
  for (const m of expr.matchAll(/\.\.\.\s*/g)) {
    const operand = expressionAt(expr, m.index + m[0].length);
    if (!/^[({]/.test(operand) || !operand.includes("{")) {
      return null;
    }
  }
  if (!expr.includes("{")) {
    return null; // a variable or call: its keys are not readable here
  }
  const keys = new Set();
  for (const m of expr.matchAll(/[{,]\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g)) {
    keys.add(m[1]);
  }
  for (const m of expr.matchAll(
    /[{,]\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?=[,}])/g,
  )) {
    keys.add(m[1]); // shorthand `{ code }`
  }
  return keys;
}

/**
 * Every literal-path `request*(fetchImpl, <base>, "<path>", <opts>)` call: the
 * route, the Raw response type named as the generic (register/login read
 * `RawSyncAuthResult`), and the body keys sent — `null` when the body is not an
 * object literal the reader can enumerate.
 */
export function extractClientCalls(source) {
  const text = stripComments(source);
  const calls = [];
  // register/login read whatever Raw type the file's own helper parses.
  const authResultType =
    /function\s+requestAuthResult\s*\([\s\S]*?requestJSON\s*<\s*(Raw[A-Za-z0-9_]+)/.exec(
      text,
    )?.[1] ?? "RawSyncAuthResult";
  const startRe =
    /request(AuthResult|JSON|NoPayload)\s*(?:<([^(]*?)>)?\s*\(\s*fetchImpl\s*,\s*(?:normalizedBaseURL|baseURL)\s*,\s*(`[^`]*`|"[^"]*")\s*,/g;
  for (const m of text.matchAll(startRe)) {
    const open = text.indexOf("(", m.index + m[0].indexOf("("));
    const args = topLevelParts(
      text.slice(open + 1, closingIndex(text, open) - 1),
    );
    const kind = m[1];
    const route = normalizePath(m[3].slice(1, -1));
    const fourth = args[3] ?? "";
    let method;
    let body;
    if (kind === "AuthResult") {
      method = "POST";
      // A bare `input` is typed by the helper's own `input: { ... }` parameter.
      const helperInput =
        /function\s+requestAuthResult\s*\([^)]*?\binput\s*:\s*(\{[^}]*\})/.exec(
          text,
        );
      body = fourth.startsWith("{")
        ? objectLiteralKeys(fourth)
        : fourth === "input" && helperInput
          ? objectLiteralKeys(helperInput[1].replace(/;/g, ","))
          : null;
    } else {
      const methodMatch = /^\{\s*method\s*:\s*"(GET|POST|PUT|DELETE)"/.exec(
        fourth,
      );
      if (!methodMatch) {
        throw new Error(
          `request${kind} call to ${route} has options that do not open with a literal method`,
        );
      }
      method = methodMatch[1];
      const options = topLevelParts(fourth.slice(1, -1));
      // `body: <expr>` directly, or inside `...(cond ? { body: <expr> } : {})`.
      const bodyPart = options.find((part) =>
        /^(?:\.\.\..*?[{,]\s*)?body\s*:/s.test(part),
      );
      if (bodyPart === undefined && options.includes("body")) {
        // Shorthand `body`: the nearest `const body = { ... }` before the call.
        const decl = [
          ...text.slice(0, m.index).matchAll(/\bconst\s+body\s*=\s*/g),
        ].at(-1);
        body = decl
          ? objectLiteralKeys(expressionAt(text, decl.index + decl[0].length))
          : null;
      } else if (bodyPart) {
        const at = bodyPart.search(/\bbody\s*:/);
        body = objectLiteralKeys(
          expressionAt(bodyPart, bodyPart.indexOf(":", at) + 1),
        );
      } else if (options.some((part) => /\bbody\b/.test(part))) {
        body = null;
      } else {
        body = new Set();
      }
    }
    calls.push({
      route: `${method} ${route}`,
      rawType:
        kind === "AuthResult"
          ? authResultType
          : kind === "JSON"
            ? (/\bRaw[A-Za-z0-9_]+/.exec(m[2] ?? "")?.[0] ?? null)
            : null,
      bodyKeys: body,
      expectsPayload: kind !== "NoPayload",
    });
  }
  // Fail closed: a literal-path call the pattern above did not read would
  // otherwise go unchecked while every contract reports in sync.
  const literalCalls = [
    ...text.matchAll(
      /request(?:AuthResult|JSON|NoPayload)\s*(?:<[^(]*?>)?\s*\(\s*fetchImpl\s*,\s*(?:normalizedBaseURL|baseURL)\s*,\s*(?:`[^`]*`|"[^"]*")\s*,/g,
    ),
  ].length;
  if (literalCalls !== calls.length) {
    throw new Error(
      `${literalCalls - calls.length} request*(fetchImpl, baseURL, "<path>", ...) call(s) have a shape the call reader cannot read`,
    );
  }
  return [...calls, ...extractStatedCalls(text)];
}

/** A function up to the brace under its first line, or a const up to its semicolon. */
function declarationOf(text, name) {
  const m = new RegExp(`\\b(?:function|const)\\s+${name}\\b`).exec(text);
  if (!m) {
    return null;
  }
  if (m[0].startsWith("const")) {
    return text.slice(m.index, text.indexOf(";\n", m.index));
  }
  const indent = /(?:^|\n)( *)[^\n]*$/.exec(text.slice(0, m.index))[1];
  return text.slice(m.index, text.indexOf(`\n${indent}}`, m.index));
}

/** The value of `key: value` among the parts of an object literal. */
function valueOf(parts, key) {
  const part = parts.find((candidate) => new RegExp(`^${key}\\s*:`).test(candidate));
  return part?.slice(part.indexOf(":") + 1).trim();
}

/** The keys of a body, also where a const or a builder of the same file holds them. */
function statedBodyKeys(text, expr) {
  const literalOf = (name) => {
    const declaration = declarationOf(text, name);
    const at = declaration ? /(?:=|\breturn)\s*(?=\{)/.exec(declaration) : null;
    return at ? expressionAt(declaration, at.index + at[0].length) : null;
  };
  const named = /^([A-Za-z_]\w*)\s*(?:\([\s\S]*\))?$/.exec(expr);
  if (named) {
    const literal = literalOf(named[1]);
    return literal === null ? null : objectLiteralKeys(literal);
  }
  return objectLiteralKeys(
    expr.replace(/\.\.\.([A-Z][A-Z_]*)\b/g, (spread, name) => {
      const literal = literalOf(name);
      return literal === null ? spread : `...(${literal})`;
    }),
  );
}

/** What a helper puts into the body beside the body it is given. */
function addedByHelper(helper) {
  const at = helper?.search(/\bbuildBody\s*:/) ?? -1;
  if (at < 0) {
    return { always: [], sometimes: [] };
  }
  const built = expressionAt(helper, helper.indexOf("=>", at) + 2).trim();
  const parts = topLevelParts(built.slice(2, -2)).filter((part) => part !== "...body");
  const keysOf = (part) => [...(objectLiteralKeys(`{${part}}`) ?? [])];
  return {
    always: parts.filter((part) => !part.startsWith("...")).flatMap(keysOf),
    sometimes: parts.filter((part) => part.startsWith("...")).flatMap(keysOf),
  };
}

/** The `Raw*` type `after` names for the payload, or that its first reader or guard accepts. */
function acceptedType(text, after) {
  const named = /\bpayload\s*:\s*(Raw\w+)/.exec(after);
  if (named) {
    return named[1];
  }
  for (const [name] of after.matchAll(/\b(?:isRaw|read(?!ProvenAnswer\b|As\b))[A-Z]?\w*/g)) {
    const declaration = declarationOf(text, name);
    const accepted =
      /\bvalue is (Raw\w+)/.exec(declaration ?? "") ??
      (name.startsWith("read") ? /\bis(Raw\w+)/.exec(declaration ?? "") : null);
    if (accepted) {
      return accepted[1];
    }
  }
  return null;
}

/**
 * Every request stated as an object with a literal `path`, which is how the requests that
 * prove a password go out. The method and a part of the body may stand in the helper that
 * gets the object. `optionalKeys`: what the helper adds for some of its callers only.
 */
export function extractStatedCalls(source) {
  const text = stripComments(source);
  const calls = [];
  for (const m of text.matchAll(/\bpath\s*:\s*(`\/[^`]*`|"\/[^"]*")/g)) {
    const route = normalizePath(m[1].slice(1, -1));
    let open = text.lastIndexOf("{", m.index);
    while (open >= 0 && closingIndex(text, open) <= m.index) {
      open = text.lastIndexOf("{", open - 1);
    }
    const end = closingIndex(text, open);
    const parts = topLevelParts(text.slice(open + 1, end - 1));
    const callee = /\b(\w+)\s*\(\s*(?:send\s*,\s*)?$/.exec(text.slice(0, open))?.[1];
    const helper = callee ? declarationOf(text, callee) : null;
    const method = /^"(GET|POST|PUT|DELETE)"$/.exec(
      valueOf(parts, "method") ?? /\bmethod\s*:\s*("\w+")/.exec(helper ?? "")?.[1] ?? "",
    )?.[1];
    if (!method) {
      throw new Error(`the request to ${route} has no literal method the call reader can read`);
    }
    const built = valueOf(parts, "buildBody");
    const body = valueOf(parts, "body") ?? built?.slice(built.indexOf("=>") + 2).trim();
    const isUnread = body === undefined && parts.some((part) => /\b(?:body|buildBody)\b/.test(part));
    const keys = isUnread ? null : body === undefined ? new Set() : statedBodyKeys(text, body);
    const added = addedByHelper(helper);
    // The answer is read before the method of the client ends.
    const next = text.slice(end).search(/\n {0,4}\S/);
    calls.push({
      route: `${method} ${route}`,
      rawType: acceptedType(
        text,
        (/\b\w+\(await $/.exec(text.slice(0, open).replace(/send\(\s*$/, ""))?.[0] ?? "") +
          text.slice(end, next < 0 ? undefined : end + next),
      ),
      bodyKeys: keys && new Set([...keys, ...added.always]),
      optionalKeys: new Set(added.sometimes),
      expectsPayload: false,
    });
  }
  return calls;
}

/** Field names of an app `Raw*` type, through the Raw types it names. */
export function rawTypeFields(source, name, seen = new Set()) {
  const text = seen.size === 0 ? stripComments(source) : source;
  if (seen.has(name)) {
    return new Set();
  }
  seen.add(name);
  const decl = new RegExp(`\\btype\\s+${name}\\s*=\\s*`).exec(text);
  if (!decl) {
    throw new Error(`app type ${name} not found`);
  }
  let end = decl.index + decl[0].length;
  while (end < text.length && text[end] !== ";") {
    end = "({[".includes(text[end]) ? closingIndex(text, end) : end + 1;
  }
  const body = text.slice(decl.index + decl[0].length, end);
  const fields = new Set();
  for (const m of body.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\??\s*:/g)) {
    fields.add(m[1]);
  }
  for (const m of body.matchAll(/\b(Raw[A-Za-z0-9_]+)\b/g)) {
    for (const field of rawTypeFields(text, m[1], seen)) {
      fields.add(field);
    }
  }
  return fields;
}

/** The `case "<key>":` labels inside the named function's body. */
/** Drops `//` and block comments, leaving string literals intact. */
export function stripComments(text) {
  return text.replace(
    /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (whole, literal) => literal ?? "",
  );
}

export function switchCaseKeys(source, functionName) {
  const text = stripComments(source);
  const start = new RegExp(`function\\s+${functionName}\\s*\\(`).exec(text);
  if (!start) {
    throw new Error(`function ${functionName} not found`);
  }
  const params = text.indexOf("(", start.index);
  const bodyOpen = text.indexOf("{", closingIndex(text, params));
  const body = text.slice(bodyOpen, closingIndex(text, bodyOpen));
  const keys = new Set();
  for (const m of body.matchAll(/case\s+"([a-z][a-z0-9_]*)"\s*:/g)) {
    keys.add(m[1]);
  }
  if (keys.size === 0) {
    throw new Error(`no case "<key>" labels in ${functionName}`);
  }
  return keys;
}
