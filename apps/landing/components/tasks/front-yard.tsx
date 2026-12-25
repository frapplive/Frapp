import { FallenLeaves } from "./leaves";

const TREES = [
  { x: 330, y: 456, scale: 1.5 },
  { x: 560, y: 452, scale: 1.25 },
  { x: 1716, y: 456, scale: 1.06 },
  { x: 2010, y: 452, scale: 1.45 },
  { x: 2220, y: 456, scale: 1.1 },
];

function Tree() {
  return (
    <>
      <path d="M-6 0v-100H6V0Z" fill="#2a1f2c" />
      <circle cy="-144" r="50" fill="#8a4a2c" />
      <circle cx="-33" cy="-118" r="34" fill="#74391f" />
      <circle cx="35" cy="-120" r="36" fill="#a35e35" />
      <circle cx="-13" cy="-162" r="20" fill="#b9713f" opacity=".6" />
    </>
  );
}

const ACROSS = 9;
const APART = 880 / ACROSS;
/** Which windows still have a light on, on each floor from the top. */
const FLOORS = [
  { y: -258, lit: [1, 3, 6] },
  { y: -118, lit: [3, 7] },
];
/** The front door is where the middle window would be downstairs. */
const DOOR = { floor: 1, at: 4 };

function Window({ lit }: { lit: boolean }) {
  return (
    <>
      <rect x="-28" y="-5" width="56" height="80" rx="3" fill="#59467b" />
      <path d="M-23 0h46v70h-46Z" fill={lit ? "#e9b063" : "#291e3f"} />
      <path d="M0 0v70M-23 35h46" stroke="#59467b" strokeWidth="3" />
      <path d="M-32 75h64v6h-64Z" fill="#6a5689" />
    </>
  );
}

/** The front of the building at the end of the day: 960 wide, with its bottom left corner at the origin. */
function Building() {
  const middleOf = (window: number) => 40 + APART * (window + 0.5);
  return (
    <>
      <path d="M0 0v-300h960V0Z" fill="#40305c" />
      <path d="M0 0v-18h960V0Z" fill="#33264b" />
      <path d="M-12-314h984v18H-12Z" fill="#6a5689" />
      <path d="M0-296h960v8H0Z" fill="#2c2142" />
      <path d="M0-158h960v7H0Z" fill="#523f73" />
      {FLOORS.flatMap(({ y, lit }, floor) =>
        Array.from({ length: ACROSS }, (_, i) =>
          floor === DOOR.floor && i === DOOR.at ? null : (
            <g
              key={`${floor}-${i}`}
              transform={`translate(${middleOf(i).toFixed(1)} ${y})`}
            >
              <Window lit={lit.includes(i)} />
            </g>
          ),
        ),
      )}
      <g transform={`translate(${middleOf(DOOR.at)})`}>
        <path d="M-46 0v-122q46-26 92 0V0Z" fill="#6a5689" />
        <path d="M-36 0v-114q36-18 72 0V0Z" fill="#7a3f38" />
        <path d="M0 0v-122" stroke="#5a2b28" strokeWidth="3" />
        <circle cx="-8" cy="-52" r="3.5" fill="#f4cb63" />
        <circle cx="8" cy="-52" r="3.5" fill="#f4cb63" />
      </g>
    </>
  );
}

/** The front lawn in November, with the building behind it. */
export function FrontYard({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 2600 520" aria-hidden="true">
      {TREES.map(({ x, y, scale }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
          <Tree />
        </g>
      ))}
      <g transform="translate(690 450)">
        <Building />
      </g>
      <path d="M0 446Q700 428 1300 442T2600 436V520H0Z" fill="#3f5a3c" />
      <path d="M0 458Q700 440 1300 454T2600 448V520H0Z" fill="#2f4a38" />
      <FallenLeaves count={80} from={[10, 464]} to={[2590, 514]} />
    </svg>
  );
}
