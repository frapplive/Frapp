/** A soft coloured light behind a scene panel, placed by the page that draws it. */
export function Glow({
  colour,
  style,
}: {
  colour: string;
  style: React.CSSProperties;
}) {
  return (
    <span
      className="g"
      style={{ "--colour": colour, ...style } as React.CSSProperties}
      aria-hidden="true"
    />
  );
}
