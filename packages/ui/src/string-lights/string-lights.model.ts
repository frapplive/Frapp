import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { STRING_LIGHTS } from "@repo/theme/string-lights";
import { color } from "@repo/theme/tokens";
import { BRAND_MARKS } from "../brand-mark/brand-mark.model";

export type StringLightsProps = {
  /** The two are connected. The lights come on one by one when it turns true. */
  lit: boolean;
};

const CLAUDE = BRAND_MARKS.claude;

/** A mark `size` tall with its middle at `at`. */
function mark(
  at: { x: number; y: number },
  size: number,
  viewBox: string,
  d: string,
  fill: string,
) {
  const [left, top, width, height] = viewBox.split(" ").map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const scale = size / height;
  return {
    transform: `translate(${at.x} ${at.y}) scale(${scale}) translate(${-left - width / 2} ${-top - height / 2})`,
    d,
    fill,
  };
}

/** The two apps' own marks, on their tiles. */
export function lightsMarks({
  claude,
  frapp,
}: (typeof STRING_LIGHTS)[keyof typeof STRING_LIGHTS]) {
  const { d, fill } = CLAUDE.paths[0];
  return [
    mark(claude, 38, CLAUDE.viewBox, d, fill),
    mark(frapp, 42, FRAPP_CREST_VIEW_BOX, FRAPP_CREST_PATH, color.houseGold),
  ];
}
