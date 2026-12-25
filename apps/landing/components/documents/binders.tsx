const BAYS = 8;
const BAY = { width: 300, height: 330, apart: 332 };
const SHELVES = 4;
const SHELF = { height: BAY.height / SHELVES, board: 9 };
const FLOOR = 452;

/*
 * The binders, over and over. No two of these lists are as long as each other,
 * so no two shelves come out alike.
 */
const WIDTHS = [14, 19, 12, 21, 16, 11, 18, 13, 20, 15, 17];
const HEIGHTS = [58, 51, 64, 55, 61, 50, 66];
const CLOTH = [
  "#5d4a80",
  "#7a5a86",
  "#54487c",
  "#6b5590",
  "#8a5f7a",
  "#4d3d6e",
  "#6b5590",
  "#54487c",
  "#8a5f7a",
  "#5d4a80",
  "#4d3d6e",
  "#7a5a86",
  "#5d4a80",
];
/** Where a few have been taken out, and how much room they left. */
const GAPS: Record<number, number> = { 4: 18, 15: 30, 23: 14 };
const GAPS_REPEAT = 31;

const bayAt = (bay: number) => 60 + bay * BAY.apart;
const boardAt = (shelf: number) =>
  FLOOR - BAY.height + SHELF.height * (shelf + 1) - SHELF.board;

/** One path for each colour, and one for the labels on their spines. */
function fillShelves() {
  const cloth: Record<string, string> = {};
  let labels = "";
  let count = 0;
  for (let bay = 0; bay < BAYS; bay++) {
    for (let shelf = 0; shelf < SHELVES; shelf++) {
      const board = boardAt(shelf);
      const end = bayAt(bay) + BAY.width - 5;
      let x = bayAt(bay) + 6;
      for (;;) {
        const width = WIDTHS[count % WIDTHS.length]!;
        const height = HEIGHTS[count % HEIGHTS.length]!;
        const colour = CLOTH[count % CLOTH.length]!;
        x += GAPS[count % GAPS_REPEAT] ?? 0;
        count += 1;
        if (x + width > end) break;
        cloth[colour] =
          (cloth[colour] ?? "") +
          `M${x} ${board}h${width}v${-height}h${-width}Z`;
        labels += `M${x + width / 4} ${board - height / 2}h${width / 2}v${-height / 4}h${-width / 2}Z`;
        x += width + 1.5;
      }
    }
  }
  return { cloth: Object.entries(cloth), labels };
}

const { cloth, labels } = fillShelves();
const times = (count: number) => Array.from({ length: count }, (_, i) => i);

/** The back wall of the file room: shelves of old binders over a wooden floor. */
export function BinderWall({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 2600 520" aria-hidden="true">
      {times(BAYS).map((bay) => (
        <g key={bay} transform={`translate(${bayAt(bay)})`}>
          <path d={`M-10 ${FLOOR}V110h320v342Z`} fill="#3b2c58" />
          <path d={`M0 ${FLOOR}V122h300v330Z`} fill="#2a1f42" />
        </g>
      ))}
      {cloth.map(([colour, binders]) => (
        <path key={colour} d={binders} fill={colour} />
      ))}
      <path d={labels} fill="#b9a6cf" opacity=".42" />
      {times(BAYS).map((bay) => (
        <path
          key={bay}
          d={times(SHELVES)
            .map(
              (shelf) =>
                `M${bayAt(bay)} ${boardAt(shelf)}h${BAY.width}v${SHELF.board}h${-BAY.width}Z`,
            )
            .join("")}
          fill="#54417a"
        />
      ))}
      <path d="M0 446h2600v74H0Z" fill="#4a2c33" />
      <path d="M0 446h2600v8H0Z" fill="#6d4648" />
      <path
        d={times(22)
          .map((i) => 20 + i * 118)
          .map((x) => `M${x} 454l${Math.round((x - 1300) * 0.12)} 66`)
          .join("")}
        stroke="#38202a"
        strokeWidth="2.5"
      />
    </svg>
  );
}
