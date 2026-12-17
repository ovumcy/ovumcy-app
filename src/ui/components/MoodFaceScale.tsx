import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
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
              <MoodFace level={Math.min(index, 4) as MoodFaceLevel} styles={styles} />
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
  const styles = useThemedStyles(createStyles);
  const level = Math.min(Math.max(Math.round(value) - 1, 0), 4) as MoodFaceLevel;
  return <MoodFace level={level} size={size} styles={styles} />;
}

function MoodFace({
  level,
  size = 34,
  styles,
}: {
  level: MoodFaceLevel;
  size?: number;
  styles: ReturnType<typeof createStyles>;
}) {
  const fills = [
    styles.faceVeryBad,
    styles.faceBad,
    styles.faceOkay,
    styles.faceGood,
    styles.faceGreat,
  ] as const;
  const fill = color(fills[level]);
  const ink = color(styles.faceInk);
  const cheek = color(styles.faceCheek);
  const stroke = { fill: "none", stroke: ink, strokeLinecap: "round" as const, strokeWidth: 2 };

  return (
    <Svg
      accessibilityElementsHidden
      height={size}
      importantForAccessibility="no-hide-descendants"
      viewBox="0 0 40 40"
      width={size}
    >
      <Circle cx={20} cy={20} fill={fill} r={19} />
      {level === 4 ? (
        <>
          <Path d="M11.5 18 Q14.5 14.5 17.5 18" {...stroke} />
          <Path d="M22.5 18 Q25.5 14.5 28.5 18" {...stroke} />
        </>
      ) : (
        <>
          <Circle cx={14.5} cy={18} fill={ink} r={1.9} />
          <Circle cx={25.5} cy={18} fill={ink} r={1.9} />
        </>
      )}
      {level >= 3 ? (
        <>
          <Circle cx={10.5} cy={24} fill={cheek} r={2.6} />
          <Circle cx={29.5} cy={24} fill={cheek} r={2.6} />
        </>
      ) : null}
      {level === 0 ? (
        <>
          <Path d="M10.5 13.5 L16 15" {...stroke} />
          <Path d="M29.5 13.5 L24 15" {...stroke} />
          <Path d="M13.5 29 Q20 22.5 26.5 29" {...stroke} />
        </>
      ) : null}
      {level === 1 ? <Path d="M14.5 28 Q20 24.5 25.5 28" {...stroke} /> : null}
      {level === 2 ? <Path d="M15 27 L25 27" {...stroke} /> : null}
      {level === 3 ? <Path d="M13.5 25 Q20 31 26.5 25" {...stroke} /> : null}
      {level === 4 ? (
        <Path d="M12.5 23.5 Q20 34 27.5 23.5 Z" fill={ink} stroke={ink} strokeLinejoin="round" strokeWidth={1.5} />
      ) : null}
    </Svg>
  );
}

function color(style: object): string {
  return String((StyleSheet.flatten(style) as { backgroundColor?: string }).backgroundColor);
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
    title: {
      color: colors.text,
      fontSize: 18,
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
    faceVeryBad: { backgroundColor: colors.moodFaceVeryBad },
    faceBad: { backgroundColor: colors.moodFaceBad },
    faceOkay: { backgroundColor: colors.moodFaceOkay },
    faceGood: { backgroundColor: colors.moodFaceGood },
    faceGreat: { backgroundColor: colors.moodFaceGreat },
    faceInk: { backgroundColor: colors.moodFaceInk },
    faceCheek: { backgroundColor: colors.moodFaceCheek },
  });
