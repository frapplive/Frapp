"use client";

import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { MessageNoticeLook } from "./message-notice.look";
import { type MessageNoticeProps, noticePicks } from "./message-notice.model";

const uiClass = webLook<MessageNoticeLook>("message-notice");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_CLASS} ${REACH_CLASS}`;

/** One line about the conversation, over the top of its messages. */
export function MessageNotice({
  title,
  says,
  goes,
  end,
  dismiss,
  ...is
}: MessageNoticeProps) {
  const { symbol, frame, said } = noticePicks({ ...is, goes, dismiss });
  const line = (
    <>
      {symbol ? (
        <span className={uiClass("sign", said)}>
          <Symbol name={symbol} size="small" />
        </span>
      ) : null}
      <span className={uiClass("words", {}, goes ? "fr:truncate" : undefined)}>
        {title ? (
          <>
            <span className={uiClass("title", said)}>{title}</span>{" "}
          </>
        ) : null}
        <EmojiText text={says} />
      </span>
    </>
  );
  return (
    <div className={uiClass("frame", frame)}>
      {goes ? (
        <button
          {...pressAttributes(goes.track ?? goes.label)}
          type="button"
          aria-label={goes.label}
          onClick={goes.onPress}
          className={uiClass(
            "goes",
            { hover: "fill", press: "fill" },
            PRESS_CLASS,
          )}
        >
          {line}
          <Symbol name="arrowUp" size="small" className="fr:text-text" />
        </button>
      ) : (
        line
      )}
      {end}
      {dismiss ? (
        <IconButton
          symbol="close"
          size="small"
          label={dismiss.label}
          onClick={dismiss.onPress}
        />
      ) : null}
    </div>
  );
}
