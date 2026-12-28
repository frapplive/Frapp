import type { ComponentPropsWithRef } from "react";
import { webLook } from "../look/web";
import type { GroupLook } from "./group.look";

const uiClass = webLook<GroupLook>("group");

/**
 * A group: rows on one raised, edged surface, ruled apart by a line. A list
 * is rows in a group, never a card around every row.
 *
 * It never shrinks. A pane's body is a flex column that scrolls, and the
 * group clips its rows to round its corners, so a group that could shrink
 * was squeezed to the pane's height and its rows cut off with nothing left
 * to scroll (the Directory, 12-17).
 */
export function Group({
  className = "",
  ...props
}: ComponentPropsWithRef<"div">) {
  return (
    <div role="list" className={uiClass("group", {}, className)} {...props} />
  );
}
