/** The light around a lamp, for the fill `id`. */
export function Lamplight({ id }: { id: string }) {
  return (
    <radialGradient id={id}>
      <stop stopColor="#ffe3a0" stopOpacity=".58" />
      <stop offset=".5" stopColor="#ffe3a0" stopOpacity=".18" />
      <stop offset="1" stopColor="#ffe3a0" stopOpacity="0" />
    </radialGradient>
  );
}
