"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  SETTINGS_WINDOW_WORDS,
  useMemberDisplayNames,
  usePermissionList,
  useViewerUserId,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { useMemberMessage, type MemberPageSay } from "@repo/hooks/member-page";
import {
  STUDY_SEMESTER_PARAM,
  hoursTabAddress,
  studyHoursAddress,
} from "@repo/hooks/points-tools";
import {
  STUDY_HOURS_WORDS as WORDS,
  canManageStudyHours,
  owedWords,
  type StudyOwedRow,
  type StudyPersonWeek,
  type StudyProgress,
  type StudyRow,
} from "@repo/hooks/study-hours";
import {
  useStudyHoursPage,
  useStudyPersonPage,
  useTakeOffStudy,
  useTakeOffStudyList,
  type StudyHoursFormFor,
  type StudyHoursPageView,
} from "@repo/hooks/study-hours-page";
import { eventWebHref, moreLabel } from "@repo/validation";
import { closeToAddress, pushAddressHref } from "@/lib/address/address";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SessionMore, TakeOffStudyDialog } from "../profile/study-list";
import { chatAddress } from "../shell/open-channel";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face, type FaceSize } from "@repo/ui/web/face";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { ProgressBar } from "@repo/ui/web/progress";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";
import { useFeatureViewBack } from "./feature-page";
import { ViewHead } from "./roles-parts";
import { StudyHoursForm } from "./study-hours-form";

/**
 * Settings › Chapter › Points and hours › Study hours (#8758), for whoever
 * holds "Manage study hours": who owes hours, a week at a time, and
 * everyone's semester; a person's row opens their hours week by week, where
 * solo time can be taken off. The phone's
 * `apps/mobile/frapp/settings/study-hours.tsx` in its words; both draw
 * `useStudyHoursPage` and `useStudyPersonPage` (`@repo/hooks`).
 */

const tell = tellAs("study-hours: line");

const SAY: MemberPageSay = {
  toast: tell,
  failedLine: (title, error) => failureLine(error, title),
};

/** The row under Hours' Tools that opens it. */
export function StudyHoursRow() {
  if (!canManageStudyHours(usePermissionList())) return null;
  return (
    <Row
      setting="study-hours"
      title={WORDS.title}
      onOpen={() => pushAddressHref(studyHoursAddress())}
      trailing={<Opens />}
    />
  );
}

/** `?view=study-hours`, for whoever holds the permission. */
export function StudyHoursView({ item }: { item?: string }) {
  const back = useStudyHoursBack();
  if (!canManageStudyHours(usePermissionList())) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        <ViewHead backTo={back.to} onBack={back.onBack} title={WORDS.title} />
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      </div>
    );
  }
  return <StudyHoursPage item={item} />;
}

/** Back to the Hours tab, and the address with it. */
function useStudyHoursBack() {
  const back = useFeatureViewBack();
  return {
    to: back.to,
    onBack: () => {
      back.onBack();
      closeToAddress(hoursTabAddress());
    },
  };
}

/**
 * The list, or one person's hours (`&item=`), in the past semester whose list
 * opened them (`&semester=`). Opening someone is a step the browser's Back
 * undoes, and the list keeps the week or semester it was on under them.
 */
function StudyHoursPage({ item }: { item?: string }) {
  const back = useStudyHoursBack();
  const semester = useSearchParams().get(STUDY_SEMESTER_PARAM);
  const page = useStudyHoursPage(item ? semester : null);
  // Drawn at the press, a moment before the address moves; then the address
  // says who is open, whoever moved it.
  const [opened, setOpened] = useState<StudyPersonOpened | null>(
    item ? { userId: item, semester } : null,
  );
  const [named, setNamed] = useState(item);
  if (named !== item) {
    setNamed(item);
    if (item !== opened?.userId) {
      setOpened(item ? { userId: item, semester } : null);
    }
  }
  if (opened) {
    return (
      <StudyPerson
        key={opened.userId}
        {...opened}
        onBack={() => {
          setOpened(null);
          closeToAddress(studyHoursAddress());
        }}
      />
    );
  }
  return (
    <StudyLists
      page={page}
      back={back}
      onOpen={(userId) => {
        setOpened({ userId, semester: page.past });
        pushAddressHref(studyHoursAddress(userId, page.past));
      }}
    />
  );
}

/** Whose hours are open, and in which semester (`null` is the one now). */
interface StudyPersonOpened {
  userId: string;
  semester: string | null;
}

function Opens() {
  return <Symbol name="open" size="small" className="fr:text-text-faint" />;
}

type Page = ReturnType<typeof useStudyHoursPage>;

