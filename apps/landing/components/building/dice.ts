/** The same throws for the same `seed`, so what is scattered lands in one place every time the page is built. */
export function dice(seed: number) {
  let state = seed;
  const between = (from: number, to: number) => {
    state = (state * 48271) % 2147483647;
    return from + (to - from) * (state / 2147483647);
  };
  return {
    between,
    oneOf: <T>(things: readonly T[]) =>
      things[Math.floor(between(0, things.length))]!,
  };
}
