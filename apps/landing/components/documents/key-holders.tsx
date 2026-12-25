import { Arm } from "../building/arms";
import { YOU } from "../building/people";
import { Someone } from "../building/standing";
import styles from "./keys-room.module.css";

/** Everybody a folder can be opened to, from the top. */
const TIERS = [
  { who: YOU, trousers: "#3d2b4d", tier: ["Exec board"] },
  { who: "CH", trousers: "#33405c", tier: ["Officers", "and chairs"] },
  { who: "LA", trousers: "#3a3148", tier: ["Members"] },
  { who: "HG", trousers: "#2c3a55", tier: ["New", "members"] },
];

const SIZES = {
  wide: {
    width: 560,
    height: 304,
    floor: 252,
    first: 66,
    apart: 140,
    scale: 1,
    names: { below: 30, type: 16.5 },
  },
  narrow: {
    width: 360,
    height: 218,
    floor: 172,
    first: 44,
    apart: 90,
    scale: 0.68,
    names: { below: 24, type: 14 },
  },
};

function Key() {
  return (
    <g fill="#fdc554">
      <path d="M-5 14H5v52l-5 6-5-6Z" />
      <path d="M5 40h12v9H5ZM5 54h9v9H5Z" />
      <circle r="19" />
      <circle cy="-4" r="7.5" fill="#1b4c55" />
      <path
        d="M-13-9a16 16 0 0 1 13-9"
        fill="none"
        stroke="#fff3cf"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  );
}

/** Four people in a row, and the first `keys` of them holding one up. */
export function KeyHolders({
  className,
  size,
  keys,
}: {
  className?: string;
  size: keyof typeof SIZES;
  keys: number;
}) {
  const { width, height, floor, first, apart, scale, names } = SIZES[size];
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {TIERS.map(({ who, trousers, tier }, i) => (
        <g key={who} transform={`translate(${first + i * apart} ${floor})`}>
          <g transform={`scale(${scale})`} data-key={i < keys || undefined}>
            <Someone who={who} trousers={trousers} />
            <Arm who={who} elbow={[-50, -84]} hand={[-46, -46]} />
            <g className={styles.without}>
              <Arm who={who} elbow={[50, -84]} hand={[46, -46]} />
            </g>
            <g className={styles.with}>
              <Arm who={who} elbow={[58, -92]} hand={[56, -140]}>
                <g transform="translate(56 -158) rotate(180) scale(.98)">
                  <Key />
                </g>
              </Arm>
            </g>
          </g>
          <text
            fill="#fff"
            fontSize={names.type}
            fontWeight="500"
            textAnchor="middle"
          >
            {tier.map((line, l) => (
              <tspan key={line} x="0" y={names.below + l * names.type * 1.2}>
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  );
}
