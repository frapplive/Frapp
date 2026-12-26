import { tenths } from "../building/numbers";
import { dice } from "../building/dice";
import { Bridge } from "./bridge";
import { Houses } from "./houses";
import { STREETS } from "./streets";

function Church() {
  return (
    <>
      <path d="M-46 60V-54L0-88 46-54V60Z" fill="#54345a" />
      <path
        d="M-50-52 0-90 50-52"
        fill="none"
        stroke="#3f2744"
        strokeWidth="6"
      />
      <path d="M-17-70v-58h34v58Z" fill="#624467" />
      <path d="M-21-128 0-206 21-128Z" fill="#3f2744" />
      <circle cy="-209" r="5" fill="#3f2744" />
      <g fill="#ffd58a">
        <path d="M-7-88v-14a7 7 0 0 1 14 0v14Z" />
        <circle cy="-52" r="10" />
      </g>
    </>
  );
}

/** Light from the sun on the water, wider and further apart towards you. */
function Glints() {
  const { between } = dice(3);
  return Array.from({ length: 15 }, (_, i) => {
    const width = (14 + i * 4.5) * between(0.6, 1.2);
    return (
      <rect
        key={i}
        x={tenths(between(-10, 10) - width / 2 + i * 0.8)}
        y={tenths(38 + i * 3 + i * i * 1.02)}
        width={tenths(width)}
        height={tenths(1.6 + i * 0.24)}
        rx="2"
        opacity={(0.85 - i * 0.03).toFixed(2)}
      />
    );
  });
}

/** Further from the river than the widest screen shows. */
const FAR = 2400;

/** The land in front of the left bank's middle street, down to the water. The right one is flipped. */
function Quay({ down }: { down: number }) {
  return (
    <>
      <path
        d={`M-${FAR} 0H0C-35 50-73 104-118 ${down}H-${FAR}Z`}
        fill="#3f2849"
      />
      <path
        d={`M0 0C-35 50-73 104-118 ${down}h13C-63 104-28 50 4 0Z`}
        fill="#684c67"
      />
      <path d={`M-${FAR} 0H5v5H-${FAR}Z`} fill="#65536d" />
    </>
  );
}

const SHRUBS = ["#2a2440", "#352f4a", "#3f3a53"];

/** Shrubs behind the wall. */
function Shrubs({ from, to, y }: { from: number; to: number; y: number }) {
  const { between } = dice(4);
  const tops = SHRUBS.map(() => "");
  for (let i = 0, x = from; x < to; i++) {
    const size = Math.round(between(26, 46));
    tops[i % SHRUBS.length] +=
      `M${Math.round(x) - size} ${Math.round(y - between(0, 16))}a${size} ${size} 0 0 1 ${2 * size} 0`;
    x += size * 1.15;
  }
  return SHRUBS.map((colour, i) => (
    <path key={colour} d={tops[i]} fill={colour} />
  ));
}

/**
 * Troy at sunset, down the river: the hills, both banks and the lift bridge.
 * The origin is where the river meets the sky, and it goes `down` as far as
 * the wall, whatever is behind that.
 */
export function Valley({
  from,
  to,
  down,
  firstHouses,
  fills,
}: {
  from: number;
  to: number;
  down: number;
  /** Which house stands by the river on the left bank's middle and near streets. */
  firstHouses: { middle: number; near: number };
  /** The ids of the gradients for the sunlight and the river. */
  fills: { sun: string; river: string };
}) {
  return (
    <>
      <circle cy="-52" r="330" fill={`url(#${fills.sun})`} />
      <circle cy="-40" r="44" fill="#ffe3a8" />
      <path
        d={`M-${FAR}-14H-1885C-900-70-640-74-430-40S-170-46-60-10 200-58 380-52 1155-60 1560-20H${FAR}V120H-${FAR}Z`}
        fill="#8a4a63"
      />
      <path
        d={`M-${FAR} 8H-1885C-700-34-420-20-120 4H90C260-24 500-26 1560 2H${FAR}V${down}H-${FAR}Z`}
        fill="#693c5c"
      />
      <Houses street={STREETS.farLeft} reach={-from} />
      <Houses street={STREETS.farRight} reach={to} />
      <path d={`M${from} 46H${to}V${down}H${from}Z`} fill="#573354" />
      <path d={`M${from} 46H${to}v3H${from}Z`} fill="#8a5a78" />
      <path
        d={`M34 3h16C46 14 4 20 22 34 72 72 214 124 372 ${down}H-330C-196 130-110 80-50 40-22 20 28 14 34 3Z`}
        fill={`url(#${fills.river})`}
      />
      <g fill="#ffe0a0">
        <Glints />
      </g>
      <g transform="translate(0 72)">
        <Bridge />
      </g>
      <g transform="translate(-300 100) scale(.86)">
        <Church />
      </g>
      <Houses
        street={STREETS.middleLeft}
        reach={-from}
        first={firstHouses.middle}
      />
      <Houses street={STREETS.middleRight} reach={to} />
      <g transform="translate(-174 130)">
        <Quay down={down - 130} />
      </g>
      <g transform="translate(232 130) scale(-1 1)">
        <Quay down={down - 130} />
      </g>
      <Houses
        street={STREETS.nearLeft}
        reach={-from}
        first={firstHouses.near}
      />
      <Houses street={STREETS.nearRight} reach={to} />
      <Shrubs from={from} to={to} y={down - 4} />
    </>
  );
}
