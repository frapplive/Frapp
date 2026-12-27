"use client";

import { recordingBarView } from "@repo/hooks/recorder-row-view";
import { recorderMeetingId } from "@repo/hooks/recorder-machine";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import {
  eventWebHref,
  minutesEditorWebHref,
  WEB_MEETING_RECORDER_COPY,
} from "@repo/validation";
import { useRecorderOnPage } from "@/frapp/recorder/recorder-on-page";
import { LiveDot } from "../minutes/recorder-parts";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { pressAttributes } from "@repo/ui/web/press-name";
import {
  NAV_ROW_BASE_CLASS,
  NAV_ROW_CLASSES,
  RAIL_ROW_BASE_CLASS,
} from "./sidebar-look";

/**
 * The meeting this window is recording, on every page but the meeting's own
 * (`spec/behavior/meetings.md` § Recording notice): the live dot and the
 * clock at the sidebar's foot, over the account, where Discord keeps a call
 * going on behind the page. A press opens the meeting, whose top bar has the
 * recorder. It stays for a recording being sent, or one kept here that
 * still has to be. The phone draws the same state beside its header's menu
 * (`apps/mobile/frapp/shell/status-marks.tsx`).
 */
export default function RecordingMark({
  form,
  onOpen,
}: {
  form: "full" | "rail";
  onOpen: (href: string) => void;
}) {
  const { state } = useMeetingRecorder();
  const onPage = useRecorderOnPage();
  const view = recordingBarView(state, WEB_MEETING_RECORDER_COPY);
  const meetingId = recorderMeetingId(state);
  if (!view || !meetingId || state.phase === "idle" || onPage) return null;
  const eventId = state.subject.eventId ?? null;
  const rail = form === "rail";
  const dot = <LiveDot tone={view.dot} />;
  return (
    <HoverWord word={rail ? view.label : null} side="right" verbatim>
      <button
        type="button"
        {...pressAttributes("Recording row")}
        aria-label={view.description}
        onClick={() =>
          onOpen(
            eventId ? eventWebHref(eventId) : minutesEditorWebHref(meetingId),
          )
        }
        className={cn(
          rail ? RAIL_ROW_BASE_CLASS : NAV_ROW_BASE_CLASS,
          NAV_ROW_CLASSES.rest,
          FOCUS_CLASS,
        )}
      >
        {rail ? (
          dot
        ) : (
          <>
            <span className="fr:grid fr:size-icon fr:shrink-0 fr:place-items-center">
              {dot}
            </span>
            <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:tabular-nums">
              {view.label}
            </span>
          </>
        )}
      </button>
    </HoverWord>
  );
}
