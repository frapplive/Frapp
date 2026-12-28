"use client";

import { curve, typingDots } from "@repo/theme/tokens";
import { useEffect, useRef } from "react";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { webLook } from "../look/web";
import { usePrefersReducedMotion } from "../reduced-motion/reduced-motion.web";
import type { TypingRowLook } from "./typing-row.look";
import { DOTS, type TypingRowProps } from "./typing-row.model";

const uiClass = webLook<TypingRowLook>("typing-row");

/** The face's column, then where a message's words start. */
const ROW_CLASS = "fr:min-w-0 fr:gap-3.5";
const SOMEONE_CLASS = `${ROW_CLASS} fr:h-face-large`;
const LEAD_CLASS = "fr:relative fr:flex fr:size-face-large fr:shrink-0";
const BACK_CLASS = "fr:absolute fr:top-0 fr:left-0 fr:flex";
const FRONT_CLASS =
  "fr:absolute fr:right-0 fr:bottom-0 fr:flex fr:rounded-full fr:ring-2 fr:ring-pane";

/**
 * Who is typing, under the last message (Paul, 2026-12-18). It takes room only
 * while someone is; the row itself stays, empty, so a screen reader hears its
 * words change.
 */
export function TypingRow({ line, faces, named = true }: TypingRowProps) {
  const [first, second] = faces;
  return (
    <div
      aria-live="polite"
      className={uiClass("row", {}, line ? SOMEONE_CLASS : ROW_CLASS)}
    >
      {line && first ? (
        <>
          <span className="fr:sr-only">{line.spoken}</span>
          <span aria-hidden="true" className={LEAD_CLASS}>
            {second ? (
              <>
                <span className={BACK_CLASS}>
                  <Face {...first} size="base" />
                </span>
                <span className={FRONT_CLASS}>
                  <Face {...second} size="base" />
                </span>
              </>
            ) : (
              <Face {...first} size="large" />
            )}
          </span>
          <TypingDots />
          {named ? (
            <span
              aria-hidden="true"
              className={uiClass("words", {}, "fr:truncate")}
            >
              {line.parts.map(({ text, name }, at) =>
                name ? (
                  <span key={at} className={uiClass("name")}>
                    <EmojiText text={text} />
                  </span>
                ) : (
                  text
                ),
              )}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const FALL = { opacity: typingDots.dim, transform: "translateY(0)" };
const RISE = {
  opacity: typingDots.bright,
  transform: `translateY(-${typingDots.rise}px)`,
};
/** Up for a quarter of the loop, down for one, then at rest. */
const PULSE = [FALL, { ...RISE, offset: 0.25 }, { ...FALL, offset: 0.5 }, FALL];

/**
 * Three dots, pulsing in turn; still and grey for someone who asked for less
 * motion.
 */
export function TypingDots() {
  const reduce = usePrefersReducedMotion();
  const pill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (reduce) return;
    const running = Array.from(pill.current?.children ?? [], (dot, at) =>
      // jsdom has no `animate`.
      dot.animate?.(PULSE, {
        duration: typingDots.loop,
        delay: DOTS[at],
        iterations: Infinity,
        easing: `cubic-bezier(${curve.out.join(", ")})`,
        fill: "backwards",
      }),
    );
    return () => running.forEach((animation) => animation?.cancel());
  }, [reduce]);
  return (
    <span ref={pill} aria-hidden="true" className={uiClass("pill")}>
      {DOTS.map((at) => (
        <span
          key={at}
          className={uiClass("dot")}
          style={{ opacity: typingDots.still }}
        />
      ))}
    </span>
  );
}
