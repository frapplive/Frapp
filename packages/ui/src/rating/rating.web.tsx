import { webLook } from "../look/web";
import type { RatingLook } from "./rating.look";
import { STAR, STAR_BOX, type RatingProps } from "./rating.model";

const uiClass = webLook<RatingLook>("rating");

/** What the chapter rates someone. */
export function Rating({ average, from, on, label }: RatingProps) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      className={uiClass("frame", { on })}
    >
      {average ? (
        <>
          <svg
            aria-hidden="true"
            viewBox={STAR_BOX}
            className={uiClass("star", { on })}
          >
            <path d={STAR} className={uiClass("shape", { on })} />
          </svg>
          <span className={uiClass("average", { on })}>{average}</span>
        </>
      ) : null}
      {from ? <span className={uiClass("from", { on })}>{from}</span> : null}
    </span>
  );
}
