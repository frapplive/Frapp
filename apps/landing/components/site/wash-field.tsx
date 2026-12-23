/**
 * The app's own colour, moving slowly behind a page's hero and its ending.
 * `dusk` is Home's sky.
 */
export function WashField({ fade, tone }: { fade?: "in"; tone?: "dusk" }) {
  const className = ["field", fade && `fade-${fade}`, tone]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className} aria-hidden="true">
      <span className="v" />
      <span className="w" />
      <span className="t" />
    </div>
  );
}
