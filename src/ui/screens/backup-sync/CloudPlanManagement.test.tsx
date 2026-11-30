import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { getCloudPlanCopy } from "../../../i18n/cloud-plan-copy";
import type { PlayPaymentProblem } from "../../../services/backup-sync-view-service";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import { switchCloudSubscriptionToYearly } from "../../../services/cloud-purchase-handoff-service";
import {
  cloudSubscriptionStore,
  loadCloudSubscriptionPlans,
} from "../../../services/cloud-subscription-service";
import { openStoreSubscriptionPage } from "../../../services/store-subscription-page-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { CloudPlanManagement } from "./CloudPlanManagement";

jest.mock("../../../services/cloud-subscription-service", () => ({
  cloudSubscriptionStore: jest.fn(),
  loadCloudSubscriptionPlans: jest.fn(),
}));
jest.mock("../../../services/cloud-purchase-handoff-service", () => ({
  switchCloudSubscriptionToYearly: jest.fn(),
}));
jest.mock("../../../services/store-subscription-page-service", () => ({
  openStoreSubscriptionPage: jest.fn(),
}));

const mockStore = jest.mocked(cloudSubscriptionStore);
const mockLoadPlans = jest.mocked(loadCloudSubscriptionPlans);
const mockSwitch = jest.mocked(switchCloudSubscriptionToYearly);
const mockOpenPage = jest.mocked(openStoreSubscriptionPage);
const copy = getCloudPlanCopy("en");
const storage = { name: "storage" } as unknown as LocalAppStorage;
const syncSecretStore = { name: "secrets" } as unknown as SyncSecretStore;

async function renderManagement(
  mode: "switch_to_yearly" | "manage" | "fix_payment",
  onSwitchCompleted: jest.Mock = jest.fn(),
  paymentProblem: PlayPaymentProblem | null = null,
) {
  await render(
    <AppPreferencesTestProvider languageOverride="en">
      <CloudPlanManagement
        mode={mode}
        paymentProblem={paymentProblem}
        onSwitchCompleted={onSwitchCompleted}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />
    </AppPreferencesTestProvider>,
  );
  await act(async () => {});
  return { onSwitchCompleted };
}

function isDisabled(testID: string): boolean {
  return screen.getByTestId(testID).props.accessibilityState.disabled === true;
}

