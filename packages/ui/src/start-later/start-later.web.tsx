"use client";

import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { StartLaterLook } from "./start-later.look";
import { startLaterIs, type StartLaterProps } from "./start-later.model";

const uiClass = webLook<StartLaterLook>("start-later");
/** Its press is taller than its words, which sit close under the button. */
const PLACE_CLASS = `fr:-mt-1 fr:-mb-1.5 fr:rounded-control fr:no-underline ${FOCUS_CLASS}`;

/** A press, or somewhere outside Frapp: a tab of its own, or mail. */
type Goes =
  | { onClick: () => void; href?: undefined }
  | {
      href: string;
      /** Done in the same press, before the browser goes there. */
      onClick?: () => void;
    };

/** The quiet way on, under a step's main button: never a second full one. */
export function Later({
  label,
  lead,
  held = false,
  track = label,
  strong,
  beside = false,
  onClick,
  href,
}: StartLaterProps &
  Goes & {
    /** The words stand beside the house, not under it. */
    beside?: boolean;
  }) {
  const live = held ? undefined : "words";
  const className = uiClass(
    "frame",
    {
      at: beside ? "beside" : undefined,
      is: startLaterIs({ held, strong }),
      hover: live,
      press: live,
    },
    `${PLACE_CLASS} ${held ? "fr:cursor-default" : "fr:cursor-pointer"}`,
  );
  const body = (
    <>
      {lead}
      <span
        className={uiClass("words", {}, "fr:wrap-anywhere fr:tabular-nums")}
      >
        {label}
      </span>
    </>
  );
  if (href !== undefined) {
    return (
      <a
        {...pressAttributes(track)}
        href={href}
        {...(href.startsWith("mailto:")
          ? null
          : { target: "_blank", rel: "noopener noreferrer" })}
        className={className}
        onClick={onClick}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      {...pressAttributes(track, held ? "greyed" : undefined)}
      type="button"
      disabled={held}
      onClick={onClick}
      className={className}
    >
      {body}
    </button>
  );
}
