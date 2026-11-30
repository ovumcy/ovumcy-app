import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { getCloudPlanCopy } from "../../../i18n/cloud-plan-copy";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import { purchaseCloudSubscription } from "../../../services/cloud-purchase-handoff-service";
import { loadCloudSubscriptionPlans } from "../../../services/cloud-subscription-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { CloudPlanPicker } from "./CloudPlanPicker";

jest.mock("../../../services/cloud-subscription-service", () => ({
  ...jest.requireActual("../../../services/cloud-subscription-service"),
  loadCloudSubscriptionPlans: jest.fn(),
}));
jest.mock("../../../services/cloud-purchase-handoff-service", () => ({
  ...jest.requireActual("../../../services/cloud-purchase-handoff-service"),
  purchaseCloudSubscription: jest.fn(),
}));

const mockLoadPlans = jest.mocked(loadCloudSubscriptionPlans);
const mockPurchase = jest.mocked(purchaseCloudSubscription);
const copy = getCloudPlanCopy("en");
const storage = { name: "storage" } as unknown as LocalAppStorage;
const syncSecretStore = { name: "secrets" } as unknown as SyncSecretStore;

async function renderPicker(
  onPurchaseCompleted: jest.Mock = jest.fn(),
  initialHandoffStatus?: unknown,
) {
  await render(
    <AppPreferencesTestProvider languageOverride="en">
      <CloudPlanPicker
        initialHandoffStatus={initialHandoffStatus}
        onPurchaseCompleted={onPurchaseCompleted}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />
    </AppPreferencesTestProvider>,
  );
  await act(async () => {});
  return { onPurchaseCompleted };
}

function isDisabled(testID: string): boolean {
  return screen.getByTestId(testID).props.accessibilityState.disabled === true;
}

