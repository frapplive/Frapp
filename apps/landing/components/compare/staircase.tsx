export type Stairs = {
  /** The drawing they're in. They go on past its right side, for a wider screen. */
  width: number;
  height: number;
  /** Where the first one stands, how deep and how tall each is, and how much floor there is under them. */
  from: number;
  deep: number;
  tall: number;
  floor: number;
  /** How high the rail is over them, and how thick everything is. */
  rail: number;
  scale: number;
};

const BEYOND = 900;

/** How far down the drawing the top of a stair is, counted from 1. */
export const stairAt = ({ height, floor, tall }: Stairs, stair: number) =>
  height - floor - stair * tall;

/** How steep they are, in degrees. */
export const steepness = ({ deep, tall }: Stairs) =>
  (Math.atan2(tall, deep) * 180) / Math.PI;

/** The stairs with their rail, going up to the right. */
export function Staircase(stairs: Stairs) {
  const { width, height, from, deep, tall, rail, scale } = stairs;
  const ground = stairAt(stairs, 0);
  const count = Math.ceil((width + BEYOND - from) / deep);
  const each = Array.from({ length: count }, (_, i) => ({
    left: from + i * deep,
    top: stairAt(stairs, i + 1),
  }));
  const thick = (size: number) => +(size * scale).toFixed(1);
  const lip = thick(7);
  const post = from - thick(24);
  /** The rail's own height, where it leaves the post. */
  const railAt =
    stairAt(stairs, 1) -
    thick(rail) +
    4 +
    ((from + deep / 2 - thick(10) - post) * tall) / deep;
  const railEnd = (count + 0.5) * deep;
  const postTop = railAt - thick(30);
  return (
    <>
      <path
        d={each
          .map(
            ({ left, top }) =>
              `M${left + deep / 2 - thick(4)} ${top}v${-thick(rail)}h${thick(8)}v${thick(rail)}Z`,
          )
          .join("")}
        fill="#cfc2ad"
      />
      <path
        d={`M${post} ${railAt.toFixed(1)}l${railEnd} ${((-railEnd * tall) / deep).toFixed(1)}`}
        stroke="#8a5530"
        strokeWidth={thick(15)}
      />
      <path
        d={`M${post - thick(14)} ${ground + 2}V${postTop.toFixed(1)}h${thick(28)}V${ground + 2}Z`}
        fill="#a8683d"
      />
      <g transform={`translate(${post} ${postTop.toFixed(1)})`} fill="#8a5530">
        <path d={`M${-thick(18)} 0h${thick(36)}v${thick(8)}h${-thick(36)}Z`} />
        <circle cy={-thick(13)} r={thick(17)} />
      </g>
      <path
        d={`M${from} ${ground}${`v${-tall}h${deep}`.repeat(count)}V${height + 4}H${from}Z`}
        fill="#e6d9c3"
      />
      <path
        d={each
          .map(
            ({ left, top }) =>
              `M${left - lip} ${top}h${deep + lip}v${thick(11)}h${-deep - lip}Z`,
          )
          .join("")}
        fill="#b0713f"
      />
      <path
        d={each
          .map(
            ({ left, top }) =>
              `M${left} ${top + thick(11)}h${deep}v${thick(6)}h${-deep}Z`,
          )
          .join("")}
        opacity=".16"
      />
      <path
        d={`M${-BEYOND} ${ground}H${from}V${height + 4}H${-BEYOND}Z`}
        fill="#7b4a2c"
      />
      <path
        d={`M${-BEYOND} ${ground}H${from}v${thick(6)}H${-BEYOND}Z`}
        opacity=".22"
      />
    </>
  );
}
