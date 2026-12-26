import { YOU } from "../../building/people";
import { Face } from "../../building/face";

/** Whose job each is, the one in front last. */
const NOTES = [
  {
    who: "NL",
    paper: "#ffd76a",
    line: 36,
    flat: "translate(-26 -20) rotate(-8)",
    boxed: "translate(-34 16) rotate(-9)",
  },
  {
    who: "DO",
    paper: "#f59fb0",
    line: 30,
    flat: "translate(28 -14) rotate(7)",
    boxed: "translate(34 17) rotate(8)",
  },
  {
    who: YOU,
    paper: "#9fdccb",
    line: 34,
    flat: "translate(2 28) rotate(-3)",
    boxed: "translate(0 6) rotate(-2)",
  },
];

function Three({ lying }: { lying: "flat" | "boxed" }) {
  return NOTES.map(({ who, paper, line, ...place }) => (
    <g key={who} transform={place[lying]}>
      <path d="M-27-27H27V17L17 27H-27Z" fill={paper} />
      <path d="M27 17H17V27Z" fill={`color-mix(in srgb, ${paper}, #000 22%)`} />
      <path d="M-27-27H27V-18H-27Z" opacity=".07" />
      <g fill="#241f2c">
        <rect x="-19" y="-10" width={line} height="5" rx="2.5" opacity=".72" />
        <rect
          x="-19"
          y="-1"
          width={Math.round(line * 0.62)}
          height="5"
          rx="2.5"
          opacity=".4"
        />
      </g>
      <Face who={who} x={-11} y={16} r={8} outline={0.9} />
    </g>
  ));
}

/** Three sticky notes with a job on each, and whose it is: tasks. */
export const Notes = () => <Three lying="flat" />;
/** The same ones in a row, sticking out of a box. */
export const NotesInABox = () => <Three lying="boxed" />;

export function NotesShadow() {
  return NOTES.map(({ who, flat }) => (
    <path key={who} d="M-27-27H27V27H-27Z" transform={flat} />
  ));
}
