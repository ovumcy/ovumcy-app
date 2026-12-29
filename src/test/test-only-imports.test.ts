import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "../..");

function sourceFiles(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((file) => join(ROOT, folder, file))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => !file.startsWith(__dirname));
}

// src/test holds the server half of the sign-in and other stand-ins for a server.
describe("code for tests only", () => {
  it("is not imported by the app", () => {
    const files = [...sourceFiles("src"), ...sourceFiles("app")];
    expect(files.length).toBeGreaterThan(300);
    const importing = files.filter((file) =>
      /(?:from|import|require)\s*\(?\s*["'](?:\.{1,2}\/)+(?:src\/)?test\//.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(importing.map((file) => relative(ROOT, file))).toEqual([]);
  });
});
