const LEAVES = ["#c8622f", "#e09a3e", "#a8452a", "#d9803a", "#b9713f"];

/** The same throws for the same `seed`, so what is scattered lands in one place every time the page is built. */
export function dice(seed: number) {
  let state = seed;
  const between = (from: number, to: number) => {
    state = (state * 48271) % 2147483647;
    return from + (to - from) * (state / 2147483647);
  };
  return {
    between,
    oneOf: <T,>(things: readonly T[]) =>
      things[Math.floor(between(0, things.length))]!,
  };
}

const place = (x: number, y: number, turn: number) =>
  `translate(${x.toFixed()} ${y.toFixed()}) rotate(${turn.toFixed()})`;

function Leaf({
  size,
  fill,
  transform,
}: {
  size: number;
  fill: string;
  transform: string;
}) {
  const half = size.toFixed(1);
  const wide = (size * 0.8).toFixed(1);
  return (
    <path
      d={`M-${half} 0Q0-${wide} ${half} 0Q0 ${wide}-${half} 0Z`}
      transform={transform}
      fill={fill}
    />
  );
}

/** Leaves lying about on the grass, between two corners of it. */
export function FallenLeaves({
  count,
  from: [left, top],
  to: [right, bottom],
}: {
  count: number;
  from: readonly [number, number];
  to: readonly [number, number];
}) {
  const { between, oneOf } = dice(8);
  return Array.from({ length: count }, (_, i) => (
    <Leaf
      key={i}
      transform={place(
        between(left, right),
        between(top, bottom),
        between(-50, 50),
      )}
      size={between(4.8, 8.8)}
      fill={oneOf(LEAVES)}
    />
  ));
}

/** A raked pile of them, standing on the middle of its foot. */
export function LeafPile({
  width,
  height,
  count,
  leaf,
}: {
  width: number;
  height: number;
  count: number;
  /** The size of a leaf. */
  leaf: number;
}) {
  const { between, oneOf } = dice(9);
  const [x, y] = [width / 2, height];
  return (
    <>
      <path
        d={`M-${x} 0Q-${x * 0.6}-${y * 0.8} 0-${y}Q${x * 0.6}-${y * 0.8} ${x} 0Z`}
        fill="#b2562e"
      />
      {Array.from({ length: count }, (_, i) => {
        const across = between(-0.96, 0.96);
        const top = height * (1 - Math.abs(across) ** 1.9);
        return (
          <Leaf
            key={i}
            transform={place(
              across * x,
              -top * between(0, 1) ** 0.8,
              between(-70, 70),
            )}
            size={leaf * between(0.75, 1.25)}
            fill={oneOf(LEAVES)}
          />
        );
      })}
    </>
  );
}

/** A rake with its teeth just under the origin. */
export function Rake({ length }: { length: number }) {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={`M0 0V-${length}`} stroke="#d9a76a" strokeWidth="7" />
      <path
        d="M0-6-34 38M0-6-22 42M0-6-10 44M0-6 2 45M0-6 14 44M0-6 26 41M0-6 37 36M-19 19Q1 27 21 18"
        stroke="#59b08a"
        strokeWidth="4"
      />
    </g>
  );
}
