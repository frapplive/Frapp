import { failureLine } from "@repo/hooks/error-copy";
import { type ReactNode, useState } from "react";
import type { GestureResponderEvent } from "react-native";
import { useRouter } from "expo-router";
import { MINUTES_BAR_WORDS, useMinutesBar } from "@repo/hooks/meeting-capture";
import type { EventPage } from "@repo/hooks/event-page";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { useSendMeetingTranscript } from "@repo/hooks/meeting-transcript";
import { MEETING_TRANSCRIPT_COPY, MEETING_NOTES_COPY } from "@repo/validation";
import { pickTranscriptText } from "../minutes/pick-transcript";
import { useAiSurfaces } from "@/lib/ai/availability";
import { minutesPath } from "../shell/places";
import { Menu, useMenu } from "@repo/ui/phone/menu";
import { errorToast, toast } from "@repo/ui/phone/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

export interface MinutesStart {
  /** "Start minutes", or "Minutes" on the viewer's own draft. */
  label: string;
  /** Who is writing them, when someone is. */
  line: string | null;
  pending: boolean;
  /** Opens the ways to start at the press. */
  onPress: (event: GestureResponderEvent) => void;
  /** Record is one of its ways. */
  records: boolean;
  /** The menu, drawn beside the button. */
  menu: ReactNode;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
  /** Whose minutes these are is still being read: the bar waits for it. */
  reading: boolean;
}

/**
 * One way to start a meeting's minutes while it is on (cutover 3B8, #7282):
 * a press opens the ways at the button, as Granola's and Otter's start
 * choices do. `useMinutesBar` (`@repo/hooks/meeting-capture`) says when it
 * shows. The ways are Paul's (2026-12-15, #8045: "record with the add your
 * own notes option underneath, or own notes only, or upload a meeting
 * transcript"):
 *
 * - Record, with "Add your own notes" under it: records here, on the
 *   meeting's page, handed the minutes while they start, so its notice never
 *   waits; the recorder bar's pencil takes the notes.
 * - Own notes only: the one-page editor (3B6, #7288; 3B12, #7290).
 * - Upload a transcript: a file a video call exported, drafted from
 *   as the officer's notes (`useSendMeetingTranscript`).
 *
 * Each starts the minutes on this meeting, or opens the draft already on it
 * that this officer may write in. With no `onRecord` (another phone is
 * recording the meeting) Record is left out and the other two stay; Upload
 * a transcript is left out where drafting is off.
 */
export function useMinutesStart(
  page: Ready | null,
  { onRecord }: { onRecord?: (minutes: Promise<string | null>) => void },
): MinutesStart | null {
  const router = useRouter();
  const bar = useMinutesBar(page);
  const minutes = useStartMinutes();
  const menu = useMenu();
  const transcript = useSendMeetingTranscript();
  // A transcript is drafted from, so it is offered where drafting is on: the
  // server has AI and the president has meeting notes on.
  const drafts = useAiSurfaces().meetingNotes;
  const [going, setGoing] = useState(false);
  if (!page || !bar) return null;

  async function minutesId(): Promise<string | null> {
    if (bar?.draftId) return bar.draftId;
    try {
      const started = await minutes.start({
        kind: "event",
        event: { id: page!.event.id, name: page!.event.name },
      });
      return started.id;
    } catch (error) {
      errorToast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : failureLine(error, MEETING_NOTES_COPY.startFailed),
        track: "minutes-bar: message",
      });
      return null;
    }
  }

  async function go(how: "write" | "record") {
    setGoing(true);
    const minutes = minutesId();
    // Record's notice opens at the press, while the minutes start (#8045).
    if (how === "record") onRecord?.(minutes);
    const id = await minutes;
    setGoing(false);
    if (id && how === "write") router.push(minutesPath(id));
  }

  async function upload() {
    const text = await pickTranscriptText();
    if (!text) return;
    setGoing(true);
    const id = await minutesId();
    const sent = id
      ? await transcript.send({
          meetingId: id,
          eventStart: page!.event.start_time,
          transcript: text,
        })
      : null;
    setGoing(false);
    // The page's minutes slot shows Drafting minutes once the draft is in.
    if (sent) {
      if (sent.ok) toast({ line: MEETING_TRANSCRIPT_COPY.sent });
      else errorToast({ line: sent.problem, track: "minutes-bar: not sent" });
    }
  }

  return {
    label: bar.draftId ? MINUTES_BAR_WORDS.open : MINUTES_BAR_WORDS.start,
    line: bar.line,
    pending: going,
    onPress: menu.openAt,
    records: !!onRecord,
    draftId: bar.draftId,
    reading: bar.reading,
    menu: (
      <Menu
        at={menu.at}
        side="above"
        label={MINUTES_BAR_WORDS.title}
        onClose={menu.close}
        entries={[
          ...(onRecord
            ? [
                {
                  label: MINUTES_BAR_WORDS.record,
                  detail: MINUTES_BAR_WORDS.recordDetail,
                  icon: "mic" as const,
                  onSelect: () => void go("record"),
                },
              ]
            : []),
          {
            label: MINUTES_BAR_WORDS.ownNotes,
            icon: "edit",
            onSelect: () => void go("write"),
          },
          ...(drafts
            ? [
                {
                  label: MINUTES_BAR_WORDS.uploadTranscript,
                  icon: "upload" as const,
                  onSelect: () => void upload(),
                },
              ]
            : []),
        ]}
      />
    ),
  };
}
