/** The moving wash behind the hero and the closing band. */
export function WashField({
  fade,
}: {
  fade?: "in" | "both" | "out";
}) {
  return (
    <div className={fade ? `field fade-${fade}` : "field"} aria-hidden="true">
      <span className="v" />
      <span className="w" />
      <span className="t" />
    </div>
  );
}
