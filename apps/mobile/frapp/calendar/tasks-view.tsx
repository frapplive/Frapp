import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  isHeldPosting,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { lingerInView, useTaskTicks } from "@repo/hooks/task-ticks";
import {
  taskColumns,
  taskLeadBox,
  taskRowLead,
  tasksEmptyPlace,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
  type PlacedSection,
} from "@repo/hooks/use-tasks-view";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { minutesOpeningRoute } from "../resources/open-file";
import { LastYearCard } from "./last-year";
import { WaitingCard } from "./waiting-card";
import { postingPath, taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { ConfirmStep } from "../tasks/task-sheets";
import { space } from "@repo/theme/phone";
import { TasksBars } from "./calendar-bars";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { FaceStack } from "@repo/ui/phone/face-stack";
import { useInFront } from "@repo/ui/phone/in-front";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ScrolledTo } from "../ui/scrolled-to";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  dismissToast,
  errorToast,
  tellNoticeAs,
  toast,
} from "@repo/ui/phone/toast";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";
import { memberFace } from "@repo/hooks/member-face";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

function openTask(taskId: string) {
  router.push(asRoute(taskPath(taskId)));
}

/**
 * What the Tasks page lists on the phone (#7004, #9143), web's
 * `calendar/tasks-view.tsx` in one column: every task a card, under what it
 * waits for. What each scope lists is `calendarTaskView`
 * (`@repo/hooks/calendar-task-view`). Everything opens its own screen and
 * keeps at most one other press: the tick on one's own task, or Claim. A
 * Suggested one opens its minutes' event, where the suggestion card decides
 * each; a This time last year one opens the form filled in from it, its "..."
 * dismissing it (`last-year.tsx`).
 *
 * `posting` (`?posting=<id>`, #7713) is one up for grabs to hold, as web's:
 * its card has a ring round it and is selected, its section opens whole, and
 * the screen scrolls to it once.
 *
 * The tick saves at once with Undo, and the card stays, ticked, for a moment
 * before it leaves (`useTaskTicks`, Paul 2026-12-15); a done one's box takes
 * it back.
 */
