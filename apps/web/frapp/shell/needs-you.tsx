"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  failureLine,
  shownNeedsYou,
  SIDEBAR_SAVE_FAILED_LINE,
  useCouncilAnswer,
  useNeedsYou,
  useNeedsYouState,
  useNeedsYouTicks,
  useNeedsYouWrites,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  type DrawnNeedsYou,
  type NeedsYouRow,
} from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { settingsPageById, settingsPagePath } from "@repo/hooks/settings-pages";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  councilVisitWebHref,
} from "@repo/validation";
import { Note } from "@repo/ui/web/note";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { RemindDialog } from "../chat/remind-dialog";
import { remindEntry } from "../chat/remind-entry";
import { CouncilAnswerDialog } from "../council/council-answer-dialog";
import { taskPagePath } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { HomePlace } from "./home-place";
import { PAPER_CLASS, QuietLine } from "./home-row";
import { ListHeading } from "./list-heading";
import { useGoToConversation } from "./open-channel";
import { bidVoteAddress } from "./pages";
import { warmsAddress } from "./warms-address";

/** Each kind of row's symbol, and the name its press is recorded under. */
const KIND: Record<NeedsYouRow["kind"], { icon: SymbolIcon; track: string }> = {
  task: { icon: S.task, track: "Needs you task" },
  poll: { icon: S.poll, track: "Needs you poll" },
  signup: { icon: S.signup, track: "Needs you sign-up" },
  headcount: { icon: S.signup, track: "Needs you headcount" },
  form: { icon: S.signup, track: "Needs you form" },
  council: { icon: S.council, track: "Needs you council invite" },
  "council-request": { icon: S.council, track: "Needs you council request" },
  "council-event": { icon: S.event, track: "Needs you council event" },
  "council-jobs": { icon: S.council, track: "Needs you council roles" },
  "bid-vote": { icon: S.vote, track: "Needs you bid vote" },
  billing: { icon: S.billing, track: "Needs you plan" },
  reminder: { icon: S.remind, track: "Needs you reminder" },
};

const BILLING_PATH = settingsPagePath(settingsPageById("billing"));
/** Settings › Chapter profile, on the roles its council can email. */
const COUNCIL_JOBS_PATH = `${settingsPagePath(settingsPageById("chapter-profile"))}?view=council-officers`;

const SAVE_FAILED = {
  onError: (error: unknown) =>
    errorToast({
      line: failureLine(error, SIDEBAR_SAVE_FAILED_LINE),
      track: "needs-you: sidebar save failed line",
    }),
};

/** What a note's own actions say, or why one failed. */
const sayWrite = tellNoticeAs("needs-you: line");
const sayTicked = tellNoticeAs("needs-you: ticked");

const NONE: readonly never[] = [];

const NOTES_CLASS = "fr:flex fr:flex-col fr:gap-1.5 fr:py-1";

/**
 * The member's tasks that are due, the cards in chat they haven't answered,
 * a council's invite or a chapter's request to answer, the vote on bids
 * waiting on them, what the chapter's plan needs from an officer and their
 * reminders, soonest first (`useNeedsYou`), three until Show more, each a
 * note. A task and a due reminder have a box to tick, and a right click hides
 * a card or moves a reminder.
 */
