"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { minutesOpeningWebHref, useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  isHeldPosting,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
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
import { size, space } from "@repo/theme/tokens";
import { Flyer } from "@repo/ui/web/flyer";
import { layOf, type NoteLay } from "@repo/ui/web/note";
import { Pad, PadHeading, PadLine, PadMore } from "@repo/ui/web/pad";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { TasksBars } from "./calendar-bars";
import { useCalendarMoves } from "./calendar-moves";
import { LastYearRowView } from "./last-year";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { useTaskRowMenu } from "../tasks/task-menu";
import {
  usePostingPanelHref,
  useTaskPanel,
  useTaskPanelHref,
} from "./calendar-panel";
import { taskPagePath } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { CircleButton, DayHeading, TaskCircle } from "../ui/day-list";
import { useElementWidth } from "../ui/element-width";
import { EmojiText } from "../ui/emoji";
import { EmptyPlace } from "../ui/empty-place";
import { Face, FaceStack } from "../ui/face";
import { FOCUS_CLASS, FOCUS_INSIDE_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { PressedNote } from "../ui/notes";
import {
  BoxPress,
  OVER_PAPER_CLASS,
  PAPER_CLASS,
  PaperGrid,
  PressedPaper,
} from "../ui/paper";
import { pressAttributes } from "../ui/press-name";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { scrollWithin } from "../ui/scroll-within";
import { ErrorCard } from "../ui/states";
import { S } from "../ui/symbol";
import { dismissToast, errorToast, tellNoticeAs, toast } from "../ui/toast";
import { useGreyedReason } from "../ui/use-greyed-reason";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

/** What waits and what is yours, beside what anyone may take, from here. */
const BESIDE_WIDTH = size.listPane * 2 + space[8];

/**
 * What the Tasks page lists (#7004, #9143): for an officer, Waiting on you as
 * clipped notes, then one's own on a pad with a box to tick, or other people's
 * as rows, and beside them what anyone may take, as flyers. What each scope
 * lists is `calendarTaskView` (`@repo/hooks/calendar-task-view`) and what a
 * section is drawn as is `taskBlocks`, both the phone's too. Everything opens
 * its own page and keeps at most one other press: the tick on one's own task,
 * or Claim. A Suggested row opens its minutes' event page, where the
 * suggestion card decides each one; This time last year's rows open the form
 * filled in from each, their "..." dismissing it (#7811).
 *
 * The tick saves at once with Undo, and the line stays, ticked, for a moment
 * before it leaves (`useTaskTicks`, Paul 2026-12-15); a done one's box takes
 * it back.
 *
 * `posting` (`?posting=<id>`, #7713) is one up for grabs to hold: its flyer
 * has a ring round it and is named current, its section opens whole, and the
 * page scrolls to it once. `openPosting` is the one open beside the list now
 * (#7840), ringed too.
 */
export function TasksView({
  view,
  scope,
  onNew,
  unmet,
  posting,
  openPosting,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  /** New task, for someone who may give one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  posting?: string;
  openPosting?: string;
}) {
  const ticks = useTaskTicks(TELL_TICKED);
  const { open } = useCalendarMoves();
  const claims = useTaskRowClaim({
    toasts: TOASTS,
    openTask: (id) => open(taskPagePath(id)),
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
  return (
    <Blocks
      sections={sections}
      scope={scope}
      ticks={ticks}
      claims={claims}
      posting={posting}
      openPosting={openPosting}
    />
  );
}

const COLUMN_CLASS = "fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-8";

type Shared = {
  scope: TaskViewScope;
  ticks: ReturnType<typeof useTaskTicks>;
  claims: ReturnType<typeof useTaskRowClaim>;
  posting?: string;
  openPosting?: string;
};
type InBlock = Shared & TaskBlock["sections"][number];

/** In two columns where there is room, else what is aside after the rest. */
function Blocks({
  sections,
  ...shared
}: Shared & { sections: readonly TaskViewSection[] }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { main, aside } = taskBlocks(sections);
  const beside = aside.length > 0 && (width === null || width >= BESIDE_WIDTH);
  const draw = (blocks: TaskBlock[], stacked: boolean) =>
    blocks.map((block) => (
      <Block key={block.key} block={block} stacked={stacked} {...shared} />
    ));
  return (
    <div
      ref={ref}
      className={cn(
        "fr:flex fr:gap-8",
        beside ? "fr:items-start" : "fr:flex-col",
      )}
    >
      <div className={beside ? COLUMN_CLASS : "fr:contents"}>
        {draw(main, false)}
      </div>
      <div className={beside ? COLUMN_CLASS : "fr:contents"}>
        {draw(aside, beside)}
      </div>
    </div>
  );
}

function Block({
  block,
  stacked,
  ...shared
}: Shared & {
  block: TaskBlock;
  /** In a column of its own: a flyer has the whole width. */
  stacked: boolean;
}) {
  if (block.look === "pad") {
    return (
      <Pad>
        {block.sections.map((on) => (
          <PadSection key={on.section.key} {...shared} {...on} />
        ))}
      </Pad>
    );
  }
  const on = block.sections[0]!;
  if (block.look === "notes") return <Waiting {...shared} {...on} />;
  if (block.look === "flyers")
    return <Flyers {...shared} {...on} stacked={stacked} />;
  return <Rows {...shared} {...on} />;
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
    <section className="fr:flex fr:flex-col fr:gap-3">
      <DayHeading
        heading={section.title}
        after={section.count}
        action={
          section.nudgeAll || more ? (
            <span className="fr:flex fr:gap-4">
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {more ? (
                <LinkButton
                  track="tasks-view: show fewer"
                  onClick={more.toggle}
                >
                  {more.label}
                </LinkButton>
              ) : null}
            </span>
          ) : undefined
        }
      />
      {children}
    </section>
  );
}

/** What waits on an officer, whose it is on each. */
function Waiting({ section, scope }: InBlock) {
  const { rows, more } = useTasksViewSection(section, scope, undefined);
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const openTaskId = useTaskPanel();
  const hrefOf = useTaskPanelHref();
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
              icon={S.task}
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
              href={hrefOf(row.taskId)}
              current={row.taskId === openTaskId}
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
    <section>
      <PadHeading count={section.count} late={section.key === "mine:overdue"}>
        {section.title}
      </PadHeading>
      <div role="list">
        {rows.map((row, index) =>
          row.kind === "task" ? (
            <div key={row.key} role="listitem">
              <TaskLine
                row={row}
                onTick={(task) =>
                  void ticks.tick(task, { row, section, sectionAt: at, index })
                }
                onUntick={(task) => ticks.untickRow(row.key, task)}
              />
            </div>
          ) : null,
        )}
      </div>
      {more ? (
        <button
          type="button"
          {...pressAttributes("tasks-view: show fewer")}
          onClick={more.toggle}
          className={cn(PAPER_CLASS, "fr:min-h-touch", FOCUS_INSIDE_CLASS)}
        >
          <PadMore>{more.label}</PadMore>
        </button>
      ) : null}
    </section>
  );
}

type TaskRow = Extract<TaskViewRow, { kind: "task" }>;

/**
 * One's own task on the pad: a right click is its menu (#8003), and its box
 * marks it done, or a done one not done. One that asks for proof has a box
 * with no press of its own: the line opens it.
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
  const current = row.taskId === useTaskPanel();
  const href = useTaskPanelHref()(row.taskId);
  const held = usePaidWriteHold().hold !== null;
  const menu = useTaskRowMenu({
    taskId: row.taskId,
    title: row.title,
    onMarkDone: row.tick ? onTick : undefined,
  });
  const lead = taskRowLead(row, true);
  return (
    <PressedPaper
      part
      track="Tasks own task"
      label={[row.title, row.meta].filter(Boolean).join(", ")}
      href={href}
      current={current}
      {...menu}
      over={
        lead.kind === "tick" && !held ? (
          <BoxPress
            box={taskBox(lead, lead.done ? onUntick : onTick)}
            className="fr:inset-y-0 fr:w-touch"
          />
        ) : null
      }
    >
      <PadLine
        title={<EmojiText text={row.title} />}
        when={row.meta || undefined}
        late={row.overdue}
        box={row.done ? "done" : "open"}
        current={current}
      />
    </PressedPaper>
  );
}

/** What anyone may take, as flyers: side by side, or one over another. */
function Flyers({
  section,
  scope,
  claims,
  posting,
  openPosting,
  stacked,
}: InBlock & { stacked: boolean }) {
  const { rows, holds, more } = useTasksViewSection(section, scope, posting);
  const box = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!holds || scrolled.current) return;
    const flyer = box.current?.querySelector('[aria-current="true"]');
    // Not drawn yet: try again on the next render that holds it.
    if (!flyer) return;
    scrolled.current = true;
    scrollWithin(flyer, { block: "center" });
  });
  const single = stacked || rows.length === 1;
  return (
    <div ref={box}>
      <Section section={section} more={more}>
        <PaperGrid stacked={stacked}>
          {rows.flatMap((row, at) =>
            row.kind === "open" ? (
              <PostingFlyer
                key={row.key}
                row={row}
                claims={claims}
                current={
                  isHeldPosting(row, posting) || isHeldPosting(row, openPosting)
                }
                square={!single}
                lean={layOf(at, rows.length).lean}
              />
            ) : (
              []
            ),
          )}
        </PaperGrid>
      </Section>
    </div>
  );
}

