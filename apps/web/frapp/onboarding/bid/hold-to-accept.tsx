"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { BID_WORDS } from "@repo/validation";
import { curve } from "@repo/theme/tokens";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS } from "../../ui/focus";
import { usePrefersReducedMotion } from "../../ui/reduced-motion";

/**
 * How long the press is held before it accepts (`M-Bid` 2: "fills in the
 * chapter colour over 1.3 seconds").
 *
 * TODO(#6561): move to `@repo/theme/tokens` as `timing.holdToAccept`, so the
 * phone's hold reads the same value.
 */
// eslint-disable-next-line no-restricted-syntax -- the board's 1.3 s, until the token above exists (no package edits in this step)
export const HOLD_TO_ACCEPT_MS = 1300;

/**
 * Under Reduce Motion the hold is a plain press, so it doesn't say hold.
 *
 * TODO(#6561): move to BID_WORDS.
 */
export const ACCEPT_WORD = "Accept";

const ease = `cubic-bezier(${curve.out.join(", ")})`;

/**
 * Hold to accept (`M-Bid` 2, round 5's pick): the one main action on a bid,
 * a press and hold that fills the button in the chapter's colour over
 * `HOLD_TO_ACCEPT_MS`, because a yes ends the other chapters' bids and can't
 * be a stray tap. Letting go early empties it. The keyboard's Enter or
 * Space, and a screen reader's activation (a click with no pointer behind
 * it), accept at once: a hold is the pointer's guard, not the only way in.
 * Under Reduce Motion it is a plain white button that accepts on a press,
 * with nothing filling.
 *
 * `pending` dims it in place while the yes is in flight; a second press does
 * nothing, so one hold is one yes.
 */
export function HoldToAccept({
  onAccept,
  pending = false,
  label = BID_WORDS.holdToAccept,
}: {
  onAccept: () => void;
  pending?: boolean;
  label?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const fill = useRef<HTMLSpanElement>(null);
  const run = useRef<Animation | null>(null);
  const holding = useRef(false);
  const done = useRef(false);
  const accept = useRef(onAccept);
  useEffect(() => {
    accept.current = onAccept;
  });
  useEffect(() => {
    if (!pending) done.current = false;
  }, [pending]);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    accept.current();
  }, []);

  const start = useCallback(() => {
    if (pending || done.current || holding.current) return;
    const bar = fill.current;
    holding.current = true;
    if (!bar || typeof bar.animate !== "function") {
      // No animation to time it by: the press itself is the yes.
      finish();
      return;
    }
    run.current?.cancel();
    const animation = bar.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: HOLD_TO_ACCEPT_MS, easing: "linear", fill: "forwards" },
    );
    run.current = animation;
    animation.onfinish = () => {
      holding.current = false;
      finish();
    };
  }, [finish, pending]);

  const release = useCallback(() => {
    if (!holding.current) return;
    holding.current = false;
    const animation = run.current;
    const bar = fill.current;
    if (!animation || !bar || done.current) return;
    // Let go early: it empties from where it stood.
    const reached = Number(animation.currentTime ?? 0) / HOLD_TO_ACCEPT_MS;
    animation.cancel();
    run.current = bar.animate(
      [
        { transform: `scaleX(${Math.min(1, reached)})` },
        { transform: "scaleX(0)" },
      ],
      {
        duration: (HOLD_TO_ACCEPT_MS * Math.min(1, reached)) / 3,
        easing: ease,
      },
    );
  }, []);

  useEffect(() => () => run.current?.cancel(), []);

  if (reduced) {
    return (
      <Button
        variant="main"
        className="fr:w-full"
        pending={pending}
        onClick={() => {
          if (!pending) finish();
        }}
      >
        {ACCEPT_WORD}
      </Button>
    );
  }

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    // A pointer's press is the hold; a click with no pointer behind it is a
    // keyboard's or a screen reader's activation, which accepts at once.
    if (event.detail === 0 && !pending) finish();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat && !pending) finish();
    }
  };

  return (
    <button
      type="button"
      data-hold-to-accept=""
      aria-disabled={pending || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        start();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={cn(
        "fr:relative fr:inline-flex fr:h-control fr:w-full fr:cursor-pointer fr:touch-none fr:items-center fr:justify-center fr:overflow-hidden fr:rounded-button fr:border fr:border-transparent fr:px-4 fr:text-label fr:font-bold fr:whitespace-nowrap fr:select-none",
        pending
          ? "fr:cursor-default fr:bg-main-button-off fr:text-on-main-button"
          : "fr:bg-main-button fr:text-on-main-button",
        FOCUS_CLASS,
      )}
    >
      <span
        ref={fill}
        aria-hidden="true"
        data-hold-fill=""
        className="fr:absolute fr:inset-0 fr:origin-left fr:scale-x-0 fr:bg-accent-primary"
      />
      <span className="fr:relative">{label}</span>
    </button>
  );
}
