/**
 * The app's own colour, moving slowly behind a page's hero and its ending.
 * The tones are the skies over campus: Home's dusk, Pricing's sunset, the fair
 * on Councils, the front steps on Chat, and night. The hall on Meetings has it too.
 */
export function WashField({
  fade,
  tone,
}: {
  fade?: "in";
  tone?: "dusk" | "sunset" | "fair" | "steps" | "hall" | "night";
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
