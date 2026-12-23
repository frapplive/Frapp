"use client";

import { useEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";
import { Crest } from "../site/crest";
import styles from "./answers-room.module.css";
import { BINDERS, type Binder } from "./binders";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";

type Question = {
  id: LandingCta;
  asked: string;
  answer: string;
  source: string;
  /** The binders on the shelf the answer came out of. */
  from: readonly Binder["id"][];
};

const QUESTIONS: readonly [Question, ...Question[]] = [
  {
    id: "ask-formal",
    asked: "when is formal",
    answer:
      "Formal is Saturday, April 10 at the Riverhouse. The chapter voted on it November\u00a015, 19\u00a0to\u00a03.",
    source: "From the meeting on November 15 and the Riverhouse contract",
    from: ["november-15", "contract"],
  },
  {
    id: "ask-buses",
    asked: "who's booking the buses",
    answer:
      "Sam is, and they need to be booked by February 12. The quotes are in the Formal folder.",
    source: "From the meeting on November 15 and the bus quotes",
    from: ["november-15", "bus-quotes"],
  },
  {
    id: "ask-bylaws",
    asked: "how many votes to change the bylaws",
    answer:
      "Two thirds of active members have to vote yes, and it gets read at one meeting before the vote at the next.",
    source: "From the bylaws",
    from: ["bylaws"],
  },
];

type Wire = { from: [number, number]; to: [number, number] };

/** A wire from under the source line to the top of each binder it names. Phones have no room for them. */
function measureWires(
  shelf: HTMLElement,
  source: HTMLElement,
  layer: SVGSVGElement,
): Wire[] {
  if (window.matchMedia("(max-width: 899px)").matches) return [];
  const room = layer.getBoundingClientRect();
  const line = source.getBoundingClientRect();
  return [...shelf.querySelectorAll<HTMLElement>("[data-used]")].map(
    (binder, i) => {
      const box = binder.getBoundingClientRect();
      return {
        from: [line.left + 30 + i * 34 - room.left, line.bottom + 7 - room.top],
        to: [box.left + box.width / 2 - room.left, box.top - 6 - room.top],
      };
    },
  );
}

/** The library: ask one of three questions, and the binders the answer came from light up on the shelf. */
export function AnswersRoom() {
  const [picked, setPicked] = useState<Question>(QUESTIONS[0]);
  const [wires, setWires] = useState<Wire[]>([]);
  const layer = useRef<SVGSVGElement>(null);
  const source = useRef<HTMLParagraphElement>(null);
  const shelf = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const svg = layer.current;
    if (!svg || !("ResizeObserver" in window)) return;
    const draw = () => {
      if (shelf.current && source.current) {
        setWires(measureWires(shelf.current, source.current, svg));
      }
    };
    // Observing also draws once now, so a new question gets its wires.
    const observer = new ResizeObserver(draw);
    observer.observe(svg);
    document.fonts?.ready.then(draw);
    return () => observer.disconnect();
  }, [picked]);

  return (
    <Room name="answers" className={styles.library} labelledBy="answers-title">
      <svg ref={layer} className={rooms.pipes} aria-hidden="true">
        {wires.map(({ from, to }, i) => {
          const middle = (from[1] + to[1]) / 2;
          return (
            <g key={i}>
              <path
                d={`M${from[0]} ${from[1]}C${from[0]} ${middle} ${to[0]} ${middle} ${to[0]} ${to[1]}`}
              />
              <circle className={styles.wireEnd} cx={from[0]} cy={from[1]} />
              <circle className={styles.wireEnd} cx={to[0]} cy={to[1]} />
            </g>
          );
        })}
      </svg>
      <div className={rooms.inside}>
        <div className={styles.columns}>
          <div>
            <h2 id="answers-title">
              Months later somebody asks, and Frapp looks it up
            </h2>
            <div className={styles.questions}>
              {QUESTIONS.map((question) => (
                <button
                  key={question.id}
                  type="button"
                  aria-pressed={question === picked}
                  onClick={() => {
                    captureLandingCta(question.id, "library");
                    setPicked(question);
                  }}
                >
                  {question.asked}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.answer} aria-live="polite">
            <p className={styles.by}>
              <Crest width={18} height={22} />
              Frapp Intelligence
            </p>
            <div className={styles.said}>
              <p className={styles.text}>{picked.answer}</p>
              <p ref={source} className={styles.source}>
                {picked.source}
              </p>
            </div>
          </div>
        </div>
        <div className={styles.shelf} aria-hidden="true">
          <div ref={shelf} className={styles.binders}>
            {BINDERS.map((binder) => (
              <div
                key={binder.id}
                className={styles.binder}
                data-used={picked.from.includes(binder.id) || undefined}
                data-wide-only={binder.wideOnly || undefined}
                data-gap={binder.gap || undefined}
                style={
                  {
                    flexGrow: binder.width,
                    height: `${binder.height * 100}%`,
                    "--cloth": binder.cloth,
                  } as React.CSSProperties
                }
              >
                <span>
                  <b>{binder.title}</b>
                  {binder.date}
                </span>
              </div>
            ))}
          </div>
          <div className={styles.board} />
        </div>
        <p className={styles.about}>
          Frapp Intelligence is an AI that answers from what you can already
          open.
        </p>
      </div>
    </Room>
  );
}
