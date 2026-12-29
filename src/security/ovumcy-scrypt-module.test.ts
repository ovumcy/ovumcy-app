import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { CONSCRYPT_VERSION } from "../../plugins/withAndroidConscryptProvider";

const ROOT = path.join(__dirname, "../..");
const MODULE = "modules/ovumcy-scrypt";
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

// A checkout without the module still builds, and the app fails only when it
// signs in. check-release-artifacts.mjs looks for the class in the built files.
describe("local scrypt module", () => {
  it("is found by the autolinking that an Android build uses", () => {
    const bin = path.join(
      path.dirname(require.resolve("expo-modules-autolinking/package.json")),
      "bin/expo-modules-autolinking.js",
    );
    const output = execFileSync(
      process.execPath,
      [bin, "resolve", "--platform", "android", "--json"],
      { cwd: ROOT, encoding: "utf8" },
    );
    const { modules } = JSON.parse(output) as {
      modules: { packageName: string; projects: { name: string; modules: unknown[] }[] }[];
    };
    const found = modules.find(({ packageName }) => packageName === "ovumcy-scrypt");
    expect(JSON.stringify(found)).toContain("app.ovumcy.scrypt.OvumcyScryptModule");
  });

  it("keeps its sources out of the ignore list", () => {
    const source = `${MODULE}/android/src/main/java/app/ovumcy/scrypt/OvumcyScryptModule.kt`;
    expect(read(source)).toContain('Name("OvumcyScrypt")');
    const ignored = (file: string) => {
      try {
        execFileSync("git", ["check-ignore", "--no-index", "-q", file], { cwd: ROOT });
        return true;
      } catch {
        return false;
      }
    };
    expect(ignored(source)).toBe(false);
    expect(ignored(`${MODULE}/android/build.gradle`)).toBe(false);
    expect(ignored(`${MODULE}/android/build/classes.jar`)).toBe(true);
    expect(ignored("android/app/build.gradle")).toBe(true);
  });

  it("compiles against the Conscrypt version that the app bundles", () => {
    const versions = [...read(`${MODULE}/android/build.gradle`).matchAll(/conscrypt-android:([\w.]+)/g)];
    expect(versions.map(([, version]) => version)).toEqual([CONSCRYPT_VERSION]);
  });

  it("is tested on emulators whenever the module, the Conscrypt version or the vectors change", () => {
    const workflow = read(".github/workflows/scrypt-device.yml").replaceAll("\r\n", "\n");
    const paths = /^ {2}pull_request:\n {4}paths:.*\n((?: {6}- "[^"\n]+"\n)+)/m.exec(workflow)?.[1];
    const covered = [...(paths ?? "").matchAll(/"([^"]+)"/g)].map(([, glob]) => glob);
    expect(covered).toEqual(
      expect.arrayContaining([
        "modules/**",
        "plugins/withAndroidConscryptProvider.js",
        "docs/security/test-vectors/opaque-published.json",
        "docs/security/test-vectors/opaque-vectors.v1.json",
      ]),
    );
  });
});
