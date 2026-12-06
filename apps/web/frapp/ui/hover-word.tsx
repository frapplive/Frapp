"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { timing, webFloat } from "@repo/theme/tokens";
import { useLayerHost } from "./layer-host";

/**
 * The word a control or a status shows on hover and on keyboard focus: an
 * icon button's name, a status symbol's word, the reason a main action is
 * greyed. One or two short lines on a solid floating layer, as the boards
 * draw it (`.tipb`).
 *
 * It names what is already there. It never carries an instruction or the
 * only copy of something a person needs: touch has no hover, so the control
 * also carries the word itself, as its accessible name (an icon button) or
 * its description (a greyed main action's reason). A control that shows
 * the word on a press too passes `open` and `onOpenChange`.
 */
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

export function HoverWord({
  word,
  detail,
  side = "bottom",
  open,
  onOpenChange,
  steady = false,
  children,
}: {
  /** What the control is or what the status says. Nothing shows without it. */
  word: string | null | undefined;
  /** A second, quieter line: who and when. */
  detail?: string;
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
        onFocus={word ? undefined : held}
      >
        {children}
      </Tooltip.Trigger>
      {word ? (
        <Tooltip.Portal container={host}>
          <Tooltip.Content
            side={side}
            sideOffset={webFloat.offset}
            collisionPadding={webFloat.hoverWordEdge}
            className="fr:pointer-events-none fr:z-toast fr:max-w-hover-word fr:rounded-control fr:border fr:border-line-strong fr:bg-float fr:px-3 fr:py-2 fr:font-sans fr:text-meta fr:font-semibold fr:text-text fr:shadow-bar"
          >
            {word}
            {detail ? (
              <span className="fr:block fr:text-small fr:font-regular fr:text-text-muted">
                {detail}
              </span>
            ) : null}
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
