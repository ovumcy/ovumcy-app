import { readdirSync } from "node:fs";
import { join } from "node:path";

// Every `get*Copy(language)` catalog, walked for each non-English locale
// against English: same keys, same value kinds, same lambda arity, and every
// string or rendered lambda non-blank. The probes run each lambda down both
// sides of its count/gap/comparison branches, plus distinct ascending
// arguments for start/end ranges.
const LOCALES = ["ru", "de", "fr", "es", "it", "da", "ms"] as const;
const PROBES: readonly unknown[] = [0, 1, 2, 5, "longer", "shorter", "2026-01-15"];

type Getter = (language: string) => unknown;

function collectGetters(): [string, Getter][] {
  const dir = __dirname;
  const getters: [string, Getter][] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!/-copy\.ts$/.test(file)) {
      continue;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(join(dir, file)) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod)) {
      if (
        /^get\w*Copy$/.test(name) &&
        typeof value === "function" &&
        value.length === 1
      ) {
        getters.push([`${file}:${name}`, value as Getter]);
      }
    }
  }
  return getters;
}

function renderAll(fn: (...args: unknown[]) => unknown): string[] {
  const rendered: string[] = [];
  const argLists = [
    ...PROBES.map((probe) => Array.from({ length: fn.length }, () => probe)),
    Array.from({ length: fn.length }, (_, index) => index + 1),
  ];
  for (const args of argLists) {
    try {
      const out = fn(...args);
      if (typeof out === "string") {
        rendered.push(out);
      }
    } catch {
      // A lambda that needs a structured argument rejects scalar probes.
    }
  }
  return rendered;
}

function compare(path: string, en: unknown, other: unknown, problems: string[]) {
  if (typeof en !== typeof other || Array.isArray(en) !== Array.isArray(other)) {
    problems.push(`${path}: kind ${typeof en} vs ${typeof other}`);
    return;
  }
  if (typeof en === "string") {
    if ((other as string).trim() === "") {
      problems.push(`${path}: blank string`);
    }
    return;
  }
  if (typeof en === "function") {
    const fn = other as (...args: unknown[]) => unknown;
    if ((en as () => unknown).length !== fn.length) {
      problems.push(`${path}: arity ${(en as () => unknown).length} vs ${fn.length}`);
    }
    if (renderAll(fn).some((text) => text.trim() === "")) {
      problems.push(`${path}: lambda renders blank`);
    }
    return;
  }
  if (en !== null && typeof en === "object") {
    const enKeys = Object.keys(en).sort();
    const otherKeys = Object.keys(other as object).sort();
    if (enKeys.join("|") !== otherKeys.join("|")) {
      problems.push(`${path}: keys differ`);
      return;
    }
    for (const key of enKeys) {
      compare(
        `${path}.${key}`,
        (en as Record<string, unknown>)[key],
        (other as Record<string, unknown>)[key],
        problems,
      );
    }
  }
}

describe("locale catalog parity", () => {
  const getters = collectGetters();

  it("finds the copy catalogs", () => {
    expect(getters.length).toBeGreaterThan(20);
  });

  it.each(LOCALES)("%s matches the English catalog shape and renders no blank text", (locale) => {
    const problems: string[] = [];
    for (const [name, getter] of getters) {
      compare(name, getter("en"), getter(locale), problems);
    }
    expect(problems).toEqual([]);
  });
});
