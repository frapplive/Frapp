import { wide } from "../look/share";
import { webLook } from "../look/web";
import type { ProgressLook } from "./progress.look";
import {
  ringOf,
  sharesOf,
  stepsOf,
  type ProgressBarProps,
  type ProgressRingProps,
  type ProgressStepsProps,
} from "./progress.model";

const uiClass = webLook<ProgressLook>("progress");
const MOVES_CLASS =
  "fr:transition-all fr:duration-micro fr:motion-reduce:transition-none";

/** How far along something is. The figure beside it says it in words. */
export function ProgressBar(props: ProgressBarProps) {
  return (
    <span aria-hidden="true" className={uiClass("bar")}>
      {sharesOf(props).map(({ share, tone }, at) => (
        <span
          key={at}
          className={uiClass("fill", { tone })}
          style={{ width: wide(share) }}
        />
      ))}
    </span>
  );
}

/** How many of a few things are done, as one bar with a part for each. */
export function ProgressSteps(props: ProgressStepsProps) {
  return (
    <span aria-hidden="true" className={uiClass("steps")}>
      {stepsOf(props).map((step, at) => (
        <span key={at} className={uiClass("step", { step })} />
      ))}
    </span>
  );
}

/** How far along something is, as a ring filled from the top, clockwise. */
export function ProgressRing(props: ProgressRingProps) {
  const { size, tone, on } = props;
  const { view, circle, drawn } = ringOf(props);
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={view}
      className="fr:shrink-0"
    >
      <circle {...circle} className={uiClass("track", { on })} />
      {drawn ? (
        <circle
          {...circle}
          {...drawn}
          className={uiClass("drawn", { tone }, MOVES_CLASS)}
        />
      ) : null}
    </svg>
  );
}
