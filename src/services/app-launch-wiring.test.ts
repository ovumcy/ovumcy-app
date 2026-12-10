import { readFileSync } from "node:fs";
import { join } from "node:path";

// The boot-time export sweep (SECURITY.md: exports are transient artifacts, a
// mid-share kill bypasses try/finally) lives in runAppLaunchTasks. Its own tests
// cover the behaviour; this pins that the root layout actually runs it.
describe("root layout boot wiring", () => {
  const layout = readFileSync(join(__dirname, "..", "..", "app", "_layout.tsx"), "utf8");

  it("imports and calls runAppLaunchTasks from a mount effect", () => {
    expect(layout).toMatch(/import\s*\{[^}]*\brunAppLaunchTasks\b[^}]*\}\s*from\s*["'][^"']*app-launch-tasks["']/);
    expect(layout).toMatch(/useEffect\(\s*\(\)\s*=>\s*\{\s*void\s+runAppLaunchTasks\(/);
  });

  it("keeps the sweep inside runAppLaunchTasks", () => {
    const tasks = readFileSync(join(__dirname, "app-launch-tasks.ts"), "utf8");
    expect(tasks).toContain("await cleanupStaleExportArtifacts()");
  });
});
