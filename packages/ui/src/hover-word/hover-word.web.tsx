"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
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
  // A steady word is always controlled, by its caller or here: a Root that
  // switched between the two would keep a stale "open" from before its word
  // cleared and show it, unasked, when the word came back.
  const [own, setOwn] = useState(false);
  if (own && !word) setOwn(false);
  if (!word && !steady) return children;
  const controlled = open !== undefined;
  const root = !steady
    ? { open, onOpenChange }
    : {
        open: word ? (controlled ? open : own) : false,
        onOpenChange: (next: boolean) => {
          if (!word) return;
          if (!controlled) setOwn(next);
          onOpenChange?.(next);
        },
      };
  const tip = (
    <Tooltip.Root {...root}>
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
 * Stops the trigger's own open on hover or focus: Radix skips its handler
 * for an event already marked handled. The control's own handlers have run.
 */
function held(event: SyntheticEvent) {
  event.preventDefault();
}
