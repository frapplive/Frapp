import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  useCouncilAnswer,
  useNeedsYou,
  useNeedsYouState,
  useNeedsYouTicks,
  useNeedsYouWrites,
  type DrawnNeedsYou,
  type NeedsYouRow,
} from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { Note } from "@repo/ui/phone/note";
import { paper } from "@repo/theme/paper";
import { opacity, size, space } from "@repo/theme/phone";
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
import { emojiText } from "../ui/emoji";
import { type MenuEntry, useThingMenu } from "../ui/menu";
import { pressTag } from "../ui/press-name";
import { Symbol, type SymbolName } from "../ui/symbol";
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

/** How a note lies: a strip on its own, or a square beside another. */
export type NoteLay = { size: "strip" | "square"; lean?: "left" | "right" };

export type NoteList = ReturnType<typeof useNotes>;

/**
 * What needs the member (`useNeedsYou`, one rule with web), as notes: a task
 * and a due reminder have a box to tick, and what somebody else asks is a
 * white slip with a clip. A note opens its thing, a hold hides a card or
 * moves a reminder, and what a note opens in place is in `sheets`, drawn once
 * beside them.
 */
export function useNotes(onOpenPath: (path: string) => void) {
  const { tasks, events, known } = useHomeReads();
  const list = useNeedsYou({ tasks, events });
  const reads = useNeedsYouState({ tasks });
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

  const menuOf = (row: NeedsYouRow, due: boolean): NoteAction[] | undefined => {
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

  /** What its box does, for one that has a box. */
  const boxOf = ({ row, done }: DrawnNeedsYou, due: boolean): NoteBox | null => {
    if (row.kind === "task" && row.tick && !held) {
      return {
        done,
        label: done
          ? TASK_VIEW_WORDS.untick(row.title)
          : TASK_VIEW_WORDS.tick(row.title),
        track: "Tick",
        onPress: () => ticks.tick({ row, done }),
      };
    }
    if (row.kind === "reminder" && due) {
      return {
        done: false,
        label: CHANNELS_HOME_WORDS.doneWith(row.title),
        track: "Reminder done",
        onPress: () => writes.clear(row.messageId),
      };
    }
    return null;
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
        box={boxOf(drawn, due)}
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

/** A row of a note's menu, told the note: what it opens is beside it. */
type NoteAction = Omit<Exclude<MenuEntry, "separator">, "onSelect"> & {
  onSelect: (note: View | null) => void;
};

type NoteBox = {
  done: boolean;
  label: string;
  track: string;
  onPress: () => void;
};

/**
 * A note under a finger. Its box is a press of its own over the drawing,
 * beside the note's and not inside it, so a screen reader finds both.
 */
export function PressedNote({
  track,
  title,
  line,
  late = false,
  symbol,
  box = null,
  lay,
  menu,
  onPressIn,
  onOpen,
}: {
  track: string;
  title: string;
  line: string;
  late?: boolean;
  /** What it is, where there is no box. */
  symbol: SymbolName;
  box?: NoteBox | null;
  lay: NoteLay;
  /** Its menu. */
  menu?: readonly NoteAction[];
  onPressIn?: () => void;
  onOpen?: () => void;
}) {
  const node = useRef<View>(null);
  const label = `${title}, ${line}`;
  const thing = useThingMenu(
    menu?.map((action) => ({
      ...action,
      onSelect: () => action.onSelect(node.current),
    })),
    { label: title, box: node },
  );
  return (
    <View ref={node} collapsable={false} style={styles.note}>
      <Pressable
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !onOpen }}
        {...thing.actions}
        onPress={onOpen}
        onPressIn={onPressIn}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.sheet,
          ((pressed && onOpen) || thing.isOpen) && styles.pressed,
        ]}
      >
        <Note
          title={emojiText(title, "title")}
          line={line}
          late={late}
          box={box ? (box.done ? "done" : "open") : undefined}
          lead={<Symbol name={symbol} size="large" tint={paper.stampRust} />}
          {...lay}
        />
      </Pressable>
      {box ? (
        <Pressable
          {...pressTag(box.track)}
          accessibilityRole="checkbox"
          accessibilityLabel={box.label}
          accessibilityState={{ checked: box.done }}
          onPress={box.onPress}
          style={[styles.box, lay.size === "strip" && styles.boxStrip]}
        />
      ) : null}
      {thing.node}
    </View>
  );
}

/** Notes laid out: one alone is a strip, and more are squares in twos. */
export function NoteGrid({ children }: { children: readonly ReactNode[] }) {
  const rows: ReactNode[][] = [];
  for (let at = 0; at < children.length; at += 2)
    rows.push(children.slice(at, at + 2) as ReactNode[]);
  return (
    <View style={styles.grid}>
      {rows.map((row, at) => (
        <View key={at} style={styles.pair}>
          {row}
          {row.length === 1 && children.length > 1 ? (
            <View style={styles.note} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** By hand: one of a pair is off square, and not always the same one. */
const LEANS = ["left", undefined, undefined, "right"] as const;

/** How the note at `at` of `count` lies. */
export function layOf(at: number, count: number): NoteLay {
  if (count === 1) return { size: "strip" };
  return { size: "square", lean: LEANS[at % LEANS.length] };
}

/** From the note's edges to past its box, a thumb wide. */
const BOX_REACH = size.touch + space[2];

const styles = StyleSheet.create({
  grid: { gap: space[4], paddingHorizontal: size.screenInset },
  pair: { flexDirection: "row", alignItems: "stretch", gap: space[3.5] },
  note: { flex: 1 },
  sheet: { flexGrow: 1 },
  pressed: { opacity: opacity.pressed },
  box: {
    position: "absolute",
    top: 0,
    left: 0,
    width: BOX_REACH,
    height: BOX_REACH,
  },
  boxStrip: { height: "auto", bottom: 0 },
});
