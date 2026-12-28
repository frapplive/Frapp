import { useEffect, useLayoutEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import { failureLine } from "@repo/hooks/error-copy";
import {
  minutesSaveLine,
  useMinutesEditor,
  type MinutesEditor,
} from "@repo/hooks/minutes-editor";
import { minutesMenuAlone } from "@repo/hooks/minutes-menu";
import {
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  SHELL_PLACE_NAMES,
} from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { asRoute } from "@/lib/href";
import { type EventRecorder, useEventRecorder } from "../events/event-recorder";
import { minutesOpeningRoute } from "../resources/open-file";
import { PLACE_PATHS, eventPath } from "../shell/places";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { LinkMeeting } from "./link-meeting";
import { MinutesBars } from "./minutes-bars";
import { useMinutesMenu } from "./minutes-menu";
import { MinutesProperties } from "./minutes-readers";
import { MinutesTicket } from "./minutes-ticket";
import { MinutesWriting } from "./minutes-writing";

/**
 * Minutes on a page of their own, to write (#7288): their meeting's ticket,
 * then the minutes, typed where they are read (`MinutesWriting`). Web's
 * `MinutesEditor` (`apps/web/frapp/minutes/minutes-editor.tsx`). How it
 * saves, posts and refuses a stale save is `useMinutesEditor`
 * (`@repo/hooks/minutes-editor`), which web reads too.
 *
 * A draft saves as typing rests and posts from the bar; minutes with no
 * meeting can't post until one is linked. Posted minutes keep Cancel and
 * Save, since an edit there changes what members already read. Leaving asks
 * first only when typing would be lost: posted minutes with changes, or a
 * draft someone else saved over.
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
    <Screen>
      {read.status === "loading" ? (
        <MinutesBars ticket />
      ) : read.status === "gone" ? (
        <AtInset>
          <Text style={styles.goneTitle}>{MINUTES_PAGE_EDITOR_COPY.gone}</Text>
          <EmptyLine line={MINUTES_PAGE_EDITOR_COPY.goneBody} />
        </AtInset>
      ) : read.status === "readOnly" ? (
        <AtInset>
          <Text style={styles.goneTitle}>
            {MINUTES_PAGE_EDITOR_COPY.cantEdit}
          </Text>
          <EmptyLine line={MINUTES_PAGE_EDITOR_COPY.cantEditBody} />
        </AtInset>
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
    startCardShown: false,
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
  const { meeting, isDraft } = editor;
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

  const asks: BarAsks =
    recorder.bar ??
    (isDraft
      ? {
          fact: {
            title: MINUTES_PAGE_EDITOR_COPY.draftShort,
            meta: saveLine,
          },
          main: {
            label: editor.posting
              ? MINUTES_PAGE_EDITOR_COPY.posting
              : MINUTES_PAGE_EDITOR_COPY.post,
            unmet: meeting.event_id ? null : MINUTES_PAGE_EDITOR_COPY.linkFirst,
            pending: editor.posting,
            onPress: () => void post(),
          },
        }
      : {
          onCancel: () =>
            guard.attempt(() => {
              editor.revert();
              goBack();
            }),
          main: {
            label: MINUTES_PAGE_EDITOR_COPY.save,
            pending: editor.saving,
            onPress: () => void save(),
          },
        });

  return (
    <Screen
      header={<Header thing={meeting.event_name} more={more} />}
      bar={{
        backTo: meeting.event_id
          ? meeting.event_name
          : SHELL_PLACE_NAMES.calendar,
        onBack: goBack,
        guard: guard.attempt,
        ...asks,
      }}
    >
      <View style={styles.body}>
        <MinutesTicket meeting={meeting}>
          {meeting.event_id ? (
            <MinutesProperties
              meeting={meeting}
              saveReaders={isDraft ? editor.saveReaders : undefined}
            />
          ) : (
            <LinkMeeting meeting={meeting} editor={editor} />
          )}
        </MinutesTicket>
        {recorder.status}
        {recorder.notes}
        <StaleMinutes editor={editor} />
        <MinutesWriting editor={editor} />
      </View>
      {guard.dialog}
      {minutesMenu.dialogs}
      {recorder.sheets}
    </Screen>
  );
}

/** Someone else saved these minutes since: what is typed here can't save. */
export function StaleMinutes({
  editor,
}: {
  editor: Pick<MinutesEditor, "stale" | "loadTheirs">;
}) {
  return editor.stale ? (
    <ErrorCard
      title={MEETING_COPY.stale}
      retryLabel={MEETING_COPY.loadTheirs}
      onRetry={() => void editor.loadTheirs()}
    />
  ) : null;
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  goneTitle: { ...text("title"), color: color.text },
});
