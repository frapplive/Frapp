import { tintFor, YOU } from "../building/people";
import { Standing } from "../building/standing";
import styles from "./shelves.module.css";
import { SoccerBall } from "./soccer-ball";

/** A labelled box standing at `x`, `floor`. What is on it or in it is drawn from its top left corner. */
function Box({
  x,
  floor,
  width: w,
  height: h,
  label,
  month,
  cardboard,
  open = false,
  behind,
  children,
}: {
  x: number;
  floor: number;
  width: number;
  height: number;
  label: string;
  month?: string;
  cardboard?: string;
  open?: boolean;
  /** What stands on it, or sticks out of it when it is open. */
  behind?: React.ReactNode;
  /** What hangs down its front. */
  children?: React.ReactNode;
}) {
  const paper = {
    width: Math.min(w - 18, Math.max(74, label.length * 11.8 + 22)),
    height: month ? 54 : 38,
  };
  const top = (h - paper.height) / 2 + 5;
  const side = `M0 0h${w}v${h}H0Z`;
  return (
    <g
      className={styles.box}
      transform={`translate(${x} ${floor - h})`}
      style={
        cardboard
          ? ({ "--cardboard": cardboard } as React.CSSProperties)
          : undefined
      }
    >
      {open ? (
        <>
          <path className={styles.within} d={`M0 0l12-16H${w - 12}L${w} 0Z`} />
          <path
            className={styles.lit}
            d={`M0 0l12-16-22-11-14 13ZM${w} 0l-12-16 22-11 14 13Z`}
          />
        </>
      ) : null}
      {behind}
      <path className={styles.side} d={side} />
      {open ? (
        <path className={styles.lit} d={`M0 0h${w}v4H0Z`} />
      ) : (
        <>
          <path className={styles.shut} d={`M0 0h${w}v12H0Z`} />
          <path
            className={styles.lit}
            d={`M${w / 2 - 9} 0h18v${h}h-18Z`}
            opacity=".4"
          />
        </>
      )}
      <g transform={`translate(${w / 2} ${top})`} textAnchor="middle">
        <rect
          x={-paper.width / 2}
          width={paper.width}
          height={paper.height}
          rx="4"
          fill="#fbf5ea"
        />
        <text
          y={month ? 24 : 26}
          fill="#241d18"
          fontSize="20.5"
          fontWeight="600"
        >
          {label}
        </text>
        {month ? (
          <text y="43" fill="#6b5a48" fontSize="15" fontWeight="500">
            {month}
          </text>
        ) : null}
      </g>
      {children}
    </g>
  );
}

const Football = () => (
  <g transform="translate(64 -29.5) rotate(-24)">
    <ellipse rx="42" ry="25" fill="#8a4524" />
    <path
      d="M-14 0h28M-9-5V5M-3-5V5M3-5V5M9-5V5M-28-18q7 18 0 36M28-18q-7 18 0 36"
      fill="none"
      stroke="#fbf5ea"
      strokeWidth="2.6"
    />
  </g>
);

const Cone = () => (
  <g transform="translate(136 -60)">
    <path d="M14 0h12l16 72H-2Z" fill="#e8793a" />
    <path d="M9 20h22l5 18H4Z" fill="#fbf5ea" />
  </g>
);

const CupsAndPie = () => (
  <>
    <path d="M44-36h38l-6 40H50ZM48-60h30l-4 30H52Z" fill="#c8392f" />
    <path d="M42-38h42v7H42ZM46-62h34v6H46Z" fill="#fbf5ea" />
    <path d="M106-20h84l-10 22h-64Z" fill="#cfc6d8" />
    <path d="M102-20q4-22 46-22t46 22Z" fill="#c98544" />
    <path
      d="M116-26q8-9 14-10M140-28q4-9 8-10M164-27q2-8 0-9"
      fill="none"
      stroke="#8a4524"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </>
);

const BULBS = [
  [17, 17, "#ffd76a"],
  [32, 33, "#e0607a"],
  [54, 32, "#5cc8f0"],
  [73, 18, "#ffd76a"],
  [90, 26, "#7fdc97"],
  [112, 30, "#e0607a"],
  [133, 18, "#5cc8f0"],
] as const;

