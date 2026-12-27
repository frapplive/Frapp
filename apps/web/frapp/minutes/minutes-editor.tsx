"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  useMinutesEditor,
  type MinutesEditor,
  type MinutesEditorFailure,
} from "@repo/hooks/minutes-editor";
import { minutesMenuAlone } from "@repo/hooks/minutes-menu";
import { minutesOpeningWebHref } from "@repo/hooks/resources-minutes";
import {
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  WEB_ADDRESS_PARAMS,
  eventWebHref,
  meetingMinutesWebHref,
} from "@repo/validation";
import { closeToAddress } from "@/lib/address/address";
import { loneEntry } from "../events/event-menu";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import { Button } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { errorToast, toast } from "../ui/toast";
import { useLeaveWarning, useUnsavedGuard } from "../ui/unsaved-guard";
import { LinkMeeting } from "./link-meeting";
import { MinutesBars } from "./minutes-bars";
import { useMinutesMenu } from "./minutes-menu";
import { MinutesProperties } from "./minutes-readers";
import { MinutesTicket } from "./minutes-ticket";
import { MinutesWriting } from "./minutes-writing";
import { PostMinutes } from "./post-minutes";

const COPY = MINUTES_PAGE_EDITOR_COPY;

/**
 * Minutes on a page of their own, to write (#7288), at
 * `/events?minutes=<id>` in Calendar's place: their meeting's ticket, then
 * the minutes, typed where they are read (`MinutesWriting`). The phone's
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
  useLeaveWarning(!!ready?.dirty);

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
          <MinutesBars ticket />
        ) : editor.status === "gone" ? (
          <EmptyLine line={COPY.gone} />
        ) : editor.status === "readOnly" ? (
          <EmptyLine line={COPY.cantEdit} />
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

/**
 * Each failure the editor reports, said once as a toast: here, and on the
 * event page that holds a draft (3B7).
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

/** A draft: Post minutes. Posted minutes: Cancel and Save. */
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
  if (editor.isDraft) {
    return <PostMinutes editor={editor} onPosted={onPosted} />;
  }
  return (
    <div className="fr:flex fr:items-center fr:gap-2">
      <Button label={COPY.cancel} onClick={onCancel} />
      <Button
        label={COPY.save}
        variant="main"
        pending={editor.saving}
        onClick={async () => {
          if (!editor.dirty) return onSaved();
          const saved = await editor.save();
          if (!saved) return;
          toast({ line: COPY.savedToast });
          onSaved();
        }}
      />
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
  const { meeting, isDraft, saveReaders } = editor;
  return (
    <>
      <MinutesTicket meeting={meeting}>
        {/* Who reads them and their folder follow from the meeting. */}
        {meeting.event_id ? (
          <MinutesProperties
            meeting={meeting}
            saveReaders={isDraft ? saveReaders : undefined}
            leave={leave}
          />
        ) : (
          <LinkMeeting meeting={meeting} editor={editor} />
        )}
      </MinutesTicket>
      <StaleMinutes editor={editor} />
      <MinutesWriting editor={editor} />
    </>
  );
}
