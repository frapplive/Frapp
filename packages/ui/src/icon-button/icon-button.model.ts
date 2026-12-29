import type { ReactElement } from "react";
import type { ControlSize } from "../control-size/control-size";
import type { PlateSide } from "../stands-on/stands-on";
import type { SymbolName } from "../symbol/symbol.model";

/**
 * What it stands on:
 *
 * - `plain`: a row or a header, with no fill until it is pressed.
 * - `filled`: by itself on a pane or a sheet, on the one control fill, as a
 *   quiet button beside it is.
 * - `glass`: a round of glass over a drawn sky, on the phone.
 * - `paper`: a ticket's bright end, in ink. `card`: the dark of a colored
 *   card, in its light ink. On a plate it takes the one that reads there.
 */
export type IconButtonSurface = "plain" | "filled" | "glass" | "paper" | "card";

export type IconButtonSize = Exclude<ControlSize, "chip">;

/** Where one stands, and whether there is anything for it to do right now. */
type IconButtonStands = { onHouse?: boolean; off?: boolean };

/**
 * A round button that is one symbol everyone reads the same (close, more,
 * search, back). Anything else is a `Button`, with words.
 */
export type IconButtonProps = {
  symbol?: SymbolName;
  /** The symbol is filled in: the answer that was given. */
  given?: boolean;
  /**
   * In the symbol's place, an emoji; or over its corner, a dot. Never bare
   * words, which a symbol's name passed here by mistake would be drawn as.
   */
  children?: ReactElement | false | null;
  /**
   * What it does and to what: "Close", "More for Calendar". It is its name to
   * a screen reader, which hears it whole, so a list's buttons stay apart.
   */
  label: string;
  surface?: IconButtonSurface;
  /** `on`: its thing is on, so it wears the chapter's color. */
  tone?: "plain" | "on";
  /**
   * The name its presses are recorded under (#8313), when its words are built
   * at runtime and could carry a member's name or a title.
   */
  track?: string;
};

/** What it stands on, where its caller doesn't say. */
export const standsOn = (side: PlateSide | null): IconButtonSurface =>
  side === null ? "plain" : side === "day" ? "paper" : "card";

/** What an icon button wears, worked out once for both drawings. */
export function iconButtonPicks(
  { surface = "plain", tone }: Pick<IconButtonProps, "surface" | "tone">,
  { off = false, onHouse = false }: IconButtonStands = {},
) {
  const on = tone === "on";
  const fill = onHouse ? "filled" : surface;
  const live: Exclude<IconButtonSurface, "glass"> | "quiet" =
    fill === "glass" || (fill === "plain" && on)
      ? "plain"
      : fill === "plain"
        ? "quiet"
        : fill;
  return {
    rest: {
      surface: surface === "plain" ? undefined : surface,
      ink: off ? "off" : on ? "on" : undefined,
      floor: onHouse ? "house" : undefined,
    },
    /** What it wears while it is used. */
    live: off ? {} : { hover: live, press: live, open: live },
  } as const;
}
