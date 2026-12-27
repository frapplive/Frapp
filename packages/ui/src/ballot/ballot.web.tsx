import { Glyph } from "../glyph/glyph.web";
import { wide } from "../look/share";
import { webLook } from "../look/web";
import { Rating } from "../rating/rating.web";
import type { BallotLook } from "./ballot.look";
import {
  markOf,
  splitParts,
  stepShares,
  type BallotProps,
  type BallotStepsProps,
} from "./ballot.model";

const uiClass = webLook<BallotLook>("ballot");

/** Somebody the chapter is voting on. The answers are the caller's, under it. */
export function Ballot({
  name,
  color,
  rating,
  by,
  notes,
  facts,
  turnout,
  outcome,
  split,
  foot,
  large,
}: BallotProps) {
  const mark = markOf(outcome?.went);
  const size = large ? "large" : undefined;
  return (
    <div className={uiClass("frame")}>
      <div className={uiClass("top", { color })}>
        <h2
          className={uiClass("name", { size }, "fr:max-w-full fr:break-words")}
        >
          {name}
        </h2>
        {rating ? <Rating {...rating} on="stub" /> : null}
      </div>
      <div className={uiClass("body", { color })}>
        {by ? <p className={uiClass("by")}>{by}</p> : null}
        {notes}
        {facts?.length ? (
          <div className={uiClass("facts")}>
            {facts.map(({ key, symbol, words }) => (
              <div key={key} className={uiClass("fact")}>
                <span aria-hidden="true" className={uiClass("mark")}>
                  {symbol}
                </span>
                <p className={uiClass("words")}>{words}</p>
              </div>
            ))}
          </div>
        ) : null}
        {outcome ? (
          <div className={uiClass("outcome")}>
            {mark ? (
              <span aria-hidden="true" className={uiClass("disc")}>
                <Glyph {...mark} />
              </span>
            ) : null}
            <p className={uiClass("word", { size })}>{outcome.word}</p>
          </div>
        ) : null}
        {foot}
        {split ? (
          <div className={uiClass("split")}>
            <span aria-hidden="true" className={uiClass("shares")}>
              {splitParts(split).map(([answer, count]) => (
                <span
                  key={answer}
                  className={uiClass("share", { answer })}
                  style={{ flexGrow: count }}
                />
              ))}
            </span>
            <Counts size={size} line={split.line} beside={split.toPass} />
          </div>
        ) : null}
        {turnout ? <Turnout {...turnout} color={color} size={size} /> : null}
      </div>
    </div>
  );
}

function Turnout({
  fill,
  mark,
  line,
  needed,
  short,
  color,
  size,
}: NonNullable<BallotProps["turnout"]> & Pick<BallotProps, "color"> & Size) {
  return (
    <div className={uiClass("turnout")}>
      <span aria-hidden="true" className={uiClass("bar")}>
        <span
          className={uiClass("fill", {
            color,
            tone: short ? "short" : undefined,
          })}
          style={{ width: wide(fill) }}
        />
        <span className={uiClass("least")} style={{ left: wide(mark) }} />
      </span>
      <Counts size={size} line={line} beside={needed} />
    </div>
  );
}

type Size = { size: "large" | undefined };

/** The bar over it, in words, and what it takes. */
function Counts({
  size,
  line,
  beside,
}: Size & { line: string; beside?: string | null }) {
  return (
    <div className={uiClass("counts")}>
      <p className={uiClass("voted", { size })}>{line}</p>
      {beside ? <p className={uiClass("needed", { size })}>{beside}</p> : null}
    </div>
  );
}

/** How many of the people in the vote have come up, the one shown included. */
export function BallotSteps(props: BallotStepsProps) {
  return (
    <span aria-hidden="true" className={uiClass("steps")}>
      {stepShares(props).map((share, step) => (
        <span key={step} className={uiClass("step")}>
          {share > 0 ? (
            <span className={uiClass("come")} style={{ width: wide(share) }} />
          ) : null}
        </span>
      ))}
    </span>
  );
}
