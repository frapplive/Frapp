"use client";

import {
  cloneElement,
  Component,
  lazy,
  Suspense,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { EmojiFrame } from "@repo/ui/web/emoji-grid";
import { Popover } from "@repo/ui/web/popover";
import { ErrorCard } from "@repo/ui/web/error-card";
import { recordEmojiUse } from "./emoji-choices";

/**
 * The panel, with the emoji catalogue, is its own chunk, so the chunk that
 * draws a thread never carries it (#6735). As today's picker does
 * (`components/chat/emoji-picker.tsx`), it is fetched on intent: reaching a
 * trigger starts the fetch, so the first open seldom waits.
 */
const loadGrid = () => import("./emoji-grid");
const lazyGrid = () =>
  lazy(() => loadGrid().then((module) => ({ default: module.EmojiGrid })));
/** Replaced after a failed fetch: `lazy` keeps a rejection for good. */
let EmojiGrid = lazyGrid();

function preloadGrid() {
  void loadGrid().catch(() => {
    /* The open itself fetches again, and says so if it fails. */
  });
}

type TriggerProps = {
  onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
};

/**
 * The emoji to react with or to write (#6450, #6735): a solid popover with
 * the member's frequently used emoji first, every group, search and their
 * skin tone (`emoji-grid.tsx`). A pick counts toward the member's frequent
 * emoji, which fill the message toolbar's quick reactions, unless the caller
 * counts it itself (`countsPick`): a reaction counts only when it adds one.
 */
export function EmojiPicker({
  trigger,
  open,
  onOpenChange,
  onPick,
  side = "top",
  align = "end",
  countsPick = true,
}: {
  /** The button that opens it: it must take a ref and spread its props. */
  trigger: ReactElement<TriggerProps>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
  /** Off where the caller decides what counts as a use. */
  countsPick?: boolean;
}) {
  const own = trigger.props;
  const reaching = cloneElement(trigger, {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      preloadGrid();
      own.onPointerEnter?.(event);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      preloadGrid();
      own.onFocus?.(event);
    },
  });
  return (
    <Popover
      trigger={reaching}
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      align={align}
      width="base"
      padded={false}
      label={CHAT_PICKER_WORDS.emoji}
    >
      {open ? (
        <PanelBoundary>
          <Suspense fallback={<EmojiFrame />}>
            <EmojiGrid
              onPick={(emoji) => {
                if (countsPick) recordEmojiUse(emoji);
                onPick(emoji);
                onOpenChange(false);
              }}
            />
          </Suspense>
        </PanelBoundary>
      ) : null}
    </Popover>
  );
}

/**
 * A chunk that didn't arrive (offline, or a deploy since the page loaded)
 * says so inside the popover, with Try again, rather than taking the chat
 * screen down with it.
 */
class PanelBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmojiFrame>
        <ErrorCard
          title={CHAT_PICKER_WORDS.didntLoad}
          onRetry={() => {
            EmojiGrid = lazyGrid();
            this.setState({ failed: false });
          }}
        />
      </EmojiFrame>
    );
  }
}
