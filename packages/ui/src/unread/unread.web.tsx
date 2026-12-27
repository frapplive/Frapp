import { webLook } from "../look/web";
import type { UnreadLook } from "./unread.look";
import { unreadLabel, type UnreadCountProps } from "./unread.model";

const uiClass = webLook<UnreadLook>("unread");

/**
 * Something new, with no number to give. The row says it in words, so this is
 * for the eye.
 */
export function UnreadDot() {
  return <span aria-hidden="true" className={uiClass("dot")} />;
}

/** How many things there address someone. For the eye, as the dot. */
export function UnreadCount({ count, size = "small" }: UnreadCountProps) {
  const label = unreadLabel(count);
  if (label === null) return null;
  const step = size === "base" ? ({ size } as const) : {};
  return (
    <span aria-hidden="true" className={uiClass("count", step)}>
      <span className={uiClass("figure", {}, "fr:tabular-nums")}>{label}</span>
    </span>
  );
}
