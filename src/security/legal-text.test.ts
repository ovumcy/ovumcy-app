import { readFileSync } from "node:fs";
import { join } from "node:path";

const legalDir = join(__dirname, "..", "..", "docs", "legal");
const publishedTexts = ["privacy.md", "terms.md"];

describe("published legal texts", () => {
  it.each(publishedTexts)("%s carries no internal working note", (name) => {
    const text = readFileSync(join(legalDir, name), "utf8");
    const markers = text
      .split("\n")
      .filter((line) => /^\s*(OPEN|TODO|TBD|FIXME|NOTE TO SELF)\b/.test(line));
    expect(markers).toEqual([]);
  });

  it("privacy.md states a valid last-updated date", () => {
    const text = readFileSync(join(legalDir, "privacy.md"), "utf8");
    const match = /^Last updated: (\d{4}-\d{2}-\d{2})\./m.exec(text);
    expect(match).not.toBeNull();
    expect(Number.isNaN(Date.parse(match![1]!))).toBe(false);
  });
});
