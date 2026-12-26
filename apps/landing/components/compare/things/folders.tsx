const WIDE = { flat: 78, boxed: 80 };

/** The one in front last, with how tall each is. */
const FOLDERS = [
  {
    fill: "#d98f3e",
    flat: { place: "translate(-8 -26) rotate(-6)", height: 54 },
    boxed: { place: "translate(-13 -6) rotate(-7)", height: 92 },
  },
  {
    fill: "#4f8fd0",
    flat: { place: "translate(9 -2) rotate(4)", height: 54 },
    boxed: { place: "translate(12 4) rotate(6)", height: 84 },
  },
  {
    fill: "#4c9a68",
    flat: { place: "translate(-3 25) rotate(-2)", height: 54 },
    boxed: { place: "translate(-3 20) rotate(-2)", height: 76 },
  },
];

/** One with a paper in it, around the middle of its front. */
function Folder({
  fill,
  width,
  height,
}: {
  fill: string;
  width: number;
  height: number;
}) {
  const [x, y] = [width / 2, height / 2];
  return (
    <>
      <path
        d={`M${-x} ${-y}q0-5 5-5h20q4 0 6 4l2 4h${width - 38}q5 0 5 5V${y}H${-x}Z`}
        fill={`color-mix(in srgb, ${fill}, #000 20%)`}
      />
      <path d={`M${6 - x} ${4 - y}H${x - 5}V${y}H${6 - x}Z`} fill="#fffaf0" />
      <path
        d={`M${-x} ${13 - y}H${x}V${y - 5}q0 5-5 5H${5 - x}q-5 0-5-5Z`}
        fill={fill}
      />
      <rect
        x={10 - x}
        y={24 - y}
        width="30"
        height="9"
        rx="2"
        fill="#fffaf0"
        opacity=".9"
      />
    </>
  );
}

function Three({ lying }: { lying: "flat" | "boxed" }) {
  return FOLDERS.map(({ fill, ...folder }) => (
    <g key={fill} transform={folder[lying].place}>
      <Folder fill={fill} width={WIDE[lying]} height={folder[lying].height} />
    </g>
  ));
}

/** Three folders: documents. */
export const Folders = () => <Three lying="flat" />;
/** The same ones standing in a box. */
export const FoldersInABox = () => <Three lying="boxed" />;

export function FoldersShadow() {
  return <path d="M-46-56H36V-24H48V24H38V54H-44V10H-30V-10H-46Z" />;
}