describe("CloudPlanManagement", () => {
  beforeEach(() => {
    mockStore.mockReset().mockReturnValue({} as never);
    mockLoadPlans.mockReset().mockResolvedValue([
      { basePlanId: "monthly", displayPrice: "€3.99", freeTrial: false },
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockSwitch.mockReset();
    mockOpenPage.mockReset().mockResolvedValue(true);
  });

  it("renders nothing and reads no plan where no store is wired", async () => {
    mockStore.mockReturnValue(null);

    await renderManagement("switch_to_yearly");

    expect(screen.queryByTestId("settings-sync-cloud-plan-management")).toBeNull();
    expect(mockLoadPlans).not.toHaveBeenCalled();
  });

  it("offers a yearly subscriber only the store's subscription page", async () => {
    await renderManagement("manage");

    expect(screen.queryByTestId("settings-sync-cloud-plan-switch-yearly")).toBeNull();
    expect(mockLoadPlans).not.toHaveBeenCalled();
    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-manage"));
    });
    expect(mockOpenPage).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("settings-sync-cloud-plan-management-feedback")).toBeNull();
  });

  it.each([
    ["account hold", { kind: "hold" } as const, copy.paymentOnHold],
    ["a grace period", { kind: "grace", daysRemaining: 3 } as const, copy.paymentProblemGrace(3)],
    ["a grace period with no day count", { kind: "grace", daysRemaining: null } as const, copy.paymentProblem],
    ["a missing problem", null, copy.paymentProblem],
  ])("says Google Play could not take the payment on %s and leads only to its page", async (_label, problem, message) => {
    await renderManagement("fix_payment", jest.fn(), problem);

    expect(screen.getByTestId("settings-sync-cloud-plan-payment-problem")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByText(copy.fixPaymentLabel)).toBeTruthy();
    expect(screen.queryByText(copy.manageSubscriptionLabel)).toBeNull();
    expect(screen.queryByTestId("settings-sync-cloud-plan-switch-yearly")).toBeNull();
    expect(mockLoadPlans).not.toHaveBeenCalled();
    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-manage"));
    });
    expect(mockOpenPage).toHaveBeenCalledTimes(1);
    expect(mockSwitch).not.toHaveBeenCalled();
  });

  it("still says the payment problem where no store is wired, with no button", async () => {
    mockStore.mockReturnValue(null);

    await renderManagement("fix_payment", jest.fn(), { kind: "hold" });

    expect(screen.getByText(copy.paymentOnHold)).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-cloud-plan-manage")).toBeNull();
    expect(mockLoadPlans).not.toHaveBeenCalled();
  });

  it("shows no payment problem outside the fix-payment mode", async () => {
    await renderManagement("manage", jest.fn(), { kind: "hold" });

    expect(screen.queryByTestId("settings-sync-cloud-plan-payment-problem")).toBeNull();
    expect(screen.getByText(copy.manageSubscriptionLabel)).toBeTruthy();
  });

  it("says where to go when the store's page cannot be opened", async () => {
    mockOpenPage.mockResolvedValue(false);
    await renderManagement("manage");

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-manage"));
    });

    expect(screen.getByText(copy.manageUnavailable)).toBeTruthy();
  });

  it("hides the switch while the store returns no yearly plan", async () => {
    mockLoadPlans.mockResolvedValue([]);
    await renderManagement("switch_to_yearly");

    expect(screen.queryByTestId("settings-sync-cloud-plan-switch-yearly")).toBeNull();
    expect(screen.getByTestId("settings-sync-cloud-plan-manage")).toBeTruthy();
  });

  it("switches a monthly subscriber at the store's yearly price and waits for the plan check", async () => {
    mockSwitch.mockResolvedValue("completed");
    let finishCheck: () => void = () => {};
    const { onSwitchCompleted } = await renderManagement(
      "switch_to_yearly",
      jest.fn(
        () =>
          new Promise<void>((resolve) => {
            finishCheck = resolve;
          }),
      ),
    );

    expect(screen.getByText(copy.switchToYearlyLabel("€34.99"))).toBeTruthy();
    expect(screen.getByText(copy.switchNote)).toBeTruthy();
    await act(async () => {
      void fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
    });

    expect(mockSwitch).toHaveBeenCalledWith({ storage, secretStore: syncSecretStore });
    expect(onSwitchCompleted).toHaveBeenCalledTimes(1);
    expect(screen.getByText(copy.switchCompleted)).toBeTruthy();
    expect(isDisabled("settings-sync-cloud-plan-switch-yearly")).toBe(true);

    // A check that still finds the monthly plan leaves the switch usable again.
    await act(async () => {
      finishCheck();
    });
    expect(isDisabled("settings-sync-cloud-plan-switch-yearly")).toBe(false);
  });

  it("still reports the switch when the plan check after it fails", async () => {
    mockSwitch.mockResolvedValue("completed");
    await renderManagement("switch_to_yearly", jest.fn().mockRejectedValue(new Error("boom")));

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
    });

    expect(screen.getByText(copy.switchCompleted)).toBeTruthy();
  });

  it.each([
    ["not_switchable", copy.notSwitchable],
    ["account_unconfirmed", copy.accountUnconfirmed],
    ["unavailable", copy.purchaseUnavailable],
  ] as const)("explains a %s answer and grants nothing", async (result, message) => {
    mockSwitch.mockResolvedValue(result);
    const { onSwitchCompleted } = await renderManagement("switch_to_yearly");

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
    });

    expect(screen.getByText(message)).toBeTruthy();
    expect(onSwitchCompleted).not.toHaveBeenCalled();
    expect(isDisabled("settings-sync-cloud-plan-switch-yearly")).toBe(false);
  });

  it("shows nothing for a dismissed sheet", async () => {
    mockSwitch.mockResolvedValue("cancelled");
    await renderManagement("switch_to_yearly");

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
    });

    expect(screen.queryByTestId("settings-sync-cloud-plan-management-feedback")).toBeNull();
  });

  it("opens one sheet for a double tap", async () => {
    let finish: (value: "cancelled") => void = () => {};
    mockSwitch.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await renderManagement("switch_to_yearly");

    await act(async () => {
      void fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
      void fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-switch-yearly"));
    });
    await act(async () => {
      finish("cancelled");
    });

    expect(mockSwitch).toHaveBeenCalledTimes(1);
  });

  it("drops a yearly price that arrives after it is gone", async () => {
    let resolvePlans: (plans: Awaited<ReturnType<typeof loadCloudSubscriptionPlans>>) => void = () => {};
    mockLoadPlans.mockReturnValue(
      new Promise((resolve) => {
        resolvePlans = resolve;
      }),
    );
    const view = await render(
      <AppPreferencesTestProvider languageOverride="en">
        <CloudPlanManagement mode="switch_to_yearly" onSwitchCompleted={jest.fn()} />
      </AppPreferencesTestProvider>,
    );

    await view.unmount();
    await act(async () => {
      resolvePlans([{ basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false }]);
    });

    expect(screen.queryByTestId("settings-sync-cloud-plan-switch-yearly")).toBeNull();
  });
});
