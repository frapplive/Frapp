"use client";

import { useMemo, useRef } from "react";
import type { ThreadRow } from "@repo/chat-core/blocks";
import type { DecoratedRow } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  MOVING_MS,
  useChatChecks,
  type DrawnAuthor,
} from "@repo/hooks/chat-checks";

/** Which row of the list an element is, as the list writes it. */
const ROW_INDEX = "data-row-index";

/** Where a row names an author: over the message, and over the reply that quotes it. */
const AUTHOR = '[data-slot="author-name"]';
const QUOTED = '[data-slot="quote-name"]';

/**
 * What an open conversation checks about itself (`@repo/hooks/chat-checks`),
 * read off the page as it is drawn. The list says when it moves and changes,
 * and is read a second later, once: never on a scroll or a keystroke.
 */
export function useConversationChecks({
  channelId,
  viewerId,
  rows,
  messages,
  names,
}: {
  channelId: string;
  viewerId: string | null;
  /** The rows the list is given. */
  rows: readonly DecoratedRow<ThreadRow>[];
  /** The loaded messages, deleted ones too. */
  messages: readonly ChatMessage[];
  /** The roster's names: new ones should be on the rows. */
  names: object;
}) {
  const list = useRef<HTMLElement | null>(null);
  const movedAt = useRef(-Infinity);
  // Signed out, nothing is sent, and the member is told.
  const checks = useChatChecks(viewerId && channelId, names, {
    messages: () => messages,
    rows: () => rows.map(({ row }) => row),
    names: () => {
      const names: DrawnAuthor[] = [];
      const lines = list.current?.querySelectorAll(`${AUTHOR}, ${QUOTED}`);
      for (const line of lines ?? []) {
        const at = line.closest(`[${ROW_INDEX}]`)?.getAttribute(ROW_INDEX);
        const message = rows[Number(at)]?.row.message;
        const quoted = line.matches(QUOTED);
        const messageId = quoted ? message?.reply_to_id : message?.id;
        if (!messageId) continue;
        const on = quoted ? "quote" : "message";
        names.push({ on, messageId, drawn: line.textContent ?? "" });
      }
      return names;
    },
    place: (id, found) => {
      const node = list.current;
      if (!node) {
        found(null);
        return;
      }
      const seen = node.getBoundingClientRect();
      const middle = document.elementFromPoint(
        seen.left + seen.width / 2,
        seen.top + seen.height / 2,
      );
      // A dialog, a menu or a pane is over it, or it is hidden under one.
      if (!node.contains(middle)) return;
      const index = rows.findIndex(
        ({ row }) => row.message.client_message_id === id,
      );
      const row = node.querySelector(`[${ROW_INDEX}="${index}"]`);
      const under = row?.nextElementSibling;
      found({
        row: row?.getBoundingClientRect() ?? null,
        seen,
        // Under the last there is only ever who is typing.
        last: !under || under.matches('[data-slot="typing-row"]'),
      });
    },
    scrolling: () => performance.now() - movedAt.current < MOVING_MS,
  });

  return useMemo(
    () => ({
      ...checks,
      setList: (node: HTMLElement | null) => {
        list.current = node;
      },
      moved: () => {
        movedAt.current = performance.now();
      },
    }),
    [checks],
  );
}

export type ConversationChecks = ReturnType<typeof useConversationChecks>;