// ── Who owes hours, and everyone ────────────────────────────────────────

function StudyLists({
  page,
  back,
  onOpen,
}: {
  /** Held by the view, so coming back from a person keeps the week. */
  page: Page;
  back: ReturnType<typeof useStudyHoursBack>;
  onOpen: (userId: string) => void;
}) {
  const { hold, chatOnly } = usePaidWriteHold();
  const [form, setForm] = useState<StudyHoursFormFor | null>(null);
  const { week, semester } = page;
  const totals = semester.totals;
  const add = () => setForm("new");
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <ViewHead
        backTo={back.to}
        onBack={back.onBack}
        title={WORDS.title}
        action={
          chatOnly ? null : (
            <Button
              label={WORDS.add}
              symbol="plus"
              variant="main"
              unmet={hold}
              onClick={add}
            />
          )
        }
      />
      <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-x-4 fr:gap-y-2">
        <ViewSwitch<StudyHoursPageView>
          label={WORDS.views}
          value={page.view}
          onChange={page.setView}
          views={[
            { value: "owe", label: WORDS.owe, count: week.rows?.total },
            {
              value: "everyone",
              label: WORDS.everyone,
              count: totals?.rows.length,
            },
          ]}
        />
        {page.view === "owe" ? (
          <Stepper
            label={week.label}
            names={WORDS.weeks}
            onPrevious={week.previous}
            onNext={week.next ?? undefined}
          />
        ) : totals ? (
          <Stepper
            label={totals.label}
            names={WORDS.semesters}
            onPrevious={stepTo(semester.step, totals.previous)}
            onNext={stepTo(semester.step, totals.next)}
          />
        ) : null}
      </div>
      {page.view === "owe" ? (
        <OwedWeek week={week} onAdd={add} onChange={setForm} onOpen={onOpen} />
      ) : (
        <Semester semester={semester} onOpen={onOpen} />
      )}
      {form ? (
        <StudyHoursForm about={form} onClose={() => setForm(null)} />
      ) : null}
    </div>
  );
}

const stepTo = (
  step: (semester: string | null) => void,
  to: string | null | undefined,
) => (to === undefined ? undefined : () => step(to));

/** What the arrows step through: "This week", "Fall 2026". */
function Stepper({
  label,
  names,
  onPrevious,
  onNext,
}: {
  label: string;
  names: { previous: string; next: string };
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="fr:flex fr:items-center fr:gap-1">
      <IconButton
        symbol="back"
        size="small"
        track="study-hours: previous"
        label={names.previous}
        aria-disabled={onPrevious ? undefined : true}
        onClick={onPrevious}
      />
      <span
        aria-live="polite"
        className="fr:text-label fr:font-semibold fr:text-text"
      >
        {label}
      </span>
      <IconButton
        symbol="open"
        size="small"
        track="study-hours: next"
        label={names.next}
        aria-disabled={onNext ? undefined : true}
        onClick={onNext}
      />
    </div>
  );
}

/** What a list says while its read is out, or when it failed. */
function ReadState({
  query,
  lead,
}: {
  query: {
    isError: boolean;
    error: unknown;
    isFetching: boolean;
    refetch: () => unknown;
  };
  lead?: "none";
}) {
  return query.isError ? (
    <ErrorCard
      title={WORDS.failed}
      error={query.error}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
    />
  ) : (
    <Skeleton label={WORDS.loading}>
      <Group>
        <SkeletonRow lead={lead} />
        <SkeletonRow lead={lead} />
        <SkeletonRow lead={lead} />
      </Group>
    </Skeleton>
  );
}

