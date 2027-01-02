"use client";

import type { ComponentProps, ReactNode } from "react";
import { pressAttributes } from "@repo/ui/web/press-name";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { Row } from "@repo/ui/web/row";
import { useOpenPerson, type PersonToOpen } from "../shell/box";

/**
 * Someone on an event, a task, minutes or a council's officers, in their own
 * row: a press on it opens their card beside them, as a name in a
 * conversation does. What is at the row's end keeps its own press.
 */
export function PersonRow({
  userId,
  chapterId,
  known,
  ...row
}: {
  userId: string;
  /** Their chapter, where that isn't the one that is open. */
  chapterId?: string;
  /** What the list says of them already, for a card that may say no more. */
  known?: PersonToOpen["known"];
} & Omit<
  ComponentProps<typeof Row>,
  "href" | "at" | "newTab" | "onOpen" | "track"
>) {
  const openPerson = useOpenPerson();
  return (
    <Row
      {...row}
      track="person: card"
      onOpen={({ currentTarget }) =>
        openPerson({
          userId,
          chapterId,
          known,
          anchor:
            currentTarget.closest<HTMLElement>('[role="listitem"]') ??
            currentTarget,
          // Under the row, since a row spans its pane.
          side: "bottom",
        })
      }
    />
  );
}

/** The same for a face or a name that stands by itself. */
export function PersonPress({
  userId,
  name,
  children,
}: {
  userId: string;
  /** Who it is, for a reader that can't see the face. */
  name: string | null;
  children: ReactNode;
}) {
  const openPerson = useOpenPerson();
  return (
    <button
      type="button"
      {...pressAttributes("person: card")}
      aria-label={name ?? undefined}
      onClick={({ currentTarget }) =>
        openPerson({ userId, anchor: currentTarget, side: "right" })
      }
      className={PART_PRESS_CLASS}
    >
      {children}
    </button>
  );
}
