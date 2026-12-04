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
import { Popover } from "../ui/popover";
import { ErrorCard } from "../ui/states";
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
          <Suspense fallback={<PanelFrame />}>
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
 * The panel's own box while its chunk loads: the search row, the list, the
 * footer and the symbols row at their heights. Radix places the popover by
 * the size it has when it opens, and a shorter stand-in near the window's
 * foot opened below the button, then flipped above it as the panel arrived
 * (today's picker learned this, `components/chat/emoji-picker.tsx`).
 */
function PanelFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="fr:flex fr:flex-col" aria-busy={!children}>
      <div className="fr:h-control fr:mx-3 fr:mt-3 fr:mb-2" />
      <div className="fr:grid fr:h-picker-list fr:place-items-center fr:px-3">
        {children}
      </div>
      <div className="fr:h-control fr:border-t fr:border-line" />
      <div className="fr:border-t fr:border-line fr:px-2 fr:py-1">
        <div className="fr:h-control-small" />
      </div>
    </div>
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
      <PanelFrame>
        <ErrorCard
          title={CHAT_PICKER_WORDS.didntLoad}
          onRetry={() => {
            EmojiGrid = lazyGrid();
            this.setState({ failed: false });
          }}
        />
      </PanelFrame>
    );
  }
}

/** Test seam: fetch the panel afresh, as after a failure. */
export function resetEmojiGridForTests(): void {
  EmojiGrid = lazyGrid();
}