function OwedWeek({
  week,
  onAdd,
  onChange,
  onOpen,
}: {
  week: Page["week"];
  onAdd: () => void;
  onChange: (about: StudyHoursFormFor) => void;
  onOpen: (userId: string) => void;
}) {
  const off = useTakeOffStudyList({ tell });
  const { hold, chatOnly } = usePaidWriteHold();
  const { rows } = week;
  if (rows === null) return <ReadState query={week.query} />;
  if (rows.total === 0) {
    return week.current ? (
      <Group>
        <EmptyPlace
          place="owedHours"
          onAdd={chatOnly ? undefined : onAdd}
          unmet={hold}
        />
      </Group>
    ) : (
      <EmptyLine line={WORDS.nobodyOwed} />
    );
  }
  // An earlier week is a record: only this week's list can be changed.
  const changes = (row: StudyOwedRow): MenuEntry[] =>
    week.current
      ? [
          {
            label: WORDS.change,
            icon: <Symbol name="edit" />,
            disabled: hold !== null,
            onSelect: () => onChange(row),
          },
          "separator",
          {
            label: WORDS.offList,
            icon: <Symbol name="removeMember" />,
            danger: true,
            disabled: hold !== null,
            onSelect: () => off.ask(row),
          },
        ]
      : [];
  const group = (title: string, people: readonly StudyOwedRow[]) =>
    people.length > 0 ? (
      <section>
        <SectionHeader title={title} count={people.length} />
        <Group aria-label={title}>
          {people.map((row) => (
            <OwedRow
              key={row.userId}
              row={row}
              changes={changes(row)}
              onOpen={() => onOpen(row.userId)}
            />
          ))}
        </Group>
      </section>
    ) : null;
  return (
    <>
      {group(WORDS.short, rows.short)}
      {group(WORDS.done, rows.done)}
      <ConfirmDialog
        open={off.asked !== null}
        onOpenChange={(open) => {
          if (!open) off.close();
        }}
        title={WORDS.offListTitle(off.asked?.name ?? "")}
        line={WORDS.offListLine}
        commit={WORDS.takeOff}
        pending={off.pending}
        onConfirm={off.confirm}
      />
    </>
  );
}

/**
 * Someone who owes hours: how far along they are, and the ⋯. A component of
 * its own because Message reads whether the two of them can talk.
 */
function OwedRow({
  row,
  changes,
  onOpen,
}: {
  row: StudyOwedRow;
  changes: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const router = useRouter();
  const messaging = useMemberMessage({
    userId: row.userId,
    viewerId: useViewerUserId(),
    name: row.name,
    openChannel: (channelId) => router.push(chatAddress(channelId, "direct")),
    say: SAY,
  });
  const entries: MenuEntry[] = [
    ...(messaging.state.kind === "ready"
      ? [
          {
            label: WORDS.message,
            icon: <Symbol name="thread" />,
            onSelect: messaging.message,
          },
        ]
      : []),
    ...changes,
  ];
  const label = moreLabel(row.name);
  const { progress } = row;
  return (
    <Row
      track="Study hours of member"
      lead={<PersonFace person={row} />}
      title={row.name}
      meta={row.under}
      label={[row.name, row.under, progress.spoken].join(", ")}
      onOpen={onOpen}
      menu={entries}
      menuLabel={label}
      trailing={
        <>
          {progress.met ? (
            <StatusSymbol status="done" word={WORDS.done} />
          ) : (
            // The figure says it again, so a narrow window drops the bar.
            <span className="fr:block fr:w-progress-bar fr:max-rail:hidden">
              <ProgressBar share={progress.share} />
            </span>
          )}
          <Figure
            progress={progress}
            className="fr:w-progress-figure fr:text-right"
          />
          {entries.length > 0 ? (
            <MoreMenu size="small" label={label} entries={entries} />
          ) : null}
        </>
      }
    />
  );
}

/** "1.8 of 3 hours", what they have done in the stronger ink. */
function Figure({
  progress,
  className = "",
}: {
  progress: StudyProgress;
  className?: string;
}) {
  return (
    <span
      className={`fr:text-label fr:whitespace-nowrap fr:text-text-muted fr:tabular-nums ${className}`}
    >
      <b className="fr:font-semibold fr:text-text">{progress.figure}</b>{" "}
      {progress.of}
    </span>
  );
}

function PersonFace({
  person,
  size,
}: {
  person: { userId: string; name: string; avatarUrl: string | null };
  size?: FaceSize;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  return (
    <Face
      name={person.name}
      src={person.avatarUrl}
      tint={avatarTintFor(person.userId)}
      size={size}
    />
  );
}

/** A number under Sessions or Hours, and the column's own name. */
const COLUMN_CLASS = "fr:w-16 fr:shrink-0 fr:text-right fr:tabular-nums";

function Semester({
  semester,
  onOpen,
}: {
  semester: Page["semester"];
  onOpen: (userId: string) => void;
}) {
  const { totals, query } = semester;
  if (totals === null) return <ReadState query={query} />;
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">{totals.line}</p>
      <div>
        {/* The columns' names: each row says its own aloud. */}
        <div
          aria-hidden="true"
          className="fr:flex fr:min-h-control-small fr:items-center fr:gap-2 fr:px-control-inset fr:text-meta fr:text-text-muted"
        >
          <span className="fr:min-w-0 fr:flex-1">{WORDS.columns.name}</span>
          <span className={COLUMN_CLASS}>{WORDS.columns.sessions}</span>
          <span className={COLUMN_CLASS}>{WORDS.columns.hours}</span>
        </div>
        <Group aria-label={WORDS.everyone}>
          {totals.rows.map((row) => (
            <Row
              key={row.userId}
              track="Study hours of member"
              size="compact"
              lead={<PersonFace person={row} size="small" />}
              title={row.name}
              label={row.spoken}
              onOpen={() => onOpen(row.userId)}
              trailing={
                <span className="fr:pointer-events-none fr:flex fr:gap-2 fr:text-label">
                  <span className={`${COLUMN_CLASS} fr:text-text-muted`}>
                    {row.sessions}
                  </span>
                  <span
                    className={`${COLUMN_CLASS} fr:font-semibold fr:text-text`}
                  >
                    {row.hours}
                  </span>
                </span>
              }
            />
          ))}
        </Group>
      </div>
    </section>
  );
}

// ── One person ──────────────────────────────────────────────────────────

function StudyPerson({
  userId,
  semester,
  onBack,
}: StudyPersonOpened & { onBack: () => void }) {
  const { query, person, weeks, nothing } = useStudyPersonPage(
    userId,
    semester,
  );
  const { hold } = usePaidWriteHold();
  const off = useTakeOffStudy({ tell });
  const [form, setForm] = useState<StudyHoursFormFor | null>(null);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <ViewHead backTo={WORDS.title} onBack={onBack} />
      {person === null ? (
        <ReadState query={query} lead="none" />
      ) : (
        <>
          <div className="fr:flex fr:items-center fr:gap-3.5">
            <PersonFace
              size="medium"
              person={{
                userId,
                name: person.display_name,
                avatarUrl: person.avatar_url,
              }}
            />
            <div className="fr:min-w-0 fr:flex-1">
              <h2 className="fr:m-0 fr:truncate fr:text-heading fr:text-text">
                {person.display_name}
              </h2>
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {person.owed ? owedWords(person.owed) : WORDS.owesNothing}
              </p>
            </div>
            {person.can_owe ? (
              <Button
                label={WORDS.change}
                unmet={hold ?? null}
                onClick={() =>
                  setForm({
                    userId,
                    name: person.display_name,
                    owed: person.owed,
                  })
                }
              />
            ) : null}
          </div>
          {weeks.length === 0 ? (
            <EmptyLine line={nothing} />
          ) : (
            weeks.map((week) => (
              <PersonWeek key={week.week} week={week} onTakeOff={off.ask} />
            ))
          )}
        </>
      )}
      <TakeOffStudyDialog off={off} />
      {form ? (
        <StudyHoursForm about={form} onClose={() => setForm(null)} />
      ) : null}
    </div>
  );
}

