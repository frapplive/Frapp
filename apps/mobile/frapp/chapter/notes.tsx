import { useState } from "react";
import {
  useCouncilAnswer,
  needsYouBox,
  useNeedsYou,
  useNeedsYouRetry,
  useNeedsYouState,
  useNeedsYouTicks,
  useNeedsYouWrites,
  type DrawnNeedsYou,
  type NeedsYouRow,
} from "@repo/hooks";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { type NoteLay } from "@repo/ui/phone/note";
import { CouncilAnswerSheet } from "../council/council-answer-sheet";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { REMIND_TIMES } from "../chat/when-times";
import {
  bidVotePath,
  channelPath,
  councilVisitPath,
  settingsPageRoute,
  taskPath,
  threadPath,
} from "../shell/places";
import { useHomeReads } from "../shell/use-home-reads";
import { type Box, openBeside } from "../ui/beside";
import { PressedNote } from "../ui/notes";
import type { PaperAction } from "../ui/paper";
import type { SymbolName } from "../ui/symbol";
import { tellNoticeAs } from "../ui/toast";
import { WhenMenu, type WhenStep } from "../ui/when-menu";

type Kind = NeedsYouRow["kind"];

/** Each kind of note's symbol, and the name its press is recorded under. */
const KIND: Record<Kind, { symbol: SymbolName; track: string }> = {
  task: { symbol: "task", track: "Needs you task" },
  "bid-vote": { symbol: "vote", track: "Needs you bid vote" },
  poll: { symbol: "poll", track: "Needs you poll" },
  signup: { symbol: "signup", track: "Needs you sign-up" },
  headcount: { symbol: "signup", track: "Needs you headcount" },
  form: { symbol: "signup", track: "Needs you form" },
  billing: { symbol: "billing", track: "Needs you plan" },
  council: { symbol: "council", track: "Needs you council invite" },
  "council-request": { symbol: "council", track: "Needs you council request" },
  "council-event": { symbol: "event", track: "Needs you council event" },
  "council-jobs": { symbol: "council", track: "Needs you council roles" },
  reminder: { symbol: "remind", track: "Needs you reminder" },
};

/** What a note's own actions say, or why one failed. */
const sayWrite = tellNoticeAs("needs-you: line");
const sayTicked = tellNoticeAs("needs-you: ticked");

/**
 * Where a note goes; `null` for a reminder in a channel they have left, and
 * for a council's invite or a chapter's request, which are answered here.
 */
function pathOf(row: NeedsYouRow): string | null {
  switch (row.kind) {
    case "council":
    case "council-request":
      return null;
    case "task":
      return taskPath(row.taskId);
    case "bid-vote":
      return bidVotePath(row.voteId);
    case "council-event":
      return councilVisitPath(row.eventId);
    case "billing":
      return settingsPageRoute({ id: "billing" });
    case "council-jobs":
      return settingsPageRoute(
        { id: "chapter-profile" },
        { view: "council-officers" },
      );
    default:
      if (row.kind === "reminder" && !row.opens) return null;
      return row.threadRootId
        ? threadPath(row.channelId, row.threadRootId, row.messageId)
        : channelPath(row.channelId, row.messageId);
  }
}

export type NoteList = ReturnType<typeof useNotes>;

/**
 * What needs the member (`useNeedsYou`, one rule with web), as notes: a task
 * and a reminder have a box to tick, and what somebody else asks is a
 * white slip with a clip. A note opens its thing, a hold hides a card or
 * moves a reminder, and what a note opens in place is in `sheets`, drawn once
 * beside them.
 */
export function useNotes(onOpenPath: (path: string) => void) {
  const { tasks, events, known } = useHomeReads();
  const list = useNeedsYou({ tasks, events });
  const reads = useNeedsYouState({ tasks });
  const missing = useNeedsYouRetry({ tasks });
  const ticks = useNeedsYouTicks(list?.rows ?? NONE, sayTicked);
  const writes = useNeedsYouWrites(sayWrite);
  const council = useCouncilAnswer(sayWrite);
  const held = usePaidWriteHold().hold !== null;
  const warm = useWarmRecord();
  // Remind me later: the reminder it is for, and the note its times open by.
  const [moving, setMoving] = useState<{
    messageId: string;
    beside: Box;
    step: Exclude<WhenStep, null>;
  } | null>(null);

  const menuOf = (
    row: NeedsYouRow,
    due: boolean,
  ): PaperAction[] | undefined => {
    if (!("messageId" in row)) return undefined;
    const path = pathOf(row);
    const open = () => {
      if (path) onOpenPath(path);
    };
    if (row.kind !== "reminder") {
      return [
        { label: CHANNELS_HOME_WORDS.open, icon: "goTo", onSelect: open },
        {
          label: CHANNELS_HOME_WORDS.hide,
          icon: "hide",
          onSelect: () => writes.hide(row),
        },
      ];
    }
    return [
      ...(path
        ? [
            {
              label: CHANNELS_HOME_WORDS.openMessage,
              icon: "goTo" as const,
              onSelect: open,
            },
          ]
        : []),
      {
        label: CHANNELS_HOME_WORDS.remindLater,
        icon: "remind",
        onSelect: (note) =>
          openBeside(note, (beside) =>
            setMoving({ messageId: row.messageId, beside, step: "times" }),
          ),
      },
      {
        ...(due
          ? { label: CHANNELS_HOME_WORDS.done, icon: "check" as const }
          : {
              label: CHANNELS_HOME_WORDS.clearReminder,
              icon: "close" as const,
            }),
        track: "Clear reminder",
        onSelect: () => writes.clear(row.messageId),
      },
    ];
  };

  const draw = (drawn: DrawnNeedsYou, lay: NoteLay, due: boolean) => {
    const { row } = drawn;
    const path = pathOf(row);
    return (
      <PressedNote
        key={row.key}
        track={KIND[row.kind].track}
        title={row.title}
        line={row.detail}
        late={row.kind === "task" && row.late && !drawn.done}
        symbol={KIND[row.kind].symbol}
        box={needsYouBox(drawn, {
          due,
          held,
          tick: ticks.tick,
          clear: writes.clear,
        })}
        lay={lay}
        menu={menuOf(row, due)}
        onPressIn={
          row.kind === "task"
            ? () => warm({ kind: "task", id: row.taskId })
            : undefined
        }
        onOpen={
          row.kind === "council" || row.kind === "council-request"
            ? () => council.open(row)
            : path
              ? () => onOpenPath(path)
              : undefined
        }
      />
    );
  };

  return {
    /** Whether the reads behind the notes are in. */
    state: known ? reads : ("coming" as const),
    /** What to read again, where `state` is `missing`. */
    missing,
    /** What waits now. */
    due: ticks.rows,
    /** Reminders still to come. */
    ahead: list?.reminders ?? NONE,
    drawDue: (drawn: DrawnNeedsYou, lay: NoteLay) => draw(drawn, lay, true),
    drawAhead: (row: NeedsYouRow, lay: NoteLay) =>
      draw({ row, done: false }, lay, false),
    sheets: (
      <>
        <WhenMenu
          step={moving?.step ?? null}
          onStep={(step) =>
            setMoving(step && moving ? { ...moving, step } : null)
          }
          beside={moving?.beside ?? null}
          times={REMIND_TIMES}
          onPick={(at) => {
            if (moving) writes.remind(moving.messageId, at);
          }}
        />
        <CouncilAnswerSheet answer={council} />
      </>
    ),
  };
}

const NONE: readonly never[] = [];
