"use client";

import { useEffect, useRef } from "react";
import { visibleTypingUsers, type BlockState } from "@repo/chat-core/blocks";
import { typingLine } from "@repo/chat-core/typing-label";
import { useMemberDisplayNames } from "@repo/hooks";
import { curve, typingDots } from "@repo/theme/tokens";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { usePrefersReducedMotion } from "../ui/reduced-motion";

/**
 * Who is typing, under the conversation's last message, in a channel and in
 * a thread (Paul's pick, 2026-12-18; the phone's `TypingRow` draws the same).
 * It reads as a message on its way: the typist's face in the avatar column,
 * two faces stacked there for more than one, three dots pulsing in a pill
 * where a message's words start, then their names (`typingLine`), less
 * anyone the viewer blocked. In a one-to-one conversation the header already
 * names them, so `named={false}` leaves the words to a screen reader.
 *
 * Its room is kept while nobody types, so the messages never move as
 * someone starts and stops.
 */
export function TypingRow({
  typingUsers,
  blockState,
  viewerId,
  named = true,
}: {
  typingUsers: readonly string[];
  blockState: BlockState;
  viewerId: string | null;
  named?: boolean;
}) {
  const { typistLabelFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const line = typingLine(
    visibleTypingUsers(typingUsers, blockState, viewerId),
    typistLabelFor,
  );
  const [first, second] = line?.typists ?? [];
  const face = (
    typist: { id: string; name: string },
    size: "large" | "base",
  ) => (
    <Face
      name={typist.name}
      src={avatarFor(typist.id)}
      tint={avatarTintFor(typist.id)}
      size={size}
    />
  );
  return (
    <div
      aria-live="polite"
      data-slot="typing-row"
      className="fr:flex fr:h-face-large fr:min-w-0 fr:items-center fr:gap-3.5"
    >
      {line && first ? (
        <>
          <span className="fr:sr-only">{line.spoken}</span>
          <span
            aria-hidden="true"
            className="fr:relative fr:flex fr:size-face-large fr:shrink-0"
          >
            {second ? (
              <>
                <span className="fr:absolute fr:top-0 fr:left-0 fr:flex">
                  {face(first, "base")}
                </span>
                <span className="fr:absolute fr:right-0 fr:bottom-0 fr:flex fr:rounded-full fr:ring-2 fr:ring-pane">
                  {face(second, "base")}
                </span>
              </>
            ) : (
              face(first, "large")
            )}
          </span>
          <TypingDots />
          {named ? (
            <span
              aria-hidden="true"
              className="fr:min-w-0 fr:truncate fr:text-meta fr:text-text-muted"
            >
              {line.parts.map((part, index) =>
                part.name ? (
                  <span key={index} className="fr:font-semibold fr:text-text">
                    <EmojiText text={part.text} />
                  </span>
                ) : (
                  <span key={index}>{part.text}</span>
                ),
              )}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * The three dots, pulsing in turn (`typingDots`); held still at a steady
 * grey while the device asks for less motion.
 */
function TypingDots() {
  const reduce = usePrefersReducedMotion();
  const dots = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (reduce) return;
    const ease = `cubic-bezier(${curve.out.join(", ")})`;
    const running = dots.current.flatMap((dot, index) =>
      dot && typeof dot.animate === "function"
        ? [
            dot.animate(
              [
                { opacity: typingDots.dim, transform: "translateY(0)" },
                {
                  opacity: typingDots.bright,
                  transform: `translateY(-${typingDots.rise}px)`,
                  offset: 0.25,
                },
                {
                  opacity: typingDots.dim,
                  transform: "translateY(0)",
                  offset: 0.5,
                },
                { opacity: typingDots.dim, transform: "translateY(0)" },
              ],
              {
                duration: typingDots.loop,
                delay: index * typingDots.stagger,
                iterations: Infinity,
                easing: ease,
                fill: "backwards",
              },
            ),
          ]
        : [],
    );
    return () => running.forEach((animation) => animation.cancel());
  }, [reduce]);
  return (
    <span
      aria-hidden="true"
      className="fr:flex fr:h-typing-pill fr:shrink-0 fr:items-center fr:gap-1 fr:rounded-full fr:border fr:border-line fr:bg-raised fr:px-2.5"
    >
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          ref={(node) => {
            dots.current[index] = node;
          }}
          data-slot="typing-dot"
          style={{ opacity: typingDots.still }}
          className="fr:size-typing-dot fr:rounded-full fr:bg-text-muted"
        />
      ))}
    </span>
  );
}
