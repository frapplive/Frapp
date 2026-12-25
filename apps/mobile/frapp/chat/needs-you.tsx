import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  failureLine,
  shownNeedsYou,
  SIDEBAR_SAVE_FAILED_LINE,
  useCouncilAnswer,
  useNeedsYou,
  useNeedsYouState,
  useNeedsYouWrites,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  type NeedsYouReminderRow,
  type NeedsYouRow,
} from "@repo/hooks";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { color, space } from "@repo/theme/phone";
import {
  bidVotePath,
  councilVisitPath,
  channelPath,
  settingsPageRoute,
  taskPath,
  threadPath,
} from "../shell/places";
import { type Box, openBeside } from "../ui/beside";
import { IconButton } from "../ui/button";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Symbol, type SymbolName } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { WhenMenu, type WhenStep } from "../ui/when-menu";
import { CouncilAnswerSheet } from "../council/council-answer-sheet";
import { HomePlace } from "./home-place";
import { useHomeReads } from "./use-home-reads";
import { REMIND_TIMES } from "./when-times";

/** Each kind of row's symbol, and the name its press is recorded under. */
const KIND: Record<NeedsYouRow["kind"], { symbol: SymbolName; track: string }> =
  {
    task: { symbol: "task", track: "Needs you task" },
    "bid-vote": { symbol: "vote", track: "Needs you bid vote" },
    poll: { symbol: "poll", track: "Needs you poll" },
    signup: { symbol: "signup", track: "Needs you sign-up" },
    headcount: { symbol: "signup", track: "Needs you headcount" },
    form: { symbol: "signup", track: "Needs you form" },
    billing: { symbol: "billing", track: "Needs you plan" },
    council: { symbol: "council", track: "Needs you council invite" },
    "council-request": {
      symbol: "council",
      track: "Needs you council request",
    },
    "council-event": { symbol: "event", track: "Needs you council event" },
    "council-jobs": { symbol: "council", track: "Needs you council roles" },
    reminder: { symbol: "remind", track: "Needs you reminder" },
  };

const SAVE_FAILED = {
  onError: (error: unknown) =>
    errorToast({
      line: failureLine(error, SIDEBAR_SAVE_FAILED_LINE),
      track: "needs-you: sidebar save failed line",
    }),
};

/** What a row's own actions say, or why one failed. */
const sayWrite = tellNoticeAs("needs-you: line");

/**
 * Where a row goes; `null` for a reminder in a channel they have left, and
 * for a council's invite or a chapter's request, which are answered here.
 */
function pathOf(row: NeedsYouRow): string | null {
  if (row.kind === "council" || row.kind === "council-request") return null;
  if (row.kind === "task") return taskPath(row.taskId);
  if (row.kind === "bid-vote") return bidVotePath(row.voteId);
  if (row.kind === "council-event") return councilVisitPath(row.eventId);
  if (row.kind === "billing") return settingsPageRoute({ id: "billing" });
  if (row.kind === "council-jobs")
    return settingsPageRoute(
      { id: "chapter-profile" },
      { view: "council-officers" },
    );
  if (row.kind === "reminder" && !row.opens) return null;
  return row.threadRootId
    ? threadPath(row.channelId, row.threadRootId, row.messageId)
    : channelPath(row.channelId, row.messageId);
}

/**
 * Needs you on chat home (#8301; `useNeedsYou`, one rule with web): the
 * member's tasks that are due, a vote on bids waiting on them, the cards in
 * chat they haven't answered, a council's invite or a chapter's request to
 * answer, what the chapter's plan needs from an officer and their reminders,
 * soonest first, three until Show more. It folds like a category,
 * kept with the member's other folds, and is not there at all when nothing
 * waits.
 *
 * A row opens its thing. A due reminder ends in a tick that clears it, and
 * one still to come, under the "2 reminders set" line, in an x. Press and
 * hold hides a card or moves a reminder.
 */
