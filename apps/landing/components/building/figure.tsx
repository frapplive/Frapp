/** Somebody's head and shoulders against the light in a window, standing at `y`. */
export function Figure({
  x,
  y,
  headY,
  scale = 1,
}: {
  x: number;
  y: number;
  headY: number;
  scale?: number;
}) {
  const s = (n: number) => +(n * scale).toFixed(1);
  return (
    <>
      <circle cx={x} cy={headY} r={s(12)} />
      <path
        d={`M${x - s(18)} ${y}v-${s(12)}q0-${s(15)} ${s(18)}-${s(15)}t${s(18)} ${s(15)}v${s(12)}Z`}
      />
    </>
  );
}
