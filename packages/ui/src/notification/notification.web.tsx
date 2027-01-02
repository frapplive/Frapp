"use client";

import { SUGGESTION_WORDS } from "@repo/validation";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import { UnreadDot } from "../unread/unread.web";
import type { NotificationLook } from "./notification.look";
import {
  NOTIFICATION_TRACK,
  notificationPicks,
  type NotificationProps,
} from "./notification.model";

const uiClass = webLook<NotificationLook>("notification");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_INSIDE_CLASS}`;

/** Whose it is: a person, wearing its kind; its own symbol; or Frapp's mark. */
function Whose({
  item: { person, badge, symbol },
  crest,
}: Pick<NotificationProps, "item" | "crest">) {
  if (person) {
    return (
      <Face
        {...person}
        size="medium"
        badge={
          badge &&
          ("mark" in badge ? (
            badge.mark
          ) : (
            <Symbol name={badge.symbol} size="badge" />
          ))
        }
        on="float"
      />
    );
  }
  if (symbol) {
    return <Face name={null} shape="notice" size="medium" symbol={symbol} />;
  }
  return (
    <Face
      name={SUGGESTION_WORDS.frapp}
      src={crest}
      shape="thing"
      size="medium"
      gold
    />
  );
}

/** One notification in the bell's panel. */
export function Notification({ item, crest, onPress }: NotificationProps) {
  const { title, around, body, time, unread, label } = item;
  const picks = notificationPicks(item);
  const drawn = (
    <>
      <span className={uiClass("dot")}>{unread ? <UnreadDot /> : null}</span>
      <Whose item={item} crest={crest} />
      <span className={uiClass("words")}>
        <span
          className={uiClass("title", {}, "fr:line-clamp-2 fr:break-words")}
        >
          {around ? (
            <>
              <EmojiText text={around.before} />
              <b className={uiClass("name")}>
                <EmojiText text={around.name} />
              </b>
              <EmojiText text={around.after} />
            </>
          ) : (
            <EmojiText text={title} />
          )}
        </span>
        {body ? (
          <span className={uiClass("body", {}, "fr:truncate")}>
            <EmojiText text={body} />
          </span>
        ) : null}
      </span>
      {time ? <span className={uiClass("time", picks)}>{time}</span> : null}
    </>
  );
  return onPress ? (
    <button
      {...pressAttributes(NOTIFICATION_TRACK)}
      type="button"
      aria-label={label}
      onClick={onPress}
      className={uiClass("row", { ...picks, hover: "fill" }, PRESS_CLASS)}
    >
      {drawn}
    </button>
  ) : (
    <div className={uiClass("row", picks)}>
      <span className="fr:sr-only">{label}</span>
      <span aria-hidden="true" className="fr:contents">
        {drawn}
      </span>
    </div>
  );
}
