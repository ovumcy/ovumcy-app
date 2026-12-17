import { fireEvent, render, screen } from "@testing-library/react-native";

import { getNotFoundCopy } from "../../i18n/not-found-copy";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { NotFoundScreen } from "./NotFoundScreen";

const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

describe("NotFoundScreen", () => {
  beforeEach(() => {
    mockReplace.mockReset();
  });

  it("shows the code, the localized heading and a way home", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="ru">
        <NotFoundScreen />
      </AppPreferencesTestProvider>,
    );
    const copy = getNotFoundCopy("ru");

    expect(screen.getByText("404", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole("header", { name: copy.title })).toBeTruthy();
    expect(screen.getByText(copy.subtitle)).toBeTruthy();
    expect(screen.getByTestId("not-found-art", { includeHiddenElements: true })).toBeTruthy();

    await fireEvent.press(screen.getByTestId("not-found-home"));
    expect(mockReplace).toHaveBeenCalledWith("/");
  });
});
