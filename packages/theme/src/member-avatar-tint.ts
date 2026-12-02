import { applyAlpha } from "@repo/color";
import { signetDarkTokens } from "./signet";

/**
 * The legacy UI's paint for an initials avatar and for a hued lead tile
 * (#3860, Paul approved 2026-11-10; `spec/ui/design-system/components.md` §7
 * and §11): the hue at 14% over the card, initials in the hue.
 *
 * It lived in `@repo/hooks` until #6515, where it carried the legacy theme
 * into anything that imported the hooks, the new UI tree included. Who gets
 * which hue stays there (`memberAvatarHue`); what a hue looks like is here,
 * with the legacy theme, and goes with it at the cutover's sweep
 * (`spec/ui/cutover.md` § How the flip moves routes). The new tree draws a
 * face from `faceTint` in `./tokens` instead.
 */

/**
 * The tint's opacity over `--card`. Until the 2026-11-12 surface ladder (#3826)
 * it was 18% over `--popover` (`#1E1E1E`), where 22% put Violet and Rose under
 * AA. The new `--popover` (`#313131`) is too light for that recipe: 18% over it
 * leaves Violet's initials at 3.80:1. 14% over `--card` (`#262626`) paints
 * nearly the fill the old recipe did (Orange `#43362B`, was `#443426`) and
 * kept every hue's initials at 4.69:1 or better. The darker violet `--card`
 * of 2026-11-19 (`#1F1D25`) paints a darker fill (Orange `#3D2E2A`), which
 * raises them (Orange 5.81:1, Violet 5.19:1).
 */
const MEMBER_AVATAR_TINT_ALPHA = 0.14;

/**
 * Style A ("tinted"): `fill` is the hue at 14% over `--card`, flattened to an
 * opaque hex, and `text`, the initials' color, is the full hue. The shape is
 * `MemberAvatarTint` in `@repo/hooks`, declared there once: this package
 * can't import the hooks, and the apps' type checks hold the two together
 * where they hand this paint to them.
 */
export function memberAvatarTint(hue: string): { fill: string; text: string } {
  return {
    fill: applyAlpha(
      hue,
      MEMBER_AVATAR_TINT_ALPHA,
      signetDarkTokens.color.surface.card,
    ),
    text: hue,
  };
}
