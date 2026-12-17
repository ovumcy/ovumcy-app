import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  buildSettingsHubNavigation,
  buildSettingsViewData,
  type SettingsHubSectionKey,
  type SettingsSyncSummaryViewData,
} from "../../../services/settings-view-service";
import { holdDown } from "../../../test/press-and-window";
import { SettingsHubIndexCard } from "./SettingsHubIndexCard";

const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");
const syncSummary = {
  title: "Backup & sync",
  statusMessage: "Not set up yet.",
} as SettingsSyncSummaryViewData;

function renderCard(
  pregnancyManageRow: { title: string; description: string } | null,
  selectedSection: SettingsHubSectionKey | null = null,
  onOpenSection: (sectionKey: SettingsHubSectionKey) => void = jest.fn(),
) {
  return render(
    <SettingsHubIndexCard
      hubNavigation={buildSettingsHubNavigation(viewData)}
      onOpenAbout={jest.fn()}
      onOpenBackupSync={jest.fn()}
      onOpenPregnancyManage={jest.fn()}
      onOpenPrivacyNotice={jest.fn()}
      onOpenSection={onOpenSection}
      pregnancyManageRow={pregnancyManageRow}
      selectedSection={selectedSection}
      syncSummary={syncSummary}
      viewData={viewData}
    />,
  );
}

describe("SettingsHubIndexCard", () => {
  it("leaves out the pregnancy row when there is none to show", async () => {
    await renderCard(null);

    expect(screen.getByTestId("settings-hub-open-cycle")).toBeTruthy();
    expect(screen.queryByTestId("settings-hub-open-pregnancy")).toBeNull();
  });

  it("ignores a press on the section that is already open", async () => {
    const onOpenSection = jest.fn();
    await renderCard(null, "interface", onOpenSection);

    await fireEvent.press(screen.getByTestId("settings-hub-open-interface"));
    expect(onOpenSection).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("settings-hub-open-cycle"));
    expect(onOpenSection).toHaveBeenCalledTimes(1);
    expect(onOpenSection).toHaveBeenCalledWith("cycle");
  });

  it("dims a row while it is pressed", async () => {
    await renderCard({ title: "Pregnancy", description: "Manage saved data." });

    const row = screen.getByTestId("settings-hub-open-pregnancy");
    expect(StyleSheet.flatten(row.props.style).opacity).toBeUndefined();
    await holdDown(row);
    expect(
      StyleSheet.flatten(screen.getByTestId("settings-hub-open-pregnancy").props.style)
        .opacity,
    ).toBe(0.7);
  });
});
