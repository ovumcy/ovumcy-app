import { View } from "react-native";
import { SvgXml } from "react-native-svg";

import { BOTANICAL_ART_XML } from "./botanical-art-xml";

type BotanicalArtProps = {
  width: number;
  testID?: string;
};

const ASPECT = 485 / 550;

// Decorative only: hidden from assistive technology, the screen's heading
// carries the meaning.
export function BotanicalArt({ width, testID }: BotanicalArtProps) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      <SvgXml height={Math.round(width * ASPECT)} width={width} xml={BOTANICAL_ART_XML} />
    </View>
  );
}
