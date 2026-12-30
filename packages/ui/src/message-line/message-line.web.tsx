"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { MessageLineLook } from "./message-line.look";
import type { MessageLineAction, MessageLineProps } from "./message-line.model";
import { Link } from "../page-move/page-move.web";

/** One that goes to an address. */
type Goes = { label: string; track?: string; href: string };

const uiClass = webLook<MessageLineLook>("message-line");

const ACTION_CLASS = `fr:text-left ${FOCUS_CLASS} ${REACH_CLASS}`;
const BUTTON_CLASS = `fr:cursor-pointer ${ACTION_CLASS}`;
const LIVE = { hover: "line", press: "down" } as const;

/** One line under a message: what it says, and what can be done about it. */
export function MessageLine({
  symbol,
  symbolInk,
  ink,
  says,
  spoken,
  actions = [],
  dismiss,
  own = false,
}: MessageLineProps<MessageLineAction | Goes>) {
  return (
    <div className={uiClass("row", { side: own ? "own" : undefined })}>
      {symbol || says ? (
        <span className={uiClass("said", { symbol: symbolInk })}>
          {symbol ? <Symbol name={symbol} size="small" /> : null}
          {says ? (
            <span className={uiClass("words", { ink })}>{says}</span>
          ) : null}
          {spoken ? <span className="fr:sr-only">{spoken}</span> : null}
        </span>
      ) : null}
      {actions.map((action) => (
        <LineAction key={action.label} {...action} />
      ))}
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

/** The few words that do something about a line, as one press. */
export function LineAction(action: MessageLineAction | Goes) {
  const { label, track = label } = action;
  const words = <span className={uiClass("label")}>{label}</span>;
  if ("href" in action)
    return (
      <Link
        {...pressAttributes(track)}
        href={action.href}
        className={uiClass("action", LIVE, ACTION_CLASS)}
      >
        {words}
      </Link>
    );
  const { pending = false, danger = false, onPress } = action;
  const live = pending ? ({ off: "yes" } as const) : LIVE;
  const tone = danger ? "danger" : undefined;
  return (
    <button
      {...pressAttributes(track, pending ? "busy" : undefined)}
      type="button"
      aria-disabled={pending ? true : undefined}
      aria-busy={pending ? true : undefined}
      onClick={pending ? undefined : onPress}
      className={uiClass("action", { ...live, tone }, BUTTON_CLASS)}
    >
      {words}
    </button>
  );
}
