import { webLook } from "../look/web";
import type { FloatLook } from "./float.look";

const uiClass = webLook<FloatLook>("float");

const PANEL_CLASS = "fr:font-sans fr:text-label fr:text-text fr:outline-none";

/**
 * What a floating panel wears. Its layer is not in it: a float opened inside a
 * dialog draws above that (`useFloatLayerClass`). One that `holds` rows gives
 * them the room their rounded ends need.
 */
export const floatPanelClass = (
  place: string,
  { holds }: { holds?: "rows" } = {},
) => uiClass("panel", { holds, casts: "page" }, `${PANEL_CLASS} ${place}`);

/**
 * A float never runs past the window: it is no taller than the room Radix
 * measures between its trigger and the window's edge (less `float.edge`),
 * and scrolls past that. A popover whose list can give way (the finder)
 * shrinks its list first, so its search and Done stay in view (2026-12-17:
 * a long finder opened above its chip ran off the window's top). Its own
 * scroll stops at its ends rather than carrying on into the page under it.
 */
export const FLOAT_ROOM_CLASS =
  "fr:max-h-float-room fr:overflow-y-auto fr:overscroll-contain";

/** How a floating layer arrives: a short fade, cut for reduced motion. */
export const FLOAT_ENTER_CLASS =
  "fr:transition-opacity fr:duration-micro fr:starting:opacity-hidden fr:motion-reduce:transition-none";
