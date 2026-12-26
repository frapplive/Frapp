/** A mug in somebody's hand or on a table. The origin is in the middle of it. */
export function Mug({ colour = "#f7f1e4" }: { colour?: string }) {
  return (
    <>
      <path
        d="M13-17q15 0 15 12T12 8"
        fill="none"
        stroke={colour}
        strokeWidth="5"
      />
      <path d="M-15-22h30v28q0 8-8 8H-7q-8 0-8-8Z" fill={colour} />
      <path d="M-15-22h30v5h-30Z" opacity=".14" />
    </>
  );
}
