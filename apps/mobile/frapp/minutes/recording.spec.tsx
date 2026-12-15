import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteRow } from "@repo/hooks/meeting-capture";
import type { RecorderState } from "@/lib/minutes/recorder/machine";

/**
 * The phone during a meeting (3B8, #7282; R7Phones 5 and 6): the Minutes
 * bar's Write and Record, and the recording screen's states. The recorder's
 * own rules are `use-recorder-row`'s and its controller's, specified where
 * they live; these pin what the new screens draw from them and the presses
 * they make. Recording itself is not proved here: only a device can, and
 * the PR lists that walkthrough.
 */
const state = vi.hoisted(() => ({
  recorder: { phase: "idle", refusal: null } as RecorderState,
  refetch: vi.fn(),
  meetingNotes: false,
  run: vi.fn(),
  finish: vi.fn(),
  start: vi.fn(),
  asked: 0,
  primary: null as { label: string; does: string } | null,
  add: vi.fn(),
  write: vi.fn(),
  retry: vi.fn(),
  draft: "",
  notes: [] as NoteRow[],
  back: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  bar: null as { line: string | null; draftId: string | null } | null,
  startMinutes: vi.fn(),
  actions: [] as { label: string; does: string }[],
  keptFile: null as { uri: string; seconds: number } | null,
  meetingPending: false,
  rowArgs: null as { ensureConsent: () => Promise<boolean> } | null,
  ensureConsent: vi.fn(),
  ownMeetings: [] as { id: string; status: string }[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({
    back: state.back,
    push: state.push,
    replace: state.replace,
  }),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useMeeting: () => ({
    isPending: state.meetingPending,
    isSuccess: !state.meetingPending,
    data: state.meetingPending
      ? undefined
      : {
          id: "m1",
          status: "draft",
          can_edit: true,
          event_id: "e1",
          event_name: "Chapter",
        },
  }),
  useMeetingRecording: () => ({
    data: null,
    isSuccess: true,
    refetch: state.refetch,
  }),
  useMeetingDraft: () => ({ data: null }),
  useMeetings: () => ({ data: state.ownMeetings }),
  useMyPermissions: () => ({ data: { permissions: ["meetings:record"] } }),
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({
    meetingNotes: state.meetingNotes,
    ready: true,
    available: state.meetingNotes,
  }),
}));
vi.mock("@/lib/minutes/recorder/session", () => ({
  useMeetingRecorder: () => ({ state: state.recorder, recorder: null }),
}));
vi.mock("@/lib/minutes/recorder/use-recorder-row", () => ({
  useRecorderLevels: (live: boolean) => (live ? [0.2, 0.8] : null),
  useRecorderRow: (args: { ensureConsent: () => Promise<boolean> }) => {
    state.rowArgs = args;
    return {
      shown: true,
      view: {
        title: null,
        clock: state.recorder.phase === "recording" ? "24:18" : null,
        text: state.recorder.phase === "idle" ? "Ready to record" : "",
        tone: "quiet",
      },
      primary: state.primary,
      actions: state.actions,
      run: state.run,
      finish: state.finish,
      busy: false,
      keptFile: state.keptFile,
      notice: {
        asked: state.asked,
        onPhone: true,
        maxSeconds: 7200,
        start: state.start,
      },
    };
  },
}));
vi.mock("@/frapp/ask/meet-sheet", async () => {
  const { createElement } = await import("react");
  const { Text } = await import("react-native");
  const sheet = createElement(Text, null, "Meet Frapp Intelligence sheet");
  return {
    useMeetGate: () => ({
      ensureConsent: state.ensureConsent,
      // Drawn, so the spec proves the screen mounts the question: without
      // it, ensureConsent would wait for an answer that never comes.
      consentSheet: sheet,
    }),
  };
});
vi.mock("@/lib/minutes/playback/use-playback", () => ({
  usePlayback: () => ({
    available: true,
    playing: false,
    position: 0,
    duration: null,
    failed: false,
    toggle: vi.fn(),
    seek: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useRecordingScreen: () => ({
    subject: "Chapter · Sunday, November 29",
    shownTo: "Shown as being recorded to all 50 invited",
    notes: state.notes,
    canNote: true,
    draft: state.draft,
    write: state.write,
    unsaved: state.draft.trim().length > 0,
    add: state.add,
    retry: state.retry,
    remove: vi.fn(),
  }),
  useMinutesBar: () => state.bar,
}));
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/start-minutes")>()),
  useStartMinutes: () => ({ start: state.startMinutes, isPending: false }),
}));

