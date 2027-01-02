"use client";

import { useEffect } from "react";
import {
  useMinutesEditor,
  useMinutesFailureToast,
  type MinutesEditor,
} from "@repo/hooks/minutes-editor";
import { minutesMenuAlone } from "@repo/hooks/minutes-menu";
import { minutesOpeningWebHref } from "@repo/hooks/resources-minutes";
import { useMovePage, useStillHere } from "@repo/hooks/still-here";
import {
  MEETING_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_PAGE_EDITOR_COPY,
} from "@repo/validation";
import { loneEntry } from "../events/event-menu";
import { useAddress } from "../shell/use-address";
import { Button } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { errorToast, toast } from "@repo/ui/web/toast";
import {
  DraftRestored,
  useLeaveWarning,
  useUnsavedGuard,
} from "@repo/ui/web/unsaved-guard";
import { LinkMeeting } from "./link-meeting";
import { MinutesBars } from "./minutes-bars";
import { useMinutesMenu } from "./minutes-menu";
import { MinutesProperties } from "./minutes-readers";
import { MinutesTicket } from "./minutes-ticket";
import { MinutesWriting } from "./minutes-writing";
import { PostMinutes } from "./post-minutes";
import { useRouter } from "@repo/ui/web/page-move";

const COPY = MINUTES_PAGE_EDITOR_COPY;

/**
 * Minutes on a page of their own, to write (#7288), at
 * `/events?minutes=<id>` over whatever page they were opened from: their
 * meeting's ticket, then the minutes, typed where they are read
 * (`MinutesWriting`). The phone's `apps/mobile/frapp/minutes/minutes-editor.tsx`
 * is the same page.
 *
 * What it holds and does is `useMinutesEditor` (`@repo/hooks/minutes-editor`):
 * a draft saves itself once typing rests and says when; posted minutes keep
 * Cancel and Save, since an edit changes what members already read, and what
 * was typed is kept until one of them, as a form's is (`FormPane`); a save
 * someone else's save beat keeps every word typed and offers Load their
 * version. Minutes with no meeting can't be posted until one is linked.
 * Every way out goes back to where they were opened from.
 */
export function MinutesEditorPage({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const editor = useMinutesEditor(meetingId);
  const { finish } = useAddress();
  const ready = editor.status === "ready" ? editor : null;
  // A chat only chapter's draft is only read.
  const opens = editor.status === "readOnly" ? editor.opens : null;
  const readsAt = opens ? minutesOpeningWebHref(opens) : null;
  useEffect(() => {
    if (readsAt) router.replace(readsAt);
  }, [router, readsAt]);
  const guard = useUnsavedGuard({ changed: !!ready?.unsent });
  useLeaveWarning(!!ready?.dirty);

  useMinutesFailureToast(errorToast, ready);

  // The minutes' ⋯ (#7897 row 11): Edit details, Mark who was there, Copy
  // link, Open event, then Delete minutes. Edit minutes is this page.
  const minutesMenu = useMinutesMenu({
    view: "editor",
    // Opened from the posted minutes, there is nothing left to go back to.
    onDeleted: () => finish({ opener: "minutes" }),
    saveType: ready?.saveType,
    dropTyping: ready?.revert,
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
        title={ready ? ready.meeting.event_name : MINUTES_PAGE_COPY.title}
        titleHidden
        onLeave={(go, way) => {
          // What is being saved goes on, and says so if it doesn't land.
          if (way === "back" || !ready?.unsent || ready.saving) go();
          else
            guard.attempt(() => {
              ready.revert();
              go();
            });
        }}
        action={
          ready ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {lone ? (
                <IconButton
                  symbol={lone.icon}
                  track="minutes-editor: lone label"
                  label={lone.label}
                  onClick={lone.onSelect}
                />
              ) : null}
              <HeaderActions
                editor={ready}
                onPosted={() => finish()}
                onCancel={() =>
                  guard.attempt(() => {
                    ready.revert();
                    finish();
                  })
                }
                onSaved={() => finish()}
              />
            </div>
          ) : undefined
        }
        more={lone ? undefined : more}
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
          <EditorBody editor={editor} />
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
  const movePage = useMovePage(useStillHere());
  if (editor.isDraft) {
    return <PostMinutes editor={editor} onPosted={() => movePage(onPosted)} />;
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
          movePage(onSaved);
        }}
      />
    </div>
  );
}

function EditorBody({ editor }: { editor: MinutesEditor }) {
  const { meeting, isDraft, saveReaders } = editor;
  return (
    <>
      {editor.restored ? <DraftRestored onDiscard={editor.revert} /> : null}
      <MinutesTicket meeting={meeting}>
        {/* Who reads them and their folder follow from the meeting. */}
        {meeting.event_id ? (
          <MinutesProperties
            meeting={meeting}
            saveReaders={isDraft ? saveReaders : undefined}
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
