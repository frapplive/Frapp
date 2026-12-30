"use client";

import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { DoneLinkLook } from "./done-link.look";
import type { DoneLinkProps } from "./done-link.model";
import { Link } from "../page-move/page-move.web";

const uiClass = webLook<DoneLinkLook>("done-link");
/** Its press has room round the words, which stand at the card's inset. */
const PLACE_CLASS = `fr:-ml-2 fr:no-underline fr:transition-colors ${FOCUS_CLASS}`;

/** What was done with a thing, and the way to where it went. */
export function DoneLink({ label, href }: DoneLinkProps & { href: string }) {
  return (
    <Link
      {...pressAttributes(label)}
      href={href}
      className={uiClass("frame", { hover: "fill" }, PLACE_CLASS)}
    >
      <span className={uiClass("check")}>
        <Symbol name="check" size="small" />
      </span>
      <span className={uiClass("words")}>{label}</span>
    </Link>
  );
}