export function NeedsYou() {
  const router = useRouter();
  const go = useGoToConversation();
  const { chapter, access } = useShellLook();
  const { tasks, events } = channelsHomeReads(access);
  const list = useNeedsYou({ tasks, events });
  const reads = useNeedsYouState({ tasks });
  const state = chapter ? reads : "coming";
  const folded = useSidebarPreferences().collapsed.has("needs-you");
  const fold = useSetSidebarSectionCollapsed(SAVE_FAILED);
  const ticks = useNeedsYouTicks(list?.rows ?? NONE, sayTicked);
  const held = usePaidWriteHold().hold !== null;
  const writes = useNeedsYouWrites(sayWrite);
  const council = useCouncilAnswer(sayWrite);
  const [all, setAll] = useState(false);
  const [ahead, setAhead] = useState(false);
  /** The reminder a day and time is being picked for. */
  const [picking, setPicking] = useState<string | null>(null);
  const dialog = (
    <>
      <RemindDialog
        open={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(at) => {
          if (picking) writes.remind(picking, at);
          setPicking(null);
        }}
      />
      <CouncilAnswerDialog answer={council} />
    </>
  );
  if (!list) {
    return (
      <>
        <HomePlace part="needs-you" state={state}>
          {null}
        </HomePlace>
        {dialog}
      </>
    );
  }

  /** Where a row goes; `null` for an invite or a request, answered here. */
  const addressOf = (row: NeedsYouRow) => {
    if (row.kind === "council" || row.kind === "council-request") return null;
    if (row.kind === "task") return taskPagePath(row.taskId);
    if (row.kind === "council-event") return councilVisitWebHref(row.eventId);
    if (row.kind === "billing") return BILLING_PATH;
    if (row.kind === "council-jobs") return COUNCIL_JOBS_PATH;
    return row.kind === "bid-vote"
      ? bidVoteAddress(row.voteId)
      : chatDeepLink(row);
  };
  const open = (row: NeedsYouRow) => {
    if (row.kind === "council" || row.kind === "council-request") {
      return council.open(row);
    }
    const address = addressOf(row);
    if (!address) return;
    if (
      row.kind === "task" ||
      row.kind === "bid-vote" ||
      row.kind === "billing" ||
      row.kind === "council-event" ||
      row.kind === "council-jobs"
    )
      router.push(address);
    else go(address);
  };

  const menuOf = (row: NeedsYouRow, due: boolean): MenuEntry[] => {
    // None can be put away: each leaves once it is done.
    if (
      row.kind === "task" ||
      row.kind === "bid-vote" ||
      row.kind === "billing" ||
      row.kind === "council" ||
      row.kind === "council-request" ||
      row.kind === "council-event" ||
      row.kind === "council-jobs"
    )
      return [];
    if (row.kind !== "reminder") {
      return [
        {
          label: CHANNELS_HOME_WORDS.open,
          icon: <S.goTo />,
          onSelect: () => open(row),
        },
        {
          label: CHANNELS_HOME_WORDS.hide,
          icon: <S.hide />,
          onSelect: () => writes.hide(row),
        },
      ];
    }
    return [
      ...(row.opens
        ? [
            {
              label: CHANNELS_HOME_WORDS.openMessage,
              icon: <S.goTo />,
              onSelect: () => open(row),
            },
          ]
        : []),
      remindEntry({
        label: CHANNELS_HOME_WORDS.remindLater,
        onRemind: (at) => writes.remind(row.messageId, at),
        onPick: () => setPicking(row.messageId),
      }),
      {
        label: due
          ? CHANNELS_HOME_WORDS.done
          : CHANNELS_HOME_WORDS.clearReminder,
        track: "Clear reminder",
        icon: due ? <S.check /> : <S.close />,
        onSelect: () => writes.clear(row.messageId),
      },
    ];
  };

  /** What its box does, for one that has a box. */
  const boxOf = (
    { row, done }: DrawnNeedsYou,
    due: boolean,
  ): NoteBox | null => {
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

  const draw = (drawn: DrawnNeedsYou, due: boolean) => {
    const { row } = drawn;
    return (
      <PressedNote
        key={row.key}
        row={row}
        box={boxOf(drawn, due)}
        menu={menuOf(row, due)}
        address={addressOf(row)}
        onOpen={
          row.kind === "reminder" && !row.opens ? undefined : () => open(row)
        }
      />
    );
  };

  const { rows, more } = shownNeedsYou(ticks.rows, all);
  return (
    <>
      <HomePlace part="needs-you" state={state} asLoaded={!all && !ahead}>
        <section aria-label={CHANNELS_HOME_WORDS.needsYou}>
          <ListHeading
            {...pressAttributes("Needs you heading")}
            title={CHANNELS_HOME_WORDS.needsYou}
            count={list.rows.length}
            collapsed={folded}
            onClick={() =>
              fold.mutate({ sectionKey: "needs-you", collapsed: !folded })
            }
          />
          {folded ? null : (
            <>
              <div className={NOTES_CLASS}>
                {rows.map((drawn) => draw(drawn, true))}
              </div>
              {more > 0 ? (
                <QuietLine
                  track={all ? "Needs you show less" : "Needs you show more"}
                  icon={all ? S.collapse : S.expand}
                  expanded={all}
                  onClick={() => setAll(!all)}
                  className="fr:px-3"
                >
                  {all
                    ? CHANNELS_HOME_WORDS.showLess
                    : CHANNELS_HOME_WORDS.showMore(more)}
                </QuietLine>
              ) : null}
              {list.reminders.length > 0 ? (
                <QuietLine
                  track="Needs you reminders set"
                  icon={S.remind}
                  expanded={ahead}
                  onClick={() => setAhead(!ahead)}
                  className="fr:px-3"
                >
                  {CHANNELS_HOME_WORDS.remindersSet(list.reminders.length)}
                </QuietLine>
              ) : null}
              {ahead ? (
                <div className={NOTES_CLASS}>
                  {list.reminders.map((row) =>
                    draw({ row, done: false }, false),
                  )}
                </div>
              ) : null}
            </>
          )}
        </section>
      </HomePlace>
      {dialog}
    </>
  );
}

type NoteBox = {
  done: boolean;
  label: string;
  track: string;
  onPress: () => void;
};

/**
 * A note under the pointer. Its box is a button of its own over the drawing,
 * beside the note's and not inside it, so a keyboard finds both.
 */
function PressedNote({
  row,
  box,
  menu,
  address,
  onOpen,
}: {
  row: NeedsYouRow;
  box: NoteBox | null;
  menu: readonly MenuEntry[];
  /** Where `onOpen` goes, when it goes somewhere. */
  address: string | null;
  onOpen?: () => void;
}) {
  const Icon = KIND[row.kind].icon;
  const note = (
    <div className="fr:relative">
      <button
        type="button"
        {...pressAttributes(KIND[row.kind].track)}
        aria-label={`${row.title}, ${row.detail}`}
        aria-disabled={onOpen ? undefined : true}
        {...(onOpen && address ? warmsAddress(address) : {})}
        onClick={onOpen}
        className={cn(PAPER_CLASS, FOCUS_CLASS)}
      >
        <Note
          title={<EmojiText text={row.title} />}
          line={row.detail}
          late={row.kind === "task" && row.late && !box?.done}
          box={box ? (box.done ? "done" : "open") : undefined}
          lead={<Icon aria-hidden="true" className="fr:size-icon-small" />}
          size="small"
        />
      </button>
      {box ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={box.done}
          aria-label={box.label}
          {...pressAttributes(box.track)}
          onClick={box.onPress}
          className={cn(
            "fr:absolute fr:inset-y-0 fr:left-0 fr:w-control fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent",
            FOCUS_CLASS,
          )}
        />
      ) : null}
    </div>
  );
  return menu.length > 0 ? (
    <ContextMenu entries={menu} label={row.title}>
      {note}
    </ContextMenu>
  ) : (
    note
  );
}
