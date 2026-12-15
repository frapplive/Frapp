import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NoteRow } from "@repo/hooks/meeting-capture";
import type { RecorderState } from "@/lib/minutes/recorder/machine";

/** Stand-ins for what the recording screen reads besides the recorder. */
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
  bar: null as { line: string; draftId: string | null } | null,
  startMinutes: vi.fn(),
  actions: [] as { label: string; does: string }[],
  keptFile: null as { uri: string; seconds: number } | null,
  meetingPending: false,
  rowArgs: null as { ensureConsent: () => Promise<boolean> } | null,
  ensureConsent: vi.fn(),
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
  useMyPermissions: () => ({ data: { permissions: ["meetings:record"] } }),
  useRemoveMeetingRecording: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({
    meetingNotes: state.meetingNotes,
    ready: true,
    available: state.meetingNotes,
  }),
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

import { RecordingScreen } from "@/frapp/minutes/recording";
import { AskHost } from "@/frapp/ui/ask-host";
import { FrappUi } from "@/frapp/ui/provider";
import {
  PERMISSION_WAIT_MS,
  type RecorderDevice,
  type RecorderStore,
} from "@/lib/minutes/recorder/controller";
import { bindMeetingRecorder } from "@/lib/minutes/recorder/session";
import { screenText } from "@/test/screen-text";
import { MEETING_RECORDER_COPY } from "@repo/validation";

const phone = {
  recording: false,
  seconds: 0,
  /** Set to hold the microphone question unanswered (#7990). */
  hang: null as Promise<void> | null,
};
const device: RecorderDevice = {
  microphone: async () => {
    if (phone.hang) await phone.hang;
    return "granted";
  },
  backgroundAllowed: async () => true,
  freeBytes: () => 4e9,
  begin: async () => {
    phone.recording = true;
    phone.seconds = 0;
    return { uri: "file:///rec.aac" };
  },
  pause: () => void (phone.recording = false),
  resume: () => void (phone.recording = true),
  status: () => ({ isRecording: phone.recording, seconds: phone.seconds }),
  finish: async () => void (phone.recording = false),
  onEnded: () => () => {},
  locate: (uri) => uri,
  fileSize: () => 1000,
  remove: () => {},
  source: (_uri, size) => ({ size, read: () => "" }),
  purge: () => {},
};
const rows: Parameters<RecorderStore["save"]>[0][] = [];
const store: RecorderStore = {
  all: async () => rows,
  save: async (row) => void rows.push(row),
  clear: async () => void rows.splice(0),
};

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  bindMeetingRecorder(null, null, store);
  vi.useRealTimers();
});

const pressable = (label: string) =>
  tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  )[0];

async function startRecording() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  bindMeetingRecorder({ userId: "u1", chapterId: "c1" }, device, store);
  await act(async () => {
    tree = create(
      <FrappUi>
        <RecordingScreen meetingId="m1" record />
        <AskHost />
      </FrappUi>,
    );
  });
  await tickAndStart();
}

/** Tick "the room has been told", then Start recording. */
async function tickAndStart() {
  const tick = tree!.root.findAll(
    (node) =>
      node.props.accessibilityRole === "checkbox" &&
      typeof node.props.onPress === "function",
  )[0];
  expect(tick).toBeTruthy();
  await act(async () => tick!.props.onPress());
  await act(async () => pressable("Start recording")!.props.onPress());
}

async function second(seconds: number) {
  await act(async () => {
    phone.seconds = seconds;
    vi.advanceTimersByTime(1000);
  });
}

/**
 * #7947: on 2026-12-14 a Start on a real phone never counted. Here the
 * screen runs on the real recorder (`useRecorderRow`, the controller and
 * its machine) over a stand-in microphone, so what the screen draws from a
 * start is proved end to end, short of the phone's own audio.
 */
describe("the recording screen on the real recorder", () => {
  it("counts once Start recording is pressed", async () => {
    await startRecording();
    for (const at of [1, 2, 3]) await second(at);
    const words = screenText(tree!);
    expect(words).toContain("0:03");
    expect(words).not.toContain(MEETING_RECORDER_COPY.stalledHint);
  });

  it("says so when the start never finishes, and Record counts after", async () => {
    phone.hang = new Promise(() => {});
    await startRecording();
    await act(async () => {
      vi.advanceTimersByTime(PERMISSION_WAIT_MS);
    });
    expect(screenText(tree!)).toContain(MEETING_RECORDER_COPY.startHung);
    phone.hang = null;
    await act(async () => pressable("Record")!.props.onPress());
    await tickAndStart();
    for (const at of [1, 2]) await second(at);
    expect(screenText(tree!)).toContain("0:02");
    expect(screenText(tree!)).not.toContain(MEETING_RECORDER_COPY.startHung);
  });

  it("says so when the microphone's clock never moves", async () => {
    await startRecording();
    for (let i = 0; i < 4; i += 1) await second(0);
    expect(screenText(tree!)).toContain(MEETING_RECORDER_COPY.stalledHint);
    await second(5);
    expect(screenText(tree!)).not.toContain(MEETING_RECORDER_COPY.stalledHint);
  });
});
