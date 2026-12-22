/**
 * The Signet focus recipes, spelled once.
 *
 * `spec/ui/design-system/components.md` §2: a 3px ring of the accent ring step
 * (`--ring`, accent-8) at ~25% opacity, with the control's border switching to
 * the accent text step (`--accent-text`, accent-11). It applies to *every*
 * focusable control, which is why these are constants rather than strings
 * copied into a dozen `cva` bases — the copies drift, and a focus indicator
 * missing on one control is an accessibility release gate failure (README §6),
 * not a cosmetic one.
 *
 * ## The border swap is the load-bearing half
 *
 * Worth knowing before "simplifying" either recipe: the ring alone does not
 * carry the indicator. `--ring` (accent-8; `#796938` on the house seed) at 25%
 * composites to 1.18–1.31:1 against the step it sits on — measured across all
 * 19 seeded accents on all four ladder steps, and 0 of those 76 pairs clear
 * README §6's 3:1 floor for non-text UI. It is the border going solid accent
 * that makes focus visible. The ring is the halo around it, not the signal.
 *
 * ## Why the border is accent-11 and not `--primary` (L-07, closed 2026-09-30)
 *
 * The border drew in `--primary` (accent-9) until #2398, which is what the
 * committed framework board draws ("gold border"). Paul's 2026-09-18 decision
 * moved it to `--accent-text`, for two reasons that `focus-contrast.spec.ts` pins:
 *
 * - **A primary button had no focus change at all.** `buttonVariants` gives
 *   every variant `border-transparent`, and on the `default` variant the fill
 *   is `bg-primary`, so swapping the border to `--primary` repainted it in the
 *   fill's own colour. The 25% halo was the whole indicator.
 * - **Headroom.** accent-9 used to fail 3:1 on 9 of 19 seeds over `--popover`.
 *   Since #2541 the engine holds it to 3:1 on every ladder step, but 3:1 is all
 *   the floor guarantees (3.78:1 at the worst seed). accent-11 is the engine's
 *   text role, gated at 4.5:1 as text, and its worst seed × ladder step is
 *   6.81:1. One token for both recipes also means one number to watch.
 *
 * The token alone did not fix the primary button. The one surface accent-11
 * does not stand out on is accent-9 itself (1.09–2.07:1 across the 19 seeds,
 * the reason `signet.css` rejects it for `::selection`), and with the default
 * `border-box` background clip the fill paints under the transparent border.
 * So focus would only have moved that 1px from accent-9 to accent-11. The
 * `default` variant therefore clips its fill to the padding box
 * (`bg-clip-padding`): at rest the border shows the surface behind the button,
 * and on focus it turns accent-11, a change of 6.81:1 or better. Any other
 * filled control over a transparent border needs the same clip.
 *
 * That is also why `FOCUS_RING` is wrong for a control whose border already
 * encodes something. On a `Switch` the border carries on/off, and on a
 * `TabsTrigger` the bottom border IS the selected indicator — so swapping it on
 * focus either loses the state or, worse, paints the exact visual that means
 * "selected", leaving a keyboard user unable to tell focus from selection.
 * Those controls take `FOCUS_RING_OFFSET`, which puts the same accent-11 in an
 * offset ring *around* the control and leaves its border alone — see that
 * constant.
 *
 * The swap only draws where there is a border to swap. A host with no border
 * class (`border-0`) gets the diluted ring alone, which is no indicator — give
 * it `border border-transparent`, as `buttonVariants` does.
 *
 * `focus-visible` rather than `focus`: a pointer click on a button should not
 * leave a ring behind it. Controls that are focusable but not clickable — the
 * `role="status"` gate notice — use `FOCUS_RING_ALWAYS`, since they are only
 * reached programmatically and `:focus-visible` does not match a scripted
 * `.focus()` in every engine.
 *
 * ## Why these are not `disabled:`-safe on their own
 *
 * Tailwind breaks same-specificity ties by its own fixed variant sort order,
 * not by the order classes appear in the string.
 * `focus-visible:border-accent-text` and a `data-[state=…]:border-…` are both
 * one class plus one pseudo-class/attribute, so the `data-` rule — emitted
 * later — wins silently. Anywhere a state variant touches a property one of
 * these recipes also touches, the state variant must be scoped with `enabled:`
 * (mutually exclusive, so no tie can arise) rather than left to source order.
 */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:border-accent-text focus-visible:ring-[3px] focus-visible:ring-ring/25";

export const FOCUS_RING_ALWAYS =
  "focus:outline-none focus:border-accent-text focus:ring-[3px] focus:ring-ring/25";
