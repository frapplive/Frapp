/**
 * The new look, as an email has to carry it (Cutover 4.8, #6566). A mail app
 * reads no stylesheet variables and no fonts of ours, so the API's email
 * layout and the bid email's picture of the house take fixed values from
 * here. Each value that the app also draws is a copy of a token in
 * `@repo/theme/tokens`, and `packages/theme/src/email-look.spec.ts` holds
 * every copy equal to its token, so a token change that isn't carried here
 * fails a test rather than drifting.
 *
 * Here rather than in the theme because the API can import this package
 * (`@repo/validation` is built to `dist` for it) and can't import the theme,
 * which is source only.
 */

/**
 * The email in the app's dark look, for a mail app that honours
 * `prefers-color-scheme: dark` (Apple Mail, iOS Mail). Copies of `color` and
 * `accent` tokens, by the token's name.
 */
export const EMAIL_DARK = {
  ground: "#0b0a0d",
  pane: "#141317",
  line: "rgba(255, 255, 255, 0.09)",
  text: "#f5f5f5",
  textMuted: "rgba(255, 255, 255, 0.66)",
  textFaint: "rgba(255, 255, 255, 0.52)",
} as const;

/**
 * The email in daylight: what Gmail and Outlook show, light or dark, since
 * neither reads the dark block. The app has no light look yet (dark only
 * until after the beta, Paul 2026-11-30), so these are the email's own and
 * pinned to nothing. They are chosen to come out readable when Gmail's or
 * Outlook's dark mode inverts them: no colour carries meaning, and the text
 * sits at 4.5:1 or better on the pane either way.
 */
export const EMAIL_LIGHT = {
  ground: "#f4f3f6",
  pane: "#ffffff",
  line: "#e4e2ea",
  text: "#1b1a22",
  textMuted: "#5d5a6b",
  textFaint: "#6b6878",
} as const;

/**
 * Frapp's own gold, for the house in the bid email of a chapter with no
 * colour of its own: copies of `accent.primary` and `accent.onPrimary`.
 */
export const EMAIL_ACCENT = {
  primary: "#ddb844",
  onPrimary: "#292109",
} as const;
