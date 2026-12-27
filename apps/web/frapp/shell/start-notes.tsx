import type { ReactNode } from "react";
import {
  APP_GATE_WORDS,
  ERROR_CARD_WORDS,
  OFFLINE_COPY,
  TRY_AGAIN,
} from "@repo/validation";
import { FRAME_ROW_ATTRIBUTE } from "@/lib/shell-cache/frame-copy";
import {
  START_ATTRIBUTE,
  START_NOTE_ATTRIBUTE,
  START_RETRY_ATTRIBUTE,
  START_TRYING_ATTRIBUTE,
  type StartNote,
} from "../root/watch-start";
import { Button } from "@repo/ui/web/button";
import { Pane } from "../ui/pane";
import { StateCard } from "@repo/ui/web/error-card";

/** On what a note takes the place of: the page's loading shape. */
const SHAPE_ATTRIBUTE = "data-start-shape";

const NOTES: readonly {
  note: StartNote;
  title: string;
  line: string;
}[] = [
  {
    note: "slow",
    title: APP_GATE_WORDS.slowTitle,
    line: APP_GATE_WORDS.slowLine,
  },
  { note: "offline", title: APP_GATE_WORDS.failedTitle, line: OFFLINE_COPY },
  { note: "broken", title: APP_GATE_WORDS.failedTitle, line: TRY_AGAIN },
];

/** Which of them shows, by the frame's own attribute. */
export const START_NOTES_CSS = [
  `[${START_NOTE_ATTRIBUTE}]{display:none}`,
  `[${START_ATTRIBUTE}]:not([${START_ATTRIBUTE}=""]) [${SHAPE_ATTRIBUTE}]{display:none}`,
  ...NOTES.map(
    ({ note }) =>
      `[${START_ATTRIBUTE}="${note}"] [${START_NOTE_ATTRIBUTE}="${note}"]{display:contents}`,
  ),
  // The sidebar beside a card (`SidebarFrame`, `watchStart`), and beside a
  // slow start what in it needs the app, for it isn't a moment any more.
  `nav[inert] :is([${FRAME_ROW_ATTRIBUTE}],button),`,
  `[${START_ATTRIBUTE}="slow"] nav :is([${FRAME_ROW_ATTRIBUTE}="more"],button)`,
  `{color:var(--fr-color-text-off)}`,
  `[${START_TRYING_ATTRIBUTE}] [${START_RETRY_ATTRIBUTE}]{color:var(--fr-color-text-faint)}`,
].join("");

/**
 * The page's place in the empty frame (`app-frame.tsx`): its loading shape,
 * and what stands there instead when the app is slow to start or can't
 * (Paul, 2026-12-25: the sidebar stays, and the card is in the page).
 *
 * All of it is in the page the server sends, because the start it speaks of
 * is the one where none of the app's code came: the page's own script shows
 * the note that is true (`watchStart`) by the attribute on the frame, and
 * answers its button. Once the app runs, the gate passes a card of its own.
 */
export function StartNotes({ children }: { children: ReactNode }) {
  return (
    <>
      <div {...{ [SHAPE_ATTRIBUTE]: "" }} className="fr:contents">
        {children}
      </div>
      {NOTES.map(({ note, title, line }) => (
        <div key={note} {...{ [START_NOTE_ATTRIBUTE]: note }}>
          <NotePane>
            <StateCard
              problem={note !== "slow"}
              title={title}
              line={line}
              action={
                note === "slow" ? null : (
                  <Button
                    label={ERROR_CARD_WORDS.retry}
                    size="small"
                    {...{ [START_RETRY_ATTRIBUTE]: "" }}
                  />
                )
              }
            />
          </NotePane>
        </div>
      ))}
    </>
  );
}

/** One card in the middle of the page's pane. */
export function NotePane({ children }: { children: ReactNode }) {
  return (
    <Pane
      width="fill"
      aria-label={APP_GATE_WORDS.failedLabel}
      className="fr:items-center fr:justify-center fr:p-4"
    >
      <div className="fr:w-dialog fr:max-w-full">{children}</div>
    </Pane>
  );
}
