/**
 * The new Frapp's phone tokens (UI cutover, #6440; `spec/ui/cutover.md`).
 *
 * The phone's half of `apps/web/frapp/frapp.css`: the same colours, radii and
 * type, by the same names, so a screen reads the same on both apps. This is
 * the only place in the new tree a raw colour or a size is written; lint
 * rejects them anywhere else under `frapp/` and `app/(app)/(frapp)/`
 * (`packages/eslint-config/ui-rules.js`, `newTreeMobileSyntax`; this file is
 * the one exception, in `apps/mobile/eslint.config.mjs`). Stage 1 grows
 * it into the full set from the picked boards (`spec/ui/reference/`).
 */

export const color = {
  ground: "#0b0a0d",
  pane: "#141317",
  raised: "#1c1b21",
  held: "#2b2a31",
  line: "rgba(255, 255, 255, 0.09)",
  glass: "rgba(21, 20, 25, 0.56)",
  glassSolid: "rgba(21, 20, 25, 0.94)",
  glassEdge: "rgba(255, 255, 255, 0.12)",
  text: "#f5f5f5",
  muted: "rgba(245, 245, 245, 0.66)",
  faint: "rgba(245, 245, 245, 0.52)",
  chapter: "#aab8ff",
  chapterSolid: "#8597ff",
  chapterWash: "rgba(170, 184, 255, 0.14)",
  onChapter: "#0b0a0d",
} as const;

/** A 4-point grid: `space(4)` is 16. */
export const space = (steps: number): number => steps * 4;

export const radius = { pane: 20, row: 12, mark: 10 } as const;

export const font = {
  regular: "Figtree_400Regular",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
} as const;

export const type = {
  body: { fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  row: { fontSize: 15.5, lineHeight: 22, fontFamily: font.semibold },
  meta: { fontSize: 13, lineHeight: 19, fontFamily: font.regular },
  title: { fontSize: 17, lineHeight: 24, fontFamily: font.bold },
  tab: { fontSize: 11, lineHeight: 14, fontFamily: font.semibold },
} as const;

export const blur = { glass: 26 } as const;

/** The tab bar's height above the home indicator. */
export const tabBarHeight = 56;
