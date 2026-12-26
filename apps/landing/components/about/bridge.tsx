import { tenths } from "../building/numbers";

const STEEL = "#3b2544";
const STONE = "#765971";

/** Where it starts and ends, and its two towers, from the middle of the river. */
const ENDS = [-190, 226] as const;
const TOWERS = [-53, 89] as const;

/** The zigzag of beams over one stretch of the road. */
function beams(from: number, to: number, height: number) {
  const bays = Math.max(3, Math.round((to - from) / height));
  const bay = (to - from) / bays;
  const top = (i: number) => `${tenths(from + bay * (i + 0.5))}-${height}`;
  const zigzag = Array.from(
    { length: bays },
    (_, i) => `L${top(i)} ${tenths(from + bay * (i + 1))} 0`,
  );
  return `M${from} 0${zigzag.join("")}M${top(0)}H${tenths(to - bay / 2)}`;
}

/** What holds the road up at either bank. */
function Pier({ x }: { x: number }) {
  return (
    <g transform={`translate(${x})`}>
      <path d="M-13-2h26l4 74h-34Z" fill={STONE} />
      <path d="M-16-5h32v7h-32Z" fill="#8c7488" />
    </g>
  );
}

/** One of the two towers that lift the middle, standing in the water. */
function Tower({ x }: { x: number }) {
  return (
    <g transform={`translate(${x})`}>
      <path d="M-10 58h20l-4 44h-12Z" fill={STEEL} opacity=".34" />
      <path d="M-17 38h34l4 20h-42Z" fill={STONE} />
      <path
        d="M-34 59q34-6 68 0"
        fill="none"
        stroke="#ffe0a0"
        strokeOpacity=".7"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d="M-7-88H7V40H-7Z" fill={STEEL} />
      <path d="M-11-95h22v7h-22Z" fill="#533f5a" />
      <circle cy="-101" r="3.4" fill="#ffb09a" />
    </g>
  );
}

/** The lift bridge over the river. The origin is on its road, over the middle of the water. */
export function Bridge() {
  const [start, end] = ENDS;
  const [left, right] = TOWERS;
  return (
    <>
      <path d={`M${start} 0H${end}v7H${start}Z`} fill={STEEL} />
      <path
        d={
          beams(start, left, 20) +
          beams(left, right, 24) +
          beams(right, end, 20)
        }
        fill="none"
        stroke={STEEL}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {ENDS.map((x) => (
        <Pier key={x} x={x} />
      ))}
      {TOWERS.map((x) => (
        <Tower key={x} x={x} />
      ))}
      <path d={`M${left}-84H${right}`} stroke={STEEL} strokeWidth="2" />
    </>
  );
}
