/** To a tenth of a unit, which is as fine as a picture needs. */
export const tenths = (value: number) => +value.toFixed(1);

/** `from` with that many percent of `to` in it. */
export const mix = (from: string, to: string, percent: number) =>
  `color-mix(in srgb, ${from}, ${to} ${percent}%)`;