import type { EventPage } from "@repo/hooks/event-page";
import { useEventRecorder } from "@/frapp/events/event-recorder";
import { useMinutesStart } from "@/frapp/events/minutes-bar";
import { Button } from "@/frapp/ui/button";
import { RecordingScreen } from "@/frapp/minutes/recording";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const RECORDING: RecorderState = {
  phase: "recording",
  subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
  seconds: 1458,
  paused: null,
} as RecorderState;

const MB = 1024 * 1024;
const UPLOADING: RecorderState = {
  phase: "uploading",
  subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
  seconds: 1458,
  sent: 18 * MB,
  total: 36 * MB,
} as RecorderState;

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  state.recorder = { phase: "idle", refusal: null };
  state.asked = 0;
  state.primary = null;
  state.notes = [];
  state.draft = "";
  state.bar = null;
  state.actions = [];
  state.keptFile = null;
  state.meetingPending = false;
  state.rowArgs = null;
  state.meetingNotes = false;
  for (const fn of [
    state.refetch,
    state.ensureConsent,
    state.run,
    state.finish,
    state.start,
    state.add,
    state.write,
    state.retry,
    state.back,
    state.push,
    state.replace,
    state.startMinutes,
  ]) {
    fn.mockReset();
  }
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const pressable = (label: string) =>
  tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  )[0]!;

const labelled = (label: string) =>
  tree!.root.findAll((node) => node.props.accessibilityLabel === label)[0];

async function redraw(fromEvent = false) {
  await act(async () =>
    tree!.update(
      <FrappUi>
        <RecordingScreen meetingId="m1" fromEvent={fromEvent} />
      </FrappUi>,
    ),
  );
}

async function drawScreen(record = false, fromEvent = false) {
  await act(async () => {
    tree = create(
      <FrappUi>
        <RecordingScreen meetingId="m1" record={record} fromEvent={fromEvent} />
      </FrappUi>,
    );
  });
  return tree!;
}

