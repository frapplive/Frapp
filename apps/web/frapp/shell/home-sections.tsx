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
  useNeedsYouWrites,
  useNowOrNext,
  useNowOrNextState,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  type NeedsYouRow,
} from "@repo/hooks";
import { HomePlacesProvider, type HomePlaces } from "@repo/hooks/home-places";
import { settingsPageById, settingsPagePath } from "@repo/hooks/settings-pages";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  channelsHomeReads,
  councilVisitWebHref,
  eventWebHref,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { RemindDialog } from "../chat/remind-dialog";
import { remindEntry } from "../chat/remind-entry";
import { taskPagePath } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { AskRows } from "./ask-rows";
import { CouncilAnswerDialog } from "../council/council-answer-dialog";
import { AwayCard } from "./away-card";
import { HomePlace } from "./home-place";
import { HOME_ROW_CLASS, HOME_ROW_SYMBOL_CLASS, QuietLine } from "./home-row";
import { LIST_HEADING_CLASS, ListHeading } from "./list-heading";
import { useGoToConversation } from "./open-channel";
import { bidVoteAddress } from "./pages";
import { SetupRow } from "./setup-row";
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
      track: "home-sections: sidebar save failed line",
    }),
};

/** What a row's own actions say, or why one failed. */
const sayWrite = tellNoticeAs("home-sections: line");

/** A due reminder's day, which its tick takes the place of. */
const DAY_UNDER_TICK_CLASS =
  "fr:group-hover:invisible fr:group-has-[[data-tick]:focus-visible]:invisible fr:pointer-coarse:invisible";
/** The tick over that day: on hover, on focus, and always for a finger. */
const TICK_CLASS =
  "fr:absolute fr:right-1 fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown";

/**
 * What the sidebar shows over the channels (#8304, #8301): a new chapter's
 * setup (#6563), then While you were away (#8298), then Now, or Up next, then
 * Needs you, then Frapp Intelligence with the member's latest threads
 * (#8548), the same rows and rules as the phone's Channels tab. They scroll
 * with the list, and each is not there at all while it has nothing. While its
 * reads are out it holds the room it took last time (`HomePlace`).
 */
export function HomeSections({ places }: { places: HomePlaces }) {
  return (
    // Their rows' menus are their own: a right click here isn't the
    // list's, which opens its filters.
    <div
      className="fr:flex fr:shrink-0 fr:flex-col fr:has-[>*:not(:empty)]:pb-1"
      onContextMenu={(event) => event.stopPropagation()}
    >
      <HomePlacesProvider value={places}>
        <SetupRow />
        {places.waiting ? null : <AwayCard />}
        <NowOrNext />
        <NeedsYou />
        <AskRows />
      </HomePlacesProvider>
    </div>
  );
}

