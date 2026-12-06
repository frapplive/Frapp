"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { createContext, useContext, type ReactNode } from "react";
import { float, timing } from "@repo/theme/tokens";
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
  if (!word && !steady) return children;
  const tip = !word ? (
    // The same tree with nothing in it to show, held shut.
    <Tooltip.Root open={false}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    </Tooltip.Root>
  ) : (
    <Tooltip.Root open={open} onOpenChange={onOpenChange}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal container={host}>
        <Tooltip.Content
          side={side}
          sideOffset={float.offset}
          collisionPadding={float.hoverWordEdge}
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
    </Tooltip.Root>
  );
  // A control drawn outside a Window (a test, a story) still gets its word.
  return provided ? tip : <Tooltip.Provider>{tip}</Tooltip.Provider>;
}
