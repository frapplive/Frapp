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
import { hoverWordFailure } from "@repo/validation";
import { lastInputWasPointer } from "./last-input";
import { useLayerHost } from "./layer-host";

/**
 * The word a control or a status shows on hover and on keyboard focus: an
 * icon button's name, a status symbol's word, the reason a main action is
 * greyed. A small ink label: light on dark inverted, small type, a tight
 * corner and an arrow at what it names, with no edge and no shadow, so it
 * never reads as something to press (Paul, 2026-12-14; `frapp-ui.md`
 * § HoverWord).
 *
 * It names what is there in two to four words ("Required event", "Late",
 * "Waiting on approval") and never explains the rule behind it
 * (`hoverWordProblem` in `@repo/validation/hover-words`). It never carries
 * an instruction or the only copy of something a person needs: touch has no
 * hover, so the control also carries the word itself, as its accessible
 * name (an icon button) or its description (a greyed main action's reason).
 * A control that shows the word on a press too passes `open` and
 * `onOpenChange`.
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
  verbatim = false,
  side = "bottom",
  open,
  onOpenChange,
  steady = false,
  children,
}: {
  /** What the control is or what the status says. Nothing shows without it. */
  word: string | null | undefined;
  /** A second line: who and when ("Jordan Hale · Dec 3"). */
  detail?: string;
  /**
   * The word is the thing's own text, not a label Frapp words: a full time,
   * a name, a quote, who reacted. It isn't held to the two-to-four-word
   * rule (`hoverWordProblem`).
   */
  verbatim?: boolean;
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
            className="fr:pointer-events-none fr:z-toast fr:max-w-hover-word fr:rounded-hover-word fr:bg-text fr:px-2 fr:py-0.5 fr:font-sans fr:text-small fr:font-medium fr:text-ground"
          >
            {word}
            {detail ? (
              <span className="fr:block fr:font-regular">{detail}</span>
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

/**
 * In tests, a word that breaks the hover word rule fails the spec of the
 * screen that draws it. A build a person runs draws it as it is.
 */
function holdHoverWord(word: string | null | undefined) {
  // Vitest sets VITEST in every run; NODE_ENV may already say development.
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- the test runner sets it, never a build
  if (typeof process === "undefined" || !process.env.VITEST) return;
  const failure = hoverWordFailure(word);
  if (failure) throw new Error(failure);
}
