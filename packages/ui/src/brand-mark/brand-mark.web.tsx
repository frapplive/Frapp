import { webLook } from "../look/web";
import type { BrandMarkLook } from "./brand-mark.look";
import { BRAND_MARKS, type BrandMarkProps } from "./brand-mark.model";

const uiClass = webLook<BrandMarkLook>("brand-mark");

export function BrandMark({ name, size }: BrandMarkProps) {
  const { viewBox, paths } = BRAND_MARKS[name];
  const picks = { size: size === "small" ? size : undefined };
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      focusable="false"
      className={uiClass("frame", picks, "fr:shrink-0")}
    >
      {paths.map(({ d, fill }) => (
        <path key={d} fill={fill ?? "currentColor"} d={d} />
      ))}
    </svg>
  );
}
