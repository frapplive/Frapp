import { Text, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { audienceLineLook } from "./audience-line.look";
import type { AudienceLineProps } from "./audience-line.model";

const ui = phoneLook(audienceLineLook);

/**
 * Who will see photos from a locked channel, said before they are added: Add
 * photos, and chat's New album. The lock is the channel list's.
 */
export function AudienceLine({
  lock = true,
  unsaid = false,
  children,
}: AudienceLineProps & {
  /** Its room alone, for a line the next pick will bring. */
  unsaid?: boolean;
}) {
  const line = ui("line", { is: unsaid ? "unsaid" : undefined });
  return (
    <View
      {...line}
      collapsable={false}
      accessibilityLiveRegion="polite"
      accessibilityElementsHidden={unsaid}
      importantForAccessibility={unsaid ? "no-hide-descendants" : "auto"}
    >
      {lock ? (
        <Symbol name="lock" size="small" tint={colorsOf(line).color} />
      ) : null}
      <Text {...ui("words")}>{children}</Text>
    </View>
  );
}