/** A string of them, coming out of their box. */
const Lights = () => (
  <>
    <path
      d="M14 0q0 34 30 34t34-32q4 28 32 28t30-30"
      fill="none"
      stroke="#1b1524"
      strokeWidth="3"
    />
    {BULBS.map(([x, y, fill]) => (
      <circle key={x} cx={x} cy={y} r="6.5" fill={fill} />
    ))}
  </>
);

const DiscoBall = ({ x }: { x: number }) => (
  <g transform={`translate(${x} -22)`}>
    <circle r="38" fill="#e9dff5" />
    <path
      d="M-36-13h72M-38 2h76M-35 16h70M0-38v76M-16-34q-11 34 0 68M16-34q11 34 0 68"
      fill="none"
      stroke="#a993c9"
      strokeWidth="2"
    />
    <path d="M-22-22l9-4-1 10-9 2ZM8-9l8 1v8l-8-1Z" fill="#fff" />
  </g>
);

const TeddyBear = () => (
  <g transform="translate(118 -52) scale(.8)">
    <circle cx="14" cy="8" r="9" fill="#8a5a34" />
    <circle cx="50" cy="8" r="9" fill="#8a5a34" />
    <circle cx="14" cy="8" r="4.5" fill="#d9a273" />
    <circle cx="50" cy="8" r="4.5" fill="#d9a273" />
    <path d="M8 28a24 24 0 0 1 48 0v50H8Z" fill="#9c683e" />
    <ellipse cx="32" cy="34" rx="11" ry="8.5" fill="#e3b98c" />
    <circle cx="23" cy="24" r="3" fill="#1b1016" />
    <circle cx="41" cy="24" r="3" fill="#1b1016" />
    <path d="M28 31h8l-4 4Z" fill="#1b1016" />
  </g>
);

const Books = () => (
  <>
    <path d="M274 276v-70h20v70Z" fill="#7362cc" />
    <path d="M298 276v-88h18v88Z" fill="#c0603f" />
    <path d="M320 276v-64h22v64Z" fill="#f0e3cd" />
    <path d="M274 218h20v5h-20ZM320 224h22v5h-22Z" fill="#fff" opacity=".4" />
  </>
);

const SUDS = [
  [68, 630, 9],
  [82, 623, 12],
  [100, 628, 11],
  [113, 632, 8],
] as const;

const Bucket = () => (
  <>
    <path d="M56 640h66l-8 60H64Z" fill="#4f9fc0" />
    <path d="M52 634h74v9H52Z" fill="#7cc4dc" />
    <path d="M60 636q29-50 58 0" fill="none" stroke="#cfc6d8" strokeWidth="4" />
    {SUDS.map(([x, y, r]) => (
      <circle key={x} cx={x} cy={y} r={r} fill="#fff" fillOpacity=".92" />
    ))}
  </>
);

const Broom = () => (
  <>
    <path d="M424 520l14-1 12 116-14 1Z" fill="#c08350" />
    <path d="M426 634h34l4 16h-42Z" fill="#c0472f" />
    <path d="M422 650h42l12 50h-66Z" fill="#ecc878" />
    <path
      d="M430 654l-6 46M439 654l-2 46M448 654l3 46M457 654l7 46"
      stroke="#b98a3c"
      strokeWidth="2.4"
    />
  </>
);

/** You, with the toy drive in your hands. */
function You({ x }: { x: number }) {
  const { back, front } = tintFor(YOU);
  return (
    <g transform={`translate(${x})`}>
      <ellipse cy="703" rx="66" ry="8" opacity=".3" />
      <g transform="translate(0 702) scale(1.16)">
        <Standing who={YOU} trousers="#3d2b4d" />
      </g>
      <path
        d="M-38 548Q-96 556-92 606M38 548Q96 556 92 606"
        fill="none"
        stroke="#e3b04a"
        strokeWidth="25"
        strokeLinecap="round"
      />
      <Box
        x={-84}
        floor={634}
        width={168}
        height={104}
        label="Toy drive"
        month="November 2025"
        open
        behind={<TeddyBear />}
      />
      <g fill={back} stroke={front} strokeWidth="2">
        <rect x="-102" y="594" width="30" height="24" rx="12" />
        <rect x="72" y="594" width="30" height="24" rx="12" data-pipe="hand" />
      </g>
    </g>
  );
}