function PersonWeek({
  week,
  onTakeOff,
}: {
  week: StudyPersonWeek;
  onTakeOff: (row: StudyRow) => void;
}) {
  const total: ReactNode = week.progress ? (
    <Figure progress={week.progress} />
  ) : (
    <span className="fr:text-label fr:text-text-muted">{week.length}</span>
  );
  return (
    <section>
      <SectionHeader title={week.label} action={total} />
      {week.rows.length === 0 ? (
        <EmptyLine line={WORDS.nothingYet} />
      ) : (
        <Group aria-label={week.label}>
          {week.rows.map((row) => (
            <PersonSession key={row.id} row={row} onTakeOff={onTakeOff} />
          ))}
        </Group>
      )}
    </section>
  );
}

/**
 * One stretch: a host's mark opens its event, and solo time can come off,
 * unless it earned points under the old timer.
 */
function PersonSession({
  row,
  onTakeOff,
}: {
  row: StudyRow;
  onTakeOff: (row: StudyRow) => void;
}) {
  const router = useRouter();
  const { eventId } = row;
  const lead = row.alone ? "hours" : "people";
  const label = moreLabel(row.title);
  const entries: MenuEntry[] = eventId
    ? [
        {
          label: WORDS.openSession,
          icon: <Symbol name="calendar" />,
          onSelect: () => router.push(eventWebHref(eventId)),
        },
      ]
    : row.removable
      ? [
          {
            label: WORDS.takeOffThese(row.length),
            track: WORDS.takeOff,
            icon: <Symbol name="delete" />,
            danger: true,
            onSelect: () => onTakeOff(row),
          },
        ]
      : [];
  return (
    <Row
      lead={
        <Symbol name={lead} size="regular" className="fr:text-text-muted" />
      }
      title={row.title}
      meta={row.meta}
      menu={entries}
      menuLabel={label}
      trailing={
        <>
          <span className="fr:text-label fr:text-text-muted">{row.length}</span>
          <SessionMore label={label} entries={entries} />
        </>
      }
    />
  );
}
