import type { ComponentProps } from "react";
import { Feather } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { GIF_GLYPH } from "@repo/chat-core/gif-layout";
import { color, size, text } from "../theme";

/**
 * The new Frapp's line symbols on the phone, named for what they mean, so a
 * meaning has one glyph everywhere and the set can change in this one file.
 *
 * The glyphs are Feather's, the line set already in the phone's
 * dependencies. Web's new tree draws Lucide, which grew out of Feather, so
 * the two apps draw the same shapes under these names (P6.2).
 *
 * The exceptions are drawn here, on the same 24 grid, where Feather has no
 * glyph for the meaning: `filter`, three lines each shorter than the last
 * (web's Lucide `list-filter`; Feather's `filter` is a funnel, #6681);
 * `gif`, the letters in a frame, web's own GIF symbol, as no picture says
 * "GIF" (R6Composer); and `starred`, the star filled in its tint, as web
 * fills a kept GIF's star (Feather's lines can't be filled); and
 * `announcement`, web's Lucide megaphone, as Feather has none (#6672); and
 * `grip`, `indent` and `outdent`, web's Lucide grip and indent marks, for
 * a list put in order (#7283); and `ask` and `thinkHarder`, web's Lucide
 * sparkle and lightbulb, for Frapp Intelligence (3E5, #7366); and
 * `history`, web's Lucide history mark, for Ask's History (#7369).
 */
const GLYPH = {
  back: "chevron-left",
  close: "x",
  more: "more-horizontal",
  plus: "plus",
  search: "search",
  notifications: "bell",
  open: "chevron-right",
  /**
   * Picks a row up to move it, at the row's end: Arrange channels (#7696;
   * Paul picked the drawn handle, 2026-12-11). Other lists draw `grip`.
   */
  handle: "menu",
  expand: "chevron-down",
  check: "check",
  /**
   * Unread only, in the channel list's filters. Web draws its unread dot
   * there; Feather's ring is the nearest glyph (#6980).
   */
  unread: "circle",
  /** Leaves the app: a link that opens somewhere else. */
  opens: "arrow-up-right",

  chat: "message-circle",
  calendar: "calendar",
  messages: "send",
  profile: "user",
  channel: "hash",
  people: "users",
  folder: "folder",
  settings: "settings",
  news: "gift",
  leave: "log-out",

  event: "calendar",
  task: "check-circle",
  message: "send",
  hours: "clock",
  upload: "upload",
  minutes: "file-text",
  document: "file-text",
  /** A file sent in a message (web's Lucide `paperclip`). */
  attachment: "paperclip",
  photo: "image",
  poll: "bar-chart-2",
  invite: "user-plus",
  study: "book-open",
  checkIn: "check-square",
  billing: "credit-card",
  points: "award",
  /**
   * Points a Frapp Intelligence chat gave, on its History row (#7369;
   * R11Phones' History draws a star where the rest of the app draws points'
   * award, and web's row draws Lucide's star).
   */
  gavePoints: "star",
  /** Star a file or a folder for yourself; `starred` once it is. */
  star: "star",
  /** A clean-up of a list's names (web's Lucide `wrench`). */
  tool: "tool",
  /** Disconnect a linked service (web's Lucide `unplug`; Feather has none). */
  disconnect: "power",
  activity: "activity",
  reports: "bar-chart-2",

  edit: "edit-2",
  compose: "edit",
  camera: "camera",
  /** Dictation in the composer (#7628). */
  mic: "mic",
  reply: "corner-up-left",
  forward: "corner-up-right",
  copy: "copy",
  link: "link",
  remind: "clock",
  pin: "map-pin",
  save: "bookmark",
  markUnread: "mail",
  /** An email address: a sign-in by email and password. */
  email: "mail",
  thread: "message-square",
  /** A video link's play button (web's Lucide `play`). */
  play: "play",
  /** Pause what is playing (a kept recording's play row, #7569). */
  pause: "pause",
  react: "smile",

  // The emoji picker's sections (web's are Lucide's of the same meaning).
  frequent: "clock",
  smileys: "smile",
  person: "user",
  nature: "feather",
  food: "coffee",
  travel: "navigation",
  activities: "dribbble",
  objects: "package",
  symbols: "heart",
  flags: "flag",
  /** Your own list's order, not a message's pin (web's `list-start`, `list-x`). */
  pinToTop: "chevrons-up",
  unpinFromTop: "chevrons-down",
  /** One place up or down a list: a role's or tier's Move up and Move down (web's Lucide arrows). */
  arrowUp: "arrow-up",
  arrowDown: "arrow-down",
  /** A role's Move to and each tier it can go to (web's Lucide Layers). */
  tier: "layers",
  /** View as a role (web's Lucide `eye`). */
  viewAs: "eye",
  /** A role's Custom color (web's Lucide `droplet`). */
  customTint: "droplet",
  /** A conversation leaves your own list; nothing is deleted. */
  hide: "eye-off",
  report: "flag",
  /** A card closed to answers before its deadline (web's Lucide `lock`). */
  lock: "lock",
  /**
   * Open to the whole chapter, where a limited list wears `lock` (#7891):
   * a folder, a set of minutes (web's Lucide `globe`).
   */
  everyone: "globe",
  delete: "trash-2",
  retry: "refresh-cw",
  /** Restart into a downloaded update; web's Restart to update draws Lucide's `RotateCw`. */
  restart: "rotate-cw",

  /** Put off to a later meeting (web's Lucide `circle-pause`). */
  tabled: "pause-circle",
  /** Resources (3C3): a file's kinds, and its menu's rows (R4Phones2). */
  sheet: "grid",
  slides: "monitor",
  // A web-only fact (#7899): the screen it happens on.
  web: "monitor",
  newFolder: "folder-plus",
  drive: "triangle",
  share: "share",
  details: "info",

  done: "check-circle",
  waiting: "clock",
  excused: "minus-circle",
  absent: "x-circle",
  problem: "alert-circle",

  /** Frapp Intelligence (3E5, #7366): what it read, and its answer's row. */
  attendance: "user-check",
  thinking: "loader",
  send: "arrow-up",
  thumbsUp: "thumbs-up",
  thumbsDown: "thumbs-down",
  download: "download",
  unavailable: "minus-circle",
} as const satisfies Record<string, ComponentProps<typeof Feather>["name"]>;

