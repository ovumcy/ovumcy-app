import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { AppEntryScreen } from "./AppEntryScreen";

const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
  }),
}));

function createStorageMock(hasCompletedOnboarding: boolean) {
  return createLocalAppStorageMock({
    readBootstrapState: jest.fn().mockResolvedValue({
      hasCompletedOnboarding,
      profileVersion: 2,
      incompleteOnboardingStep: hasCompletedOnboarding ? null : 1,
    }),
  });
}

describe("AppEntryScreen", () => {
  beforeEach(() => {
    mockReplace.mockReset();
  });

  it("routes to onboarding when local setup is not completed", async () => {
    const storage = createStorageMock(false);

    await render(<AppEntryScreen storage={storage} />);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/onboarding"),
    );
  });

  it("routes to dashboard when onboarding is already completed", async () => {
    const storage = createStorageMock(true);

    await render(<AppEntryScreen storage={storage} />);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
    );
  });

  it("offers a retry instead of an endless splash when the local database fails to open", async () => {
    let hydrateFails = true;
    const readBootstrapState = jest.fn(async () => {
      if (hydrateFails) {
        throw new Error("sqlite/hydrate/schema");
      }
      return {
        hasCompletedOnboarding: true,
        profileVersion: 2,
        incompleteOnboardingStep: null,
      };
    });
    const storage = createLocalAppStorageMock({ readBootstrapState });

    await render(<AppEntryScreen storage={storage} />);

    const retry = await screen.findByTestId("app-entry-retry");
    expect(screen.queryByText("sqlite/hydrate/schema")).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();

    hydrateFails = false;
    await fireEvent.press(retry);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
    );
  });

  it.each([
    ["resolves", (settle: { resolve: (value: unknown) => void }) => settle.resolve({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    })],
    ["fails", (settle: { reject: (error: Error) => void }) => settle.reject(new Error("late"))],
  ] as const)("ignores a startup read that %s after the screen has left", async (_name, finish) => {
    const settlers: { resolve: (value: unknown) => void; reject: (error: Error) => void }[] = [];
    const readBootstrapState = jest.fn(
      () =>
        new Promise((resolve, reject) => {
          settlers.push({ resolve, reject });
        }),
    );
    const storage = createLocalAppStorageMock({
      readBootstrapState: readBootstrapState as never,
    });

    const view = await render(<AppEntryScreen storage={storage} />);
    await view.unmount();
    await act(async () => {
      for (const settle of settlers) {
        finish(settle as never);
      }
    });

    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("app-entry-retry")).toBeNull();
  });
});
