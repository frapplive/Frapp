/**
 * The app's own colour, moving slowly behind a page's hero and its ending.
 * The tones are the skies over campus: Home's dusk, Pricing's sunset, the fair
 * on Councils, and night.
 */
export function WashField({
  fade,
  tone,
}: {
  fade?: "in";
  tone?: "dusk" | "sunset" | "fair" | "night";
}) {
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
