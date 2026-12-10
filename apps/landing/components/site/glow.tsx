/** A coloured glow behind a scene panel, placed by the page that draws it. */
export function Glow({ style }: { style: React.CSSProperties }) {
  return <span className="g" style={style} aria-hidden="true" />;
}