export function NeedsYou({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const { tasks, events, known } = useHomeReads();
  const list = useNeedsYou({ tasks, events });
  const reads = useNeedsYouState({ tasks });
  const state = known ? reads : "coming";
  const folded = useSidebarPreferences().collapsed.has("needs-you");
  const fold = useSetSidebarSectionCollapsed(SAVE_FAILED);
  const writes = useNeedsYouWrites(sayWrite);
  const council = useCouncilAnswer(sayWrite);
  const [all, setAll] = useState(false);
  const [ahead, setAhead] = useState(false);
  // Remind me later: the reminder it is for, and the row its times open by.
  const nodes = useRef(new Map<string, View>());
  const [moving, setMoving] = useState<{
    messageId: string;
    beside: Box;
    step: Exclude<WhenStep, null>;
  } | null>(null);
  const when = (
    <WhenMenu
      step={moving?.step ?? null}
      onStep={(step) => setMoving(step && moving ? { ...moving, step } : null)}
      beside={moving?.beside ?? null}
      times={REMIND_TIMES}
      onPick={(at) => {
        if (moving) writes.remind(moving.messageId, at);
      }}
    />
  );
  if (!list) {
    return (
      <>
        <HomePlace part="needs-you" state={state}>
          {null}
        </HomePlace>
        {when}
        <CouncilAnswerSheet answer={council} />
      </>
    );
  }

  const menuOf = (
    row: NeedsYouRow,
    end: "tick" | "clear",
  ): MenuEntry[] | undefined => {
    if (
      row.kind === "task" ||
      row.kind === "bid-vote" ||
      row.kind === "billing" ||
      row.kind === "council" ||
      row.kind === "council-request" ||
      row.kind === "council-event" ||
      row.kind === "council-jobs"
    )
      return undefined;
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
        onSelect: () =>
          openBeside(nodes.current.get(row.key) ?? null, (beside) =>
            setMoving({ messageId: row.messageId, beside, step: "times" }),
          ),
      },
      {
        ...(end === "tick"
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

  const draw = (row: NeedsYouRow, end: "tick" | "clear") => {
    const path = pathOf(row);
    return (
      <View
        key={row.key}
        collapsable={false}
        ref={(node) => {
          if (node) nodes.current.set(row.key, node);
          else nodes.current.delete(row.key);
        }}
      >
        <Row
          size="compact"
          track={KIND[row.kind].track}
          lead={
            <Symbol
              name={KIND[row.kind].symbol}
              size="small"
              tint={color.textMuted}
            />
          }
          title={row.title}
          meta={row.detail}
          metaTone={
            (row.kind === "task" && row.late) || row.kind === "council-event"
              ? "warn"
              : "muted"
          }
          trailing={
            row.kind === "reminder" ? (
              <ReminderEnd row={row} end={end} onClear={writes.clear} />
            ) : undefined
          }
          menu={menuOf(row, end)}
          onOpen={
            row.kind === "council" || row.kind === "council-request"
              ? () => council.open(row)
              : path
                ? () => onOpenPath(path)
                : undefined
          }
        />
      </View>
    );
  };

  const { rows, more } = shownNeedsYou(list.rows, all);
  const quiet = (name: SymbolName) => (
    <Symbol name={name} size="small" tint={color.textMuted} />
  );
  return (
    <>
      <HomePlace part="needs-you" state={state} asLoaded={!all && !ahead}>
        <View style={styles.section}>
          <SectionHeader
            track="Needs you heading"
            title={CHANNELS_HOME_WORDS.needsYou}
            count={list.rows.length > 0 ? list.rows.length : undefined}
            folded={folded}
            onFoldedChange={(next) =>
              fold.mutate({ sectionKey: "needs-you", collapsed: next })
            }
          />
          {folded ? null : (
            <Group>
              {rows.map((row) => draw(row, "tick"))}
              {more > 0 ? (
                <Row
                  key="more"
                  size="compact"
                  emphasis="read"
                  track={all ? "Needs you show less" : "Needs you show more"}
                  lead={quiet(all ? "collapse" : "expand")}
                  title={
                    all
                      ? CHANNELS_HOME_WORDS.showLess
                      : CHANNELS_HOME_WORDS.showMore(more)
                  }
                  onOpen={() => setAll(!all)}
                />
              ) : null}
              {list.reminders.length > 0 ? (
                <Row
                  key="ahead"
                  size="compact"
                  emphasis="read"
                  track="Needs you reminders set"
                  lead={quiet("remind")}
                  title={CHANNELS_HOME_WORDS.remindersSet(
                    list.reminders.length,
                  )}
                  onOpen={() => setAhead(!ahead)}
                />
              ) : null}
              {ahead ? list.reminders.map((row) => draw(row, "clear")) : null}
            </Group>
          )}
        </View>
      </HomePlace>
      {when}
      <CouncilAnswerSheet answer={council} />
    </>
  );
}

/** A due reminder's tick, or the x on one still to come: both clear it. */
function ReminderEnd({
  row,
  end,
  onClear,
}: {
  row: NeedsYouReminderRow;
  end: "tick" | "clear";
  onClear: (messageId: string) => void;
}) {
  return end === "tick" ? (
    <IconButton
      surface="filled"
      size="small"
      symbol="check"
      label={CHANNELS_HOME_WORDS.doneWith(row.title)}
      track="Reminder done"
      onPress={() => onClear(row.messageId)}
    />
  ) : (
    <IconButton
      size="small"
      symbol="close"
      label={CHANNELS_HOME_WORDS.clearReminderOf(row.title)}
      track="Clear reminder"
      onPress={() => onClear(row.messageId)}
    />
  );
}

const styles = StyleSheet.create({
  // The heading stands nearer its own group than the one over it.
  section: { paddingTop: space[1] },
});
