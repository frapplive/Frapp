"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  failureLine,
  shownNeedsYou,
  SIDEBAR_SAVE_FAILED_LINE,
  useNeedsYou,
  useNeedsYouWrites,
  useNowOrNext,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  type NeedsYouRow,
} from "@repo/hooks";
import {
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  eventWebHref,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { RemindDialog } from "../chat/remind-dialog";
import { remindEntry } from "../chat/remind-entry";
import { taskPagePath } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { LIST_HEADING_CLASS, ListHeading } from "./list-heading";
import { useGoToConversation } from "./open-channel";
import { SetupRow } from "./setup-row";
import { useShellAccess } from "./use-shell-access";

/** Each kind of row's symbol, and the name its press is recorded under. */
const KIND: Record<NeedsYouRow["kind"], { icon: SymbolIcon; track: string }> = {
  task: { icon: S.task, track: "Needs you task" },
  poll: { icon: S.poll, track: "Needs you poll" },
  signup: { icon: S.signup, track: "Needs you sign-up" },
  headcount: { icon: S.signup, track: "Needs you headcount" },
  form: { icon: S.signup, track: "Needs you form" },
  reminder: { icon: S.remind, track: "Needs you reminder" },
};

const SAVE_FAILED = {
  onError: (error: unknown) =>
    errorToast({
      line: failureLine(error, SIDEBAR_SAVE_FAILED_LINE),
      track: "home-sections: sidebar save failed line",
    }),
};

/** What a row's own actions say, or why one failed. */
const sayWrite = tellNoticeAs("home-sections: line");

const ROW_BUTTON_CLASS =
  "fr:flex fr:w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-3 fr:text-left";
/** A due reminder's day, which its tick takes the place of. */
const DAY_UNDER_TICK_CLASS =
  "fr:group-hover:invisible fr:group-has-[[data-tick]:focus-visible]:invisible fr:pointer-coarse:invisible";
/** The tick over that day: on hover, on focus, and always for a finger. */
const TICK_CLASS =
  "fr:absolute fr:right-1 fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-within:opacity-shown fr:pointer-coarse:opacity-shown";
const ROW_SYMBOL_CLASS = "fr:size-icon-small fr:shrink-0 fr:text-text-faint";

/**
 * What the sidebar shows over the channels (#8304, #8301): a new chapter's
 * setup (#6563), then Now, or Up next, then Needs you, the same rows and
 * rules as the phone's Channels tab. They scroll with the list, and each is
 * not there at all while it has nothing.
 */
export function HomeSections() {
  return (
    // Their rows' menus are their own: a right click here isn't the
    // list's, which opens its filters.
    <div
      className="fr:flex fr:shrink-0 fr:flex-col fr:pb-1 fr:empty:hidden"
      onContextMenu={(event) => event.stopPropagation()}
    >
      <SetupRow />
      <NowOrNext />
      <NeedsYou />
    </div>
  );
}

/** Now with a row for each event that is on, or Up next with the one ahead. */
function NowOrNext() {
  const router = useRouter();
  const { events } = channelsHomeReads(useShellAccess().access);
  const shown = useNowOrNext({ enabled: events });
  if (!shown) return null;
  const on = shown.kind === "now";
  const rows = on
    ? shown.rows
    : [{ ...shown, until: null, narrowRest: shown.meta || null }];
  const title = on ? CHANNELS_HOME_WORDS.now : CHANNELS_HOME_WORDS.upNext;
  return (
    <section aria-label={title}>
      <div aria-hidden="true" className={LIST_HEADING_CLASS}>
        {title}
      </div>
      <div className="fr:overflow-hidden fr:rounded-control fr:bg-fill-hover">
        {rows.map((row) => (
          <button
            key={row.eventId}
            type="button"
            {...pressAttributes(on ? "Now event" : "Up next event")}
            onClick={() => router.push(eventWebHref(row.eventId))}
            className={cn(
              ROW_BUTTON_CLASS,
              "fr:py-1.5 fr:hover:bg-fill-hover",
              FOCUS_CLASS,
            )}
          >
            <span className="fr:relative fr:shrink-0">
              <S.event
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-muted"
              />
              {on ? (
                <OnDot className="fr:absolute fr:-top-1 fr:-right-1" />
              ) : null}
            </span>
            <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
              <span className="fr:truncate fr:text-label fr:text-text">
                <EmojiText text={row.title} />
              </span>
              {row.until || row.narrowRest ? (
                <span className="fr:truncate fr:text-meta fr:text-text-muted">
                  {row.until ? (
                    <span className="fr:text-ok">{row.until}</span>
                  ) : null}
                  {row.until && row.narrowRest ? " · " : null}
                  {row.narrowRest}
                </span>
              ) : null}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Something is on now: at an event's symbol, and at the rail's channels. */
export function OnDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:pointer-events-none fr:size-dot fr:rounded-full fr:bg-ok",
        className,
      )}
    />
  );
}

/**
 * The member's tasks that are due, the cards in chat they haven't answered
 * and their reminders, soonest first (`useNeedsYou`), three until Show more.
 * A right click hides a card or moves a reminder; pointing at a due reminder
 * puts its tick where the day was.
 */
function NeedsYou() {
  const router = useRouter();
  const go = useGoToConversation();
  const { tasks } = channelsHomeReads(useShellAccess().access);
  const list = useNeedsYou({ tasks });
  const folded = useSidebarPreferences().collapsed.has("needs-you");
  const fold = useSetSidebarSectionCollapsed(SAVE_FAILED);
  const writes = useNeedsYouWrites(sayWrite);
  const [all, setAll] = useState(false);
  const [ahead, setAhead] = useState(false);
  /** The reminder a day and time is being picked for. */
  const [picking, setPicking] = useState<string | null>(null);
  const dialog = (
    <RemindDialog
      open={picking !== null}
      onClose={() => setPicking(null)}
      onPick={(at) => {
        if (picking) writes.remind(picking, at);
        setPicking(null);
      }}
    />
  );
  if (!list) return dialog;

  const open = (row: NeedsYouRow) =>
    row.kind === "task"
      ? router.push(taskPagePath(row.taskId))
      : go(chatDeepLink(row));

  const menuOf = (row: NeedsYouRow, due: boolean): MenuEntry[] => {
    if (row.kind === "task") return [];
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

  const draw = (row: NeedsYouRow, due: boolean) => (
    <NeedsYouLine
      key={row.key}
      row={row}
      due={due}
      menu={menuOf(row, due)}
      onOpen={
        row.kind === "reminder" && !row.opens ? undefined : () => open(row)
      }
      onClear={writes.clear}
    />
  );

  const { rows, more } = shownNeedsYou(list.rows, all);
  return (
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
          {rows.map((row) => draw(row, true))}
          {more > 0 ? (
            <QuietLine
              track={all ? "Needs you show less" : "Needs you show more"}
              icon={all ? S.collapse : S.expand}
              expanded={all}
              onClick={() => setAll(!all)}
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
            >
              {CHANNELS_HOME_WORDS.remindersSet(list.reminders.length)}
            </QuietLine>
          ) : null}
          {ahead ? list.reminders.map((row) => draw(row, false)) : null}
        </>
      )}
      {dialog}
    </section>
  );
}

/** One row: its symbol, its title and the day, over the whole width. */
function NeedsYouLine({
  row,
  due,
  menu,
  onOpen,
  onClear,
}: {
  row: NeedsYouRow;
  /** False for a reminder still to come, which ends in an x. */
  due: boolean;
  menu: readonly MenuEntry[];
  onOpen?: () => void;
  onClear: (messageId: string) => void;
}) {
  const Icon = KIND[row.kind].icon;
  const reminder = row.kind === "reminder";
  const late = row.kind === "task" && row.late;
  const underTick = reminder && due;
  const line = (
    <div className="fr:group fr:relative fr:flex fr:h-nav-row-dense fr:shrink-0 fr:items-center fr:rounded-control fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active">
      <button
        type="button"
        {...pressAttributes(KIND[row.kind].track)}
        aria-label={`${row.title}, ${row.detail}`}
        aria-disabled={onOpen ? undefined : true}
        onClick={onOpen}
        className={cn(
          ROW_BUTTON_CLASS,
          "fr:h-full fr:aria-disabled:cursor-default",
          reminder && !due && "fr:pr-1",
          FOCUS_CLASS,
        )}
      >
        <Icon aria-hidden="true" className={ROW_SYMBOL_CLASS} />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
          <EmojiText text={row.title} />
        </span>
        {row.day ? (
          <span
            className={cn(
              "fr:shrink-0 fr:text-meta",
              late ? "fr:text-warn" : "fr:text-text-faint",
              underTick && DAY_UNDER_TICK_CLASS,
            )}
          >
            {row.day}
          </span>
        ) : null}
      </button>
      {reminder ? (
        <span className={cn("fr:flex fr:shrink-0", due && TICK_CLASS)}>
          <IconButton
            size="small"
            data-tick
            label={
              due
                ? CHANNELS_HOME_WORDS.doneWith(row.title)
                : CHANNELS_HOME_WORDS.clearReminderOf(row.title)
            }
            word={
              due ? CHANNELS_HOME_WORDS.done : CHANNELS_HOME_WORDS.clearReminder
            }
            track={due ? "Reminder done" : "Clear reminder"}
            onClick={() => onClear(row.messageId)}
          >
            {due ? (
              <S.check aria-hidden="true" />
            ) : (
              <S.close aria-hidden="true" />
            )}
          </IconButton>
        </span>
      ) : null}
    </div>
  );
  return menu.length > 0 ? (
    <ContextMenu entries={menu} label={row.title}>
      {line}
    </ContextMenu>
  ) : (
    line
  );
}

/** A quiet line that shows or hides rows: Show 3 more, 2 reminders set. */
function QuietLine({
  track,
  icon: Icon,
  expanded,
  onClick,
  children,
}: {
  track: string;
  icon: SymbolIcon;
  expanded: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        ROW_BUTTON_CLASS,
        "fr:h-nav-row-dense fr:shrink-0 fr:text-small fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      <Icon aria-hidden="true" className={ROW_SYMBOL_CLASS} />
      {children}
    </button>
  );
}
