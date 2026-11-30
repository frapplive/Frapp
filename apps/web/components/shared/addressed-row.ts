/**
 * The row that is about the viewer: the accent-subtle fill with a 2px accent
 * bar on its leading edge (`foundations.md` § Where the accent goes, 7 and 8).
 * Chat draws it on a message that @-mentions the viewer, the way Discord
 * marks one (`components.md` §11); the Directory's standings draw it on the
 * viewer's own row or tile, so their place is found at a glance (#5579), as
 * Strava's and Duolingo's boards mark it.
 *
 * It is information, so it stays on under a pointer, a step brighter rather
 * than giving way to the surface lift. The bar is an inset shadow, so the
 * row's content doesn't move.
 */
export const ADDRESSED_ROW =
  "bg-accent-subtle shadow-[inset_2px_0_0_var(--primary)] hover:bg-accent-subtle-hover has-[:focus-visible]:bg-accent-subtle-hover";
