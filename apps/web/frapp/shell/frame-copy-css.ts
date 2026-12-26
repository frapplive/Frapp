import type { ShapeSetName } from "@repo/theme/tokens";
import {
  FRAME_ATTRIBUTE,
  FRAME_ROW_ATTRIBUTE,
} from "@/lib/shell-cache/frame-copy";
import { shapeCss } from "../shape";
import { COUNCIL_ROWS, FRAME_ROWS } from "./sidebar-look";

const FRAME = `[${FRAME_ATTRIBUTE}]`;
const row = (key: string) => `${FRAME} [${FRAME_ROW_ATTRIBUTE}="${key}"]`;

/**
 * The frame everyone gets before this browser has kept a copy, or with one
 * an older build kept, which doesn't name the rows added since: a council's
 * own rows are drawn only when the copy says so.
 */
export const FRAME_DEFAULT_CSS = `${COUNCIL_ROWS.map(
  ({ key }) => `[${FRAME_ROW_ATTRIBUTE}="${key}"]`,
).join(",")}{display:none}`;

/**
 * The frame is shown whole or not at all. A browser may paint a page it is
 * still reading, and half a frame's rows move as the rest arrives: a
 * conversation's bars climb as more come in under them.
 */
export const FRAME_WAITS_CSS = `${FRAME}{visibility:hidden}`;
/** At the frame's own end, so it applies once all of it has been read. */
export const FRAME_WHOLE_CSS = `${FRAME}{visibility:visible}`;

/** The frame as this member's shell looks: what `keepFrameCopy` keeps. */
export function frameCopyCss({
  accent,
  shape,
  rows,
}: {
  /** The chapter's palette, as `Window` takes it. */
  accent: Readonly<Record<string, string>> | null;
  shape: ShapeSetName;
  /** The keys of the sidebar rows the member has. */
  rows: ReadonlySet<string>;
}): string {
  const colours = Object.entries(accent ?? {})
    .map(([name, value]) => `${name}:${value};`)
    .join("");
  return [
    colours ? `${FRAME}{${colours}}` : "",
    shapeCss(shape, FRAME),
    // `revert-layer` hands the row back to its own class, in the
    // stylesheet's layer, over the default above.
    ...FRAME_ROWS.map((key) =>
      rows.has(key)
        ? `${row(key)}{display:revert-layer}`
        : `${row(key)}{display:none}`,
    ),
  ].join("");
}
