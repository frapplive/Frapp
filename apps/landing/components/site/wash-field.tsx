/**
 * The app's own colour, moving slowly behind a page's hero and its ending.
 * The tones are the skies over the building: Home's dusk, and Pricing's sunset
 * and night.
 */
export function WashField({
  fade,
  tone,
}: {
  fade?: "in";
  tone?: "dusk" | "sunset" | "night";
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
