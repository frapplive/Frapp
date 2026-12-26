import { Bust } from "../building/bust";
import { YOU } from "../building/people";
import { SHIRTS } from "../building/clothes";

function Wheel({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill="#17121f" />
      <circle r={r * 0.5} fill="#cfc6d8" />
      <circle r={+(r * 0.18).toFixed(1)} fill="#17121f" />
    </g>
  );
}

const Lettering = ({
  x,
  y,
  size,
  children,
}: {
  x: number;
  y: number;
  size: number;
  children: string;
}) => (
  <text
    x={x}
    y={y}
    fill="#ffd976"
    fontSize={size}
    fontWeight="600"
    letterSpacing="-.01em"
    textAnchor="middle"
  >
    {children}
  </text>
);

/** How much of the bus one window takes up, and how big a person is in it. */
const WINDOW = 84;
const RIDER = 0.64;

function Bus({
  id,
  className,
  riders,
  wheels,
  hatches,
  sign,
}: {
  id: string;
  className?: string;
  riders: readonly string[];
  /** Where these are along it. */
  wheels: readonly [number, number];
  hatches: readonly { x: number; width: number }[];
  sign: number;
}) {
  const side = 18 + riders.length * WINDOW;
  const end = side + 86;
  const glare = `${id}-glare`;
  return (
    <svg className={className} viewBox={`0 0 ${end} 330`}>
      <defs>
        <linearGradient id={glare} x2="1" y2="1">
          <stop stopColor="#fff" stopOpacity=".3" />
          <stop offset=".3" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx={end / 2} cy="318" rx={end / 2 - 20} ry="10" opacity=".34" />
      <path
        d={`M14 40q0-26 26-26H${side + 14}q40 0 48 60l12 92v106q0 16-16 16H30q-16 0-16-16Z`}
        fill="#f0bb3e"
      />
      <path
        d={`M14 40q0-26 26-26H${side + 14}q14 0 24 8H40q-16 0-16 18v248q-10-4-10-16Z`}
        fill="#ffd976"
      />
      <path d={`M14 196H${end - 14}v16H14Z`} fill="#b9811a" />
      <path d={`M14 232H${end - 14}v5H14Z`} fill="#b9811a" opacity=".6" />
      {riders.map((who, i) => {
        const x = 40 + i * WINDOW;
        const top = 70 + ((i * 7) % 9);
        return (
          <g key={who}>
            <rect
              x={x - 4}
              y="54"
              width="82"
              height="104"
              rx="12"
              fill="#8f6110"
            />
            <rect x={x} y="58" width="74" height="96" rx="9" fill="#ffe9b0" />
            <g transform={`translate(${x + 37} ${top}) scale(${RIDER})`}>
              <Bust who={who} to={(154 - top) / RIDER} shirt={SHIRTS[who]} />
            </g>
            <rect
              x={x}
              y="58"
              width="74"
              height="96"
              rx="9"
              fill={`url(#${glare})`}
            />
          </g>
        );
      })}
      {/* The windshield, the shade down the front, and the lights. */}
      <path d={`M${side + 26} 60h14q12 8 18 52l5 42h-37Z`} fill="#cfeaf0" />
      <path
        d={`M${side + 32} 154v134h34v-122l-3-12Z`}
        fill="#8f6110"
        opacity=".35"
      />
      <circle cx={side + 64} cy="250" r="10" fill="#fff6d6" />
      <rect x="24" y="238" width="12" height="22" rx="3" fill="#c8392f" />
      {wheels.map((x) => (
        <Wheel key={x} x={x} y={288} r={34} />
      ))}
      {hatches.map(({ x, width }) => (
        <path
          key={x}
          d={`M${x} 14v-8q0-4 4-4h${width - 8}q4 0 4 4v8Z`}
          fill="#d9a22c"
        />
      ))}
      <rect
        x={sign - 85}
        y="172"
        width="170"
        height="58"
        rx="8"
        fill="#1b1524"
      />
      <Lettering x={sign} y={212} size={32}>
        Formal
      </Lettering>
    </svg>
  );
}

export function BigBus({ className }: { className?: string }) {
  return (
    <Bus
      id="big-bus"
      className={className}
      riders={["NL", "AC", "TV", "DO", "EM", "SW", "JP", "KT", "LA"]}
      wheels={[170, 690]}
      hatches={[
        { x: 96, width: 116 },
        { x: 640, width: 96 },
      ]}
      sign={430}
    />
  );
}

export function SmallBus({ className }: { className?: string }) {
  return (
    <Bus
      id="small-bus"
      className={className}
      riders={["OB", "NL", "TV", "EM"]}
      wheels={[96, 320]}
      hatches={[{ x: 70, width: 96 }]}
      sign={220}
    />
  );
}

const IN_THE_CAR = [
  { who: "PR", x: 85, y: 78 },
  { who: "CH", x: 198, y: 80 },
  { who: YOU, x: 304, y: 78 },
];

const CAR_WINDOWS = (
  <>
    <rect x="36" y="76" width="98" height="66" rx="8" />
    <rect x="149" y="76" width="98" height="66" rx="8" />
    <path d="M270 76h44q14 0 20 13l24 53h-88q-8 0-8-8V84q0-8 8-8Z" />
  </>
);

/** Exec's car, with where it is going on the roof. */
export function Car() {
  return (
    <svg viewBox="0 0 420 250">
      <defs>
        <clipPath id="car-windows">{CAR_WINDOWS}</clipPath>
      </defs>
      <ellipse cx="208" cy="236" rx="194" ry="9" opacity=".3" />
      <path
        d="M14 206V86q0-28 28-28h270q28 0 40 26l27 60q25 6 25 32v36q0 10-10 10H30q-16 0-16-16Z"
        fill="#4fa6a0"
      />
      <path
        d="M14 156V86q0-28 28-28h270q28 0 40 26l27 60 6 12Z"
        fill="#f3ead9"
      />
      <path d="M14 156h381l3 8H14Z" fill="#2c6f6d" />
      <g fill="#ffe9b0">{CAR_WINDOWS}</g>
      <g clipPath="url(#car-windows)">
        {IN_THE_CAR.map(({ who, x, y }) => (
          <g key={who} transform={`translate(${x} ${y}) scale(.68)`}>
            <Bust who={who} to={130} shirt={SHIRTS[who]} />
          </g>
        ))}
      </g>
      <circle cx="386" cy="180" r="10" fill="#fff6d6" />
      <path d="M14 176h13v22H14Z" fill="#c8392f" />
      <path d="M254 160v60M141 160v60" stroke="#2c6f6d" strokeWidth="2.5" />
      <path
        d="M264 178h20M118 178h16"
        stroke="#2c6f6d"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <Wheel x={98} y={212} r={30} />
      <Wheel x={318} y={212} r={30} />
      <rect x="110" y="6" width="180" height="40" rx="7" fill="#1b1524" />
      <path d="M140 46h7v13h-7ZM253 46h7v13h-7Z" fill="#1b1524" />
      <Lettering x={200} y={33} size={23}>
        Exec dinner
      </Lettering>
    </svg>
  );
}
