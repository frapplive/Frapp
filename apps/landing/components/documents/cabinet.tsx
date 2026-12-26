import { Folder, MANILA } from "./folder";

const WIDTH = 200;
const MIDDLE = WIDTH / 2;
/** How far down each drawer is under the one over it. */
const DRAWER = 62;
const FRONT = "#2f7f88";
const LIT = "#58989f";

/** A drawer's name on a card, in a brass holder. */
function NamePlate({
  y,
  width,
  type,
  children,
}: {
  y: number;
  width: number;
  /** The size of the lettering. */
  type: number;
  children: string;
}) {
  const height = type * 1.6;
  return (
    <>
      <rect
        x={MIDDLE - width / 2 - 3}
        y={y - 3}
        width={width + 6}
        height={height + 6}
        rx="4"
        fill="#d6ab55"
      />
      <rect
        x={MIDDLE - width / 2}
        y={y}
        width={width}
        height={height}
        rx="2"
        fill="#fbf4e2"
      />
      <text
        x={MIDDLE}
        y={y + type * 1.14}
        fill="#2b2118"
        fontSize={type}
        fontWeight="600"
        textAnchor="middle"
      >
        {children}
      </text>
    </>
  );
}

function Handle({ y, width = 46 }: { y: number; width?: number }) {
  const bar = { x: MIDDLE - width / 2, width, height: 7, rx: 3.5 };
  return (
    <>
      <rect {...bar} y={y + 2} opacity=".22" />
      <rect {...bar} y={y} fill="#e9c06a" />
    </>
  );
}

/** `covered`: the drawer over it is open, and in the way of its handle. */
function Drawer({ name, covered }: { name: string; covered: boolean }) {
  return (
    <>
      <rect x="7" width="186" height="57" rx="4" fill={FRONT} />
      <path d="M7 4q0-4 4-4h178q4 0 4 4Z" fill={LIT} opacity=".7" />
      <NamePlate y={9} width={Math.max(84, name.length * 8.3 + 16)} type={15}>
        {name}
      </NamePlate>
      {covered ? null : <Handle y={DRAWER - 18} />}
    </>
  );
}

/** Pulled out towards you, so it's a little lower and larger than the rest, with its folders standing in it. */
function OpenDrawer({ name }: { name: string }) {
  return (
    <>
      <rect x="7" width="186" height="57" rx="3" fill="#0d1319" />
      <path d="M7 14h186l19 30H-12Z" fill="#070b10" />
      {[MANILA[1], MANILA[0], MANILA[2]].map((colour, i) => (
        <g
          key={colour}
          transform={`translate(${6 + i * 52} ${8 + (i % 2) * 5})`}
        >
          <Folder
            width={84}
            height={52}
            colour={colour}
            tab={[0.12 + 0.2 * i, 0.3]}
          />
        </g>
      ))}
      <path d="M-12 101h224l-8 12H-4Z" opacity=".3" />
      <rect x="-12" y="38" width="224" height="61" rx="5" fill="#438b93" />
      <path d="M-12 43q0-5 5-5h214q5 0 5 5Z" fill={LIT} />
      <NamePlate y={49} width={Math.max(92, name.length * 9 + 18)} type={16}>
        {name}
      </NamePlate>
      <Handle y={82} width={52} />
    </>
  );
}

/** A filing cabinet standing at the origin, by its left side. What's on top of it is drawn from its top left corner. */
export function Cabinet({
  drawers,
  open,
  children,
}: {
  /** What's on each drawer, from the top. */
  drawers: readonly string[];
  /** The one that's open. */
  open?: string;
  children: React.ReactNode;
}) {
  const down = (i: number) => `translate(0 ${12 + i * DRAWER})`;
  return (
    <g transform="translate(0 -274)">
      <g transform="translate(0 -7)">{children}</g>
      <ellipse cx={MIDDLE} cy="276" rx="112" ry="8" opacity=".32" />
      <path d="M10 266h180v8H10Z" fill="#17121f" />
      <rect width={WIDTH} height="268" rx="5" fill="#276973" />
      <path d="M-5-3q0-5 5-5h200q5 0 5 5v7H-5Z" fill={LIT} />
      {drawers.map((name, i) =>
        name === open ? null : (
          <g key={name} transform={down(i)}>
            <Drawer
              name={name}
              covered={open !== undefined && drawers[i - 1] === open}
            />
          </g>
        ),
      )}
      {open ? (
        <g transform={down(drawers.indexOf(open))}>
          <OpenDrawer name={open} />
        </g>
      ) : null}
    </g>
  );
}

export function Lamp() {
  return (
    <>
      <rect x="-20" y="-6" width="40" height="6" rx="3" fill="#d6ab55" />
      <path d="M0-6v-34" stroke="#d6ab55" strokeWidth="5" />
      <path d="M-34-40q0-18 18-18h32q18 0 18 18Z" fill="#2f8a6a" />
      <path d="M-30-40h60v4h-60Z" fill="#ffe6a8" />
      <path
        d="M-22-53q4-3 10-3"
        fill="none"
        stroke="#7fd0ae"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  );
}

export function Plant() {
  return (
    <>
      <path
        d="M0-22C-6-52-30-52-36-42-24-38-14-32 0-22ZM0-22C6-58 28-60 36-50 26-44 12-38 0-22ZM0-22C-10-48-8-70 2-78 10-64 8-42 0-22Z"
        fill="#4f9a63"
      />
      <path
        d="M0-22C-4-44-2-58 2-70"
        fill="none"
        stroke="#2f6b43"
        strokeWidth="2"
      />
      <path d="M-19-26h38l-5 26h-28Z" fill="#c0603f" />
      <path d="M-21-30h42v8h-42Z" fill="#d97a55" />
    </>
  );
}

/** A box of last year's, standing at the origin by its left side. */
export function LastYear() {
  return (
    <>
      <rect y="-46" width="84" height="46" rx="2" fill="#c98d52" />
      <path d="M-4-49h92v13H-4Z" fill="#dba66c" />
      <rect x="31" y="-32" width="22" height="6" rx="3" fill="#7d4f26" />
      <text
        x="42"
        y="-10"
        fill="#4a2c10"
        fontSize="12.5"
        fontWeight="600"
        textAnchor="middle"
      >
        fall 2025
      </text>
    </>
  );
}
