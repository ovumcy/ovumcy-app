import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";

import type { AppThemeColors } from "../theme/tokens";
import { moodFacePalette, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type MoodOption = { value: number; label: string; secondaryLabel?: string };

type MoodFaceScaleProps = {
  groupLabel: string;
  options: readonly MoodOption[];
  selectedValue: number;
  onSelect: (value: number) => void;
  onClearSelection: () => void;
  testIDPrefix: string;
};

// Five faces from worst to best. The face is decoration: each tile is named by
// its word, and the chosen word also sits beside the section title.
export function MoodFaceScale({
  groupLabel,
  options,
  selectedValue,
  onSelect,
  onClearSelection,
  testIDPrefix,
}: MoodFaceScaleProps) {
  const styles = useThemedStyles(createStyles);
  const selected = options.find((option) => option.value === selectedValue) ?? null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>{groupLabel}</Text>
        {selected ? (
          <Text style={styles.selectedWord} testID={`${testIDPrefix}-selected-label`}>
            {selected.secondaryLabel ?? selected.label}
          </Text>
        ) : null}
      </View>
      <View
        accessibilityLabel={groupLabel}
        accessibilityRole="radiogroup"
        style={styles.row}
        testID={`${testIDPrefix}-group`}
      >
        {options.map((option, index) => {
          const isActive = option.value === selectedValue;
          return (
            <Pressable
              accessibilityLabel={option.secondaryLabel ?? option.label}
              accessibilityRole="radio"
              accessibilityState={{ checked: isActive }}
              aria-checked={isActive}
              key={option.value}
              onPress={() => {
                if (isActive) {
                  onClearSelection();
                  return;
                }
                onSelect(option.value);
              }}
              style={({ pressed }) => [
                styles.tile,
                isActive ? styles.tileActive : null,
                pressed ? styles.tilePressed : null,
              ]}
              testID={`${testIDPrefix}-${String(option.value)}`}
            >
              <MoodFace level={Math.min(index, 4) as MoodFaceLevel} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type MoodFaceLevel = 0 | 1 | 2 | 3 | 4;

// A logged mood's face outside the picker (the calendar day card): `value` is
// the stored 1–5 mood.
export function MoodFaceGlyph({ size, value }: { size: number; value: number }) {
  const level = Math.min(Math.max(Math.round(value) - 1, 0), 4) as MoodFaceLevel;
  return <MoodFace level={level} size={size} />;
}

// Web mood_faces.html, face for face (viewBox 32).
function MoodFace({ level, size = 36 }: { level: MoodFaceLevel; size?: number }) {
  const face = moodFacePalette[level];
  const ink = face.ink;
  const stroke = { fill: "none", stroke: ink, strokeLinecap: "round" as const, strokeWidth: 1.7 };
  const eye = (cx: number, cy: number) => <Circle cx={cx} cy={cy} fill={ink} r={1.3} />;
  const cheeks = (fill: string, left: number, right: number, cy: number, opacity: number) => (
    <>
      <Ellipse cx={left} cy={cy} fill={fill} opacity={opacity} rx={2.3} ry={1.5} />
      <Ellipse cx={right} cy={cy} fill={fill} opacity={opacity} rx={2.3} ry={1.5} />
    </>
  );

  return (
    <Svg
      accessibilityElementsHidden
      height={size}
      importantForAccessibility="no-hide-descendants"
      viewBox="0 0 32 32"
      width={size}
    >
      <Circle cx={16} cy={16} fill={face.fill} r={15} />
      {level === 0 ? (
        <>
          <Path d="M9.5 11.2 13 9.6M22.5 11.2 19 9.6M11 22.6Q16 17.4 21 22.6" {...stroke} />
          {eye(12.2, 14.6)}
          {eye(19.8, 14.6)}
        </>
      ) : null}
      {level === 1 ? (
        <>
          <Path d="M12.4 21.4Q16 18.6 19.6 21.4" {...stroke} />
          {eye(12, 14)}
          {eye(20, 14)}
        </>
      ) : null}
      {level === 2 ? (
        <>
          <Path d="M12.6 20.4H19.4" {...stroke} />
          {eye(12, 14)}
          {eye(20, 14)}
        </>
      ) : null}
      {level === 3 ? (
        <>
          {cheeks(moodFacePalette[3].cheek, 8.6, 23.4, 19, 0.75)}
          <Path d="M11.4 18.6Q16 23.6 20.6 18.6" {...stroke} />
          {eye(12, 13.8)}
          {eye(20, 13.8)}
        </>
      ) : null}
      {level === 4 ? (
        <>
          {cheeks(moodFacePalette[4].cheek, 7.8, 24.2, 18.4, 0.7)}
          <Path d="M9.6 14.2Q12 11 14.4 14.2M17.6 14.2Q20 11 22.4 14.2" {...stroke} />
          <Path d="M10.6 17.6H21.4Q20.8 24.2 16 24.2 11.2 24.2 10.6 17.6Z" fill={ink} />
          <Path
            d="M12.4 21.6Q16 19.8 19.6 21.6 18.2 23.2 16 23.2 13.8 23.2 12.4 21.6Z"
            fill={moodFacePalette[4].tongue}
          />
        </>
      ) : null}
    </Svg>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    root: {
      gap: spacing.sm,
    },
    header: {
      alignItems: "baseline",
      columnGap: spacing.sm,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
    },
    // Web stage 06 tails 2: the Mood and Symptoms headings are 17px.
    title: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "600",
    },
    selectedWord: {
      color: colors.accentText,
      fontSize: 17,
      fontWeight: "600",
    },
    row: {
      flexDirection: "row",
      gap: spacing.xs,
    },
    tile: {
      alignItems: "center",
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.lineSoft,
      borderRadius: 16,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: 52,
      paddingVertical: 10,
    },
    tileActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
      borderWidth: 2,
    },
    tilePressed: {
      opacity: 0.85,
    },
  });