/** Feather's line weight, which the drawn symbols keep unless they say. */
const STROKE = 2;

/**
 * The symbols drawn here rather than taken from Feather, each on a 24 grid:
 * its path, its line weight, and whether it is filled in its tint.
 */
const DRAWN: Record<
  | "filter"
  | "gif"
  | "starred"
  | "announcement"
  | "grip"
  | "indent"
  | "outdent"
  | "ask"
  | "thinkHarder"
  | "history",
  { d: string; stroke: number; filled: boolean }
> = {
  /**
   * Frapp Intelligence: web's Lucide sparkle, as Feather has none (3E5,
   * #7366; it was Feather's `zap` until the family's stage drew it).
   */
  ask: {
    d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z",
    stroke: STROKE,
    filled: false,
  },
  /** An answer's Think harder: web's Lucide lightbulb, as Feather has none. */
  thinkHarder: {
    d: "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4",
    stroke: STROKE,
    filled: false,
  },
  /** Web's Lucide grip: six dots, what a row is dragged by (#7283). */
  /** Ask's History (#7369): web's Lucide `History`, as Feather has none. */
  history: {
    d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2",
    stroke: STROKE,
    filled: false,
  },
  grip: {
    d: "M8 5a1 1 0 1 0 2 0a1 1 0 1 0-2 0M14 5a1 1 0 1 0 2 0a1 1 0 1 0-2 0M8 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M14 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M8 19a1 1 0 1 0 2 0a1 1 0 1 0-2 0M14 19a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
    stroke: STROKE,
    filled: true,
  },
  /** Web's Lucide indent: in under the row above (#7283). */
  indent: {
    d: "M3 8l4 4-4 4M21 12H11M21 6H11M21 18H11",
    stroke: STROKE,
    filled: false,
  },
  /** Web's Lucide outdent: back out a level. */
  outdent: {
    d: "M7 8l-4 4 4 4M21 12H11M21 6H11M21 18H11",
    stroke: STROKE,
    filled: false,
  },
  /** The boards' Filter: three lines, each shorter than the last. */
  filter: { d: "M4 7h16M7 12h10M10 17h4", stroke: STROKE, filled: false },
  /** Web's GIF symbol, the one shape both apps draw, at its own weight. */
  gif: {
    d: GIF_GLYPH.paths.join(""),
    stroke: GIF_GLYPH.strokeWidth,
    filled: false,
  },
  /** Feather's star, filled: a GIF kept among your favorites. */
  starred: {
    d: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
    stroke: STROKE,
    filled: true,
  },
  /** Web's Lucide megaphone: an announcement. */
  announcement: {
    d: "M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14M8 6v8",
    stroke: STROKE,
    filled: false,
  },
};

type DrawnName = keyof typeof DRAWN;

export type SymbolName = keyof typeof GLYPH | DrawnName;

const isDrawn = (name: SymbolName): name is DrawnName => name in DRAWN;

const SIZE = {
  /** Inside a face's corner badge: its caption type's size, as web's `1em`. */
  badge: text("caption").fontSize,
  small: size.iconSmall,
  regular: size.icon,
  large: size.iconLarge,
} as const;

/**
 * One symbol. Decorative by default: the control or the row it sits in
 * carries the words, so a screen reader skips the glyph.
 */
export function Symbol({
  name,
  size: step = "regular",
  tint = color.text,
}: {
  name: SymbolName;
  size?: keyof typeof SIZE;
  /** A colour token; the text colour when not given. */
  tint?: string;
}) {
  if (isDrawn(name)) {
    const { d, stroke, filled } = DRAWN[name];
    return (
      <Svg
        width={SIZE[step]}
        height={SIZE[step]}
        viewBox="0 0 24 24"
        fill="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Path
          d={d}
          stroke={tint}
          fill={filled ? tint : "none"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Feather
      name={GLYPH[name]}
      size={SIZE[step]}
      color={tint}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
