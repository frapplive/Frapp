"use client";

import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntries } from "../menu/menu.web";
import { pressAttributes } from "../press-name/press-name.web";
import { ReadMark } from "../read-mark/read-mark.web";
import { UnreadDot } from "../unread/unread.web";
import type { ConversationRowLook } from "./conversation-row.look";
import {
  CONVERSATION_ROW_TRACK,
  type ConversationRowProps,
} from "./conversation-row.model";

const uiClass = webLook<ConversationRowLook>("conversation-row");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_CLASS}`;

/** A direct conversation in the list of them. */
export function ConversationRow({
  title,
  face,
  line,
  status,
  unread,
  track = CONVERSATION_ROW_TRACK,
  current = false,
  menu,
  warm,
  onClick,
}: ConversationRowProps & {
  /** It is the one open beside the list. */
  current?: boolean;
  /** Its right click. */
  menu?: MenuEntries;
  /** `warmsAddress` of where a click goes. */
  warm?: { "data-warm": string };
  onClick: () => void;
}) {
  const is = unread ? "unread" : undefined;
  const row = (
    <button
      {...pressAttributes(track)}
      {...warm}
      type="button"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={uiClass(
        "frame",
        {
          by: "pointer",
          at: current ? "current" : undefined,
          hover: current ? undefined : "fill",
        },
        PRESS_CLASS,
      )}
    >
      <Face name={title} {...face} size="medium" />
      <span className={uiClass("main", {}, "fr:relative")}>
        <span className={uiClass("title", { is }, "fr:truncate")}>
          <EmojiText text={title} />
        </span>
        {face?.chapter ? (
          <span className="fr:sr-only">{face.chapter.name}</span>
        ) : null}
        {unread ? <span className="fr:sr-only">{unread}</span> : null}
        {line === null ? null : (
          <span className={uiClass("line")}>
            {status ? <ReadMark status={status} /> : null}
            <span className={uiClass("last", { is }, "fr:truncate")}>
              <EmojiText text={line} />
            </span>
          </span>
        )}
      </span>
      {unread ? <UnreadDot /> : null}
    </button>
  );
  return menu ? <ContextMenu entries={menu}>{row}</ContextMenu> : row;
}
