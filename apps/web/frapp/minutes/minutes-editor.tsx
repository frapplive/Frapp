"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { formatClockShort } from "@repo/formatting";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import { minutesOpeningWebHref } from "@repo/hooks/resources-minutes";
import {
  minutesEditorHead,
  minutesSaveLine,
  useMinutesEditor,
  type MinutesEditor,
  type MinutesEditorFailure,
} from "@repo/hooks/minutes-editor";
import {
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  WEB_ADDRESS_PARAMS,
  clampMeetingVote,
  eventWebHref,
  meetingMinutesWebHref,
  minutesVoteOutcome,
  type MeetingActionItem,
  type MeetingDecision,
  type MeetingTabledItem,
  type MeetingVote,
  actionItemWhoOf,
  withActionItemWho,
} from "@repo/validation";
import { closeToAddress } from "@/lib/address/address";
import { ActionItemWhoChip } from "../events/action-item-who";
import { loneEntry } from "../events/event-menu";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import { BulletBox } from "../ui/bullet-box";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Field, TextArea, TextField } from "../ui/field";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { growField } from "../ui/grow-field";
import { IconButton } from "../ui/icon-button";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { PickerPill } from "../ui/picker";
import { Popover } from "../ui/popover";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { errorToast, toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { minutesMenuAlone } from "@repo/hooks/minutes-menu";
import { S } from "../ui/symbol";
import { LinkMeeting } from "./link-meeting";
import { useMinutesMenu } from "./minutes-menu";
import { MinutesReadersChip, MinutesReadersRows } from "./minutes-readers";

const COPY = MINUTES_PAGE_EDITOR_COPY;

/**
 * Minutes on one page, top to bottom in the order members read them
 * (cutover 3B6, #7288; R15Meetings, "Writing minutes by hand" and "Editing a
 * posted set"), at `/events?minutes=<id>` in Calendar's place. The phone's
 * `apps/mobile/frapp/minutes/minutes-editor.tsx` is the same page.
 *
 * What it holds and does is `useMinutesEditor` (`@repo/hooks/minutes-editor`):
 * a draft saves itself once typing rests and says when; posted minutes keep
 * Cancel and Save, since an edit changes what members already read; a save
 * someone else's save beat keeps every word typed and offers Load their
 * version. The back arrow goes to the meeting's event, or to Calendar for
 * minutes with no meeting, which can't be posted until one is linked; opened
 * from another page, it goes back there.
 */
export function MinutesEditorPage({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const editor = useMinutesEditor(meetingId);
  const calendar = shellPage(PLACE_PATHS.calendar);
  const ready = editor.status === "ready" ? editor : null;
  const eventId = ready?.meeting.event_id ?? null;
  // Opened from another page (Resources' Minutes, a chat), it goes back
  // there (#8644), and so does a draft's file or minutes link, which only
  // led here. From an event's or posted minutes' own page, it goes back to
  // that.
  const from = useOpenedFrom();
  const ledHere =
    from?.through === null ||
    from?.through === WEB_ADDRESS_PARAMS.documents.document ||
    (from?.through === WEB_ADDRESS_PARAMS.events.meeting && ready?.isDraft);
  const elsewhere =
    from && ledHere && from.path !== PLACE_PATHS.calendar ? from : null;
  // A chat only chapter's draft reads on its event's page, or its own.
  const opens = editor.status === "readOnly" ? editor.opens : null;
  const readsAt = opens ? minutesOpeningWebHref(opens) : null;
  useEffect(() => {
    if (readsAt) router.replace(readsAt);
  }, [router, readsAt]);
  const parent = eventId
    ? eventWebHref(eventId)
    : ready && !ready.isDraft
      ? meetingMinutesWebHref(meetingId)
      : PLACE_PATHS.calendar;
  const back = () => (elsewhere ? elsewhere.goBack() : closeToAddress(parent));

  // Posted minutes lose an edit on leaving; a draft saves itself as it goes
  // (`useMinutesEditor` sends what waits as the page closes), unless someone
  // else's save refused it.
  const atRisk = !!ready && ready.dirty && (!ready.isDraft || ready.stale);
  const guard = useUnsavedGuard({ changed: atRisk });
  useMinutesLeaveWarning(!!ready?.dirty);

  useMinutesFailureToast(ready?.failure ?? null);

  // The minutes' ⋯ (#7897 row 11): Edit details, Mark who was there, Copy
  // link, Open event, then Delete minutes. Edit minutes is this page.
  const minutesMenu = useMinutesMenu({
    view: "editor",
    onDeleted: back,
    saveType: ready?.saveType,
    leave: (go) => guard.attempt(go),
    beforeDelete: ready?.revert,
  });
  const more = ready
    ? minutesMenuAlone(
        minutesMenu.entriesFor(ready.meeting, { posting: ready.posting }),
      )
    : undefined;
  // A ⋯ of one row is that row's own icon button (#7897).
  const lone = loneEntry(more);

  return (
    <Pane>
      <PaneHeader
        title={ready ? ready.meeting.event_name : calendar.title}
        back={{
          to:
            elsewhere?.title ??
            (eventId && ready ? ready.meeting.event_name : calendar.title),
          onBack: () => guard.attempt(back),
        }}
        action={
          ready ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {lone ? (
                <IconButton
                  track="minutes-editor: lone label"
                  label={lone.label}
                  onClick={lone.onSelect}
                >
                  {lone.icon}
                </IconButton>
              ) : null}
              <HeaderActions
                editor={ready}
                onPosted={back}
                onCancel={() =>
                  guard.attempt(() => {
                    ready.revert();
                    back();
                  })
                }
                onSaved={back}
              />
            </div>
          ) : undefined
        }
        more={lone ? undefined : more}
        onClose={
          calendar.closes
            ? () => guard.attempt(() => router.push(CHAT_PATH))
            : undefined
        }
      />
      <PaneBody>
        {editor.status === "loading" ? (
          <Skeleton label={MINUTES_PAGE_COPY.loading}>
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonRow />
            <SkeletonRow />
          </Skeleton>
        ) : editor.status === "gone" ? (
          <EmptyLine>{COPY.gone}</EmptyLine>
        ) : editor.status === "readOnly" ? (
          <EmptyLine>{COPY.cantEdit}</EmptyLine>
        ) : editor.status === "error" ? (
          <ErrorCard
            title={COPY.cantLoad}
            error={editor.error}
            retrying={editor.retrying}
            onRetry={editor.retry}
          />
        ) : (
          <EditorBody editor={editor} leave={(go) => guard.attempt(go)} />
        )}
      </PaneBody>
      {guard.dialog}
      {minutesMenu.dialogs}
    </Pane>
  );
}

/**
 * Typing not yet stored makes closing the tab ask first: here, and on the
 * event page that holds a draft under its tabs (3B7).
 */
export function useMinutesLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/**
 * Someone else saved since these minutes were read: the typing stays on
 * screen, and Load their version shows theirs (`meetings.md` § Two people
 * editing). Here, and on the event page's draft (3B7).
 */
export function MinutesStaleBanner({
  editor,
}: {
  editor: Pick<MinutesEditor, "stale" | "loadTheirs">;
}) {
  if (!editor.stale) return null;
  return (
    <div
      role="alert"
      className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-warn-edge fr:bg-warn-wash fr:px-control-inset fr:py-3"
    >
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
        {MEETING_COPY.stale}
      </p>
      <Button size="small" onClick={() => void editor.loadTheirs()}>
        {MEETING_COPY.loadTheirs}
      </Button>
    </div>
  );
}

/**
 * Each failure the editor reports, said once as a toast: here, and on the
 * event page that holds a draft under its tabs (3B7).
 */
export function useMinutesFailureToast(failure: MinutesEditorFailure | null) {
  const said = useRef<MinutesEditorFailure | null>(null);
  useEffect(() => {
    if (!failure || failure === said.current) return;
    said.current = failure;
    errorToast({
      line:
        failure.kind === "save"
          ? MINUTES_EDITOR_COPY.saveFailedTitle
          : failure.kind === "post"
            ? MEETING_COPY.postFailed
            : MINUTES_EDITOR_COPY.loadFailed,
    });
  }, [failure]);
}

/**
 * A draft: when it last saved, and Post minutes. Posted minutes: Cancel and
 * Save (R15Meetings).
 */
function HeaderActions({
  editor,
  onPosted,
  onCancel,
  onSaved,
}: {
  editor: MinutesEditor;
  onPosted: () => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  if (!editor.isDraft) {
    return (
      <div className="fr:flex fr:items-center fr:gap-2">
        <Button onClick={onCancel}>{COPY.cancel}</Button>
        <Button
          variant="main"
          pending={editor.saving}
          onClick={async () => {
            if (!editor.dirty) return onSaved();
            const saved = await editor.save();
            if (!saved) return;
            toast({ line: COPY.savedToast });
            onSaved();
          }}
        >
          {COPY.save}
        </Button>
      </div>
    );
  }
  const status = minutesSaveLine(editor);
  return (
    <div className="fr:flex fr:items-center fr:gap-3">
      <span
        aria-live="polite"
        className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted"
      >
        {status}
      </span>
      <Button
        variant="main"
        unmet={editor.meeting.event_id ? null : COPY.linkFirst}
        pending={editor.posting}
        onClick={async () => {
          if (!(await editor.post())) return;
          toast({ line: COPY.postedToast });
          onPosted();
        }}
      >
        {editor.posting ? COPY.posting : COPY.post}
      </Button>
    </div>
  );
}

function EditorBody({
  editor,
  leave,
}: {
  editor: MinutesEditor;
  leave: (go: () => void) => void;
}) {
  const content = editor.draft.content;
  const edit = editor.edit;
  return (
    <>
      <EditorHead editor={editor} />
      {/* Who reads them and their folder follow from the meeting. */}
      {editor.meeting.event_id ? (
        <MinutesReadersRows editor={editor} leave={leave} />
      ) : null}
      <MinutesStaleBanner editor={editor} />
      <section className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={COPY.inShort} />
        <BulletBox
          label={COPY.inShort}
          placeholder={COPY.inShortPlaceholder}
          value={content.tldr}
          onChange={(tldr) => edit({ tldr })}
        />
      </section>
      <Decisions
        decisions={content.decisions}
        onChange={(decisions) => edit({ decisions })}
        onAdd={() => editor.addRow("decisions")}
      />
      <Tasks
        items={content.action_items}
        onChange={(action_items) => edit({ action_items })}
        onAdd={() => editor.addRow("action_items")}
      />
      <Foldable
        title={COPY.tabled}
        filled={content.tabled.length > 0}
        onOpen={() => editor.addRow("tabled")}
      >
        <Tabled
          items={content.tabled}
          onChange={(tabled) => edit({ tabled })}
          onAdd={() => editor.addRow("tabled")}
        />
      </Foldable>
      <Foldable
        title={COPY.announcements}
        filled={content.announcements.trim().length > 0}
      >
        <BulletBox
          label={COPY.announcements}
          placeholder={COPY.announcementsPlaceholder}
          value={content.announcements}
          onChange={(announcements) => edit({ announcements })}
        />
      </Foldable>
      <Foldable
        title={COPY.discussion}
        filled={content.discussion_log.trim().length > 0}
      >
        <Discussion
          value={content.discussion_log}
          onChange={(discussion_log) => edit({ discussion_log })}
        />
      </Foldable>
    </>
  );
}

/**
 * The type and the draft's chip (posted minutes: who can read them), the
 * meeting's name, when (Link a meeting while there is none), and who wrote or
 * posted them (R15Meetings). The
 * name is the header's `h1` too. Readers and Filed in follow it (#7891).
 */
function EditorHead({ editor }: { editor: MinutesEditor }) {
  const meeting = editor.meeting;
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const who = (userId: string | null) =>
    userId === null ? null : userId === viewerId ? COPY.you : nameFor(userId);
  const { type, when } = minutesEditorHead(meeting);
  let line: string | null;
  if (meeting.status === "posted") {
    line = MINUTES_PAGE_COPY.postedBy(
      who(meeting.posted_by),
      meeting.posted_at
        ? MINUTES_PAGE_COPY.postedAt(formatClockShort(meeting.posted_at))
        : "",
    ).trim();
  } else {
    const writer = who(meeting.created_by);
    line =
      meeting.created_by === viewerId
        ? COPY.writtenByYou
        : writer
          ? COPY.writtenBy(writer)
          : null;
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
        <span>{type}</span>
        {editor.isDraft ? (
          <Chip>{COPY.draftBadge}</Chip>
        ) : (
          <MinutesReadersChip meeting={meeting} />
        )}
      </div>
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {meeting.event_name}
      </p>
      {when ? (
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {when}
        </p>
      ) : null}
      {meeting.event_id ? null : (
        <LinkMeeting meeting={meeting} editor={editor} />
      )}
      {line ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{line}</p>
      ) : null}
    </div>
  );
}

/** The rows of a list section, ruled apart on one raised surface. */
function Rows({ children }: { children: ReactNode }) {
  return (
    <div className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised">
      {children}
    </div>
  );
}

function RowFrame({ children }: { children: ReactNode }) {
  return (
    <div className="fr:flex fr:min-h-row fr:items-center fr:gap-2 fr:border-t fr:border-line fr:px-control-inset fr:py-1.5 fr:first:border-t-0">
      {children}
    </div>
  );
}

/** A row's words, typed in place. Takes the focus when its row was just added. */
function RowText({
  value,
  onChange,
  label,
  placeholder,
  focus,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  focus: boolean;
}) {
  return (
    <input
      type="text"
      value={value}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={focus}
      onChange={(event) => onChange(event.target.value)}
      className="fr:min-w-0 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:font-semibold fr:text-text fr:outline-none fr:placeholder:font-regular fr:placeholder:text-text-faint"
    />
  );
}

/** The quiet last row that adds one: "+ Add a decision". */
function AddRow({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <div className="fr:border-t fr:border-line fr:first:border-t-0">
      <button
        type="button"
        onClick={onAdd}
        className={cn(
          "fr:flex fr:min-h-row-compact fr:w-full fr:cursor-pointer fr:items-center fr:gap-2 fr:border-0 fr:bg-transparent fr:px-control-inset fr:font-sans fr:text-label fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text",
          FOCUS_INSIDE_CLASS,
        )}
      >
        <S.plus aria-hidden="true" className="fr:size-icon-small" />
        {label}
      </button>
    </div>
  );
}

/**
 * The row an Add just made, so it takes the focus as it mounts. A row that
 * is already there never takes it again.
 */
function useFocusAt(initial: number | null = null) {
  return useState<number | null>(initial);
}

function replaceAt<T>(list: readonly T[], index: number, next: T): T[] {
  return list.map((item, at) => (at === index ? next : item));
}

function Decisions({
  decisions,
  onChange,
  onAdd,
}: {
  decisions: readonly MeetingDecision[];
  onChange: (decisions: MeetingDecision[]) => void;
  onAdd: () => void;
}) {
  const [focusAt, setFocusAt] = useFocusAt();
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={COPY.decisions}
        count={decisions.length || undefined}
      />
      <Rows>
        {decisions.map((decision, index) => (
          <RowFrame key={index}>
            <RowText
              value={decision.text}
              label={MINUTES_EDITOR_COPY.decision.label(index + 1)}
              placeholder={COPY.decisionPlaceholder}
              focus={focusAt === index}
              onChange={(text) =>
                onChange(replaceAt(decisions, index, { ...decision, text }))
              }
            />
            <VotePicker
              vote={decision.vote}
              onChange={(vote) =>
                onChange(replaceAt(decisions, index, { ...decision, vote }))
              }
            />
            <IconButton
              track="minutes-editor: remove decision"
              size="small"
              label={COPY.removeDecision(index + 1)}
              onClick={() =>
                onChange(decisions.filter((_, at) => at !== index))
              }
            >
              <S.close />
            </IconButton>
          </RowFrame>
        ))}
        <AddRow
          label={COPY.addDecision}
          onAdd={() => {
            setFocusAt(decisions.length);
            onAdd();
          }}
        />
      </Rows>
    </section>
  );
}

