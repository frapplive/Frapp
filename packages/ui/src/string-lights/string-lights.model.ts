import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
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

export type AppMark = ReturnType<typeof mark>;

/** The two apps' own marks, Claude's first, on their tiles. */
export function lightsMarks({
  side,
  claude,
  frapp,
}: {
  /** How wide a tile is. */
  side: number;
  /** The middle of each. */
  claude: { x: number; y: number };
  frapp: { x: number; y: number };
}): [claude: AppMark, frapp: AppMark] {
  const { d, fill } = CLAUDE.paths[0];
  return [
    mark(claude, side * 0.6, CLAUDE.viewBox, d, fill),
    mark(
      frapp,
      side * 0.66,
      FRAPP_CREST_VIEW_BOX,
      FRAPP_CREST_PATH,
      color.houseGold,
    ),
  ];
}
