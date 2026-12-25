import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  minutesEditorHead,
  minutesSaveLine,
  useMinutesEditor,
  type MinutesEditor,
} from "@repo/hooks/minutes-editor";
import {
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  SHELL_PLACE_NAMES,
  clampMeetingVote,
  memberLabel,
  minutesVoteOutcome,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingDecision,
  type MeetingTabledItem,
  actionItemWhoOf,
  withActionItemWho,
} from "@repo/validation";
import { PLACE_PATHS, eventPath } from "../shell/places";
import { color, size, space, text, useEntryPad } from "@repo/theme/phone";
import { type EventRecorder, useEventRecorder } from "../events/event-recorder";
import { ActionBar } from "../ui/action-bar";
import { BulletBox } from "../ui/bullet-box";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Field, TextArea, TextField } from "../ui/field";
import { ActionItemWhoChip } from "../events/action-item-who";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Screen } from "../ui/screen";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { asRoute } from "@/lib/href";
import { minutesOpeningRoute } from "../resources/open-file";
import { loneEntry } from "../events/event-menu";
import { minutesMenuAlone } from "@repo/hooks/minutes-menu";
import { LinkMeeting } from "./link-meeting";
import { useMinutesMenu } from "./minutes-menu";
import { MinutesProperties } from "./minutes-readers";

/**
 * The one-page minutes editor on the phone (cutover 3B6, #7288;
 * R15Meetings "Writing by hand on the phone", R7Phones 7), web's
 * `MinutesEditor` (`apps/web/frapp/minutes/minutes-editor.tsx`) with its
 * words in its order: the head, In short, Decisions, Tasks, then Tabled,
 * Announcements and Discussion, each a row with Add until it holds
 * something. How it saves, posts and refuses a stale save is
 * `useMinutesEditor` (`@repo/hooks/minutes-editor`), which web reads too.
 *
 * A draft saves as typing rests and posts from the bar ("Draft / Saved at
 * 9:41 PM", Post minutes); minutes with no meeting can't post until one is
 * linked. Posted minutes keep Cancel and Save, since an edit there changes
 * what members already read. Leaving asks first only when typing would be
 * lost: posted minutes with changes, or a draft someone else saved over.
 *
 * Pushed at `/minutes?id=<id>` (`minutesPath`).
 */