/** A decision's count: its outcome in words, or No count, opening For, Against and Abstaining. */
function VotePicker({
  vote,
  onChange,
}: {
  vote: MeetingVote | null;
  onChange: (vote: MeetingVote | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const outcome = minutesVoteOutcome(vote);
  const counts = vote ?? { for: 0, against: 0, abstain: 0 };
  const set = (key: keyof MeetingVote, typed: string) =>
    onChange({ ...counts, [key]: clampMeetingVote(typed) });
  const fields: { key: keyof MeetingVote; label: string }[] = [
    { key: "for", label: MINUTES_EDITOR_COPY.decision.for },
    { key: "against", label: MINUTES_EDITOR_COPY.decision.against },
    { key: "abstain", label: MINUTES_EDITOR_COPY.decision.abstain },
  ];
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={COPY.vote}
      trigger={
        <PickerPill
          size="chip"
          label={COPY.vote}
          shown={outcome || COPY.noCount}
          aria-haspopup="dialog"
        />
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        <div className="fr:grid fr:grid-cols-3 fr:gap-2">
          {fields.map((field) => (
            <Field key={field.key} label={field.label}>
              <TextField
                size="base"
                inputMode="numeric"
                value={vote ? String(counts[field.key]) : ""}
                onChange={(event) => set(field.key, event.target.value)}
              />
            </Field>
          ))}
        </div>
        {vote ? (
          <LinkButton
            size="meta"
            className="fr:self-start"
            onClick={() => onChange(null)}
          >
            {MINUTES_EDITOR_COPY.decision.removeVote}
          </LinkButton>
        ) : null}
      </div>
    </Popover>
  );
}

function Tasks({
  items,
  onChange,
  onAdd,
}: {
  items: readonly MeetingActionItem[];
  onChange: (items: MeetingActionItem[]) => void;
  onAdd: () => void;
}) {
  const [focusAt, setFocusAt] = useFocusAt();
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={COPY.tasks} count={items.length || undefined} />
      <Rows>
        {items.map((item, index) => (
          <RowFrame key={index}>
            <RowText
              value={item.text}
              label={MINUTES_EDITOR_COPY.actionItem.label(index + 1)}
              placeholder={COPY.taskPlaceholder}
              focus={focusAt === index}
              onChange={(text) =>
                onChange(replaceAt(items, index, { ...item, text }))
              }
            />
            <ActionItemWhoChip
              label={COPY.who}
              placeholder={COPY.nobody}
              who={actionItemWhoOf(item)}
              onChange={(who) =>
                onChange(replaceAt(items, index, withActionItemWho(item, who)))
              }
            />
            <DateField
              label={COPY.due}
              placeholder={COPY.noDate}
              value={item.due_date}
              onChange={(due_date) =>
                onChange(replaceAt(items, index, { ...item, due_date }))
              }
            />
            <IconButton
              track="minutes-editor: remove task"
              size="small"
              label={COPY.removeTask(index + 1)}
              onClick={() => onChange(items.filter((_, at) => at !== index))}
            >
              <S.close />
            </IconButton>
          </RowFrame>
        ))}
        <AddRow
          label={COPY.addTask}
          onAdd={() => {
            setFocusAt(items.length);
            onAdd();
          }}
        />
      </Rows>
    </section>
  );
}

function Tabled({
  items,
  onChange,
  onAdd,
}: {
  items: readonly MeetingTabledItem[];
  onChange: (items: MeetingTabledItem[]) => void;
  onAdd: () => void;
}) {
  // Opened by Add, with its first row empty: that row takes the focus.
  const [focusAt, setFocusAt] = useFocusAt(
    items.length === 1 && !items[0]?.text ? 0 : null,
  );
  return (
    <Rows>
      {items.map((item, index) => (
        <RowFrame key={index}>
          <RowText
            value={item.text}
            label={MINUTES_EDITOR_COPY.tabled.label(index + 1)}
            placeholder={COPY.tabledPlaceholder}
            focus={focusAt === index}
            onChange={(text) =>
              onChange(replaceAt(items, index, { ...item, text }))
            }
          />
          <IconButton
            track="minutes-editor: remove tabled"
            size="small"
            label={COPY.removeTabled(index + 1)}
            onClick={() => onChange(items.filter((_, at) => at !== index))}
          >
            <S.close />
          </IconButton>
        </RowFrame>
      ))}
      <AddRow
        label={MINUTES_EDITOR_COPY.tabled.add}
        onAdd={() => {
          setFocusAt(items.length);
          onAdd();
        }}
      />
    </Rows>
  );
}

/** Discussion: one box that grows with its words. */
function Discussion({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const box = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => growField(box.current), [value]);
  return (
    <TextArea
      ref={box}
      autoFocus={!value}
      aria-label={COPY.discussion}
      placeholder={COPY.discussionPlaceholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * A section that is a row with Add while it is empty (R15Meetings: Tabled,
 * Announcements, Discussion), and opens on Add or once it has words.
 */
function Foldable({
  title,
  filled,
  onOpen,
  children,
}: {
  title: string;
  filled: boolean;
  /** What Add does besides opening it: Tabled adds its first row. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  if (filled || opened) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={title} />
        {children}
      </section>
    );
  }
  return (
    <div className="fr:flex fr:min-h-row-compact fr:items-center fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset">
      <h2 className="fr:m-0 fr:flex-1 fr:text-body fr:font-regular fr:text-text">
        {title}
      </h2>
      <LinkButton
        aria-label={COPY.addTo(title)}
        onClick={() => {
          setOpened(true);
          onOpen?.();
        }}
      >
        {COPY.add}
      </LinkButton>
    </div>
  );
}
