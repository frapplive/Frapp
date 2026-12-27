import { useMemo, useRef } from "react";
import { Keyboard, Platform } from "react-native";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useChatChecks,
  type ChatReads,
  type DrawnAuthor,
  type Placed,
} from "@repo/hooks/chat-checks";
import { getRecorder } from "@repo/observability/identified-posthog";
import { useScreenTaken } from "@repo/ui/phone/layer";
import { useUi } from "@repo/ui/phone/around";
import type { Frame } from "./list-frame";

/** What the list says of itself when it is asked (`Timeline`). */
type ListReads = Pick<ChatReads, "rows" | "scrolling"> & {
  /** Where a message's row is, or null when the phone can't say. */
  placeOf: (clientMessageId: string) => Promise<Placed | null>;
};

/**
 * Less what the keyboard covers. The composer stands on it, and one that
 * doesn't takes the newest messages behind it as well (#8533), so this goes by
 * what UIKit says, as `KeyboardSeat` does (`lib/keyboard.tsx`). Android's word
 * for it isn't in the window's points. iOS can say 0 of one that has gone.
 */
function aboveKeyboard(seen: Frame): Frame {
  const keyboard =
    Platform.OS === "ios" ? Keyboard.metrics()?.screenY : undefined;
  if (!keyboard) return seen;
  const bottom = Math.min(seen.top + seen.height, keyboard);
  return { top: seen.top, height: Math.max(0, bottom - seen.top) };
}

/**
 * What an open conversation checks about itself (`@repo/hooks/chat-checks`),
 * read off its list. The list says when it changes and is asked a second
 * later, once: never on a scroll or a keystroke. Native text can't be read
 * back, so each name is noted as it is drawn.
 */
export function useConversationChecks({
  open,
  messages,
  names,
}: {
  /** The conversation, while it is in front with its messages loaded. */
  open: string | null;
  /** The loaded messages, deleted ones too. */
  messages: readonly ChatMessage[];
  /** Who the rows are by: when a name is learned, it should be on them. */
  names: object;
}) {
  const list = useRef<ListReads | null>(null);
  const drawn = useRef(new Set<DrawnAuthor>());
  const taken = useScreenTaken();
  const { screenReader } = useUi();
  const checks = useChatChecks(open, names, {
    messages: () => messages,
    rows: () => list.current?.rows() ?? [],
    names: () => [...drawn.current],
    place: (id, found) => {
      // Something is over the list. And a screen reader moves it with no drag
      // to hear, so where it stands says nothing.
      if (taken() || screenReader) return;
      if (!list.current) {
        found(null);
        return;
      }
      list.current
        .placeOf(id)
        .then((placed) => {
          if (placed) found({ ...placed, seen: aboveKeyboard(placed.seen) });
        })
        .catch((error: unknown) =>
          // The recorder hears what broke in its own steps, and nobody else.
          getRecorder()?.check("mine-on-screen", () => {
            throw error;
          }),
        );
    },
    scrolling: () => list.current?.scrolling() ?? false,
  });

  return useMemo(
    () => ({
      ...checks,
      setList: (reads: ListReads | null) => {
        list.current = reads;
      },
      /** A name as a row draws it, until what this returns is called. */
      nameDrawn: (name: DrawnAuthor) => {
        drawn.current.add(name);
        return () => {
          drawn.current.delete(name);
        };
      },
    }),
    [checks],
  );
}

export type ConversationChecks = ReturnType<typeof useConversationChecks>;
