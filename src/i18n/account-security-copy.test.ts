import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { selectAccountSecurityCopy } from "./account-security-copy";

describe("account security copy", () => {
  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "names the regenerate button in the %s text for a code that just changed",
    (language) => {
      const copy = selectAccountSecurityCopy(language);

      expect(copy.errors.recoveryCodeChanged).toContain(copy.regenerate.submitLabel);
    },
  );

  // A sign-in can cause the same refusal without replacing the code, so the
  // text must not claim that a new code exists.
  it("keeps the other code conditional", () => {
    expect(selectAccountSecurityCopy("en").errors.recoveryCodeChanged).toContain(
      "If a new code was just shown",
    );
    expect(selectAccountSecurityCopy("ru").errors.recoveryCodeChanged).toContain(
      "Если Вам только что показали новый код",
    );
  });
});