export function MinutesEditorScreen({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const read = useMinutesEditor(meetingId);
  // A chat only chapter's draft reads on its event's page, or its own.
  const opens = read.status === "readOnly" ? read.opens : null;
  const readsAt = opens ? minutesOpeningRoute(opens) : null;
  useEffect(() => {
    if (readsAt) router.replace(asRoute(readsAt));
  }, [router, readsAt]);
  if (read.status === "ready") return <Editor editor={read} />;
  return (
    <Screen header={<Header lead="back" />}>
      {read.status === "loading" ? (
        <Skeleton label={MINUTES_NOT_YET_COPY.loading}>
          <View style={styles.inset}>
            <SkeletonLine width="short" size="meta" />
            <SkeletonLine width="long" />
            <SkeletonLine width="medium" size="meta" />
          </View>
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      ) : read.status === "gone" ? (
        <View style={styles.inset}>
          <Text style={styles.goneTitle}>{MINUTES_PAGE_EDITOR_COPY.gone}</Text>
          <EmptyLine line={MINUTES_PAGE_EDITOR_COPY.goneBody} />
        </View>
      ) : read.status === "readOnly" ? (
        <View style={styles.inset}>
          <Text style={styles.goneTitle}>
            {MINUTES_PAGE_EDITOR_COPY.cantEdit}
          </Text>
          <EmptyLine line={MINUTES_PAGE_EDITOR_COPY.cantEditBody} />
        </View>
      ) : (
        <ErrorCard
          title={MINUTES_PAGE_EDITOR_COPY.cantLoad}
          error={read.error}
          retrying={read.retrying}
          onRetry={read.retry}
        />
      )}
    </Screen>
  );
}

function failureTitle(kind: "save" | "post" | "load"): string {
  return kind === "save"
    ? MINUTES_EDITOR_COPY.saveFailedTitle
    : kind === "post"
      ? MEETING_COPY.postFailed
      : MINUTES_EDITOR_COPY.loadFailed;
}

/**
 * Each failure the editor reports, said once as a toast; the words stay on
 * screen. A failed save stays set, so the bar reads Not saved until the
 * next keystroke. Here, and on the event screen that holds a draft under
 * its tabs (3B7).
 */
export function useMinutesFailureToast(
  editor: Pick<MinutesEditor, "failure" | "clearFailure"> | null,
) {
  const failure = editor?.failure ?? null;
  const clearFailure = useRef(editor?.clearFailure);
  useLayoutEffect(() => {
    clearFailure.current = editor?.clearFailure;
  });
  useEffect(() => {
    if (!failure) return;
    errorToast({
      line: failureLine(failure.error, failureTitle(failure.kind)),
      track: "minutes-editor: toast line",
    });
    if (failure.kind !== "save") clearFailure.current?.();
  }, [failure]);
}

/**
 * The editor, with the recorder where this phone holds a recording for
 * these minutes whose page this is (#8045): minutes with no event, and a
 * recording begun before a meeting's own page held it. The recording's mark
 * leads here for those, so its controls are here: the page's bar is the
 * recorder until the recording stops, as on a meeting's page. A meeting's
 * recording is on the meeting's page, and the mark leads there.
 */
function Editor({ editor }: { editor: MinutesEditor }) {
  const { state } = useMeetingRecorder();
  // Minutes with no event are recorded here for good; a meeting's are here
  // only while this phone holds a recording begun before its page did. The
  // recorder is asked either way and given no minutes where it isn't this
  // page's, so the editor under it is one component from first to last:
  // nothing typed, opened or scrolled is lost when a recording ends.
  const here =
    !editor.meeting.event_id ||
    (state.phase !== "idle" &&
      state.subject.meetingId === editor.meeting.id &&
      !state.subject.eventId);
  const recorder = useEventRecorder({
    eventId: null,
    eventName: editor.meeting.event_name,
    draftId: here ? editor.meeting.id : null,
    draftingShown: false,
    // Its notes are on this page, under the head: nothing leads to them.
    notesShown: () => true,
    onViewNotes: () => undefined,
  });
  return <EditorBody editor={editor} recorder={recorder} />;
}

function EditorBody({
  editor,
  recorder,
}: {
  editor: MinutesEditor;
  recorder: EventRecorder;
}) {
  const router = useRouter();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const { meeting, draft, isDraft } = editor;
  const content = draft.content;
  const guard = useUnsavedGuard({
    changed: editor.dirty && (!isDraft || editor.stale),
  });

  useMinutesFailureToast(editor);

  // Back goes where the header says: the event, or Calendar for minutes
  // with no meeting (a cold link's stack has the tabs' first place under
  // it, which is Chat, not Calendar).
  const goBack = () => {
    if (meeting.event_id) {
      if (router.canGoBack()) router.back();
      else router.replace(eventPath(meeting.event_id));
    } else {
      router.replace(PLACE_PATHS.calendar);
    }
  };
  const leave = () => guard.attempt(goBack);

  // The minutes' ⋯ (#7897 row 11), web's: Edit details, Mark who was there,
  // Copy link, Open event, then Delete minutes. Edit minutes is this screen.
  const minutesMenu = useMinutesMenu({
    view: "editor",
    onDeleted: goBack,
    saveType: editor.saveType,
    beforeDelete: editor.revert,
  });
  const more = minutesMenuAlone(
    minutesMenu.entriesFor(meeting, { posting: editor.posting }),
  );
  // A ⋯ of one row is that row's own icon button (#7897), as web's.
  const lone = loneEntry(more);

  const edit = (patch: Partial<MeetingContent>) => editor.edit(patch);
  const editAt = <K extends "decisions" | "action_items" | "tabled">(
    list: K,
    index: number,
    patch: Partial<MeetingContent[K][number]>,
  ) =>
    edit({
      [list]: content[list].map((row, at) =>
        at === index ? { ...row, ...patch } : row,
      ),
    } as Partial<MeetingContent>);
  const removeAt = (
    list: "decisions" | "action_items" | "tabled",
    index: number,
  ) =>
    edit({
      [list]: content[list].filter((_, at) => at !== index),
    } as Partial<MeetingContent>);

  const writer = meeting.created_by
    ? meeting.created_by === viewerId
      ? MINUTES_PAGE_EDITOR_COPY.writtenByYou
      : MINUTES_PAGE_EDITOR_COPY.writtenBy(
          names.nameFor(meeting.created_by) ??
            memberLabel(null, meeting.created_by),
        )
    : null;
  const { type, when } = minutesEditorHead(meeting);

  const saveLine = minutesSaveLine(editor) ?? undefined;

  const post = async () => {
    if (await editor.post()) {
      toast({ line: MINUTES_PAGE_EDITOR_COPY.postedToast });
      goBack();
    }
  };
  const save = async () => {
    if (await editor.save()) {
      toast({ line: MINUTES_PAGE_EDITOR_COPY.savedToast });
      goBack();
    }
  };

  const [voting, setVoting] = useState<number | null>(null);
  const [opened, setOpened] = useState<readonly ExtraKey[]>([]);
  const has: Record<ExtraKey, boolean> = {
    tabled: content.tabled.length > 0,
    announcements: content.announcements.trim() !== "",
    discussion: content.discussion_log.trim() !== "",
  };
  const isOpen = (key: ExtraKey) => has[key] || opened.includes(key);
  const open = (key: ExtraKey) => {
    setOpened((was) => (was.includes(key) ? was : [...was, key]));
    if (key === "tabled" && content.tabled.length === 0)
      editor.addRow("tabled");
  };

  const bar = isDraft ? (
    <ActionBar
      summary={{ title: MINUTES_PAGE_EDITOR_COPY.draftShort, meta: saveLine }}
      main={{
        label: editor.posting
          ? MINUTES_PAGE_EDITOR_COPY.posting
          : MINUTES_PAGE_EDITOR_COPY.post,
        unmet: meeting.event_id ? null : MINUTES_PAGE_EDITOR_COPY.linkFirst,
        pending: editor.posting,
        onPress: () => void post(),
      }}
    />
  ) : (
    <ActionBar
      options={
        <Button
          label={MINUTES_PAGE_EDITOR_COPY.cancel}
          onPress={() =>
            guard.attempt(() => {
              editor.revert();
              goBack();
            })
          }
        />
      }
      main={{
        label: MINUTES_PAGE_EDITOR_COPY.save,
        pending: editor.saving,
        onPress: () => void save(),
      }}
    />
  );

  return (
    <Screen
      header={
        <Header
          lead="back"
          thing={meeting.event_name}
          backTo={
            meeting.event_id ? meeting.event_name : SHELL_PLACE_NAMES.calendar
          }
          onLead={leave}
          action={
            lone ? (
              <IconButton
                track="minutes-editor: lone label"
                symbol={lone.icon}
                label={lone.label}
                onPress={lone.onSelect}
              />
            ) : undefined
          }
          more={lone ? undefined : more}
        />
      }
      bar={recorder.bar ?? bar}
    >
      <View style={styles.body}>
        <View style={[styles.inset, styles.head]}>
          <View style={styles.typeLine}>
            <Text style={styles.typeName}>{type}</Text>
            {isDraft ? (
              <Chip label={MINUTES_PAGE_EDITOR_COPY.draftShort} />
            ) : null}
          </View>
          <Text accessibilityRole="header" style={styles.name}>
            {meeting.event_name}
          </Text>
          {when ? <Text style={styles.when}>{when}</Text> : null}
          {meeting.event_id ? null : (
            <LinkMeeting meeting={meeting} editor={editor} />
          )}
          {writer ? <Text style={styles.meta}>{writer}</Text> : null}
          {/* Who can read them and where they're filed (#7891): both follow
              from the meeting. */}
          {meeting.event_id ? (
            <MinutesProperties
              meeting={meeting}
              saveReaders={isDraft ? editor.saveReaders : undefined}
            />
          ) : null}
        </View>
        {recorder.status}
        {recorder.notes}

        {editor.stale ? (
          <ErrorCard
            title={MEETING_COPY.stale}
            retryLabel={MEETING_COPY.loadTheirs}
            onRetry={() => void editor.loadTheirs()}
          />
        ) : null}

        <View style={styles.section}>
          <SectionHeader title={MINUTES_PAGE_EDITOR_COPY.inShort} />
          <BulletBox
            value={content.tldr}
            onChange={(tldr) => edit({ tldr })}
            label={MINUTES_PAGE_EDITOR_COPY.inShort}
            placeholder={MINUTES_PAGE_EDITOR_COPY.inShortPlaceholder}
          />
        </View>

        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_PAGE_EDITOR_COPY.decisions}
            count={content.decisions.length || undefined}
          />
          <Group>
            {content.decisions.map((decision, index) => (
              <DecisionRow
                key={index}
                n={index + 1}
                decision={decision}
                onText={(typed) => editAt("decisions", index, { text: typed })}
                onVote={() => setVoting(index)}
                onRemove={() => removeAt("decisions", index)}
              />
            ))}
            <AddRow
              label={MINUTES_PAGE_EDITOR_COPY.addDecision}
              onPress={() => editor.addRow("decisions")}
            />
          </Group>
        </View>

        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_PAGE_EDITOR_COPY.tasks}
            count={content.action_items.length || undefined}
          />
          <Group>
            {content.action_items.map((item, index) => (
              <TaskRow
                key={index}
                n={index + 1}
                item={item}
                onChange={(patch) => editAt("action_items", index, patch)}
                onRemove={() => removeAt("action_items", index)}
              />
            ))}
            <AddRow
              label={MINUTES_PAGE_EDITOR_COPY.addTask}
              onPress={() => editor.addRow("action_items")}
            />
          </Group>
        </View>

        {isOpen("tabled") ? (
          <View style={styles.section}>
            <SectionHeader
              title={MINUTES_PAGE_EDITOR_COPY.tabled}
              count={content.tabled.length || undefined}
              action={
                <LinkButton
                  label={MINUTES_PAGE_EDITOR_COPY.add}
                  onPress={() => editor.addRow("tabled")}
                />
              }
            />
            <Group>
              {content.tabled.map((item, index) => (
                <TabledRow
                  key={index}
                  n={index + 1}
                  item={item}
                  onText={(typed) => editAt("tabled", index, { text: typed })}
                  onRemove={() => removeAt("tabled", index)}
                />
              ))}
            </Group>
          </View>
        ) : null}
        {isOpen("announcements") ? (
          <View style={styles.section}>
            <SectionHeader title={MINUTES_PAGE_EDITOR_COPY.announcements} />
            <BulletBox
              value={content.announcements}
              onChange={(announcements) => edit({ announcements })}
              label={MINUTES_PAGE_EDITOR_COPY.announcements}
              placeholder={MINUTES_PAGE_EDITOR_COPY.announcementsPlaceholder}
            />
          </View>
        ) : null}
        {isOpen("discussion") ? (
          <View style={styles.section}>
            <SectionHeader title={MINUTES_PAGE_EDITOR_COPY.discussion} />
            <View style={styles.inset}>
              <TextArea
                value={content.discussion_log}
                onChangeText={(discussion_log) => edit({ discussion_log })}
                accessibilityLabel={MINUTES_PAGE_EDITOR_COPY.discussion}
                placeholder={MINUTES_PAGE_EDITOR_COPY.discussionPlaceholder}
              />
            </View>
          </View>
        ) : null}
        {EXTRAS.some((key) => !isOpen(key)) ? (
          <Group>
            {EXTRAS.filter((key) => !isOpen(key)).map((key) => (
              <Row
                key={key}
                size="base"
                title={EXTRA_TITLE[key]}
                onOpen={() => open(key)}
                trailing={
                  <LinkButton
                    label={MINUTES_PAGE_EDITOR_COPY.add}
                    onPress={() => open(key)}
                  />
                }
              />
            ))}
          </Group>
        ) : null}
      </View>
      <VoteSheet
        decision={voting === null ? null : (content.decisions[voting] ?? null)}
        onClose={() => setVoting(null)}
        onVote={(vote) => {
          if (voting !== null) editAt("decisions", voting, { vote });
        }}
      />
      {guard.dialog}
      {minutesMenu.dialogs}
      {recorder.sheets}
    </Screen>
  );
}

