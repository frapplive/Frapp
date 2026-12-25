import type { flyerLook } from "./flyer.look";
import { tabsOf, type FlyerProps } from "./flyer.model";

type Part = keyof typeof flyerLook.parts;

const tabs = (size?: "square"): Part[] => [
  ...(["tear", "cut", "holes", "tabs"] as const),
  ...Array.from(
    { length: tabsOf(size) },
    () => ["tab", "word"] as const,
  ).flat(),
];
const SHEET: Part[] = ["frame", "words", "title", "line"];

/** Every state a flyer can be in, and the parts either drawing must show. */
export const flyerStates: Record<string, { props: FlyerProps; draws: Part[] }> =
  {
    "one on its own": {
      props: {
        title: "Drive the van on Saturday",
        line: "10 points · Due January 2",
        tab: "Claim",
      },
      draws: [...SHEET, ...tabs()],
    },
    "one beside another": {
      props: {
        title: "Set up tables for the 5K",
        line: "Due January 2",
        tab: "Claim",
        size: "square",
        lean: "left",
      },
      draws: [...SHEET, ...tabs("square")],
    },
    "one that can't be taken right now": {
      props: {
        title: "Set up tables",
        line: "Due today",
        tab: "Claim",
        held: true,
      },
      draws: [...SHEET, ...tabs()],
    },
    "one for somebody else to take": {
      props: { title: "Set up tables", line: "Class of 2028" },
      draws: SHEET,
    },
  };
