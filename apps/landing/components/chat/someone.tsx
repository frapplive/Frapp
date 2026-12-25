import { Bust } from "../building/bust";
import { SHIRTS } from "../building/clothes";

/** How big a head is in `Bust`. */
const HEAD = 34;

/** Somebody facing you in a bigger drawing, from the top of their head to `bottom`. */
export function Someone({
  who,
  x,
  top,
  bottom,
  head,
}: {
  who: string;
  x: number;
  top: number;
  bottom: number;
  /** Across half of their head, which everything else follows. */
  head: number;
}) {
  const scale = head / HEAD;
  return (
    <g
      transform={`translate(${+x.toFixed(1)} ${+top.toFixed(1)}) scale(${+scale.toFixed(3)})`}
    >
      <Bust
        who={who}
        shirt={SHIRTS[who]}
        to={Math.round((bottom - top) / scale)}
      />
    </g>
  );
}
