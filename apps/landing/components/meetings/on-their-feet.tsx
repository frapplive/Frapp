import { memberOf } from "../building/chapter";
import { SHIRTS } from "../building/shirts";
import { Standing } from "../building/standing";

/** Somebody from the chapter standing `x` across a floor that is 256 down, over their shadow. */
export function OnTheirFeet({ who, x }: { who: string; x: number }) {
  return (
    <g transform={`translate(${x} 256)`}>
      <ellipse rx="46" ry="6" opacity=".25" />
      <g transform="scale(1.04)" data-pipe={who}>
        <Standing
          who={who}
          shirt={SHIRTS[who]}
          trousers={memberOf(who)?.trousers}
        />
      </g>
    </g>
  );
}
