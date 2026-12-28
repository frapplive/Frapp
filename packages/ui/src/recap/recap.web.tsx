"use client";

import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { FoldLine } from "../fold-line/fold-line.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntry } from "../menu/menu.web";
import { pressAttributes } from "../press-name/press-name.web";
import { SkeletonWords } from "../skeleton/skeleton.web";
import { Symbol } from "../symbol/symbol.web";
import { UnreadCount } from "../unread/unread.web";
import type { RecapLook } from "./recap.look";
import {
  LOADING_LINES,
  linePicks,
  mentionsSaid,
  type RecapFootProps,
  type RecapLineProps,
  type RecapLoadingProps,
  type RecapProps,
} from "./recap.model";

const uiClass = webLook<RecapLook>("recap");
const LINE_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_INSIDE_CLASS}`;

/** What happened while they were away, over what is there now. */
export function Recap({ small, title, since, close, children }: RecapProps) {
  const size = small ? "small" : undefined;
  return (
    <section aria-label={title} className={uiClass("card")}>
      <div className={uiClass("head", { size })}>
        <div className={uiClass("named", { size })}>
          <p className={uiClass("title", { size })}>{title}</p>
          <p className={uiClass("quiet", { size }, "fr:truncate")}>{since}</p>
        </div>
        <IconButton
          symbol="close"
          size="small"
          label={close.label}
          word={close.word}
          onClick={close.onPress}
        />
      </div>
      {children}
    </section>
  );
}

/** One thing that happened. A press opens it, and a right click its menu. */
export function RecapLine({
  symbol,
  says,
  from,
  channel,
  track,
  menu,
  onPress,
  ...props
}: RecapLineProps<MenuEntry>) {
  const { size, ink, says: named } = linePicks({ ...props, channel });
  const line = (
    <button
      {...pressAttributes(track)}
      type="button"
      onClick={onPress}
      className={uiClass(
        "line",
        { size, hover: "fill", open: "fill" },
        LINE_CLASS,
      )}
    >
      <span className={uiClass("symbol", { size, ink })}>
        <Symbol name={symbol} size="small" />
      </span>
      <span className={uiClass("words")}>
        <span
          className={uiClass(
            "says",
            { size, says: named },
            channel ? "fr:truncate" : "fr:wrap-break-word",
          )}
        >
          <EmojiText text={says} />
        </span>
        {from ? (
          <span className={uiClass("quiet", { size }, "fr:truncate")}>
            <EmojiText text={from} />
          </span>
        ) : null}
      </span>
      {channel?.mentions ? (
        <span className={uiClass("count")}>
          <UnreadCount count={channel.mentions} />
          <span className="fr:sr-only">{mentionsSaid(channel)}</span>
        </span>
      ) : null}
    </button>
  );
  return menu?.length ? (
    <ContextMenu entries={menu} label={says}>
      {line}
    </ContextMenu>
  ) : (
    line
  );
}

/** What shows the rest of the lines, and who wrote them. */
export function RecapFoot({ small, more, whose }: RecapFootProps) {
  const size = small ? "small" : undefined;
  return (
    <div className={uiClass("foot", { size })}>
      <div className={uiClass("more")}>
        {more ? <FoldLine {...more} small={small} /> : null}
      </div>
      <p className={uiClass("whose")}>{whose}</p>
    </div>
  );
}

/**
 * The card's lines at the size they will take, so nothing under it moves when
 * they land. Not the kit's `Skeleton`: that holds the page as not ready, and
 * what is under the card is there to use the whole time.
 */
export function RecapLoading({ small, label }: RecapLoadingProps) {
  const size = small ? "small" : undefined;
  const role = small ? "label" : "body";
  return (
    <div role="status" aria-label={label} aria-busy="true">
      {LOADING_LINES.map((at) => (
        <div key={at} aria-hidden="true" className={uiClass("line", { size })}>
          <span className={uiClass("symbol", { size })}>
            <span className={uiClass("mark")} />
          </span>
          <span className={uiClass("words")}>
            <SkeletonWords size={role} width="full" />
            <SkeletonWords size={role} width="medium" />
            <span className={uiClass("blank", { size })} />
          </span>
        </div>
      ))}
    </div>
  );
}
