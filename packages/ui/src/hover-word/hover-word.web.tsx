"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { flushSync } from "react-dom";
import { float, size, timing } from "@repo/theme/tokens";
import { lastInputWasPointer } from "../last-input/last-input.web";
import { useLayerHost } from "../layer/layer.web";
import { webLook } from "../look/web";
import type { HoverWordLook } from "./hover-word.look";
import { holdHoverWord, type HoverWordSaid } from "./hover-word.model";

const uiClass = webLook<HoverWordLook>("hover-word");

const HoverWordsContext = createContext(false);

/** One per window, so moving between controls doesn't wait for each word. */
export function HoverWords({ children }: { children: ReactNode }) {
  return (
    <HoverWordsContext value={true}>
      <Tooltip.Provider
        delayDuration={timing.hoverWordDelay}
        skipDelayDuration={timing.hoverWordSkip}
      >
        {children}
      </Tooltip.Provider>
    </HoverWordsContext>
  );
}

/**
 * What a word means is in `HoverWordSaid`. Touch has no hover, so the control
 * also carries the word itself, as its accessible name (an icon button) or its
 * description (a greyed main action's reason). A control that shows the word
 * on a press too passes `open` and `onOpenChange`.
 */
export function HoverWord({
  word,
  detail,
  verbatim = false,
  side = "bottom",
  open,
  onOpenChange,
  steady = false,
  children,
}: Omit<HoverWordSaid, "word"> & {
  /** Nothing shows without it. */
  word: string | null | undefined;
  side?: "top" | "bottom" | "left" | "right";
  /**
   * Whether it shows, for a control that also shows it on a press (a greyed
   * main action). Left out, hover and keyboard focus decide.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Keep the word's machinery around the control even while there is no
   * word, so a word that comes and goes doesn't remount the control (and
   * drop its focus, #6830). For a control whose word can clear: a greyed
   * main action's reason. Left out, a control with no word stays bare.
   */
  steady?: boolean;
  /** The control. It must take a ref and spread its props. */
  children: ReactNode;
}) {
  if (!verbatim) holdHoverWord(word);
  const provided = useContext(HoverWordsContext);
  const host = useLayerHost();
  // Always controlled, by its caller or here: a Root that kept its own would
  // show a word, unasked, that had cleared while it was open and come back.
  const [own, setOwn] = useState(false);
  if (own && !word) setOwn(false);
  if (!word && !steady) return children;
  const shows = word ? (open ?? own) : false;
  const onShows = (next: boolean) => {
    if (!word) return;
    if (open === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const tip = (
    <Tooltip.Root open={shows} onOpenChange={onShows}>
      <Tooltip.Trigger
        asChild
        // With no word, hover and focus don't reach the tooltip at all, so
        // it neither counts as open in the window (skipping the next word's
        // delay) nor closes another word that is showing.
        onPointerMove={word ? undefined : held}
        // Nor does the focus a menu hands back when a mouse closed it.
        onFocus={(event) => {
          if (!word || lastInputWasPointer()) held(event);
        }}
      >
        {children}
      </Tooltip.Trigger>
      {word ? (
        <Tooltip.Portal container={host}>
          <Tooltip.Content
            side={side}
            sideOffset={float.offset}
            collisionPadding={float.hoverWordEdge}
            className={uiClass(
              "bubble",
              {},
              "fr:pointer-events-none fr:z-toast",
            )}
          >
            <ClosesWithEscape onClose={() => onShows(false)} />
            <span className={uiClass("word")}>{word}</span>
            {detail ? (
              <span className={uiClass("detail")}>{detail}</span>
            ) : null}
            <Tooltip.Arrow
              className="fr:fill-text"
              width={size.hoverWordArrow}
              height={size.hoverWordArrow / 2}
            />
          </Tooltip.Content>
        </Tooltip.Portal>
      ) : null}
    </Tooltip.Root>
  );
  // A control drawn outside a Window (a test, a story) still gets its word.
  return provided ? tip : <Tooltip.Provider>{tip}</Tooltip.Provider>;
}

/**
 * Escape closes a word without using the key up: what it is over (the page, a
 * dialog, a popover) closes on the same press. Radix counts the word as one
 * more layer, and only the top one hears Escape, so this takes it away while
 * the key is still at the window, ahead of every layer, and has the one under
 * it listen. Its event is the one Radix's layers tell each other by.
 */
function ClosesWithEscape({ onClose }: { onClose: () => void }) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      flushSync(() => close());
      flushSync(() =>
        document.dispatchEvent(new CustomEvent("dismissableLayer.update")),
      );
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, []);
  return null;
}

/**
 * Stops the trigger's own open on hover or focus: Radix skips its handler
 * for an event already marked handled. The control's own handlers have run.
 */
function held(event: SyntheticEvent) {
  event.preventDefault();
}
