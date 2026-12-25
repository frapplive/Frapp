import Svg, { Path } from "react-native-svg";
import { BRAND_MARKS, type BrandMarkName } from "@repo/hooks";
import { color, size } from "@repo/theme/phone";

/**
 * An outside account's mark (Google, Apple, Discord) on the phone: the
 * artwork `BRAND_MARKS` holds for both apps, drawn in its owner's colours,
 * never theme tokens, because each is a trademark. Apple's has no colour of
 * its own and takes the text's, or `tint`: the ink of the button it sits in.
 * Decorative: the row or button it leads names the account.
 */
export function BrandMark({
  name,
  size: step = "regular",
  tint = color.text,
}: {
  name: BrandMarkName;
  size?: "small" | "regular";
  tint?: string;
}) {
  const mark = BRAND_MARKS[name];
  const side = step === "small" ? size.iconSmall : size.icon;
  return (
    <Svg
      width={side}
      height={side}
      viewBox={mark.viewBox}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {mark.paths.map((path) => (
        <Path key={path.d} d={path.d} fill={path.fill ?? tint} />
      ))}
    </Svg>
  );
}
