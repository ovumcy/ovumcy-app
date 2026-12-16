#!/usr/bin/env node
// Fails when a build input can change without a reviewed diff: an action not
// pinned by commit SHA, a container base image not pinned by digest, a lockfile
// package without a sha512 integrity from the npm registry, an `npx` of an
// undeclared package without an exact version, or a download piped into an
// interpreter. See docs/security/supply-chain.md.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SHA40 = /^[0-9a-f]{40}$/;
const DIGEST = /@sha256:[0-9a-f]{64}$/;
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REGISTRY = "https://registry.npmjs.org/";
const INTERPRETER = String.raw`(?<![\w./-])(?:sudo\s+)?(?:(?:ba|z|da)?sh|python3?|node|perl|ruby)\b`;
const PIPE_TO_INTERPRETER = [
  // curl ... | [tee ... |] bash; a `||` is not a pipe
  new RegExp(String.raw`\b(?:curl|wget)\b.*(?<!\|)\|(?!\|)\s*${INTERPRETER}`),
  // bash <(curl ...), sh -c "$(curl ...)"
  new RegExp(String.raw`${INTERPRETER}.*(?:<\(|\$\()\s*(?:curl|wget)\b`),
];

export function checkWorkflowUses(text, file) {
  const errors = [];
  text.split("\n").forEach((line, index) => {
    const match = line.match(/^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)/);
    if (!match) return;
    const ref = match[1];
    if (ref.startsWith("./")) return;
    if (ref.startsWith("docker://")) {
      if (!DIGEST.test(ref)) errors.push(`${file}:${index + 1}: ${ref} is not pinned by digest`);
      return;
    }
    const at = ref.lastIndexOf("@");
    if (at < 0 || !SHA40.test(ref.slice(at + 1))) {
      errors.push(`${file}:${index + 1}: ${ref} is not pinned by a full commit SHA`);
    }
  });
  return errors;
}

export function checkDockerfile(text, file) {
  const errors = [];
  const stages = new Set();
  text.split("\n").forEach((line, index) => {
    const match = line.match(/^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i);
    if (!match) return;
    const [, image, alias] = match;
    if (image !== "scratch" && !stages.has(image.toLowerCase()) && !DIGEST.test(image)) {
      errors.push(`${file}:${index + 1}: FROM ${image} is not pinned by digest`);
    }
    if (alias) stages.add(alias.toLowerCase());
  });
  return errors;
}

export function checkLockfile(lock, file) {
  const errors = [];
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    // A bundled dependency ships inside its parent's tarball, whose integrity covers it.
    if (path === "" || entry.link || entry.inBundle) continue;
    if (!entry.resolved?.startsWith(REGISTRY)) {
      errors.push(`${file}: ${path} resolves outside ${REGISTRY} (${entry.resolved ?? "none"})`);
    }
    if (!entry.integrity?.startsWith("sha512-")) {
      errors.push(`${file}: ${path} has no sha512 integrity`);
    }
  }
  return errors;
}

export function checkNpxScripts(pkg, file) {
  const errors = [];
  const declared = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);
  for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
    for (const match of script.matchAll(/\bnpx\s+(?:--?\S+\s+)*(\S+)/g)) {
      const spec = match[1];
      const at = spec.lastIndexOf("@");
      const pkgName = at > 0 ? spec.slice(0, at) : spec;
      const version = at > 0 ? spec.slice(at + 1) : "";
      if (declared.has(pkgName) && !version) continue;
      if (!EXACT_VERSION.test(version)) {
        errors.push(`${file}: script "${name}" runs npx ${spec} without an exact version`);
      }
    }
  }
  return errors;
}

export function checkPipeToInterpreter(text, file) {
  const errors = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const start = index;
    let line = lines[index];
    while (/\\\s*$/.test(line) && index + 1 < lines.length) {
      index += 1;
      line = line.replace(/\\\s*$/, " ") + lines[index];
    }
    if (/^\s*(?:#|\/\/)/.test(line)) continue;
    if (PIPE_TO_INTERPRETER.some((pattern) => pattern.test(line))) {
      errors.push(`${file}:${start + 1}: a download is piped into an interpreter`);
    }
  }
  return errors;
}

export function checkRepository(root) {
  const errors = [];
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((name) => name && existsSync(join(root, name)));

  for (const name of files) {
    const text = () => readFileSync(join(root, name), "utf8");
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(name) || /(^|\/)action\.ya?ml$/.test(name)) {
      errors.push(...checkWorkflowUses(text(), name), ...checkPipeToInterpreter(text(), name));
    } else if (/(^|\/)(?:[^/]+\.)?Dockerfile$/.test(name)) {
      errors.push(...checkDockerfile(text(), name), ...checkPipeToInterpreter(text(), name));
    } else if (/^scripts\/.+\.(?:sh|mjs|js)$/.test(name) && !name.endsWith(".test.mjs")) {
      errors.push(...checkPipeToInterpreter(text(), name));
    }
  }
  errors.push(...checkLockfile(JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")), "package-lock.json"));
  errors.push(...checkNpxScripts(JSON.parse(readFileSync(join(root, "package.json"), "utf8")), "package.json"));
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const errors = checkRepository(root);
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    console.error(`supply-chain pins: ${errors.length} problem(s)`);
    process.exit(1);
  }
  console.log("supply-chain pins: ok");
}
