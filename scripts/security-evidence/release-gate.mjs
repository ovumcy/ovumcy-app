// Release gate (APP-127): a release build of a commit goes ahead only when the
// commit's security checks passed and no confirmed high or critical app finding
// is still open. Run by .github/workflows/release-artifacts.yml before the build.
//
//   node scripts/security-evidence/release-gate.mjs              findings only
//   node scripts/security-evidence/release-gate.mjs --checks     also the commit's check runs
//     (needs GITHUB_REPOSITORY, GITHUB_SHA and GITHUB_TOKEN with checks: read)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Workflow jobs that carry the security invariants: the Jest suites (unit,
// security, crypto vectors), secrets and dependency scans, the evidence files,
// and the live privacy harness against the pinned sync server.
export const REQUIRED_CHECKS = [
  "quality",
  "gitleaks",
  "npm-audit-production",
  "trivy-fs",
  "security-evidence",
  "sync-live-community (pin)",
];

const BLOCKING_SEVERITIES = new Set(["critical", "high"]);
const UNRESOLVED = new Set(["open", "in-progress"]);

export function blockingFindings(findings) {
  return findings.filter(
    (finding) =>
      finding.component.startsWith("app-") &&
      finding.confidence === "confirmed" &&
      BLOCKING_SEVERITIES.has(finding.severity) &&
      UNRESOLVED.has(finding.remediation?.status),
  );
}

// `runsByName` maps a check name to its latest run ({ status, conclusion }) or
// undefined when the commit has none.
export function failedChecks(runsByName) {
  return REQUIRED_CHECKS.flatMap((name) => {
    const run = runsByName[name];
    if (!run) return [`${name}: no run on this commit`];
    if (run.status !== "completed") return [`${name}: ${run.status}`];
    if (run.conclusion !== "success") return [`${name}: ${run.conclusion}`];
    return [];
  });
}

async function fetchRuns({ repository, sha, token }) {
  const runs = {};
  for (const name of REQUIRED_CHECKS) {
    const url = new URL(`https://api.github.com/repos/${repository}/commits/${sha}/check-runs`);
    url.searchParams.set("check_name", name);
    url.searchParams.set("filter", "latest");
    const response = await fetch(url, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
    });
    if (!response.ok) throw new Error(`check-runs ${name}: HTTP ${response.status}`);
    const body = await response.json();
    const latest = [...body.check_runs].sort((a, b) =>
      String(b.started_at).localeCompare(String(a.started_at)),
    )[0];
    runs[name] = latest && { status: latest.status, conclusion: latest.conclusion };
  }
  return runs;
}

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const { findings } = JSON.parse(
    readFileSync(join(root, "docs/security/evidence/SECURITY_FINDINGS.json"), "utf8"),
  );
  const problems = blockingFindings(findings).map(
    (finding) => `${finding.id}: confirmed ${finding.severity}, ${finding.remediation.status}`,
  );
  if (process.argv.includes("--checks")) {
    const repository = process.env.GITHUB_REPOSITORY;
    const sha = process.env.GITHUB_SHA;
    const token = process.env.GITHUB_TOKEN;
    if (!repository || !sha || !token) throw new Error("GITHUB_REPOSITORY, GITHUB_SHA and GITHUB_TOKEN are required");
    problems.push(...failedChecks(await fetchRuns({ repository, sha, token })));
  }
  if (problems.length > 0) {
    console.error(`release gate: blocked\n${problems.map((line) => `  ${line}`).join("\n")}`);
    process.exit(1);
  }
  console.log("release gate: passed");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
