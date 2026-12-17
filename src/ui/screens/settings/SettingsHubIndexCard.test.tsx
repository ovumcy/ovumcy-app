import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  buildSettingsHubNavigation,
  buildSettingsViewData,
  type SettingsSyncSummaryViewData,
} from "../../../services/settings-view-service";
import { holdDown } from "../../../test/press-and-window";
import { SettingsHubIndexCard } from "./SettingsHubIndexCard";

const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");
const syncSummary = {
  title: "Backup & sync",
  statusMessage: "Not set up yet.",
} as SettingsSyncSummaryViewData;

function renderCard(pregnancyManageRow: { title: string; description: string } | null) {
  return render(
    <SettingsHubIndexCard
      hubNavigation={buildSettingsHubNavigation(viewData)}
      onOpenAbout={jest.fn()}
      onOpenBackupSync={jest.fn()}
      onOpenPregnancyManage={jest.fn()}
      onOpenPrivacyNotice={jest.fn()}
      onOpenSection={jest.fn()}
      pregnancyManageRow={pregnancyManageRow}
      selectedSection={null}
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
