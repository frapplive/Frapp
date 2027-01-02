"use client";

import { useMeeting, type AskThreadFrom } from "@repo/hooks";
import { ASK_COPY } from "@repo/validation";
import { useOpenChannel } from "../shell/open-channel";
import type { RecordKind } from "../shell/opens-as";
import type { ShellPanel, ShellPanelView } from "../shell/shell-panel";
import { useOpenRecord } from "../shell/use-address";
import { AskThreadPane } from "./ask-thread-pane";
import { AskThreadsPane } from "./ask-threads-pane";

/** The records Ask can read as the member, each with the form it is changed in. */
const ASKED_ABOUT = {
  event: "event",
  "edit-event": "event",
  task: "task",
  "edit-task": "task",
  conversation: "channel",
} as const satisfies Partial<Record<RecordKind, AskThreadFrom["kind"]>>;

/** The records that are a meeting's, each by the meeting's own id. */
const OF_A_MEETING: readonly RecordKind[] = [
  "minutes",
  "edit-minutes",
  "transcript",
];

/**
 * What is open beside the panel, if it is something Ask can read as the
 * member (`AskFromService`): an event or a task, or a conversation, over a
 * page or as the page itself. A meeting's minutes, transcript and notes are
 * asked about as its event. The field names it as its first chip.
 */
export function useAskPageOpened(): AskThreadFrom | null {
  const record = useOpenRecord();
  const { channelId } = useOpenChannel();
  const meetingId =
    record && OF_A_MEETING.includes(record.kind) ? record.id : null;
  const eventId = useMeeting(meetingId).data?.event_id;
  if (meetingId) return eventId ? { kind: "event", id: eventId } : null;
  if (!record) return channelId ? { kind: "channel", id: channelId } : null;
  const kind = (
    ASKED_ABOUT as Partial<Record<RecordKind, AskThreadFrom["kind"]>>
  )[record.kind];
  return kind ? { kind, id: record.id } : null;
}

interface AskPanelProps {
  view: ShellPanelView;
  panel: ShellPanel;
  /** In a window too narrow for both: back to the page, in place of close. */
  back: { to: string; onBack: () => void } | null;
}

/**
 * Frapp Intelligence docked beside the page (#7997, #8548; Paul, 2026-12-15:
 * "ask FRAP in a sidebar instead of going full screen", and 2026-12-22: "No
 * threads view full page either"): one thread, or All threads. It sits
 * beside the page and never over it (Paul's standing rule); in a window too
 * narrow for both it takes the page's room, with a back arrow to the page.
 */
export function AskPanel({ view, panel, back }: AskPanelProps) {
  const beside = useAskPageOpened();
  if (view.kind === "threads") {
    return (
      <AskThreadsPane
        currentKey={view.from}
        back={{ to: ASK_COPY.name, onBack: panel.backToThread }}
        onOpen={panel.openThread}
        onDeleted={panel.threadDeleted}
        onNew={() => panel.startThread()}
        onClose={back ? undefined : panel.close}
      />
    );
  }
  return (
    <AskThreadPane
      key={view.key}
      view={view}
      beside={beside}
      back={back}
      onAllThreads={panel.openAllThreads}
      onNew={() => panel.startThread()}
      onClose={panel.close}
    />
  );
}
