"use client";

import { useEffect, useRef } from "react";
import type { BlockState } from "@repo/chat-core/blocks";
import { useTypingRow, type TypingFace } from "@repo/hooks";
import { curve, typingDots } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { usePrefersReducedMotion } from "@repo/ui/web/reduced-motion";

/**
 * Who is typing, under the conversation's last message, in a channel and in
 * a thread (Paul's pick, 2026-12-18; the phone's `TypingRow` draws the same).
 * It reads as a message on its way: the typist's face in the avatar column,
 * two faces stacked there for more than one, three dots pulsing in a pill
 * where a message's words start, then their names (`useTypingRow`). In a one-to-one conversation the header already
 * names them, so `named={false}` leaves the words to a screen reader.
 *
 * It takes room only while someone types, so the last message otherwise
 * rests just over the composer (Paul, 2026-12-22); the messages move up one
 * line for it as they do for a message, whose place it is holding. The row
 * itself stays, empty, so a screen reader hears the words change in it.
 */
export function TypingRow({
  typingUsers,
  blockState,
  viewerId,
  named = true,
  onTypists,
}: {
  typingUsers: readonly string[];
  blockState: BlockState;
  viewerId: string | null;
  named?: boolean;
  /** Told who it draws; null in a thread, which checks nothing. */
  onTypists: Parameters<typeof useTypingRow>[3];
}) {
  const { line, faces } = useTypingRow(
    typingUsers,
    blockState,
    viewerId,
    onTypists,
  );
  const [first, second] = faces;
  const face = (typist: TypingFace, size: "large" | "base") => (
    <Face name={typist.name} src={typist.src} tint={typist.tint} size={size} />
  );
  return (
    <div
      aria-live="polite"
      data-slot="typing-row"
      className={cn(
        "fr:flex fr:min-w-0 fr:items-center fr:gap-3.5",
        line && "fr:h-face-large",
      )}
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
export function TypingDots() {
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
      className="fr:flex fr:h-chip fr:shrink-0 fr:items-center fr:gap-1 fr:rounded-full fr:border fr:border-line fr:bg-raised fr:px-2.5"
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
