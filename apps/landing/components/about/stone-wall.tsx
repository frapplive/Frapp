import { dice } from "../building/dice";

/** How far under the top of the wall the ground is. */
const FOOT = 108;
const CAP = 18;
const COURSES = 3;
const COURSE = (FOOT - CAP) / COURSES;
/** Their corners are round because of the line around them. */
const CORNER = 4;
const STONES = ["#7b6682", "#75607c", "#6e5b76", "#685570", "#624f6b"];

/** A stone wall with a cap to sit on, and the path in front of it. The origin is on top of it. */
export function StoneWall({ from, to }: { from: number; to: number }) {
  const { between, oneOf } = dice(8);
  const across = `M${from} `;
  const stones = new Map(STONES.map((colour) => [colour, ""]));
  for (let course = 0; course < COURSES; course++) {
    const top = CAP + course * COURSE + CORNER + 1.5;
    // Every other course starts further back, so the joints don't line up.
    let x = from - (course % 2) * 40;
    while (x < to) {
      const width = Math.round(between(64, 108));
      const colour = oneOf(STONES);
      const inside = width - 2 * CORNER - 3;
      stones.set(
        colour,
        `${stones.get(colour)}M${x} ${top}h${inside}V${top + COURSE - 2 * CORNER - 3}h${-inside}Z`,
      );
      x += width;
    }
  }
  return (
    <>
      <path d={`${across}14H${to}V${FOOT}H${from}Z`} fill="#6b5873" />
      <g strokeWidth={2 * CORNER} strokeLinejoin="round">
        {[...stones].map(([colour, d]) => (
          <path key={colour} d={d} fill={colour} stroke={colour} />
        ))}
      </g>
      <path d={`${across}15H${to}v9H${from}Z`} opacity=".22" />
      <path d={`${across}0H${to}v15H${from}Z`} fill="#a994ae" />
      <path d={`${across}0H${to}v4H${from}Z`} fill="#d3bfd2" />
      <path d={`${across}${FOOT}H${to}v500H${from}Z`} fill="#3a2f45" />
      <path d={`${across}${FOOT}H${to}v5H${from}Z`} opacity=".3" />
    </>
  );
}

/** A lamp on top of the wall. */
export function WallLamp({ glow }: { glow: string }) {
  return (
    <>
      <circle cy="-150" r="86" fill={`url(#${glow})`} />
      <path d="M-26 0v-14h52V0Z" fill="#8c7894" />
      <path d="M-20-14v-12h40v12Z" fill="#a08ba7" />
      <path d="M-5-26v-92H5v92ZM-13-118h26v-8h-26Z" fill="#221a2c" />
      <circle
        cy="-150"
        r="25"
        fill="#ffe9b8"
        stroke="#fff6dd"
        strokeWidth="2"
      />
    </>
  );
}
