"use client";

import type { ComponentProps, ComponentPropsWithRef } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { CardPressLook } from "./card-press.look";
import type { CardPressProps } from "./card-press.model";
import { Link, type OpensAt } from "../page-move/page-move.web";

const uiClass = webLook<CardPressLook>("card-press");
const PLACE_CLASS = `fr:w-full fr:cursor-pointer fr:border-0 fr:p-0 fr:text-left fr:text-inherit fr:no-underline fr:transition-opacity fr:aria-disabled:cursor-default ${FOCUS_CLASS}`;
const FILLS_CLASS = `${PLACE_CLASS} fr:h-full`;

/** A press on a part of a card that isn't the whole of it: a face, a status, a chip. */
export const PART_PRESS_CLASS = `fr:max-w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:transition-opacity fr:active:opacity-pressed ${FOCUS_CLASS} ${REACH_CLASS}`;

/** A press on all of a card: a link where it has an `href`, else a button. */
export function CardPress({
  track,
  label,
  corners,
  ring,
  lights = false,
  fills = false,
  href,
  replace,
  at,
  ...rest
}: CardPressProps & {
  href?: string;
  /** It takes this page's place, which Back then never comes to again. */
  replace?: boolean;
  /** Where its link opens, when the press says. */
  at?: OpensAt;
} & Omit<ComponentPropsWithRef<"button">, "className" | "type">) {
  const picks = {
    corners,
    ring,
    hover: lights ? "fill" : undefined,
    press: "down",
  } as const;
  const worn = {
    ...(track ? pressAttributes(track) : undefined),
    "aria-label": label,
    // A row that is the page itself says "page" over this.
    "aria-current": rest["aria-current"] ?? (ring === "current" || undefined),
    className: uiClass("frame", picks, fills ? FILLS_CLASS : PLACE_CLASS),
  };
  return href === undefined ? (
    <button type="button" {...rest} {...worn} />
  ) : (
    <Link
      {...(rest as Omit<ComponentProps<typeof Link>, "href">)}
      href={href}
      replace={replace}
      at={at}
      {...worn}
    />
  );
}

/** A card with nothing to press, read as one thing. */
export function CardRead({
  label,
  corners,
  ring,
  children,
}: Omit<CardPressProps, "track" | "lights" | "fills">) {
  return (
    <div
      role="group"
      aria-label={label}
      className={uiClass("frame", { corners, ring })}
    >
      {children}
    </div>
  );
}
