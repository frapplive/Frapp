import { plateOf } from "@repo/theme/paper";

export type SwatchProps = {
  /** The color it offers, as it will be kept. */
  hex: string;
  picked: boolean;
  /**
   * `whole`: the color to its edge, one of many in a grid. `ticked`: with a
   * check on the picked one. `ringed`: a line round it, on a page of its own.
   */
  as: "whole" | "ticked" | "ringed";
};

/** `touch`: drawn for a finger, on the phone. */
export function swatchPicks({ hex, picked, as }: SwatchProps, touch: boolean) {
  const inset = as === "whole" ? undefined : "paint";
  const ring = {
    whole: picked ? "on" : undefined,
    ticked: touch ? (picked ? "filled" : undefined) : picked ? "on" : "off",
    ringed: picked ? "dark" : "off",
  } as const;
  const size = {
    whole: touch ? "control" : "cell",
    ticked: "control",
    ringed: "share",
  } as const;
  return {
    frame: { size: size[as], inset, ring: ring[as] },
    paint: { edge: as === "ringed" ? "line" : undefined },
    check:
      as === "ticked" && picked
        ? { ink: plateOf(hex).ink === "dark" ? ("dark" as const) : undefined }
        : null,
  } as const;
}
