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
 * The house of rooms drawn as a picture (the bid email's, `N-BidStates`):
 * its geometry (the `house` tokens) and its colours (the `house…` entries
 * of `color`, plus the default chapter colour for a chapter with none).
 */
export const HOUSE_PICTURE = {
  geometry: {
    room: 32,
    roomGap: 5,
    roomRadius: 9,
    bodyPad: 12,
    bodyRadius: 16,
    floorWidthMin: 5,
    roofHeight: 84,
    roofOverhang: 14,
    chimneyWidth: 20,
    chimneyHeight: 34,
    gable: 40,
    doorRadius: 12,
    labelGap: 10,
    labelWidth: 80,
    dash: 4,
  },
  /** The face in a room (`size.faceSmall`) and the mark's corner (`radius.tile`). */
  face: 24,
  tileRadius: 10,
  /** `type.caption` (floor names, initials) and `type.body` (the mark), in px. */
  captionSize: 11,
  bodySize: 15,
  colors: {
    ground: "#0b0a0d",
    pane: "#141317",
    fillActive: "rgba(255, 255, 255, 0.1)",
    textMuted: "rgba(255, 255, 255, 0.66)",
    textOff: "rgba(255, 255, 255, 0.34)",
    houseLitCore: "#5a4a36",
    houseLit: "#2a241d",
    houseLitEdge: "rgba(255, 226, 180, 0.28)",
    houseGlow: "rgba(255, 196, 120, 0.16)",
    houseDark: "#0c0b10",
    houseDarkEdge: "rgba(255, 255, 255, 0.05)",
    houseEdge: "rgba(255, 255, 255, 0.12)",
    houseRoofEdge: "rgba(255, 255, 255, 0.14)",
    houseDoorTop: "#4a3d2c",
    houseDoorBottom: "#2c241b",
    houseDoorEdge: "rgba(255, 226, 180, 0.22)",
    houseBlueprint: "rgba(255, 255, 255, 0.3)",
    /** `accent.primary` and `accent.onPrimary`: a chapter with no colour of its own. */
    accentPrimary: "#ddb844",
    accentOnPrimary: "#292109",
  },
} as const;