const EXTRAS = ["tabled", "announcements", "discussion"] as const;
type ExtraKey = (typeof EXTRAS)[number];
const EXTRA_TITLE: Record<ExtraKey, string> = {
  tabled: MINUTES_PAGE_EDITOR_COPY.tabled,
  announcements: MINUTES_PAGE_EDITOR_COPY.announcements,
  discussion: MINUTES_PAGE_EDITOR_COPY.discussion,
};

/** A line typed straight into a row: a decision's, a task's, a tabled item's. */
function RowInput({
  value,
  onChangeText,
  placeholder,
  label,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  const accent = useAccent();
  const pad = useEntryPad("body");
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      accessibilityLabel={label}
      placeholderTextColor={color.textFaint}
      keyboardAppearance="dark"
      selectionColor={accent.text}
      multiline
      submitBehavior="blurAndSubmit"
      style={[styles.rowInput, pad]}
    />
  );
}

/** A decision: its words, its vote under them (a press opens the count), and x. */
function DecisionRow({
  n,
  decision,
  onText,
  onVote,
  onRemove,
}: {
  n: number;
  decision: MeetingDecision;
  onText: (text: string) => void;
  onVote: () => void;
  onRemove: () => void;
}) {
  const outcome =
    minutesVoteOutcome(decision.vote) || MINUTES_PAGE_EDITOR_COPY.noCount;
  return (
    <View style={styles.editRow}>
      <View style={styles.editWords}>
        <RowInput
          value={decision.text}
          onChangeText={onText}
          placeholder={MINUTES_PAGE_EDITOR_COPY.decisionPlaceholder}
          label={MINUTES_EDITOR_COPY.decision.label(n)}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${MINUTES_PAGE_EDITOR_COPY.vote}, ${outcome}`}
          onPress={onVote}
          style={styles.voteLine}
        >
          <Text style={styles.meta}>{outcome}</Text>
          <Symbol name="expand" size="small" tint={color.textMuted} />
        </Pressable>
      </View>
      <IconButton
        track="minutes-editor: remove decision"
        symbol="close"
        size="small"
        label={MINUTES_PAGE_EDITOR_COPY.removeDecision(n)}
        onPress={onRemove}
      />
    </View>
  );
}

/**
 * A task: what needs doing, then who (one member, several, or everyone
 * invited, #7289) and by when, and x.
 */
function TaskRow({
  n,
  item,
  onChange,
  onRemove,
}: {
  n: number;
  item: MeetingActionItem;
  onChange: (patch: Partial<MeetingActionItem>) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.editRow}>
      <View style={styles.editWords}>
        <RowInput
          value={item.text}
          onChangeText={(typed) => onChange({ text: typed })}
          placeholder={MINUTES_PAGE_EDITOR_COPY.taskPlaceholder}
          label={MINUTES_EDITOR_COPY.actionItem.label(n)}
        />
        <View style={styles.pickers}>
          <ActionItemWhoChip
            who={actionItemWhoOf(item)}
            label={MINUTES_PAGE_EDITOR_COPY.who}
            placeholder={MINUTES_PAGE_EDITOR_COPY.nobody}
            onChange={(who) => {
              const next = withActionItemWho(item, who);
              onChange({
                owner_user_id: next.owner_user_id,
                assignee_ids: next.assignee_ids,
                audience: next.audience,
              });
            }}
          />
          <DateField
            size="small"
            label={MINUTES_PAGE_EDITOR_COPY.due}
            placeholder={MINUTES_PAGE_EDITOR_COPY.noDate}
            value={item.due_date}
            onChange={(due_date) => onChange({ due_date })}
          />
        </View>
      </View>
      <IconButton
        track="minutes-editor: remove task"
        symbol="close"
        size="small"
        label={MINUTES_PAGE_EDITOR_COPY.removeTask(n)}
        onPress={onRemove}
      />
    </View>
  );
}

function TabledRow({
  n,
  item,
  onText,
  onRemove,
}: {
  n: number;
  item: MeetingTabledItem;
  onText: (text: string) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.editRow}>
      <View style={styles.editWords}>
        <RowInput
          value={item.text}
          onChangeText={onText}
          placeholder={MINUTES_PAGE_EDITOR_COPY.tabledPlaceholder}
          label={MINUTES_EDITOR_COPY.tabled.label(n)}
        />
      </View>
      <IconButton
        track="minutes-editor: remove tabled"
        symbol="close"
        size="small"
        label={MINUTES_PAGE_EDITOR_COPY.removeTabled(n)}
        onPress={onRemove}
      />
    </View>
  );
}

/** A list's last row: + Add a decision. */
function AddRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.addRow, pressed && styles.addPressed]}
    >
      <Symbol name="plus" size="small" tint={color.textMuted} />
      <Text style={styles.addLabel}>{label}</Text>
    </Pressable>
  );
}

/** A decision's count: For, Against and Abstaining, each a whole number. */
function VoteSheet({
  decision,
  onClose,
  onVote,
}: {
  decision: MeetingDecision | null;
  onClose: () => void;
  onVote: (vote: MeetingDecision["vote"]) => void;
}) {
  const vote = decision?.vote ?? { for: 0, against: 0, abstain: 0 };
  const set = (key: "for" | "against" | "abstain", typed: string) =>
    onVote({ ...vote, [key]: clampMeetingVote(typed) });
  const words = MINUTES_EDITOR_COPY.decision;
  return (
    <Sheet
      open={decision !== null}
      onClose={onClose}
      title={MINUTES_PAGE_EDITOR_COPY.vote}
    >
      <View style={styles.voteSheet}>
        {(
          [
            ["for", words.for],
            ["against", words.against],
            ["abstain", words.abstain],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <TextField
              keyboardType="number-pad"
              value={decision?.vote ? String(vote[key]) : ""}
              placeholder="0"
              onChangeText={(typed) => set(key, typed)}
            />
          </Field>
        ))}
        {decision?.vote ? (
          <LinkButton
            track="minutes-editor: remove vote"
            label={words.removeVote}
            onPress={() => {
              onVote(null);
              onClose();
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  typeLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  typeName: { ...text("label"), color: color.textMuted },
  name: { ...text("display"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  goneTitle: { ...text("title"), color: color.text },
  section: { gap: space[1] },
  editRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: size.controlInset,
    paddingRight: space[2],
    paddingVertical: space[2],
    minHeight: size.row,
  },
  editWords: { flex: 1, gap: space[1] },
  rowInput: {
    paddingHorizontal: 0,
    ...text("body", "semibold"),
    color: color.text,
  },
  voteLine: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1],
  },
  pickers: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingTop: space[1],
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
  },
  addPressed: { backgroundColor: color.fillHover },
  addLabel: { ...text("label"), color: color.text },
  voteSheet: { gap: space[3], paddingBottom: space[2] },
});
