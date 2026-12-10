// Runs the whole jest suite in America/Los_Angeles (UTC-8/-7, DST) so a date
// boundary bug that UTC hides fails here. Zone is set in the child env because
// jest.config.js defaults an unset TZ to UTC; extra args pass through to jest.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const jestBin = join(dirname(createRequire(import.meta.url).resolve("jest/package.json")), "bin", "jest.js");
const result = spawnSync(
  process.execPath,
  [jestBin, "--runInBand", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, TZ: "America/Los_Angeles" } },
);
process.exitCode = result.status ?? 1;
