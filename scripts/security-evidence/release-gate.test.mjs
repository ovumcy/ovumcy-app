// Run with: node --test scripts/security-evidence/release-gate.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { blockingFindings, failedChecks, REQUIRED_CHECKS } from "./release-gate.mjs";

const finding = (overrides) => ({
  id: "SF-1",
  component: "app-android",
  confidence: "confirmed",
  severity: "high",
  remediation: { status: "open" },
  ...overrides,
});

test("a confirmed open high or critical app finding blocks", () => {
  assert.equal(blockingFindings([finding({}), finding({ severity: "critical", remediation: { status: "in-progress" } })]).length, 2);
});

test("medium, unconfirmed, resolved or server findings do not block", () => {
  const blocking = blockingFindings([
    finding({ severity: "medium" }),
    finding({ confidence: "likely" }),
    finding({ remediation: { status: "fixed" } }),
    finding({ remediation: { status: "accepted" } }),
    finding({ component: "sync-community" }),
  ]);
  assert.deepEqual(blocking, []);
});

test("every required check must have a completed successful run", () => {
  const passing = Object.fromEntries(REQUIRED_CHECKS.map((name) => [name, { status: "completed", conclusion: "success" }]));
  assert.deepEqual(failedChecks(passing), []);

  const broken = { ...passing, gitleaks: undefined, quality: { status: "in_progress", conclusion: null } };
  broken["sync-live-community (pin)"] = { status: "completed", conclusion: "skipped" };
  assert.deepEqual(failedChecks(broken), [
    "quality: in_progress",
    "gitleaks: no run on this commit",
    "sync-live-community (pin): skipped",
  ]);
});
