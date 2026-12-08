import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { render } from "@testing-library/react-native";

import PostpartumScreeningRoute from "../../../app/postpartum-screening";
import PregnancyEndRoute from "../../../app/pregnancy-end";
import {
  openPostpartumScreening,
  openPregnancyEnd,
  readPostpartumScreeningIntent,
  readPregnancyEndIntent,
} from "./route-intent";

const mockPregnancyEndScreen = jest.fn((_props: unknown) => null);
const mockScreeningScreen = jest.fn((_props: unknown) => null);

jest.mock("../screens/pregnancy/PregnancyEndScreen", () => ({
  PregnancyEndScreen: (props: unknown) => mockPregnancyEndScreen(props),
}));
jest.mock("../screens/postpartum/ScreeningScreen", () => ({
  ScreeningScreen: (props: unknown) => mockScreeningScreen(props),
}));

const REPO_ROOT = join(__dirname, "..", "..", "..");
// Routes whose opening step or view is health context. The intent travels in
// memory; a query string on these hrefs would put it in navigation state and
// the web URL.
const INTENT_ROUTES = ["pregnancy-end", "postpartum-screening"];

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return listSourceFiles(path);
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("route intent", () => {
  beforeEach(() => {
    mockPregnancyEndScreen.mockClear();
    mockScreeningScreen.mockClear();
  });

  it("pushes a neutral href and keeps the intent in memory", () => {
    const router = { push: jest.fn() };

    openPregnancyEnd(router, "birth");
    expect(router.push).toHaveBeenLastCalledWith("/pregnancy-end");
    expect(readPregnancyEndIntent()).toBe("birth");

    openPostpartumScreening(router, "history");
    expect(router.push).toHaveBeenLastCalledWith("/postpartum-screening");
    expect(readPostpartumScreeningIntent()).toBe("history");
  });

  it("overwrites a stashed intent on the next plain open", () => {
    const router = { push: jest.fn() };

    openPregnancyEnd(router, "birth");
    openPregnancyEnd(router);
    expect(readPregnancyEndIntent()).toBeNull();

    openPostpartumScreening(router, "history");
    openPostpartumScreening(router);
    expect(readPostpartumScreeningIntent()).toBe("questionnaire");
  });

  it("hands the pregnancy-end intent to the screen once, then clears it", async () => {
    openPregnancyEnd({ push: jest.fn() }, "birth");

    await render(<PregnancyEndRoute />);

    expect(mockPregnancyEndScreen).toHaveBeenLastCalledWith({
      reasonParam: "birth",
    });
    expect(readPregnancyEndIntent()).toBeNull();
  });

  it("hands the screening view intent to the screen once, then clears it", async () => {
    openPostpartumScreening({ push: jest.fn() }, "history");

    await render(<PostpartumScreeningRoute />);

    expect(mockScreeningScreen).toHaveBeenLastCalledWith({
      initialView: "history",
    });
    expect(readPostpartumScreeningIntent()).toBe("questionnaire");
  });

  it("no source file builds a query string on an intent route", () => {
    const files = [
      ...listSourceFiles(join(REPO_ROOT, "src")),
      ...listSourceFiles(join(REPO_ROOT, "app")),
    ];
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return INTENT_ROUTES.filter((route) =>
        new RegExp(`["'\`]/${route}\\?`).test(source),
      ).map((route) => `${relative(REPO_ROOT, file)}: /${route}?`);
    });
    expect(offenders).toEqual([]);
  });

  it("no route reads search params for an intent route", () => {
    const offenders = INTENT_ROUTES.filter((route) =>
      readFileSync(join(REPO_ROOT, "app", `${route}.tsx`), "utf8").includes(
        "useLocalSearchParams",
      ),
    );
    expect(offenders).toEqual([]);
  });
});
