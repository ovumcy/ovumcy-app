import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..", "..");
const SHIPPED_DIRS = ["src", "app"];
const SOURCE = /\.(ts|tsx|js|jsx)$/;
const NOT_SHIPPED = /(\.test\.|\.spec\.|__mocks__|__fixtures__|[\\/]src[\\/]test[\\/])/;
const CONSOLE_CALL = /\bconsole\s*\.\s*[A-Za-z]+\s*\(/;

function shippedFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return shippedFiles(path);
    return SOURCE.test(entry.name) && !NOT_SHIPPED.test(path) ? [path] : [];
  });
}

describe("shipped code logging", () => {
  it("calls no console method outside tests, so no health data or secret can reach device logs", () => {
    const files = [...SHIPPED_DIRS.flatMap((dir) => shippedFiles(join(ROOT, dir))), join(ROOT, "index.js")];
    const offenders = files
      .filter((file) => CONSOLE_CALL.test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file));

    expect(files.length).toBeGreaterThan(100);
    expect(offenders).toEqual([]);
  });
});
