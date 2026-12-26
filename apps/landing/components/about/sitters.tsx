import { Arm, Holding } from "../building/arms";
import { Seated } from "../building/sitting";
import { Mug } from "./mug";

type Sitter = { who: string };

function HandOnKnee({ who, side }: Sitter & { side: "left" | "right" }) {
  const across = side === "left" ? -1 : 1;
  return <Arm who={who} elbow={[across * 46, -96]} hand={[across * 28, -80]} />;
}

export function EatingPizza({ who }: Sitter) {
  return (
    <>
      <Seated who={who} />
      <HandOnKnee who={who} side="left" />
      <Arm who={who} elbow={[56, -104]} hand={[44, -142]}>
        <g transform="translate(40 -160) rotate(18) scale(1.05)">
          <path d="M-17-15Q0-23 17-15L0 27Z" fill="#f4c65d" />
          <path d="M-19-13Q0-24 19-13L17-7Q0-17-17-7Z" fill="#c07a35" />
          <g fill="#c5452f">
            <circle cx="-4" cy="-3" r="4" />
            <circle cx="5" cy="4" r="3.4" />
          </g>
        </g>
      </Arm>
    </>
  );
}

export function OnALaptop({ who }: Sitter) {
  return (
    <>
      <Seated who={who} />
      <Holding who={who} elbow={[38, -100]} hand={[46, -84]} width={12}>
        <g transform="translate(0 -78)">
          <path d="M-46-60h92q5 0 5 5v53H-51v-53q0-5 5-5Z" fill="#cfd3dc" />
          <path d="M-42-55h84v49h-84Z" fill="#dfe3ea" />
          <circle cy="-31" r="7" fill="#aeb4c2" />
          <path d="M-58-3H58l-5 7H-53Z" fill="#aab0be" />
        </g>
      </Holding>
    </>
  );
}

export function LeaningOver({ who }: Sitter) {
  return (
    <>
      <Seated who={who} />
      <HandOnKnee who={who} side="right" />
      <Arm who={who} elbow={[-58, -112]} hand={[-73, -140]} />
    </>
  );
}

export function WithAMug({ who }: Sitter) {
  return (
    <>
      <Seated who={who} />
      <HandOnKnee who={who} side="right" />
      <Arm who={who} elbow={[-54, -100]} hand={[-30, -114]}>
        <g transform="translate(-16 -114)">
          <Mug />
        </g>
      </Arm>
    </>
  );
}

export function Waving({ who }: Sitter) {
  return (
    <>
      <Seated who={who} />
      <HandOnKnee who={who} side="left" />
      <Arm who={who} elbow={[62, -130]} hand={[66, -172]} />
    </>
  );
}
