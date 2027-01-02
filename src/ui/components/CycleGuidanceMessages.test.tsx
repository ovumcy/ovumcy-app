import { render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { buildCycleGuidanceState } from "../../services/onboarding-policy";
import { CycleGuidanceMessages } from "./CycleGuidanceMessages";

const messages = {
  infoAdjusted: "adjusted",
  infoCycleLong: "long cycle",
  infoCycleShort: "short cycle",
  infoPeriodLong: "long period",
};

const hints = (cycleLength: number, periodLength: number) => (
  <CycleGuidanceMessages
    guidance={buildCycleGuidanceState(cycleLength, periodLength)}
    messages={messages}
  />
);

describe("CycleGuidanceMessages", () => {
  let announce: jest.SpyInstance;

  beforeEach(() => {
    announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    announce.mockClear();
  });

  afterEach(() => {
    announce.mockRestore();
  });

  it("speaks only what a change brought, not what the screen opened with", async () => {
    const view = await render(hints(50, 5));
    expect(screen.getByText("long cycle")).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();

    await view.rerender(hints(50, 9));
    expect(screen.getByText("long cycle")).toBeTruthy();
    expect(announce.mock.calls).toEqual([["long period"]]);

    await view.rerender(hints(28, 9));
    expect(screen.queryByText("long cycle")).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);

    await view.rerender(hints(50, 9));
    expect(announce).toHaveBeenLastCalledWith("long cycle");
  });

  it("speaks two new hints as one announcement", async () => {
    const view = await render(hints(28, 5));
    expect(screen.queryByText("long cycle")).toBeNull();

    await view.rerender(hints(50, 9));

    expect(announce.mock.calls).toEqual([["long period long cycle"]]);
  });

  it("leaves the announcement to the role on web", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "web");
    try {
      const view = await render(hints(28, 5));
      await view.rerender(hints(50, 5));

      expect(screen.getByText("long cycle").props.role).toBe("status");
      expect(announce).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });
});
