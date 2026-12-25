function Pin({ x, y, colour }: { x: number; y: number; colour: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="2" cy="4" r="7" opacity=".25" />
      <circle r="7" fill={colour} />
      <circle cx="-2" cy="-2" r="2.2" fill="#fff" opacity=".6" />
    </g>
  );
}

const PAPER = "#eef4f2";
const TAB = 26;
/** The strips along the bottom with a number on them, but for the two somebody tore off. */
const TABS = [0, 2, 3, 5, 6];
const CUTS = [0, 1, 2, 3, 4, 5, 6, 7];

function RideHome() {
  return (
    <>
      <path d="M-88-60H94V48H-88Z" opacity=".2" />
      {TABS.map((i) => (
        <g key={i} transform={`translate(${-91 + i * TAB} 40)`}>
          <path d={`M0 0h${TAB}v44H0Z`} fill={PAPER} />
          <path
            d="M10 8v28M16 8v20"
            stroke="#9db4b0"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      ))}
      <path d="M-91-66H91V42H-91Z" fill={PAPER} />
      <g fill="#1b3a3d" fontSize="16.5" fontWeight="500" textAnchor="middle">
        <text y="-22" fontSize="19" fontWeight="600">
          Ride to the airport
        </text>
        <text y="3">Wednesday, 2 PM</text>
        <text y="27">4 seats</text>
      </g>
      <path
        d={CUTS.map((i) => `M${-91 + i * TAB} 42v42`).join("")}
        stroke="#b7c9c5"
        strokeWidth="1.5"
      />
      <Pin x={0} y={-54} colour="#d2422f" />
    </>
  );
}

const STUB = "M-46-22h92v16a6 6 0 0 0 0 12v16h-92V6a6 6 0 0 0 0-12Z";

function TicketStub({ colour, ink }: { colour: string; ink: string }) {
  return (
    <>
      <path d={STUB} opacity=".2" transform="translate(2 5)" />
      <path d={STUB} fill={colour} />
      <g stroke={ink}>
        <path d="M22-18v36" strokeWidth="2" strokeDasharray="4 4" />
        <path d="M-34-8h44M-34 6h28" strokeWidth="5" strokeLinecap="round" />
      </g>
    </>
  );
}

/** What else is up on the board: a ride with tabs to tear off, and two ticket stubs. */
export function Flyer({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 340 176" aria-hidden="true">
      <g transform="translate(108 78) rotate(-4)">
        <RideHome />
      </g>
      <g transform="translate(272 84) rotate(14)">
        <TicketStub colour="#f0a27e" ink="#a8512e" />
      </g>
      <g transform="translate(264 62) rotate(-8)">
        <TicketStub colour="#f7cf62" ink="#a87a18" />
      </g>
      <Pin x={262} y={46} colour="#2f6fae" />
    </svg>
  );
}
