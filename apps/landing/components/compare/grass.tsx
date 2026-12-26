import { dice } from "../building/dice";

const STRIPE = 90;
/** Up behind the page's first words. */
const TOP = -500;
const PETALS = [
  [5.5, 0],
  [-5.5, 0],
  [0, 5.5],
  [0, -5.5],
] as const;
/** How thick the blades are, from the thinnest tufts to the thickest. */
const BLADES = [1.9, 2.4, 2.9];

/** The lawn from above, mowed in stripes, with tufts and daisies on it. It goes on for `beyond` on both sides. */
export function Grass({
  width,
  height,
  beyond,
  tufts,
  daisies,
  seed,
}: {
  width: number;
  height: number;
  beyond: number;
  tufts: number;
  daisies: number;
  seed: number;
}) {
  const { between } = dice(seed);
  const spots = (count: number) =>
    Array.from({ length: count }, () => [
      Math.round(between(-beyond, width + beyond)),
      Math.round(between(26, height)),
    ]);
  const growing = spots(tufts);
  const flowers = spots(daisies);
  const stripes = Array.from(
    { length: Math.ceil((width + 2 * beyond) / (2 * STRIPE)) },
    (_, i) => i * 2 * STRIPE - beyond,
  );
  return (
    <>
      <path
        d={stripes
          .map((x) => `M${x} ${TOP}h${STRIPE}V${height + 20}h-${STRIPE}Z`)
          .join("")}
        fill="#fff"
        opacity=".045"
      />
      <g fill="none" strokeLinecap="round">
        {BLADES.map((thick, i) => (
          <path
            key={thick}
            d={growing
              .filter((_, tuft) => tuft % BLADES.length === i)
              .map(
                ([x, y]) => `M${x} ${y}q-3-8-8-10m8 10q0-9 1-14m-1 14q3-7 8-9`,
              )
              .join("")}
            stroke="#2c6a45"
            strokeWidth={thick}
          />
        ))}
        <path
          d={flowers
            .flatMap(([x, y]) =>
              PETALS.map(([across, down]) => `M${x! + across} ${y! + down}h0`),
            )
            .join("")}
          stroke="#fffaf0"
          strokeWidth="8"
        />
        <path
          d={flowers.map(([x, y]) => `M${x} ${y}h0`).join("")}
          stroke="#e0a63a"
          strokeWidth="7.2"
        />
      </g>
    </>
  );
}
