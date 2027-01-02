"use client";

import type { ComponentProps, ReactNode } from "react";
import { pressAttributes } from "@repo/ui/web/press-name";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { Row } from "@repo/ui/web/row";
import { MemberPopout, useMemberPopout } from "../chat/member-popout";

/**
 * Someone on an event, a task or minutes, in their own row: a press on it
 * opens their card beside them, as a name in a conversation does. What is at
 * the row's end keeps its own press.
 */
export function PersonRow({
  userId,
  ...row
}: { userId: string } & Omit<
  ComponentProps<typeof Row>,
  "href" | "at" | "newTab" | "onOpen" | "track"
>) {
  const { target, open, close } = useMemberPopout();
  return (
    <>
      <Row
        {...row}
        track="person: card"
        onOpen={({ currentTarget }) =>
          open({
            userId,
            anchor:
              currentTarget.closest<HTMLElement>('[role="listitem"]') ??
              currentTarget,
            // Under the row's end, since a row spans its pane.
            side: "bottom",
          })
        }
      />
      <MemberPopout target={target} onClose={close} />
    </>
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
  const { target, open, close } = useMemberPopout();
  return (
    <>
      <button
        type="button"
        {...pressAttributes("person: card")}
        aria-label={name ?? undefined}
        onClick={({ currentTarget }) =>
          open({ userId, anchor: currentTarget, side: "right" })
        }
        className={PART_PRESS_CLASS}
      >
        {children}
      </button>
      <MemberPopout target={target} onClose={close} />
    </>
  );
}
