/**
 * The app's own colour, soft behind a page's hero and its ending. It doesn't move:
 * a layer moving under a page makes WebKit, the engine of every browser on an
 * iPhone, hold everything over it apart, and the page goes black while you scroll.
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
