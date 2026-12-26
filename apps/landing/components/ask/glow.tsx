/** Gold light, brightest in the middle, for the fill `id`. */
export function Glow({ id }: { id: string }) {
  return (
    <radialGradient id={id}>
      <stop stopColor="#ffd977" stopOpacity=".95" />
      <stop offset=".45" stopColor="#fdc554" stopOpacity=".4" />
      <stop offset="1" stopColor="#fdc554" stopOpacity="0" />
    </radialGradient>
  );
}
