import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { accent } from "@repo/theme/phone";
import { START_WORDS } from "@repo/validation";
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { frappLockupLook } from "./frapp-lockup.look";
import { frappLockupPicks, type FrappLockupProps } from "./frapp-lockup.model";

const ui = phoneLook(frappLockupLook);

/**
 * Frapp's crest and its name side by side. The crest is Frapp's gold, never a
 * chapter's color (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup(props: FrappLockupProps) {
  const picks = frappLockupPicks(props);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={START_WORDS.brand}
      {...ui("frame", picks)}
    >
      <Svg
        {...ui("mark", { ...picks, by: "touch" })}
        viewBox={FRAPP_CREST_VIEW_BOX}
      >
        <Path d={FRAPP_CREST_PATH} fill={accent.primary} fillRule="evenodd" />
      </Svg>
      <Text {...ui("name", picks)}>{START_WORDS.brand}</Text>
    </View>
  );
}
