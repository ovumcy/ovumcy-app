import { Image, StyleSheet, Text, View } from "react-native";

import { useAppTheme } from "../theme/useThemedStyles";

type BrandLockupProps = {
  subtitle?: string;
};

const logos = {
  light: require("../../../assets/branding/ovumcy-logo-light.png"),
  dark: require("../../../assets/branding/ovumcy-logo-dark.png"),
};

export function BrandLockup({ subtitle }: BrandLockupProps) {
  const { theme, colors } = useAppTheme();

  return (
    <View style={styles.lockup}>
      <Image
        accessible
        accessibilityLabel="Ovumcy"
        accessibilityRole="image"
        resizeMode="contain"
        source={logos[theme]}
        style={styles.logo}
      />
      {subtitle ? (
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    alignItems: "flex-start",
    gap: 1,
  },
  logo: {
    width: 144,
    height: 32,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
});