export function TasksView({
  view,
  scope,
  onNew,
  unmet,
  posting,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  /** New task, for someone who may give one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  posting?: string;
}) {
  const ticks = useTaskTicks(TELL_TICKED);
  const claims = useTaskRowClaim({
    toasts: TOASTS,
    openTask,
    here: useInFront(),
  });
  const sections = lingerInView(view.sections, ticks.lingering);
  if (view.failed) {
    return (
      <ErrorCard
        title={TASK_VIEW_WORDS.cantLoad}
        retrying={view.retrying}
        onRetry={view.retry}
      />
    );
  }
  if (view.loading) return <TasksBars />;
  if (sections.length === 0) {
    return (
      <EmptyPlace
        place={tasksEmptyPlace(scope, view)}
        onAdd={onNew}
        unmet={unmet}
      />
    );
  }
  const { main, aside } = taskColumns(sections);
  return (
    <View style={styles.sections}>
      {[...main, ...aside].map((placed) => (
        <Tasks
          key={placed.section.key}
          {...placed}
          scope={scope}
          ticks={ticks}
          claims={claims}
          posting={posting}
        />
      ))}
    </View>
  );
}

type Shared = {
  scope: TaskViewScope;
  ticks: ReturnType<typeof useTaskTicks>;
  claims: ReturnType<typeof useTaskRowClaim>;
  posting?: string;
};
/** Nudge all on the Overdue heading under All (`useNudgeAll`). */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const hold = usePaidWriteHold();
  const all = useNudgeAll(nudge, { held: hold.hold !== null, toasts: TOASTS });
  return (
    <>
      <LinkButton
        track={all.label}
        label={all.label}
        disabled={all.disabled}
        onPress={all.ask}
      />
      <ConfirmStep open={all.asking} onClose={all.cancel} {...all.confirm} />
    </>
  );
}

type More = ReturnType<typeof useTasksViewSection>["more"];

/** A section's name and count over what is in it, and Show all past a few. */
function Section({
  section,
  more,
  children,
}: {
  section: TaskViewSection;
  more: More;
  children: ReactNode;
}) {
  return (
    <View>
      <SectionHeader
        title={section.title}
        count={section.count ?? undefined}
        action={
          section.nudgeAll || more ? (
            <View style={styles.headerActions}>
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {more ? (
                <LinkButton
                  track="tasks-view: show fewer"
                  label={more.label}
                  onPress={more.toggle}
                />
              ) : null}
            </View>
          ) : undefined
        }
      />
      {children}
    </View>
  );
}

/** A section's cards. */
function Tasks({
  section,
  at,
  scope,
  ticks,
  claims,
  posting,
}: Shared & PlacedSection) {
  const { rows, more } = useTasksViewSection(section, scope, posting);
  return (
    <Section section={section} more={more}>
      <TaskStack>
        {rows.map((row, index) => {
          switch (row.kind) {
            case "open": {
              const held = isHeldPosting(row, posting);
              return (
                <ScrolledTo key={row.key} when={held}>
                  <OpenCard row={row} claims={claims} held={held} />
                </ScrolledTo>
              );
            }
            case "suggested":
              return <SuggestedCard key={row.key} row={row} />;
            case "last-year":
              return <LastYearCard key={row.key} row={row} />;
            case "group":
              return <GroupCard key={row.key} row={row} />;
            case "task":
              return section.key === "waiting" ? (
                <WaitingCard
                  key={row.key}
                  waiting={{
                    taskId: row.taskId,
                    title: row.title,
                    line: row.meta,
                    from: row.face,
                  }}
                />
              ) : (
                <PersonCard
                  key={row.key}
                  row={row}
                  onTick={(task) =>
                    void ticks.tick(task, {
                      row,
                      section,
                      sectionAt: at,
                      index,
                    })
                  }
                  onUntick={(task) => ticks.untickRow(row.key, task)}
                />
              );
          }
        })}
      </TaskStack>
    </Section>
  );
}

type RowOf<Kind extends TaskViewRow["kind"]> = Extract<
  TaskViewRow,
  { kind: Kind }
>;

/**
 * One up for grabs. It opens its own screen (#7840), where a manager hands it
 * to someone, changes who may claim it, edits it or takes it down; its
 * button claims it, for whoever may.
 */
function OpenCard({
  row,
  claims,
  held,
}: {
  row: RowOf<"open">;
  claims: Shared["claims"];
  /** The one a link named. */
  held: boolean;
}) {
  const { hold } = usePaidWriteHold();
  return (
    <PressedTask
      track="Tasks up for grabs"
      title={row.title}
      line={row.meta}
      box="free"
      current={held}
      onOpen={() => router.push(asRoute(postingPath(row.openTaskId)))}
      take={
        row.canClaim
          ? {
              word: TASK_VIEW_WORDS.claim,
              label: TASK_VIEW_WORDS.claimIt(row.title),
              track: "Claim",
              unmet: hold,
              pending: claims.claimingId === row.openTaskId,
              onPress: () => claims.claim(row.openTaskId),
            }
          : null
      }
    />
  );
}

/** A task given to many people: a hold acts on every copy (#8003). */
function GroupCard({ row }: { row: RowOf<"group"> }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  return (
    <PressedTask
      track="Tasks group task"
      menu={useTaskRowMenu(row.taskId, true)}
      symbol="people"
      title={row.title}
      line={row.meta}
      late={row.overdue}
      onOpen={() => openTask(row.taskId)}
      onPressIn={() => warm({ kind: "task", id: row.taskId })}
      end={
        <FaceStack>
          {row.faces.map((userId) => (
            <Face
              key={userId}
              size="small"
              name={nameFor(userId) ?? null}
              src={avatarFor(userId)}
              tint={avatarTintFor(userId)}
            />
          ))}
        </FaceStack>
      }
    />
  );
}

/**
 * One's own task, or somebody's: a hold is its menu (#8003), and the box on
 * one's own marks it done, or a done one not done. One that asks for proof
 * has a box with no press of its own: the card opens it.
 */
function PersonCard({
  row,
  onTick,
  onUntick,
}: {
  row: RowOf<"task">;
  onTick: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
}) {
  const names = useMemberDisplayNames();
  const warm = useWarmRecord();
  // No press while a change can't be saved (offline, or the chapter's plan
  // holds it), so a card never moves for a write that fails.
  const held = usePaidWriteHold().hold !== null;
  const lead = taskRowLead(row, true);
  return (
    <PressedTask
      track={lead.kind === "face" ? "Tasks person task" : "Tasks own task"}
      menu={useTaskRowMenu(row.taskId, false, row.tick ? onTick : undefined)}
      box={taskLeadBox(lead, { held, onTick, onUntick })}
      lead={
        lead.kind === "face" ? (
          <Face size="medium" {...memberFace(names, lead.userId)} />
        ) : undefined
      }
      title={row.title}
      line={row.meta}
      late={row.overdue}
      onOpen={() => openTask(row.taskId)}
      onPressIn={() => warm({ kind: "task", id: row.taskId })}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's screen,
 * whose minutes carry the suggestion card; minutes with no event open on
 * their own screen, which carries the same card (#7809).
 */
function SuggestedCard({ row }: { row: RowOf<"suggested"> }) {
  return (
    <PressedTask
      track="Tasks suggested"
      symbol="suggested"
      title={row.title}
      line={row.meta}
      onOpen={() => router.push(asRoute(minutesOpeningRoute(row.opening)))}
    />
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[5] },
  headerActions: { flexDirection: "row", alignItems: "center", gap: space[4] },
});
