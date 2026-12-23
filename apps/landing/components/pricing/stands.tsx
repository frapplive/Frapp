import { memo } from "react";
import { tintFor, YOU } from "../building/people";
import { BLEACHERS, type Bleachers, type Rect, type Seat } from "./bleachers";
import styles from "./stands.module.css";

/** Everybody but you, in the order they sit down. */
const EVERYBODY_ELSE =
  "TV DM WB AW DV SB VV LR GW LH NN WR EC WS CV TK EN MV DW JK HC EP RN HB VT KD MM CR SH JB VB VA GN KB JS HE HW DB CW VW DN DT LM EK CM JE KP KL RL ND NR CA WD MW JL SR KH PW CL LV SC VL AP NK KW LC HA WT PN VC CE RR WL KR AL RV WA VE LA JH GV LE ES LT WN BL BR HD KC GH LW CS SL RP BP PS RK JC TL ME TS RM NH MP LK GC SW CD GM PV BV AV BK NV GR VS EM JN CN VR SN HS DE PK AK NM PL CB PT NW CH MK KS JP TN LN DC KE JW TR AC BT EH CK RW WV GS GK BN GT ER NL SV RD BH JD VN RS HM KA DR DS NP AE RE HP GA RB HV BW RC LP BE WE EW KT RA GL EL SE LL ET VK JT NE AB GB KV DL SK MB JM GP JV RH TC AR BC SD".split(
    " ",
  );
/** A head smaller than this has no room for initials. */
const SMALLEST_LETTERED = 20;

function Rects({ rects }: { rects: readonly Rect[] }) {
  return rects.map((r, i) => <rect key={i} {...r} />);
}

/** One person, sitting at the edge of their bench. You're the first, and a little bigger. */
const Person = memo(function Person({
  seat: { number, x, y, size, reach },
}: {
  seat: Seat;
}) {
  const you = number === 1;
  const who = you ? YOU : EVERYBODY_ELSE[number - 2]!;
  const tint = tintFor(who);
  const s = (n: number) => +(n * size).toFixed(1);
  const letters = s(you ? 0.335 : 0.36);
  const shoulder = +(reach - s(0.28)).toFixed(1);
  return (
    <g className={styles.person}>
      <g transform={`translate(${x} ${y})`}>
        <path
          d={`M${-reach} 2V${-s(0.27)}q0-${s(0.24)} ${s(0.28)}-${s(0.26)}h${2 * shoulder}q${s(0.28)} ${s(0.02)} ${s(0.28)} ${s(0.26)}V2Z`}
          fill={tint.shirt}
        />
        <circle
          cy={-s(0.86)}
          r={s(you ? 0.585 : 0.5)}
          fill={tint.back}
          stroke={tint.front}
          strokeWidth={you ? 2.4 : Math.max(0.8, s(0.05))}
        />
        {size >= SMALLEST_LETTERED ? (
          <text
            y={+(letters * 0.35 - s(0.86)).toFixed(1)}
            fill={tint.front}
            fontSize={letters}
            fontWeight="600"
            textAnchor="middle"
          >
            {who}
          </text>
        ) : null}
      </g>
    </g>
  );
});

/** Everything in the gym that doesn't move when the number does. */
const Frame = memo(function Frame({ plan }: { plan: Bleachers }) {
  return (
    <>
      <path {...plan.frame} />
      {plan.risers.map((riser, i) => (
        <path key={i} {...riser} />
      ))}
      {plan.stairs.map((stair, i) => (
        <g key={i}>
          <path {...stair.well} />
          <Rects rects={stair.steps} />
        </g>
      ))}
      <Rects rects={plan.legs} />
    </>
  );
});

const Planks = memo(function Planks({ rects }: { rects: readonly Rect[] }) {
  return <Rects rects={rects} />;
});

/** The bleachers with that many people on them, drawn for a laptop, a tablet and a phone. */
export function Stands({ people }: { people: number }) {
  return (["wide", "medium", "narrow"] as const).map((size) => {
    const plan = BLEACHERS[size];
    return (
      <svg
        key={size}
        className={`${styles.stands} ${styles[size]}`}
        viewBox={plan.viewBox}
        aria-hidden="true"
      >
        <Frame plan={plan} />
        {plan.benches.map(({ seats, planks }, row) => (
          <g key={row}>
            {seats.map((seat) =>
              seat.number <= people ? (
                <Person key={seat.number} seat={seat} />
              ) : null,
            )}
            <Planks rects={planks} />
          </g>
        ))}
        <rect {...plan.rail} rx="2" />
      </svg>
    );
  });
}