describe("CloudPlanPicker", () => {
  beforeEach(() => {
    mockLoadPlans.mockReset();
    mockPurchase.mockReset();
  });

  it("renders nothing while the store offers no plan, as while purchases are switched off", async () => {
    mockLoadPlans.mockResolvedValue([]);

    await renderPicker();

    expect(screen.queryByTestId("settings-sync-cloud-plan-picker")).toBeNull();
  });

  it("drops plans that arrive after the picker is gone", async () => {
    let resolvePlans: (plans: Awaited<ReturnType<typeof loadCloudSubscriptionPlans>>) => void = () => {};
    mockLoadPlans.mockReturnValue(
      new Promise((resolve) => {
        resolvePlans = resolve;
      }),
    );
    const view = await render(
      <AppPreferencesTestProvider languageOverride="en">
        <CloudPlanPicker onPurchaseCompleted={jest.fn()} />
      </AppPreferencesTestProvider>,
    );

    await view.unmount();
    await act(async () => {
      resolvePlans([{ basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false }]);
    });

    expect(screen.queryByTestId("settings-sync-cloud-plan-picker")).toBeNull();
  });

  it("labels each plan with the store's price and notes a trial only when the store returned one", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "monthly", displayPrice: "€3.99", freeTrial: false },
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);

    await renderPicker();

    expect(screen.getByText(copy.monthlyLabel("€3.99"))).toBeTruthy();
    expect(screen.getByText(copy.yearlyLabel("€34.99"))).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-cloud-plan-trial")).toBeNull();
  });

  it("shows the trial note when the store returned a free-trial offer", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: true },
    ]);

    await renderPicker();

    expect(screen.getByText(copy.freeTrialNote)).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-cloud-plan-monthly")).toBeNull();
  });

  it("leaves the trial note out when only one plan comes with a trial", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "monthly", displayPrice: "€3.99", freeTrial: true },
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);

    await renderPicker();

    expect(screen.queryByTestId("settings-sync-cloud-plan-trial")).toBeNull();
  });

  it("keeps the purchase-received message when the billing re-read fails", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValue("completed");
    const onPurchaseCompleted = jest.fn().mockRejectedValue(new Error("offline"));
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <CloudPlanPicker onPurchaseCompleted={onPurchaseCompleted} />
      </AppPreferencesTestProvider>,
    );
    await act(async () => {});

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });

    expect(onPurchaseCompleted).toHaveBeenCalledTimes(1);
    expect(screen.getByText(copy.purchaseCompleted)).toBeTruthy();
  });

  it("opens one sheet for a double tap", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    let finish: (value: "completed") => void = () => undefined;
    mockPurchase.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await renderPicker();

    // Not awaited: the first press holds its sheet open until `finish`.
    const button = screen.getByTestId("settings-sync-cloud-plan-yearly");
    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });
    await act(async () => {
      finish("completed");
    });

    expect(mockPurchase).toHaveBeenCalledTimes(1);
  });

  it("re-reads the billing snapshot after a completed sheet instead of granting anything itself", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: true },
    ]);
    mockPurchase.mockResolvedValue("completed");
    const { onPurchaseCompleted } = await renderPicker();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });

    expect(mockPurchase).toHaveBeenCalledWith("yearly", {
      storage,
      secretStore: syncSecretStore,
    });
    expect(onPurchaseCompleted).toHaveBeenCalledTimes(1);
    expect(screen.getByText(copy.purchaseCompleted)).toBeTruthy();
  });

  it("keeps the plan buttons disabled after a completed sheet until a plan check", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "monthly", displayPrice: "€3.99", freeTrial: false },
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValue("completed");
    await renderPicker(jest.fn().mockResolvedValue("retry_later"));
    expect(isDisabled("settings-sync-cloud-plan-monthly")).toBe(false);

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-monthly"));
    });

    expect(isDisabled("settings-sync-cloud-plan-monthly")).toBe(true);
    expect(isDisabled("settings-sync-cloud-plan-yearly")).toBe(true);
    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });
    expect(mockPurchase).toHaveBeenCalledTimes(1);
  });

  it("points at a plan check when the store says the plan is already owned", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValue("already_owned");
    const { onPurchaseCompleted } = await renderPicker();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });

    expect(screen.getByText(copy.alreadyOwned)).toBeTruthy();
    expect(onPurchaseCompleted).not.toHaveBeenCalled();
  });

  it("reports an unconfirmed account instead of opening the sheet", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValue("account_unconfirmed");
    const { onPurchaseCompleted } = await renderPicker();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });

    expect(screen.getByText(copy.accountUnconfirmed)).toBeTruthy();
    expect(onPurchaseCompleted).not.toHaveBeenCalled();
    expect(isDisabled("settings-sync-cloud-plan-yearly")).toBe(false);
  });

  it("reports a purchase bound to another account after the handoff of a completed sheet", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValue("completed");
    await renderPicker(jest.fn().mockResolvedValue("bound_to_other_account"));

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-yearly"));
    });

    expect(screen.getByText(copy.boundToOtherAccount)).toBeTruthy();
    expect(screen.queryByText(copy.purchaseCompleted)).toBeNull();
  });

  it("reports a purchase bound to another account from the plan check that mounted it", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: false },
    ]);

    await renderPicker(jest.fn(), "bound_to_other_account");

    expect(screen.getByText(copy.boundToOtherAccount)).toBeTruthy();
  });

  it("says nothing on a cancelled sheet and reports an unavailable store", async () => {
    mockLoadPlans.mockResolvedValue([
      { basePlanId: "monthly", displayPrice: "€3.99", freeTrial: false },
    ]);
    mockPurchase.mockResolvedValueOnce("cancelled").mockResolvedValueOnce("unavailable");
    const { onPurchaseCompleted } = await renderPicker();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-monthly"));
    });
    expect(screen.queryByTestId("settings-sync-cloud-plan-feedback")).toBeNull();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-sync-cloud-plan-monthly"));
    });
    expect(screen.getByText(copy.purchaseUnavailable)).toBeTruthy();
    expect(onPurchaseCompleted).not.toHaveBeenCalled();
  });
});
