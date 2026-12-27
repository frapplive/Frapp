"use client";

import { webLook } from "../look/web";
import { SkeletonLine } from "../skeleton/skeleton.web";
import type { EmptyLineLook } from "./empty-line.look";
import { type EmptyLineProps, NO_WORDS } from "./empty-line.model";

const uiClass = webLook<EmptyLineLook>("empty-line");

/**
 * The empty line: one muted line where the rows would be, and at most one
 * quiet action after it. For what is gone, off, offline or not this person's,
 * a picker with nothing to pick, and one quiet section among others. A page or
 * a list with nothing in it yet is an `EmptyPlace`. Never a card, never a
 * paragraph. Inside a Group it reads as the group's only row.
 */
export function EmptyLine({
  line,
  action,
  flush = false,
}: EmptyLineProps & {
  /** What it stands in has an inset, so it adds none. */
  flush?: boolean;
}) {
  return (
    <div
      className={uiClass(
        "frame",
        {},
        flush ? undefined : "fr:px-control-inset",
      )}
    >
      {line === null ? <SkeletonLine /> : null}
      <p className={uiClass("line", {}, "fr:wrap-anywhere")}>
        {line ?? NO_WORDS}
      </p>
      {line === null ? null : action}
    </div>
  );
}
