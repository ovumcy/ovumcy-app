// The part of JSON Schema 2020-12 that the schemas in docs/security/evidence use.
// A keyword outside that part throws, so a schema never holds a rule that is not checked.
// Messages name the place and the rule, never the value.
import { isDeepStrictEqual } from "node:util";

const ANNOTATIONS = new Set(["$schema", "$id", "$defs", "title", "description"]);

const typeOf = (v) => {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (Number.isInteger(v)) return "integer";
  return typeof v;
};

const isObject = (v) => typeOf(v) === "object";
const isArray = Array.isArray;
const isString = (v) => typeof v === "string";

const RULES = {
  $ref: (v, ref, at, { root }) => {
    const name = ref.match(/^#\/\$defs\/([a-z0-9_]+)$/)?.[1];
    if (!name || !Object.hasOwn(root.$defs ?? {}, name)) throw new Error(`schema: cannot resolve ${ref}`);
    return validate(v, root.$defs[name], root, at);
  },
  type: (v, type, at) => (typeOf(v) === type ? [] : [`${at}: must be ${type}`]),
  const: (v, want, at) => (isDeepStrictEqual(v, want) ? [] : [`${at}: must be ${JSON.stringify(want)}`]),
  enum: (v, allowed, at) => (allowed.includes(v) ? [] : [`${at}: must be one of ${allowed.join(", ")}`]),
  pattern: (v, re, at) => (!isString(v) || new RegExp(re, "u").test(v) ? [] : [`${at}: has a wrong format`]),
  maxLength: (v, max, at) => (!isString(v) || v.length <= max ? [] : [`${at}: longer than ${max}`]),
  minimum: (v, min, at) => (typeof v !== "number" || v >= min ? [] : [`${at}: less than ${min}`]),
  minItems: (v, min, at) => (!isArray(v) || v.length >= min ? [] : [`${at}: needs at least ${min} item(s)`]),
  maxItems: (v, max, at) => (!isArray(v) || v.length <= max ? [] : [`${at}: takes at most ${max} item(s)`]),
  uniqueItems: (v, on, at) =>
    on && isArray(v) && new Set(v.map((x) => JSON.stringify(x))).size !== v.length ? [`${at}: repeats an item`] : [],
  items: (v, sub, at, { root }) => (isArray(v) ? v.flatMap((x, i) => validate(x, sub, root, `${at}[${i}]`)) : []),
  contains: (v, sub, at, { root }) =>
    !isArray(v) || v.some((x) => validate(x, sub, root, at).length === 0) ? [] : [`${at}: lacks an item of the needed kind`],
  required: (v, names, at) =>
    isObject(v) ? names.filter((n) => !Object.hasOwn(v, n)).map((n) => `${at}.${n}: required`) : [],
  properties: (v, props, at, { root }) =>
    isObject(v)
      ? Object.keys(props).flatMap((n) => (Object.hasOwn(v, n) ? validate(v[n], props[n], root, `${at}.${n}`) : []))
      : [],
  additionalProperties: (v, allowed, at, { schema }) => {
    if (allowed !== false) throw new Error("schema: additionalProperties must be false");
    if (!isObject(v)) return [];
    return Object.keys(v)
      .filter((n) => !Object.hasOwn(schema.properties ?? {}, n))
      .map((n) => `${at}.${n}: unknown field`);
  },
  oneOf: (v, subs, at, { root }) => {
    const results = subs.map((s) => validate(v, s, root, at));
    const matched = results.filter((r) => r.length === 0).length;
    return matched === 1 ? [] : [`${at}: matches ${matched} of the allowed forms, must match one`];
  },
  allOf: (v, subs, at, { root }) => subs.flatMap((s) => validate(v, s, root, at)),
  if: (v, cond, at, { root, schema }) => {
    const branch = validate(v, cond, root, at).length === 0 ? schema.then : schema.else;
    return branch ? validate(v, branch, root, at) : [];
  },
  then: () => [],
  else: () => [],
};

export function validate(value, schema, root = schema, at = "$") {
  const errors = [];
  for (const [keyword, arg] of Object.entries(schema)) {
    if (ANNOTATIONS.has(keyword)) continue;
    if (!Object.hasOwn(RULES, keyword)) throw new Error(`schema: keyword ${keyword} is not supported`);
    errors.push(...RULES[keyword](value, arg, at, { root, schema }));
  }
  return errors;
}
