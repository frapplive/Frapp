import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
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
  taskBlocks,
  taskBox,
  taskRowLead,
  tasksEmptyPlace,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
  type TaskBlock,
} from "@repo/hooks/use-tasks-view";
import type { PaperBox } from "@repo/hooks/paper-box";
import { Flyer } from "@repo/ui/phone/flyer";
import { layOf, type NoteLay } from "@repo/ui/phone/note";
import { Pad, PadHeading, PadLine, PadMore } from "@repo/ui/phone/pad";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { minutesOpeningRoute } from "../resources/open-file";
import { LastYearRowView } from "./last-year";
import { postingPath, taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { ConfirmStep } from "../tasks/task-sheets";
import { size, space } from "@repo/theme/phone";
import { TasksBars } from "./calendar-bars";
import { CircleButton, TaskCircle } from "../ui/day-list";
import { emojiText } from "../ui/emoji";
import { EmptyPlace } from "../ui/empty-place";
import { Face, FaceStack } from "../ui/face";
import { useHoverWord } from "../ui/hover-word";
import { useInFront } from "../ui/in-front";
import { PressedNote } from "../ui/notes";
import { BoxPress, PaperGrid, PressedPaper } from "../ui/paper";
import { pressState, pressTag } from "../ui/press-name";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { useAccent } from "../ui/provider";
import { ScrolledTo } from "../ui/scrolled-to";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { dismissToast, errorToast, tellNoticeAs, toast } from "../ui/toast";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

function openTask(taskId: string) {
  router.push(asRoute(taskPath(taskId)));
}

/**
 * What the Tasks page lists on the phone (#7004, #9143), web's
 * `calendar/tasks-view.tsx` in one column: for an officer, Waiting on you as
 * clipped notes, then one's own on a pad with a box to tick, or other people's
 * as rows, then what anyone may take, as flyers. What each scope lists is
 * `calendarTaskView` (`@repo/hooks/calendar-task-view`) and what a section is
 * drawn as is `taskBlocks`. Everything opens its own screen and keeps at most
 * one other press: the tick on one's own task, or Claim. A Suggested row opens
 * its minutes' event, where the suggestion card decides each one; a This time
 * last year row opens the form filled in from it, its "..." dismissing it
 * (`last-year.tsx`).
 *
 * `posting` (`?posting=<id>`, #7713) is one up for grabs to hold, as web's:
 * its flyer has a ring round it and is selected, its section opens whole, and
 * the screen scrolls to it once.
 *
 * The tick saves at once with Undo, and the line stays, ticked, for a moment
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
      <View style={styles.inset}>
        <ErrorCard
          title={TASK_VIEW_WORDS.cantLoad}
          retrying={view.retrying}
          onRetry={view.retry}
        />
      </View>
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
  const { main, aside } = taskBlocks(sections);
  return (
    <View style={styles.blocks}>
      {[...main, ...aside].map((block) => (
        <Block
          key={block.key}
          block={block}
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
type InBlock = Shared & TaskBlock["sections"][number];

function Block({ block, ...shared }: Shared & { block: TaskBlock }) {
  if (block.look === "pad") {
    return (
      <View style={styles.inset}>
        <Pad>
          {block.sections.map((on) => (
            <PadSection key={on.section.key} {...shared} {...on} />
          ))}
        </Pad>
      </View>
    );
  }
  const on = block.sections[0]!;
  if (block.look === "notes") return <Waiting {...shared} {...on} />;
  if (block.look === "flyers") return <Flyers {...shared} {...on} />;
  return <Rows {...shared} {...on} />;
}

/** Nudge all on Everyone's Overdue heading (`useNudgeAll`). */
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

/** What waits on an officer, whose it is on each. */
function Waiting({ section, scope }: InBlock) {
  const { rows, more } = useTasksViewSection(section, scope, undefined);
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  return (
    <Section section={section} more={more}>
      <PaperGrid>
        {rows.flatMap((row, at) =>
          row.kind === "task" ? (
            <PressedNote
              key={row.key}
              track="Tasks waiting on you"
              title={row.title}
              line={row.meta}
              symbol="task"
              lead={
                row.face ? (
                  <Face
                    name={nameFor(row.face) ?? null}
                    src={avatarFor(row.face)}
                    tint={avatarTintFor(row.face)}
                  />
                ) : undefined
              }
              lay={layOf(at, rows.length)}
              onPressIn={() => warm({ kind: "task", id: row.taskId })}
              onOpen={() => openTask(row.taskId)}
            />
          ) : (
            []
          ),
        )}
      </PaperGrid>
    </Section>
  );
}

/** A heading on the pad, and the lines under it. */
function PadSection({ section, at, scope, ticks }: InBlock) {
  const { rows, more } = useTasksViewSection(section, scope, undefined);
  return (
    <View>
      <PadHeading count={section.count} late={section.key === "mine:overdue"}>
        {section.title}
      </PadHeading>
      {rows.map((row, index) =>
        row.kind === "task" ? (
          <TaskLine
            key={row.key}
            row={row}
            onTick={(task) =>
              void ticks.tick(task, { row, section, sectionAt: at, index })
            }
            onUntick={(task) => ticks.untickRow(row.key, task)}
          />
        ) : null,
      )}
      {more ? (
        <PressedPaper
          track="tasks-view: show fewer"
          title={more.label}
          onOpen={more.toggle}
        >
          <PadMore>{more.label}</PadMore>
        </PressedPaper>
      ) : null}
    </View>
  );
}

type TaskRow = Extract<TaskViewRow, { kind: "task" }>;

/**
 * One's own task on the pad: a hold is its menu (#8003), and its box marks it
 * done, or a done one not done. One that asks for proof has a box with no
 * press of its own: the line opens it.
 */
function TaskLine({
  row,
  onTick,
  onUntick,
}: {
  row: TaskRow;
  onTick: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
}) {
  const warm = useWarmRecord();
  const held = usePaidWriteHold().hold !== null;
  const menu = useTaskRowMenu(row.taskId, false, row.tick ? onTick : undefined);
  const lead = taskRowLead(row, true);
  return (
    <PressedPaper
      track="Tasks own task"
      title={row.title}
      label={[row.title, row.meta].filter(Boolean).join(", ")}
      menu={menu}
      onPressIn={() => warm({ kind: "task", id: row.taskId })}
      onOpen={() => openTask(row.taskId)}
      over={
        lead.kind === "tick" && !held ? (
          <BoxPress box={taskBox(lead, lead.done ? onUntick : onTick)} />
        ) : null
      }
    >
      <PadLine
        title={emojiText(row.title, "body")}
        when={row.meta || undefined}
        late={row.overdue}
        box={row.done ? "done" : "open"}
      />
    </PressedPaper>
  );
}

/** What anyone may take, as flyers. */
function Flyers({ section, scope, claims, posting }: InBlock) {
  const { rows, more } = useTasksViewSection(section, scope, posting);
  return (
    <Section section={section} more={more}>
      <PaperGrid>
        {rows.flatMap((row, at) => {
          if (row.kind !== "open") return [];
          const held = isHeldPosting(row, posting);
          return (
            <ScrolledTo key={row.key} when={held} style={styles.one}>
              <PostingFlyer
                row={row}
                claims={claims}
                held={held}
                lay={layOf(at, rows.length)}
              />
            </ScrolledTo>
          );
        })}
      </PaperGrid>
    </Section>
  );
}

type OpenTaskRow = Extract<TaskViewRow, { kind: "open" }>;

/**
 * One up for grabs. It opens its own screen (#7840), where a manager hands it
 * to someone, changes who may claim it, edits it or takes it down; its tabs
 * claim it, for whoever may.
 */
function PostingFlyer({
  row,
  claims,
  held,
  lay,
}: {
  row: OpenTaskRow;
  claims: Shared["claims"];
  /** The one a link named. */
  held: boolean;
  lay: NoteLay;
}) {
  const { hold } = usePaidWriteHold();
  const pending = claims.claimingId === row.openTaskId;
  const square = lay.size === "square";
  return (
    <PressedPaper
      track="Tasks up for grabs"
      title={row.title}
      label={[row.title, row.meta].filter(Boolean).join(", ")}
      current={held}
      onOpen={() => router.push(asRoute(postingPath(row.openTaskId)))}
      style={styles.one}
      over={
        row.canClaim ? (
          <ClaimPress
            title={row.title}
            unmet={hold}
            pending={pending}
            square={square}
            onClaim={() => claims.claim(row.openTaskId)}
          />
        ) : null
      }
    >
      <Flyer
        title={emojiText(row.title, square ? "title" : "heading")}
        line={row.meta}
        tab={row.canClaim ? TASK_VIEW_WORDS.claim : undefined}
        held={hold !== null || pending}
        size={square ? "square" : undefined}
        lean={held ? undefined : lay.lean}
      />
    </PressedPaper>
  );
}

/** Claim, over a flyer's tabs. */
function ClaimPress({
  title,
  unmet,
  pending,
  square,
  onClaim,
}: {
  title: string;
  /** Why it can't be claimed now: greyed, and a press says it. */
  unmet: string | null;
  pending: boolean;
  square: boolean;
  onClaim: () => void;
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  return (
    <View
      ref={anchor}
      collapsable={false}
      style={[styles.claim, square && styles.claimSquare]}
    >
      <Pressable
        {...pressTag("Claim", pressState(unmet !== null, pending))}
        accessibilityRole="button"
        accessibilityLabel={TASK_VIEW_WORDS.claimIt(title)}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{
          disabled: unmet !== null || pending,
          busy: pending,
        }}
        onPress={() => {
          if (unmet !== null) say(unmet);
          else if (!pending) onClaim();
        }}
        style={StyleSheet.absoluteFill}
      />
      {reason}
    </View>
  );
}

/** Other people's tasks, and what nobody has asked for yet, as rows. */
function Rows({ section, at, scope, ticks }: InBlock) {
  const { rows, more } = useTasksViewSection(section, scope, undefined);
  return (
    <Section section={section} more={more}>
      <Group>
        {rows.map((row, index) => {
          if (row.kind === "suggested")
            return <SuggestedRow key={row.key} row={row} />;
          if (row.kind === "last-year")
            return <LastYearRowView key={row.key} row={row} />;
          if (row.kind === "group") return <GroupRow key={row.key} row={row} />;
          if (row.kind === "open") return null;
          return (
            <PersonRow
              key={row.key}
              row={row}
              onTick={(task) =>
                void ticks.tick(task, { row, section, sectionAt: at, index })
              }
              onUntick={(task) => ticks.untickRow(row.key, task)}
            />
          );
        })}
      </Group>
    </Section>
  );
}

/** A task given to many people: a hold acts on every copy (#8003). */
function GroupRow({ row }: { row: Extract<TaskViewRow, { kind: "group" }> }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  return (
    <Row
      menu={useTaskRowMenu(row.taskId, true)}
      size="base"
      lead={<TaskCircle overdue={row.overdue} />}
      title={row.title}
      meta={row.meta}
      onOpen={() => openTask(row.taskId)}
      onPressIn={() => warm({ kind: "task", id: row.taskId })}
      trailing={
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

/** Somebody's task, or one's own among everyone's, with its circle to tick. */
function PersonRow({
  row,
  onTick,
  onUntick,
}: {
  row: TaskRow;
  onTick: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
}) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  const lead = taskRowLead(row, true);
  return (
    <Row
      menu={useTaskRowMenu(row.taskId, false, row.tick ? onTick : undefined)}
      size="base"
      lead={
        lead.kind === "tick" ? (
          <Tick
            box={taskBox(lead, lead.done ? onUntick : onTick)}
            overdue={row.overdue}
          />
        ) : lead.kind === "face" ? (
          <Face
            name={nameFor(lead.userId) ?? null}
            src={avatarFor(lead.userId)}
            tint={avatarTintFor(lead.userId)}
          />
        ) : (
          <TaskCircle done={lead.done} overdue={lead.overdue} />
        )
      }
      title={row.title}
      meta={row.meta}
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
function SuggestedRow({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "suggested" }>;
}) {
  const accent = useAccent();
  return (
    <Row
      size="base"
      lead={<Symbol name="suggested" tint={accent.text} />}
      title={row.title}
      meta={row.meta}
      onOpen={() => router.push(asRoute(minutesOpeningRoute(row.opening)))}
    />
  );
}

/**
 * The circle on one's own task among everyone's as a press: Mark done on an
 * open one, Mark not done on a done one that can still be taken back.
 */
function Tick({ box, overdue }: { box: PaperBox; overdue: boolean }) {
  // As on web: no press while a change can't be saved (offline, or the
  // chapter's plan holds it), so a row never moves for a write that fails.
  const hold = usePaidWriteHold();
  return (
    <CircleButton {...box} overdue={overdue} disabled={hold.hold !== null} />
  );
}

const styles = StyleSheet.create({
  blocks: { gap: space[5] },
  one: { flex: 1 },
  inset: { paddingHorizontal: size.screenInset },
  headerActions: { flexDirection: "row", alignItems: "center", gap: space[4] },
  claim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: space[16],
  },
  claimSquare: { height: space[14] },
});
