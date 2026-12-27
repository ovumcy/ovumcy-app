import { formatTypedClockTime } from "./typed-clock-time";

describe("formatTypedClockTime", () => {
  it.each([
    ["", ""],
    ["0", "0"],
    ["07", "07"],
    ["070", "07:0"],
    ["0700", "07:00"],
    ["07:00", "07:00"],
    ["2359", "23:59"],
    ["730", "07:30"],
    ["7:30", "7:30"],
    ["7:", "7:"],
    ["07:0", "07:0"],
    ["07:005", "07:00"],
    ["07.00", "07:00"],
    ["6:45x", "6:45"],
    [":", ""],
  ])("%j is shown as %j", (raw, shown) => {
    expect(formatTypedClockTime(raw)).toBe(shown);
  });
});
