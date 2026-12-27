import { act, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { openConfirmation } from "../../confirm/open-confirmation";
import { useAskBeforeLeaving } from "./use-ask-before-leaving";

jest.mock("../../confirm/open-confirmation", () => ({ openConfirmation: jest.fn() }));

const mockOpenConfirmation = jest.mocked(openConfirmation);
const question = { title: "Leave?", body: "The count is dropped.", confirm: "Leave", cancel: "Stay" };

function Timer() {
  useAskBeforeLeaving(true, question);
  return <Text>timer</Text>;
}

// Runs on the real navigator: it blocks a repeated leave as well, unless the
// guard is taken off first.
describe("useAskBeforeLeaving", () => {
  beforeEach(async () => {
    mockOpenConfirmation.mockReset();
    await renderRouter({ index: () => <Text>home</Text>, timer: Timer }, { initialUrl: "/" });
    await act(async () => router.push("/timer"));
    expect(screen.getByText("timer")).toBeTruthy();
  });

  it("leaves after one confirmed question", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    await act(async () => router.back());

    await waitFor(() => expect(screen.queryByText("timer")).toBeNull());
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
  });

  it("stays when the question is not confirmed, and asks again next time", async () => {
    mockOpenConfirmation.mockResolvedValue(false);
    await act(async () => router.back());
    await act(async () => router.back());

    expect(mockOpenConfirmation).toHaveBeenCalledTimes(2);
    expect(screen.getByText("timer")).toBeTruthy();
  });
});
