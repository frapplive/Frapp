const PAPER = { width: 340, height: 468 };

/** Each part, and how long its lines are. */
const PARTS = [
  { title: "1. Name", lines: [262, 190] },
  { title: "2. Members", lines: [270, 250, 140] },
  { title: "3. Officers", lines: [262, 214] },
  { title: "4. Study hours", lines: [268, 236, 160] },
];
const LINE = 15;
const STUDY_HOURS = 3;

/** How far down each part starts. */
const partAt = (part: number) =>
  PARTS.slice(0, part).reduce(
    (y, { lines }) => y + 44 + lines.length * LINE,
    150,
  );

/** The first page of the chapter's bylaws. In the newest ones, study hours are `changed`. */
export function Bylaws({
  className,
  asOf,
  changed = false,
  "data-pipe": pipe,
}: {
  className?: string;
  asOf: string;
  changed?: boolean;
  "data-pipe"?: string;
}) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${PAPER.width} ${PAPER.height}`}
      data-pipe={pipe}
    >
      <rect {...PAPER} fill="#fbf7ee" stroke="#d9cdb8" strokeWidth="1.5" />
      <text
        x="34"
        y="82"
        fill="#221c18"
        fontSize="44"
        fontWeight="500"
        letterSpacing="-.02em"
      >
        Bylaws
      </text>
      <text x="34" y="112" fill="#6b5d50" fontSize="17" fontWeight="500">
        {`As of ${asOf}`}
      </text>
      {PARTS.map(({ title, lines }, i) => {
        const marked = changed && i === STUDY_HOURS;
        return (
          <g key={title} transform={`translate(0 ${partAt(i)})`}>
            {marked ? (
              <>
                <rect
                  x="28"
                  y="9"
                  width="284"
                  height={lines.length * LINE + 6}
                  rx="4"
                  fill="#fbdc86"
                />
                <path d="M340-6h-26l8 10-8 10h26Z" fill="#e8a52e" />
              </>
            ) : null}
            <text x="34" fill="#221c18" fontSize="17" fontWeight="600">
              {title}
            </text>
            {lines.map((width, line) => (
              <rect
                key={line}
                x="34"
                y={15 + line * LINE}
                width={width}
                height="7"
                rx="3.5"
                fill={marked ? "#b48c3a" : "#cfc6b6"}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
