/** How tall a pine is between the shortest and the tallest of its row, how wide for its height, and how far on the next one stands. */
type Tree = readonly [height: number, width: number, next: number];

const BEHIND: readonly Tree[] = [
  [0.62, 0.41, 0.84],
  [0.94, 0.41, 0.88],
  [0.03, 0.39, 0.88],
  [0.65, 0.43, 0.65],
  [0.47, 0.36, 0.77],
  [0.57, 0.34, 0.68],
  [0.28, 0.43, 0.83],
  [0.16, 0.42, 0.66],
  [0.62, 0.35, 0.62],
  [0.87, 0.36, 0.68],
  [0.98, 0.43, 0.7],
];
const IN_FRONT: readonly Tree[] = [
  [0.46, 0.38, 0.66],
  [0.87, 0.34, 0.76],
  [0.9, 0.35, 0.78],
  [0.62, 0.34, 0.73],
  [0.7, 0.39, 0.82],
  [0.16, 0.36, 0.65],
  [0.51, 0.43, 0.79],
  [0.77, 0.38, 0.83],
  [0.1, 0.37, 0.81],
];
const TIERS = [0, 1 / 3, 2 / 3];

/** One pine: three tiers of branches, each cut in under the next. */
function pine(middle: number, ground: number, width: number, height: number) {
  const point = (x: number, up: number) =>
    `${x.toFixed(1)} ${(ground - up * height).toFixed(1)}`;
  const edge = (side: -1 | 1) =>
    TIERS.flatMap((up) => {
      const out = side * (width / 2) * (1 - up);
      return [point(middle + out, up), point(middle + 0.62 * out, up)];
    });
  return `M${[...edge(-1), point(middle, 1), ...edge(1).reverse()].join("L")}Z`;
}

function row(
  trees: readonly Tree[],
  across: number,
  ground: number,
  [shortest, tallest]: readonly [number, number],
) {
  let path = "";
  let x = -30;
  for (let i = 0; x < across + 40; i++) {
    const [tall, wide, next] = trees[i % trees.length]!;
    const height = shortest + tall * (tallest - shortest);
    const width = wide * height;
    path += pine(x + width / 2, ground, width, height);
    x += width * next;
  }
  return path;
}

/** The edge of the woods at night, `across` wide, with the tallest pines `tallest` high. */
export function Pines({
  across,
  ground,
  tallest,
}: {
  across: number;
  ground: number;
  tallest: number;
}) {
  const heights = (from: number, to: number) =>
    [from * tallest, to * tallest] as const;
  return (
    <>
      <path d={row(BEHIND, across, ground, heights(0.55, 1))} fill="#141d38" />
      <path
        d={row(IN_FRONT, across, ground + 2, heights(0.3, 0.62))}
        fill="#0f1a2c"
      />
    </>
  );
}
