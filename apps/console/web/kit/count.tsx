/** A count badge. Nothing waiting draws nothing: an empty count shows no badge. */
export function Count({ value }: { value: number | undefined }) {
  if (!value || value < 0) return null;
  return (
    <span className="ct" title={String(value)}>
      {value > 99 ? "99+" : value}
    </span>
  );
}
