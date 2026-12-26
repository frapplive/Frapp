import { Ballot, BallotShadow } from "./ballot";
import { Calendar, CalendarShadow } from "./calendar";
import { Clipboard, ClipboardShadow } from "./clipboard";
import { Cups, CupsShadow } from "./cups";
import { Folders, FoldersInABox, FoldersShadow } from "./folders";
import { Headset, HeadsetShadow } from "./headset";
import { Keys, KeysShadow } from "./keys";
import { Magnifier, MagnifierShadow } from "./magnifier";
import { Notes, NotesInABox, NotesShadow } from "./notes";
import { Pins, PinsShadow } from "./pins";
import { Postcard, PostcardShadow } from "./postcard";
import { Recorder, RecorderShadow } from "./recorder";
import { Robot, RobotShadow } from "./robot";
import { Signs, SignsShadow } from "./signs";
import { Spool, SpoolShadow } from "./spool";

/** Every thing on these pages, about 120 across around the origin, and the shadow it has on a blanket. */
const THINGS = {
  ballot: [Ballot, BallotShadow],
  calendar: [Calendar, CalendarShadow],
  clipboard: [Clipboard, ClipboardShadow],
  cups: [Cups, CupsShadow],
  folders: [Folders, FoldersShadow],
  headset: [Headset, HeadsetShadow],
  keys: [Keys, KeysShadow],
  magnifier: [Magnifier, MagnifierShadow],
  notes: [Notes, NotesShadow],
  pins: [Pins, PinsShadow],
  postcard: [Postcard, PostcardShadow],
  recorder: [Recorder, RecorderShadow],
  robot: [Robot, RobotShadow],
  signs: [Signs, SignsShadow],
  spool: [Spool, SpoolShadow],
} satisfies Record<string, readonly [React.FC, React.FC]>;
export type ThingName = keyof typeof THINGS;

/** The ones that stand up in a moving box. */
const IN_A_BOX: Partial<Record<ThingName, React.FC>> = {
  folders: FoldersInABox,
  notes: NotesInABox,
};

/**
 * Each of `things` drawn once, and shown nowhere: a thing is on a blanket, on
 * the board and in a box, at two sizes of the page. `children` are other
 * `defs` those need.
 */
export function Sheet({
  things,
  children,
}: {
  things: readonly ThingName[];
  children: React.ReactNode;
}) {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
    >
      <defs>
        {things.map((name) => {
          const [Drawn, Shadow] = THINGS[name];
          return [
            <g key={name} id={`thing-${name}`}>
              <Drawn />
            </g>,
            <g key={`${name}'s shadow`} id={`shadow-${name}`}>
              <Shadow />
            </g>,
          ];
        })}
        {children}
      </defs>
    </svg>
  );
}

/** A thing lying in a drawing with its shadow, around the origin. */
export function Thing({ name }: { name: ThingName }) {
  return (
    <>
      <use href={`#shadow-${name}`} x="5" y="8" opacity=".26" />
      <use href={`#thing-${name}`} />
    </>
  );
}

/** A thing on its own. */
export function ThingPicture({
  className,
  name,
  inABox = false,
  turn = 0,
}: {
  className?: string;
  name: ThingName;
  inABox?: boolean;
  turn?: number;
}) {
  const Standing = inABox ? IN_A_BOX[name] : undefined;
  return (
    <svg className={className} viewBox="-66 -66 132 132" aria-hidden="true">
      <g transform={turn ? `rotate(${turn})` : undefined}>
        {Standing ? <Standing /> : <use href={`#thing-${name}`} />}
      </g>
    </svg>
  );
}