type OpenTaskRow = Extract<TaskViewRow, { kind: "open" }>;

/**
 * One up for grabs. It opens beside the list (#7840), where a manager hands
 * it to someone, changes who may claim it, edits it or takes it down; its
 * tabs claim it, for whoever may.
 */
function PostingFlyer({
  row,
  claims,
  current,
  square,
  lean,
}: {
  row: OpenTaskRow;
  claims: Shared["claims"];
  /** Open beside the list, or the one a link named (#7713). */
  current: boolean;
  square: boolean;
  lean?: NoteLay["lean"];
}) {
  const { hold } = usePaidWriteHold();
  const pending = claims.claimingId === row.openTaskId;
  return (
    <PressedPaper
      track="Tasks up for grabs"
      label={[row.title, row.meta].filter(Boolean).join(", ")}
      href={usePostingPanelHref()(row.openTaskId)}
      current={current}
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
        title={<EmojiText text={row.title} />}
        line={row.meta}
        tab={row.canClaim ? TASK_VIEW_WORDS.claim : undefined}
        held={hold !== null || pending}
        size={square ? "square" : undefined}
        lean={current ? undefined : lean}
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
  const reasonId = useId();
  const saying = useGreyedReason(unmet);
  return (
    <>
      <HoverWord
        word={unmet}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady
      >
        <button
          type="button"
          {...pressAttributes("Claim", unmet ? "greyed" : undefined)}
          aria-label={TASK_VIEW_WORDS.claimIt(title)}
          aria-disabled={unmet || pending ? true : undefined}
          aria-busy={pending || undefined}
          aria-describedby={unmet && !saying.open ? reasonId : undefined}
          onPointerDown={saying.pressed}
          onClick={() => {
            if (unmet) saying.say();
            else if (!pending) onClaim();
          }}
          className={cn(
            OVER_PAPER_CLASS,
            "fr:inset-x-0 fr:bottom-0 fr:aria-disabled:cursor-default",
            square ? "fr:h-14" : "fr:h-16",
            FOCUS_CLASS,
          )}
        />
      </HoverWord>
      {unmet ? (
        <span id={reasonId} className="fr:sr-only">
          {unmet}
        </span>
      ) : null}
    </>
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

/** Nudge all on Everyone's Overdue heading (`useNudgeAll`). */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const hold = usePaidWriteHold();
  const all = useNudgeAll(nudge, { held: hold.hold !== null, toasts: TOASTS });
  return (
    <>
      <LinkButton
        track={all.label}
        disabled={all.disabled}
        className="fr:disabled:cursor-default fr:disabled:text-text-muted fr:disabled:no-underline"
        onClick={all.ask}
      >
        {all.label}
      </LinkButton>
      <ConfirmDialog
        open={all.asking}
        onOpenChange={(open) => {
          if (!open) all.cancel();
        }}
        {...all.confirm}
      />
    </>
  );
}

/** A task given to many people: a right click acts on every copy (#8003). */
function GroupRow({ row }: { row: Extract<TaskViewRow, { kind: "group" }> }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const openTaskId = useTaskPanel();
  const hrefOf = useTaskPanelHref();
  const menu = useTaskRowMenu({
    taskId: row.taskId,
    title: row.title,
    group: true,
  });
  return (
    <Row
      lead={<TaskCircle overdue={row.overdue} />}
      title={row.title}
      meta={row.meta}
      href={hrefOf(row.taskId)}
      current={row.taskId === openTaskId}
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
      {...menu}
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
  const openTaskId = useTaskPanel();
  const hrefOf = useTaskPanelHref();
  const menu = useTaskRowMenu({
    taskId: row.taskId,
    title: row.title,
    onMarkDone: row.tick ? onTick : undefined,
  });
  const lead = taskRowLead(row, true);
  return (
    <Row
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
      href={hrefOf(row.taskId)}
      current={row.taskId === openTaskId}
      {...menu}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's page, whose
 * minutes carry the suggestion card. Minutes with no event open on their
 * own page (`/events?meeting=<id>`, #7809), which carries the same card.
 */
function SuggestedRow({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "suggested" }>;
}) {
  return (
    <Row
      lead={
        <S.suggested
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:text-accent-text"
        />
      }
      title={row.title}
      meta={row.meta}
      href={minutesOpeningWebHref(row.opening)}
    />
  );
}

/**
 * The circle on one's own task among everyone's as a press (R2Schedule's
 * circle): Mark done on an open one, Mark not done on a done one that can
 * still be taken back. Its hover word says which.
 */
function Tick({ box, overdue }: { box: PaperBox; overdue: boolean }) {
  const hold = usePaidWriteHold();
  return (
    <CircleButton
      word={box.done ? TASK_VIEW_WORDS.untickWord : TASK_VIEW_WORDS.tickWord}
      {...box}
      overdue={overdue}
      disabled={hold.hold !== null}
    />
  );
}
