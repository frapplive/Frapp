"use client";

import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { NoticeStripLook } from "./notice-strip.look";
import {
  noticeBetween,
  noticeStripPicks,
  type NoticeStripProps,
} from "./notice-strip.model";

const uiClass = webLook<NoticeStripLook>("notice-strip");

/** What the app has to say over a page, and what to do about it. */
export function NoticeStrip(props: NoticeStripProps) {
  const { label, symbol, title, line, asks, dismiss, card } = props;
  const { as, says, tone, wash, end } = noticeStripPicks(props);
  const mark = symbol ? (
    <span className={uiClass("symbol", { as, tone })}>
      <Symbol name={symbol} size={card ? "small" : "regular"} />
    </span>
  ) : null;
  const close = dismiss ? (
    <IconButton
      symbol="close"
      size="small"
      label={dismiss.label}
      word={dismiss.word}
      onClick={dismiss.onPress}
    />
  ) : null;
  const buttons = asks ? (
    <div className={uiClass("asks", { as })}>{asks}</div>
  ) : null;
  return (
    <section aria-label={label} className={uiClass("frame", { as, wash })}>
      {card ? (
        <>
          <div className={uiClass("head", { end })}>
            {mark}
            <div className={uiClass("words")}>
              <p className={uiClass("title")}>{title}</p>
              {line ? <p className={uiClass("body")}>{line}</p> : null}
            </div>
            {close}
          </div>
          {buttons}
        </>
      ) : (
        <>
          {mark}
          <p className={uiClass("line", { says })}>
            {title ? <span className={uiClass("name")}>{title}</span> : null}
            {noticeBetween(props)}
            {line}
          </p>
          {buttons}
          {close}
        </>
      )}
    </section>
  );
}
