import { color } from "@repo/theme/phone";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { brandMarkLook } from "./brand-mark.look";
import { BRAND_MARKS, type BrandMarkProps } from "./brand-mark.model";

const ui = phoneLook(brandMarkLook);

export function BrandMark({
  name,
  size,
  tint = color.text,
}: BrandMarkProps & {
  /** The ink of the words it stands with, for a mark with no color of its own. */
  tint?: string;
}) {
  const { viewBox, paths } = BRAND_MARKS[name];
  return (
    <Svg
      viewBox={viewBox}
      accessibilityElementsHidden
      importantForAccessibility="no"
      {...ui("frame", { size: size === "small" ? size : undefined })}
    >
      {paths.map(({ d, fill }) => (
        <Path key={d} d={d} fill={fill ?? tint} />
      ))}
    </Svg>
  );
}