/** Now with a row for each event that is on, or Up next with what is ahead. */
function NowOrNext() {
  const router = useRouter();
  const { chapter, access } = useShellLook();
  const { events } = channelsHomeReads(access);
  const shown = useNowOrNext({ enabled: events });
  const reads = useNowOrNextState({ enabled: events });
  const state = chapter ? reads : "coming";
  if (!shown) {
    return (
      <HomePlace part="now" state={state}>
        {null}
      </HomePlace>
    );
  }
  const on = shown.kind === "now";
  const rows = on
    ? shown.rows
    : shown.rows.map((row) => ({
        ...row,
        until: null,
        narrowRest: row.meta || null,
      }));
  const title = on ? CHANNELS_HOME_WORDS.now : CHANNELS_HOME_WORDS.upNext;
  return (
    <HomePlace part="now" state={state}>
      <section aria-label={title}>
        <div aria-hidden="true" className={LIST_HEADING_CLASS}>
          {title}
        </div>
        <div className="fr:overflow-hidden fr:rounded-control fr:bg-fill-hover">
          {rows.map((row) => {
            const href = row.council
              ? councilVisitWebHref(row.eventId)
              : eventWebHref(row.eventId);
            return (
              <button
                key={row.eventId}
                type="button"
                {...pressAttributes(on ? "Now event" : "Up next event")}
                {...warmsAddress(href)}
                onClick={() => router.push(href)}
                className={cn(
                  HOME_ROW_CLASS,
                  "fr:px-3 fr:py-1.5 fr:hover:bg-fill-hover",
                  FOCUS_INSIDE_CLASS,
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
            );
          })}
        </div>
      </section>
    </HomePlace>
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
 * The member's tasks that are due, the cards in chat they haven't answered,
 * a council's invite or a chapter's request to answer, the vote on bids
 * waiting on them, what the chapter's plan needs from an officer and their
 * reminders, soonest first (`useNeedsYou`), three until Show more.
 * A right click hides a card or moves a reminder; pointing at a due reminder
 * puts its tick where the day was.
 */
function NeedsYou() {
  const router = useRouter();
  const go = useGoToConversation();
  const { chapter, access } = useShellLook();
  const { tasks, events } = channelsHomeReads(access);
  const list = useNeedsYou({ tasks, events });
  const reads = useNeedsYouState({ tasks });
  const state = chapter ? reads : "coming";
  const folded = useSidebarPreferences().collapsed.has("needs-you");
  const fold = useSetSidebarSectionCollapsed(SAVE_FAILED);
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

  const draw = (row: NeedsYouRow, due: boolean) => (
    <NeedsYouLine
      key={row.key}
      row={row}
      due={due}
      menu={menuOf(row, due)}
      address={addressOf(row)}
      onOpen={
        row.kind === "reminder" && !row.opens ? undefined : () => open(row)
      }
      onClear={writes.clear}
    />
  );

  const { rows, more } = shownNeedsYou(list.rows, all);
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
              {rows.map((row) => draw(row, true))}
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
              {ahead ? list.reminders.map((row) => draw(row, false)) : null}
            </>
          )}
        </section>
      </HomePlace>
      {dialog}
    </>
  );
}

/** One row: its symbol, its title and the day, over the whole width. */
function NeedsYouLine({
  row,
  due,
  menu,
  address,
  onOpen,
  onClear,
}: {
  row: NeedsYouRow;
  /** False for a reminder still to come, which ends in an x. */
  due: boolean;
  menu: readonly MenuEntry[];
  /** Where `onOpen` goes, when it goes somewhere. */
  address: string | null;
  onOpen?: () => void;
  onClear: (messageId: string) => void;
}) {
  const Icon = KIND[row.kind].icon;
  const reminder = row.kind === "reminder";
  const late =
    (row.kind === "task" && row.late) || row.kind === "council-event";
  const underTick = reminder && due;
  // Neither has a day, and its title alone wouldn't say what it is.
  const end =
    row.kind === "council"
      ? COUNCIL_INVITE_WORDS.tag
      : row.kind === "council-request"
        ? COUNCIL_REQUEST_WORDS.tag
        : row.day;
  const line = (
    <div className="fr:group fr:relative fr:flex fr:h-nav-row-dense fr:shrink-0 fr:items-center fr:rounded-control fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active">
      <button
        type="button"
        {...pressAttributes(KIND[row.kind].track)}
        aria-label={`${row.title}, ${row.detail}`}
        aria-disabled={onOpen ? undefined : true}
        {...(onOpen && address ? warmsAddress(address) : {})}
        onClick={onOpen}
        className={cn(
          HOME_ROW_CLASS,
          "fr:h-full fr:px-3 fr:aria-disabled:cursor-default",
          reminder && !due && "fr:pr-1",
          FOCUS_INSIDE_CLASS,
        )}
      >
        <Icon aria-hidden="true" className={HOME_ROW_SYMBOL_CLASS} />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
          <EmojiText text={row.title} />
        </span>
        {end ? (
          <span
            className={cn(
              "fr:shrink-0 fr:text-meta",
              late ? "fr:text-warn" : "fr:text-text-faint",
              underTick && DAY_UNDER_TICK_CLASS,
            )}
          >
            {end}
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
