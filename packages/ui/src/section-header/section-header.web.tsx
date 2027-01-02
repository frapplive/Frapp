"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import { UnreadCount } from "../unread/unread.web";
import type { SectionHeaderLook } from "./section-header.look";
import { FOLD_TRACK, type SectionHeaderProps } from "./section-header.model";

const uiClass = webLook<SectionHeaderLook>("section-header");

/** A long count gives way, never a word of the title. */
const NAME_CLASS = "fr:min-w-min";
const FOLD_CLASS = `fr:cursor-pointer fr:rounded-chip ${FOCUS_CLASS} ${REACH_CLASS}`;

/**
 * A section's title over its rows, with a quieter count after it and at most
 * one quiet action at the far edge.
 */
export function SectionHeader({
  title,
  size = "label",
  count,
  countTone,
  add,
  action,
  folded = false,
  onFoldedChange,
  track = FOLD_TRACK,
}: SectionHeaderProps) {
  const label = size === "label" ? size : undefined;
  return (
    <div className={uiClass("frame")}>
      <div className={uiClass("head")}>
        {onFoldedChange ? (
          <h2 className="fr:group/fold fr:m-0">
            <button
              {...pressAttributes(track)}
              type="button"
              aria-expanded={!folded}
              onClick={() => onFoldedChange(!folded)}
              className={uiClass("name", {}, FOLD_CLASS)}
            >
              <span
                className={uiClass(
                  "title",
                  { size: label },
                  "fr:text-left fr:group-hover/fold:text-text",
                )}
              >
                {title}
              </span>
              <Symbol name={folded ? "open" : "expand"} size="small" />
            </button>
          </h2>
        ) : (
          <div className={uiClass("name", {}, NAME_CLASS)}>
            <h2 className={uiClass("title", { size: label })}>{title}</h2>
          </div>
        )}
        {count === undefined ? null : countTone === "unread" ? (
          <UnreadCount count={Number(count)} />
        ) : (
          <span className={uiClass("count", { tone: countTone })}>{count}</span>
        )}
        {add}
      </div>
      {action ? (
        <div className="fr:ml-auto fr:flex fr:max-w-full fr:min-w-0">
          {action}
        </div>
      ) : null}
    </div>
  );
}
