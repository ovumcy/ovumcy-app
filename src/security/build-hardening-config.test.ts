import fs from "fs";
import path from "path";

// Build-tooling pins for SF-0032, SF-0033, SF-0035 and SF-0037. These files are
// not shipped code, so the pins read them as text: each assertion names the
// property, not a layout.

const repoRoot = path.resolve(__dirname, "..", "..");
const read = (relative: string) =>
  fs.readFileSync(path.join(repoRoot, relative), "utf8");

describe("EAS CLI version (SF-0032)", () => {
  it("is one exact version, with no range, and matches the deploy script's pin", () => {
    const eas = JSON.parse(read("eas.json")) as { cli: { version: string } };
    expect(eas.cli.version).toMatch(/^\d+\.\d+\.\d+$/);

    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.deploy).toContain(`eas-cli@${eas.cli.version}`);
  });
});

describe("gitleaks allowlist (SF-0033)", () => {
  const toml = read("gitleaks.toml");

  it("allows the synthetic refresh retry keys by anchored exact value, never by path", () => {
    expect(toml).toContain("'''^stored-key_0123456789abcdef$'''");
    expect(toml).toContain("'''^expired-key_0123456789abcdef$'''");
    expect(toml).not.toMatch(/^\s*paths\s*=/m);
  });

  it("names exactly the values the fixture uses", () => {
    const fixture = read(
      "src/sync/managed-session-refresh-service.retry-key.test.ts",
    );
    expect(fixture).toContain('"stored-key_0123456789abcdef"');
    expect(fixture).toContain('"expired-key_0123456789abcdef"');
  });
});

describe("OSV-Scanner over the Gradle verification set (SF-0035)", () => {
  const workflow = read(".github/workflows/security.yml");
  const jobStart = workflow.indexOf("\n  osv-gradle:");
  const job = jobStart === -1 ? "" : workflow.slice(jobStart);

  it("has an osv-gradle job that scans the Gradle set with the committed triage", () => {
    expect(job).not.toBe("");
    expect(job).toContain("--config plugins/gradle/osv-scanner.toml");
    expect(job).toContain("plugins/gradle");
  });

  it("pins the scanner image by digest, and never ignores the scan's exit code", () => {
    expect(workflow).toMatch(
      /OSV_SCANNER_IMAGE: ghcr\.io\/google\/osv-scanner:v[\d.]+@sha256:[0-9a-f]{64}/,
    );
    expect(job).not.toMatch(/\|\|\s*true/);
    expect(job).not.toContain("continue-on-error");
  });

  it("runs on pull requests, the merge queue and the weekly schedule", () => {
    const triggers = workflow.slice(0, workflow.indexOf("\njobs:"));
    expect(triggers).toContain("pull_request:");
    expect(triggers).toContain("merge_group:");
    expect(triggers).toContain("schedule:");
  });

  it("gives every triaged advisory an expiry and a reason, so an entry cannot linger", () => {
    const toml = read("plugins/gradle/osv-scanner.toml");
    const entries = toml.split("[[IgnoredVulns]]").slice(1);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry).toMatch(/^\s*id = "/m);
      expect(entry).toMatch(/^\s*ignoreUntil = \d{4}-\d{2}-\d{2}/m);
      expect(entry).toMatch(/^\s*reason = ".+"/m);
    }
  });
});

describe("Gradle build container user (SF-0037)", () => {
  const dockerfile = read(
    "scripts/gradle-verification/gradle-verification.Dockerfile",
  );

  it("switches to an unprivileged user before the entrypoint", () => {
    const lines = dockerfile.split("\n").map((line) => line.trim());
    const userIndex = lines.findIndex((line) =>
      /^USER\s+(?!root\b|0\b)\S+/.test(line),
    );
    const entrypointIndex = lines.findIndex((line) =>
      line.startsWith("ENTRYPOINT"),
    );
    expect(userIndex).toBeGreaterThan(-1);
    expect(entrypointIndex).toBeGreaterThan(userIndex);
    expect(lines.some((line) => /^USER\s+(root|0)\b/.test(line))).toBe(false);
  });

  it.each(["android-release-build.sh", "gradle-verification-metadata.sh"])(
    "starts the container from %s with the caller's uid and gid, so /out stays writable",
    (script) => {
      const source = read(`scripts/gradle-verification/${script}`);
      expect(source).toContain('--user "$(id -u):$(id -g)"');
    },
  );
});