/** How far down the two shelves are, and the floor under them. */
const TOP = 276;
const MIDDLE = 486;
const FLOOR = 700;

const FORMAL = "#a8456f";

/** What is on the middle shelf, where a laptop has room for one more box. */
const MIDDLE_SHELF = {
  wide: (
    <>
      <Box
        x={44}
        floor={MIDDLE}
        width={204}
        height={120}
        label="Friendsgiving"
        cardboard="#b97c45"
        behind={<CupsAndPie />}
      />
      <Box x={268} floor={MIDDLE} width={152} height={120} label="Lights">
        <Lights />
      </Box>
      <Box
        x={430}
        floor={MIDDLE}
        width={116}
        height={120}
        label="Formal"
        cardboard={FORMAL}
        open
        behind={<DiscoBall x={58} />}
      />
    </>
  ),
  narrow: (
    <>
      <Box x={44} floor={MIDDLE} width={152} height={120} label="Lights">
        <Lights />
      </Box>
      <Box
        x={218}
        floor={MIDDLE}
        width={130}
        height={120}
        label="Formal"
        cardboard={FORMAL}
        open
        behind={<DiscoBall x={60} />}
      />
    </>
  ),
};

/** How far across the shelves go, and the whole closet with you in it. */
const SIZES = {
  wide: { across: 560, width: 800 },
  narrow: { across: 360, width: 624 },
};

/** The shelves, with you beside them. A phone gets narrower ones. */
export function Shelves({
  size,
  className,
}: {
  size: keyof typeof SIZES;
  className?: string;
}) {
  const { across, width } = SIZES[size];
  const middle = 20 + across / 2;
  // Each picture has its own fills: one that isn't shown has none to lend.
  const id = (fill: string) => `closet-${size}-${fill}`;
  const shelf = (y: number) => (
    <>
      <path d={`M20 ${y}h${across}v14H20Z`} fill="#efe2cf" />
      <path d={`M24 ${y + 14}h${across - 8}v7H24Z`} opacity=".28" />
    </>
  );
  return (
    <svg className={className} viewBox={`0 0 ${width} 712`}>
      <defs>
        <radialGradient id={id("light")} cx=".5" cy=".08" r=".9">
          <stop stopColor="#ffe08a" stopOpacity=".34" />
          <stop offset="1" stopColor="#ffe08a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("glow")}>
          <stop stopColor="#ffe08a" stopOpacity=".42" />
          <stop offset="1" stopColor="#ffe08a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={`M20 20h${across}v680H20Z`} fill="#1c4a3e" />
      <path d={`M20 20h${across}v680H20Z`} fill={`url(#${id("light")})`} />
      <circle cx={middle} cy="58" r="120" fill={`url(#${id("glow")})`} />
      <path
        d={`M8 0h${across + 24}v20H8ZM8 0h16v${FLOOR}H8ZM${across + 16} 0h16v${FLOOR}h-16Z`}
        fill="#efe2cf"
      />
      <path d={`M${middle} 20v28`} stroke="#1b1524" strokeWidth="3" />
      <circle cx={middle} cy="58" r="12" fill="#fff0c4" />
      <Box
        x={48}
        floor={TOP}
        width={206}
        height={104}
        label="Flag football"
        month="November 2025"
        behind={
          <>
            <Football />
            <Cone />
          </>
        }
      />
      <Books />
      {shelf(TOP)}
      {MIDDLE_SHELF[size]}
      {shelf(MIDDLE)}
      <Bucket />
      <Box x={170} floor={FLOOR} width={176} height={116} label="Car wash" />
      {size === "wide" ? (
        <>
          <Broom />
          <g transform="translate(526 670) scale(1.875)">
            <SoccerBall />
          </g>
        </>
      ) : null}
      <path d={`M20 694h${across}v6H20Z`} opacity=".3" />
      <You x={across + 148} />
    </svg>
  );
}
