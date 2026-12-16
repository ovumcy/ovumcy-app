// Run with: node --test scripts/check-supply-chain-pins.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  checkDockerfile,
  checkLockfile,
  checkNpxScripts,
  checkPipeToInterpreter,
  checkRepository,
  checkWorkflowUses,
} from "./check-supply-chain-pins.mjs";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const DIGEST = "sha256:" + "a".repeat(64);

test("actions pass only when pinned by a full commit SHA", () => {
  const text = [
    `      - uses: actions/checkout@${SHA} # v7`,
    `        uses: "github/codeql-action/init@${SHA}"`,
    "      - uses: ./.github/actions/local",
    "      - uses: actions/setup-node@v4",
    `      - uses: actions/cache@${SHA.slice(0, 7)}`,
    "      - uses: actions/upload-artifact@main",
    `      - uses: docker://alpine:3@${DIGEST}`,
    "      - uses: docker://alpine:3",
  ].join("\n");
  assert.deepEqual(checkWorkflowUses(text, "w.yml"), [
    "w.yml:4: actions/setup-node@v4 is not pinned by a full commit SHA",
    `w.yml:5: actions/cache@${SHA.slice(0, 7)} is not pinned by a full commit SHA`,
    "w.yml:6: actions/upload-artifact@main is not pinned by a full commit SHA",
    "w.yml:8: docker://alpine:3 is not pinned by digest",
  ]);
});

test("base images pass only when pinned by digest; later stages may name earlier ones", () => {
  const text = [
    `FROM node:24-bookworm@${DIGEST} AS build`,
    "FROM build AS test",
    "FROM --platform=linux/amd64 debian:bookworm",
    "FROM scratch",
  ].join("\n");
  assert.deepEqual(checkDockerfile(text, "Dockerfile"), [
    "Dockerfile:3: FROM debian:bookworm is not pinned by digest",
  ]);
});

test("lockfile entries need a registry URL and a sha512 integrity; links are exempt", () => {
  const lock = {
    packages: {
      "": { name: "root" },
      "node_modules/ok": { resolved: "https://registry.npmjs.org/ok/-/ok-1.0.0.tgz", integrity: "sha512-x" },
      "node_modules/git": { resolved: "git+https://github.com/x/y.git#abc", integrity: "sha512-x" },
      "node_modules/sha1": { resolved: "https://registry.npmjs.org/s/-/s-1.0.0.tgz", integrity: "sha1-x" },
      "node_modules/local": { link: true, resolved: "packages/local" },
    },
  };
  assert.deepEqual(checkLockfile(lock, "lock"), [
    "lock: node_modules/git resolves outside https://registry.npmjs.org/ (git+https://github.com/x/y.git#abc)",
    "lock: node_modules/sha1 has no sha512 integrity",
  ]);
});

test("npx of an undeclared package needs an exact version", () => {
  const pkg = {
    devDependencies: { knip: "^5.0.0" },
    scripts: {
      ok: "npx expo-doctor@1.20.1 && npx knip",
      range: "npx eas-cli@^18 deploy",
      bare: "npx --yes some-tool",
      latest: "npx eas-cli@latest build",
    },
  };
  assert.deepEqual(checkNpxScripts(pkg, "package.json"), [
    'package.json: script "range" runs npx eas-cli@^18 without an exact version',
    'package.json: script "bare" runs npx some-tool without an exact version',
    'package.json: script "latest" runs npx eas-cli@latest without an exact version',
  ]);
});

test("a download piped into an interpreter fails; comments and plain downloads pass", () => {
  const text = [
    "curl -fsSL https://x.test/install.sh | bash",
    "  wget -qO- https://x.test/i | sudo sh",
    "curl -s https://x.test/get.py | python3 -",
    "# never curl https://x.test | bash",
    "curl -fLsS -o tool.zip https://x.test/tool.zip",
    "curl -sf http://127.0.0.1:8080/healthz | jq .",
    "curl -fsSL https://x.test/i.sh | tee /tmp/i.sh | bash",
    "bash <(curl -fsSL https://x.test/i.sh)",
    'sh -c "$(wget -qO- https://x.test/i.sh)"',
    "curl -fsSL https://x.test/i.sh \\",
    "  | bash",
    "// curl https://x.test | bash",
    "timeout 60 sh -c 'until curl -sf http://127.0.0.1:8080/healthz > /dev/null; do sleep 1; done'",
    "curl -sf http://127.0.0.1:8080/healthz || sh -c 'exit 1'",
    'publish "$(curl -s https://x.test/v)"',
  ].join("\n");
  assert.deepEqual(checkPipeToInterpreter(text, "s.sh"), [
    "s.sh:1: a download is piped into an interpreter",
    "s.sh:2: a download is piped into an interpreter",
    "s.sh:3: a download is piped into an interpreter",
    "s.sh:7: a download is piped into an interpreter",
    "s.sh:8: a download is piped into an interpreter",
    "s.sh:9: a download is piped into an interpreter",
    "s.sh:10: a download is piped into an interpreter",
  ]);
});

test("bundled lockfile entries are covered by their parent's integrity", () => {
  const lock = { packages: { "node_modules/a/node_modules/b": { inBundle: true, version: "1.0.0" } } };
  assert.deepEqual(checkLockfile(lock, "lock"), []);
});

test("the repository itself passes", () => {
  assert.deepEqual(checkRepository(fileURLToPath(new URL("..", import.meta.url))), []);
});
