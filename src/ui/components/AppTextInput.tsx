import { type Ref, useState } from "react";
import {
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  type StyleProp,
} from "react-native";

import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { radii } from "../theme/tokens";

type AppTextInputProps = TextInputProps & {
  ref?: Ref<TextInputInstance>;
  style?: StyleProp<TextStyle>;
};

// Shared text-input primitive. Deliberately leaves `allowFontScaling` at its
// RN default (true) and applies no `maxFontSizeMultiplier`, so what the user
// types honours their OS font-size preference in full — see the Dynamic Type
// policy on `fontScale` in ../theme/tokens.ts. Pass `accessibilityLabel` from
// the call site (the visible field label) so the control is announced.
//
// The field boundary is owned here, after the call-site style: a 3:1
// `borderField` edge and the control radius, switching to `focusRing` while
// focused. Call sites keep layout (padding, height, width) only.

export function AppTextInput({
  onBlur,
  onFocus,
  placeholderTextColor,
  selectionColor,
  style,
  ...props
}: AppTextInputProps) {
  const { colors, theme } = useAppPreferences();
  const [focused, setFocused] = useState(false);

  return (
    <TextInput
      cursorColor={colors.accentStrong}
      keyboardAppearance={theme}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      placeholderTextColor={placeholderTextColor ?? colors.textMuted}
      selectionColor={selectionColor ?? colors.accentStrong}
      style={[
        { color: colors.text },
        style,
        {
          borderColor: focused ? colors.focusRing : colors.borderField,
          borderRadius: radii.control,
          borderWidth: 1.5,
        },
      ]}
      underlineColorAndroid="transparent"
      {...props}
    />
  );
}