describe("the recording screen", () => {
  it("offers Record before it records, and asks the notice first", async () => {
    state.primary = { label: "Record", does: "record" };
    await drawScreen();
    expect(screenText(tree!)).toContain("Chapter · Sunday, November 29");
    await act(async () => pressable("Record").props.onPress());
    expect(state.run).toHaveBeenCalledWith("record");

    // Record asked: the notice opens, and Start waits for the tick.
    state.asked = 1;
    await drawScreen();
    expect(screenText(tree!)).toContain("Before you record");
    await act(async () => pressable("Start recording").props.onPress());
    expect(state.start).not.toHaveBeenCalled();
    const tick = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function",
    )[0]!;
    await act(async () => tick.props.onPress());
    await act(async () => pressable("Start recording").props.onPress());
    expect(state.start).toHaveBeenCalledTimes(1);
  });

  it("draws the clock with its live dot, the level, who is shown it, and Pause and Finish while it records", async () => {
    state.recorder = RECORDING;
    await drawScreen();
    const words = screenText(tree!);
    expect(words).toContain("24:18");
    // The dot says it, not a word repeating the title (#7947).
    expect(labelled("Recording")).toBeDefined();
    expect(words).toContain("Shown as being recorded to all 50 invited");
    await act(async () => pressable("Pause").props.onPress());
    expect(state.run).toHaveBeenCalledWith("pause");
  });

  it("says Paused, and Resume, while paused", async () => {
    state.recorder = { ...RECORDING, paused: "user" } as RecorderState;
    await drawScreen();
    expect(labelled("Paused")).toBeDefined();
    await act(async () => pressable("Resume").props.onPress());
    expect(state.run).toHaveBeenCalledWith("resume");
  });

  it("stays on Finish to show the steps, and Done goes back to the meeting (#7947)", async () => {
    state.recorder = RECORDING;
    state.finish.mockResolvedValue(false);
    await drawScreen(false, true);
    await act(async () => pressable("Finish").props.onPress());
    expect(state.back).not.toHaveBeenCalled();

    state.finish.mockResolvedValue(true);
    await act(async () => pressable("Finish").props.onPress());
    // The recorder has stopped and is sending: the screen stays, with the
    // ring, the steps and Done.
    state.recorder = UPLOADING;
    await redraw(true);
    expect(state.back).not.toHaveBeenCalled();
    const words = screenText(tree!);
    expect(words).toContain("50%");
    expect(words).toContain("18 of 36 MB");
    expect(words).toContain("Recorded · 24:18");
    expect(words).toContain("Uploading");
    expect(words).toContain("Transcribed");
    expect(words).not.toContain("Keep Frapp open");
    await act(async () => pressable("Stop sending").props.onPress());
    expect(state.run).toHaveBeenCalledWith("cancel_upload");
    await act(async () => pressable("Done").props.onPress());
    expect(state.back).toHaveBeenCalledTimes(1);
  });

  it("keeps the steps once the file is sent, and asks the server again (#7947)", async () => {
    state.meetingNotes = true;
    state.recorder = RECORDING;
    state.finish.mockResolvedValue(true);
    await drawScreen(false, true);
    await act(async () => pressable("Finish").props.onPress());
    state.recorder = UPLOADING;
    await redraw(true);
    expect(state.refetch).not.toHaveBeenCalled();
    // Sent: the recorder lets go before the read knows.
    state.recorder = { phase: "idle", refusal: null };
    await redraw(true);
    expect(state.refetch).toHaveBeenCalled();
    const words = screenText(tree!);
    expect(words).toContain("Transcribing");
    expect(labelled("Record")).toBeUndefined();
    expect(labelled("Done")).toBeTruthy();
  });

  it("opened from the pill, Done lands on the meeting's own page", async () => {
    state.recorder = UPLOADING;
    await drawScreen();
    await act(async () => pressable("Done").props.onPress());
    expect(state.back).not.toHaveBeenCalled();
    expect(state.replace).toHaveBeenCalledWith("/x/event?id=e1");
  });

  it("opens the notice once per press, not again when Record comes back", async () => {
    state.asked = 1;
    await drawScreen();
    expect(screenText(tree!)).toContain("Before you record");
    // Closed, then the same count again (Record was briefly unavailable).
    await act(async () =>
      tree!.root
        .findAll((node) => typeof node.props.onClose === "function")[0]!
        .props.onClose(),
    );
    await act(async () =>
      tree!.update(
        <FrappUi>
          <RecordingScreen meetingId="m1" />
        </FrappUi>,
      ),
    );
    expect(screenText(tree!)).not.toContain("Before you record");
  });

  it("asks Meet Frapp Intelligence before a recording is written out (#7569)", async () => {
    await drawScreen();
    expect(screenText(tree!)).toContain("Meet Frapp Intelligence sheet");
    state.ensureConsent.mockResolvedValue(true);
    await expect(state.rowArgs!.ensureConsent()).resolves.toBe(true);
    expect(state.ensureConsent).toHaveBeenCalledTimes(1);
  });

  it("plays back a recording kept on this phone, with its Delete and Write it out (#7569)", async () => {
    state.recorder = {
      phase: "kept",
      subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
      seconds: 1458,
      bytes: 1024,
      reason: "stopped",
      message: null,
    } as unknown as RecorderState;
    state.keptFile = { uri: "file:///kept.m4a", seconds: 1458 };
    state.actions = [
      { label: "Write it out", does: "upload" },
      { label: "Delete", does: "delete" },
    ];
    await drawScreen();
    expect(screenText(tree!)).toContain("0:00 / 24:18");
    expect(pressable("Play the recording")).toBeDefined();
    await act(async () => pressable("Delete").props.onPress());
    expect(state.run).toHaveBeenCalledWith("delete");
    await act(async () => pressable("Write it out").props.onPress());
    expect(state.run).toHaveBeenCalledWith("upload");
  });

  it("shows a held recording's controls without waiting for the meeting to load", async () => {
    state.meetingPending = true;
    state.recorder = {
      phase: "uploading",
      subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
      sent: 10,
      total: 100,
    } as unknown as RecorderState;
    state.actions = [{ label: "Cancel", does: "cancel_upload" }];
    await drawScreen();
    // Stopping the upload is the bar's round cross, not a word too.
    expect(screenText(tree!)).not.toContain("Cancel");
    await act(async () => pressable("Stop sending").props.onPress());
    expect(state.run).toHaveBeenCalledWith("cancel_upload");
  });

  it("lists the notes and adds one from the box under them", async () => {
    state.recorder = RECORDING;
    state.notes = [
      { time: "7:02 PM", text: "Kitchen crews vote: 31 to 5", state: "saved", why: null, key: null },
    ];
    state.draft = "Formal moves to February 20";
    await drawScreen();
    const words = screenText(tree!);
    expect(words).toContain("Your notes");
    expect(words).toContain("7:02 PM");
    expect(words).toContain("Kitchen crews vote: 31 to 5");
    await act(async () => pressable("Save note").props.onPress());
    expect(state.add).toHaveBeenCalledTimes(1);
  });
});

