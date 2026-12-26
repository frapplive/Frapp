"use client";

import { ArrowUp } from "lucide-react";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { useFirstPress } from "../building/motion";
import { tintFor } from "../building/people";
import { SUGGESTIONS } from "../building/suggestions";
import buttons from "../site/button.module.css";
import { RecordedLink } from "../site/recorded-link";
import styles from "./scoreboard.module.css";

/** Whose face joins the ones who upvoted when you do. */
const YOUR_FACE = "MK";
/** How many faces the board has room for. */
const FACES = 3;

/** How long you look at the stands before the first signs go up. */
const WAIT = 700;

function Lamp() {
  return (
    <svg viewBox="0 0 64 40">
      <path d="M32 40V20" stroke="#1b4a3d" strokeWidth="5" />
      <path d="M18 10h28l8 15H10Z" fill="#2f7a62" />
      <path d="M10 25h44v5H10Z" fill="#fff3cf" />
    </svg>
  );
}

/**
 * The faces of the first three who upvoted, and how many more there are.
 * There is always room for yours (`yours`), so an upvote moves nothing.
 */
function Faces({ who, yours }: { who: readonly string[]; yours: boolean }) {
  const all = yours ? [YOUR_FACE, ...who] : who;
  const more = all.length - FACES;
  return (
    <span
      className={styles.faces}
      style={{ "--most": who.length + 1 } as React.CSSProperties}
      aria-hidden="true"
    >
      {all.slice(0, FACES).map((face) => {
        const { back, front } = tintFor(face);
        return (
          <i key={face} style={{ background: back, color: front }}>
            {face}
          </i>
        );
      })}
      {more > 0 ? <i className={styles.more}>+{more}</i> : null}
    </span>
  );
}

function Comments({ count }: { count: number }) {
  return (
    <span className={styles.comments}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 1-2Z" />
      </svg>
      {count}
      <span className="sr-only"> comments</span>
    </span>
  );
}

/**
 * The scoreboard, which carries the suggestions board, with the stands
 * (`children`) under it. Everybody who'd say the same as an upvote puts up
 * their sign: the stands' `data-up` says which signs are up.
 */
export function Scoreboard({
  suggestionsUrl,
  children,
}: {
  suggestionsUrl: string;
  children: React.ReactNode;
}) {
  const [upvoted, setUpvoted] = useState<readonly number[]>([]);
  /** The first signs are up: by themselves, with one more upvote for the first suggestion, or with your first press. */
  const [first, setFirst] = useState<"by themselves" | "with yours" | null>(
    null,
  );
  const { ref, stop } = useFirstPress(
    { share: 0.5, wait: WAIT, goesIn: false },
    () => setFirst("by themselves"),
  );
  const press = (i: number) => {
    captureLandingCta("upvote-suggestion", "scene");
    stop();
    setFirst((was) => was ?? "with yours");
    setUpvoted((was) =>
      was.includes(i) ? was.filter((other) => other !== i) : [...was, i],
    );
  };
  return (
    <div className={styles.across}>
      <div className={styles.frame}>
        <div className={styles.lamps} aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => (
            <Lamp key={i} />
          ))}
        </div>
        <div className={styles.board} onFocus={stop}>
          <div className={styles.head}>
            <h3>
              Suggestions<span className={styles.rest}> for Frapp</span>
            </h3>
            <RecordedLink
              className={`${buttons.button} ${buttons.small}`}
              href={suggestionsUrl}
              cta="suggest"
              surface="scene"
            >
              New suggestion
            </RecordedLink>
          </div>
          <ul>
            {SUGGESTIONS.map((suggestion, i) => {
              const { title, by, day, faces, comments } = suggestion;
              const yours = upvoted.includes(i);
              const another = i === 0 && first === "by themselves";
              const more = Number(yours) + Number(another);
              const upvotes = suggestion.upvotes + more;
              return (
                <li key={title}>
                  <button
                    type="button"
                    aria-pressed={yours}
                    aria-label={`Upvote ${title}, ${upvotes} upvotes`}
                    onClick={() => press(i)}
                  >
                    <ArrowUp size={17} strokeWidth={2.6} aria-hidden="true" />
                    {upvotes}
                  </button>
                  <div className={styles.asks}>
                    <b>{title}</b>
                    <p>
                      {by}
                      <span className={styles.rest}> · {day}</span>
                    </p>
                  </div>
                  <Faces who={faces} yours={yours} />
                  <Comments count={comments} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className={styles.legs} />
      <div
        ref={ref}
        className={styles.stands}
        data-up={[...(first ? ["first"] : []), ...upvoted].join(" ")}
      >
        {children}
      </div>
    </div>
  );
}
