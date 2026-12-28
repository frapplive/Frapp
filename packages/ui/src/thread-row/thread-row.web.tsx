"use client";

import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { UnreadDot } from "../unread/unread.web";
import type { ThreadRowLook } from "./thread-row.look";
import { THREAD_ROW_TRACK, type ThreadRowProps } from "./thread-row.model";

const uiClass = webLook<ThreadRowLook>("thread-row");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_INSIDE_CLASS}`;

/** A thread under the row it belongs to, in a list. */
export function ThreadRow({
  title,
  label,
  track = THREAD_ROW_TRACK,
  from: under = "channel",
  last,
  state,
  shown,
  onClick,
}: ThreadRowProps & {
  /** It is what the page shows, or what the panel beside the page does. */
  shown?: "page" | "panel";
  onClick: () => void;
}) {
  const from = under === "face" ? under : undefined;
  const is = shown === "page" ? "current" : shown === "panel" ? "held" : state;
  return (
    <li className="fr:shrink-0">
      <button
        {...pressAttributes(track)}
        type="button"
        aria-label={label}
        aria-current={shown === "panel" ? "true" : shown}
        // New replies out of sight bring the list's unread pills.
        data-unread={is === "unread" ? "true" : undefined}
        onClick={onClick}
        className={uiClass(
          "frame",
          { from, is, hover: shown ? undefined : "fill" },
          PRESS_CLASS,
        )}
      >
        <span aria-hidden="true" className={uiClass("elbow", { from })} />
        {last ? null : (
          <span aria-hidden="true" className={uiClass("trunk", { from })} />
        )}
        <span className={uiClass("title", { is }, "fr:truncate")}>
          <EmojiText text={title} />
        </span>
        {is === "unread" ? (
          <span className="fr:mr-1.5">
            <UnreadDot />
          </span>
        ) : null}
      </button>
    </li>
  );
}