type Ready = Extract<EventPage, { status: "ready" }>;
const PAGE = {
  status: "ready",
  phase: "live",
  event: { id: "e1", name: "Chapter" },
} as unknown as Ready;

const recordHere = vi.fn();

function Bar({ page }: { page: Ready | null }) {
  const start = useMinutesStart(page, { onRecord: recordHere });
  if (!start) return null;
  return (
    <>
      <Button
        label={start.label}
        pending={start.pending}
        onPress={start.onPress}
      />
      {start.menu}
    </>
  );
}

async function drawBar() {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Bar page={PAGE} />
      </FrappUi>,
    );
  });
  return tree!;
}

const AT = { nativeEvent: { pageX: 100, pageY: 600 } };

/** Presses the button, which opens its menu where it was pressed. */
async function pick(label: string) {
  await act(async () => pressable(label).props.onPress(AT));
}

function menuRow(label: string) {
  const menu = tree!.root.find(
    (node) => Array.isArray(node.props.entries) && node.props.at !== undefined,
  );
  const row = (menu.props.entries as { label: string; onSelect: () => void }[])
    .find((entry) => entry.label === label);
  if (!row) throw new Error(`no ${label} row`);
  return row;
}

describe("Start minutes", () => {
  beforeEach(() => recordHere.mockReset());

  it("draws nothing when it doesn't show", async () => {
    await drawBar();
    expect(screenText(tree!)).not.toContain("Start minutes");
  });

  it("is one button that asks Record or Write by hand, with no Nobody yet", async () => {
    state.bar = { line: null, draftId: null };
    await drawBar();
    const words = screenText(tree!);
    expect(words).toContain("Start minutes");
    expect(words).not.toContain("Nobody yet");
    await pick("Start minutes");
    expect(menuRow("Record")).toBeTruthy();
    expect(menuRow("Write by hand")).toBeTruthy();
  });

  it("starts the minutes and records them on the page on Record", async () => {
    state.bar = { line: null, draftId: null };
    state.startMinutes.mockResolvedValue({
      id: "m9",
      eventName: "Chapter",
      existing: false,
    });
    await drawBar();
    await pick("Start minutes");
    await act(async () => menuRow("Record").onSelect());
    expect(state.startMinutes).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e1", name: "Chapter" },
    });
    expect(recordHere).toHaveBeenCalledWith("m9");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("opens the officer's own draft on Write by hand, without starting another", async () => {
    state.bar = { line: "You're writing them", draftId: "m1" };
    await drawBar();
    expect(screenText(tree!)).toContain("Minutes");
    await pick("Minutes");
    await act(async () => menuRow("Write by hand").onSelect());
    expect(state.startMinutes).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/x/minutes?id=m1");
  });
});

const PAUSED: RecorderState = {
  ...RECORDING,
  paused: "user",
} as RecorderState;

let handed: ReturnType<typeof useEventRecorder> | null = null;

