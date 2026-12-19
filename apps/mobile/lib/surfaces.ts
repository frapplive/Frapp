import { useMemo } from "react";
import type { SignetTokens } from "@repo/theme/signet";
import { useFrappTheme } from "@/lib/theme";

/**
 * Which step of the surface ladder a card takes on the phone
 * (`spec/ui/design-system/foundations.md` §2, "On the phone a card is one
 * step above the page", #4682).
 *
 * The ladder's steps were spread apart on 2026-11-12 so web's panels could be
 * told apart, and on web a card sits on a `surface1` panel, one step up. A
 * phone has no panel: a card sits straight on `background`, so `surface.card`
 * there was two steps up, and every card jumped off the page (the owner,
 * 2026-11-12: "almost too much contrast"). On the phone a card that sits on
 * the page therefore takes `surface1`, and what needs its own edge inside it
 * takes `card`.
 *
 * A sheet is the other place a card sits. A sheet's own fill is `popover`
 * (`useSheetBackgroundStyle`), and a card in one is `surface.card`, one step
 * under it; that did not change.
 *
 * Chat's own surfaces (a message's bubble, the cards a message carries, the
 * composer) are not routed through here: the team's read on 2026-11-12 was
 * that chat is fine as it is.
 */
export interface RaisedSurfaces {
  /** A card, a grouped list or a round control's fill. */
  card: string;
  /**
   * One step above {@link card}, for what sits inside it and needs an edge of
   * its own: a lead tile, a chip, a row while it is held.
   */
  raised: string;
  /**
   * A state card's fill (a skeleton card, an error card). On a screen it is
   * {@link card}; in a sheet it is none, since `card` one step under the
   * sheet reads as a hole, and the card keeps its hairline
   * (`components.md` §10 "Nested inside a card", #4690).
   */
  stateCard: string;
}

/** The steps for something that sits on a screen's background. */
export function pageSurfaces(tokens: SignetTokens): RaisedSurfaces {
  return {
    card: tokens.color.surface.surface1,
    raised: tokens.color.surface.card,
    stateCard: tokens.color.surface.surface1,
  };
}

/**
 * {@link pageSurfaces} for the theme in use: what `ListSection`,
 * `StateBlock` and `LeadTile` draw on. The bottom sheets these once also
 * sat in (`@gorhom/bottom-sheet`) are gone; the new tree's sheets draw
 * their own surfaces (#8284).
 */
export function useRaisedSurfaces(): RaisedSurfaces {
  const { tokens } = useFrappTheme();
  return useMemo(() => pageSurfaces(tokens), [tokens]);
}
