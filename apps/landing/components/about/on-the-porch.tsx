import { mix } from "../building/numbers";

function Shoe({ colour }: { colour: string }) {
  return (
    <>
      <path
        d="M-34 0v-24q0-6 7-6h12q4 0 6 4 5 9 22 11 21 3 21 13v2Z"
        fill={colour}
      />
      <path d="M-35-3H35q2 9-5 9H-30q-6 0-5-9Z" fill="#f4eee2" />
      <path
        d="M-11-21l8 6M-4-17l7 5"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity=".85"
      />
    </>
  );
}

/** Somebody's shoes, one a little in front of the other. */
export function Shoes({ colour }: { colour: string }) {
  return (
    <>
      <ellipse cx="7" cy="8" rx="54" ry="8" opacity=".3" />
      <g transform="translate(0 -7)">
        <Shoe colour={mix(colour, "#000", 22)} />
      </g>
      <g transform="translate(15 5)">
        <Shoe colour={colour} />
      </g>
    </>
  );
}

const LEAVES = [
  { turned: -64, length: 96, width: 22, colour: "#2b6552" },
  { turned: 66, length: 92, width: 22, colour: "#2b6552" },
  { turned: -38, length: 124, width: 25, colour: "#337761" },
  { turned: 41, length: 120, width: 25, colour: "#337761" },
  { turned: -13, length: 146, width: 26, colour: "#40906f" },
  { turned: 15, length: 138, width: 26, colour: "#4a9c7a" },
];

/** A plant in a pot. The origin is on the floor under it. */
export function PottedPlant() {
  return (
    <>
      <ellipse cy="2" rx="56" ry="8" opacity=".3" />
      {LEAVES.map(({ turned, length, width, colour }) => {
        const [low, high] = [length * 0.3, length * 0.75].map(Math.round);
        return (
          <g key={turned} transform={`translate(0 -78) rotate(${turned})`}>
            <path
              d={`M0 0C${-width} ${-low!} ${-width} ${-high!} 0 ${-length}C${width} ${-high!} ${width} ${-low!} 0 0Z`}
              fill={colour}
            />
            <path
              d={`M0-6V${-Math.round(length * 0.86)}`}
              stroke="#1f5142"
              strokeWidth="2.5"
            />
          </g>
        );
      })}
      <path d="M-42-78H42L33 0H-33Z" fill="#c9824f" />
      <path d="M-48-84H48v17H-48Z" fill="#e09a64" />
      <path d="M-42-67H42l-.8 7h-82.4Z" opacity=".16" />
    </>
  );
}