/** The meeting page's share of the recorder: its header, notes and sheets. */
function PageRecorder({ draftId }: { draftId: string | null }) {
  const recorder = useEventRecorder({
    eventId: "e1",
    eventName: "Chapter",
    draftId,
  });
  useEffect(() => {
    handed = recorder;
  });
  return (
    <>
      {recorder.header}
      {recorder.status}
      {recorder.notes}
      {recorder.sheets}
    </>
  );
}

async function drawPage(draftId: string | null = "m1") {
  await act(async () => {
    tree = create(
      <FrappUi>
        <PageRecorder draftId={draftId} />
      </FrappUi>,
    );
  });
  return tree!;
}

describe("the recorder on the meeting's page", () => {
  beforeEach(() => {
    handed = null;
  });

  it("puts the dot, the clock, the level and one Pause in the header while it records", async () => {
    state.recorder = RECORDING;
    await drawPage();
    expect(handed!.holding).toBe(true);
    expect(screenText(tree!)).toContain("24:18");
    expect(labelled("Recording")).toBeTruthy();
    expect(labelled("Save")).toBeUndefined();
    await act(async () => pressable("Pause").props.onPress());
    expect(state.run).toHaveBeenCalledWith("pause");
  });

  it("drops the level once paused, for Resume and Save", async () => {
    state.recorder = PAUSED;
    await drawPage();
    expect(labelled("Paused")).toBeTruthy();
    await act(async () => pressable("Resume").props.onPress());
    expect(state.run).toHaveBeenCalledWith("resume");
    await act(async () => pressable("Save").props.onPress());
    expect(state.finish).toHaveBeenCalled();
  });

  it("says how much is sent in the header after Save", async () => {
    state.recorder = UPLOADING;
    await drawPage();
    expect(screenText(tree!)).toContain("Sending 50%");
    expect(labelled("Pause")).toBeUndefined();
  });

  it("finds the recording again when the page is opened anew, from the viewer's own draft", async () => {
    state.recorder = RECORDING;
    state.ownMeetings = [{ id: "m1", status: "draft" }];
    await drawPage(null);
    expect(handed!.holding).toBe(true);
    expect(screenText(tree!)).toContain("24:18");
    state.ownMeetings = [];
  });

  it("draws nothing in the header for a recording of another meeting", async () => {
    state.recorder = RECORDING;
    await drawPage("m2");
    expect(handed!.header).toBeUndefined();
    expect(handed!.holding).toBe(false);
  });

  it("asks the notice on Record once the minutes it started are there", async () => {
    state.primary = { label: "Record", does: "record" };
    await drawPage(null);
    expect(handed!.header).toBeUndefined();
    await act(async () => handed!.record("m1"));
    expect(state.run).toHaveBeenCalledWith("record");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("opens the recording screen where it can't record here, to say why", async () => {
    state.primary = { label: "Open", does: "open_other" };
    await drawPage(null);
    await act(async () => handed!.record("m1"));
    expect(state.run).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/x/recording?meeting=m1&event=e1");
  });

  it("gives the Notes tab the notes and the note box while it records", async () => {
    state.recorder = RECORDING;
    state.notes = [
      { time: "7:02 PM", text: "Kitchen crews vote: 31 to 5", state: "saved", why: null, key: null },
    ];
    await drawPage();
    expect(screenText(tree!)).toContain("Kitchen crews vote: 31 to 5");
    const field = tree!.root.findAll(
      (node) => node.props.accessibilityLabel === "Add a note to the recording",
    )[0]!;
    await act(async () => field.props.onChangeText("Retreat moved"));
    expect(state.write).toHaveBeenCalledWith("Retreat moved");
  });

  // A note typed and not yet saved when the recording is stopped must not
  // go with the recorder (#8045 review): the box stays until it is saved.
  it("keeps the notes on the page after the recording stops while a typed note is unsaved", async () => {
    const boxes = () =>
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Add a note to the recording",
      );
    state.recorder = { phase: "idle", refusal: null };
    state.draft = "Motion carried 22 to 5";
    await drawPage();
    expect(boxes().length).toBeGreaterThan(0);
    act(() => tree!.unmount());
    state.draft = "";
    await drawPage();
    expect(boxes()).toEqual([]);
  });
});
