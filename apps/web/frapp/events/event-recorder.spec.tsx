import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteRow } from "@repo/hooks/meeting-capture";
import type { RecorderPlace } from "@repo/hooks/recorder-row";

/**
 * Recording a meeting from its own page on the web (#8011). What the recorder
 * does and when is `useRecorderPage`'s, held by the phone's spec over the
 * same hook (`apps/mobile/frapp/events/event-recorder.spec.tsx`); these pin
 * what the web's page is handed for it, and what differs from the phone.
 */
const state = vi.hoisted(() => ({
  recorder: { phase: "idle", refusal: null } as object,
  /** The device can record at all: this tab holds the recorder. */
  held: true,
  meetingNotes: true,
  server: null as null | { status: string },
  primary: null as { label: string; does: string } | null,
  actions: [] as { label: string; does: string }[],
  rowText: "",
  run: vi.fn(async () => undefined),
  record: vi.fn(async () => true),
  finish: vi.fn(async () => true),
  start: vi.fn(),
  end: vi.fn(),
  undoEnd: vi.fn(),
  place: null as null | RecorderPlace,
  notes: [] as NoteRow[],
  push: vi.fn(),
  toast: vi.fn<(said?: object) => number>(() => 7),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeeting: (id: string | null) => ({
    isPending: !id,
    data: id ? { id, status: "draft", can_edit: true } : undefined,
  }),
  useMeetings: () => ({ data: [] }),
  useMeetingRecording: () => ({
    data: state.server,
    isSuccess: true,
    isPending: false,
  }),
  useMeetingDraft: () => ({ data: null }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({
    data: { permissions: ["meetings:record"] },
    isError: false,
  }),
}));
vi.mock("@repo/hooks/use-ai-surfaces", () => ({
  useAiSurfaces: () => ({ meetingNotes: state.meetingNotes, ready: true }),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: { kind: "chapter" } }),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: vi.fn(),
    consentDialog: null,
    asking: false,
  }),
}));
vi.mock("@repo/hooks/recorder-session", () => ({
  useMeetingRecorder: () => ({
    state: state.recorder,
    recorder: state.held
      ? {
          clearRefusal: vi.fn(),
          getState: () => state.recorder,
          // Paused as ending at once, as the controller does.
          end: state.end.mockImplementation(async () => {
            state.recorder = { ...state.recorder, paused: "ending" };
          }),
          undoEnd: state.undoEnd,
          subscribe: () => () => undefined,
        }
      : null,
  }),
}));
vi.mock("@repo/hooks/recorder-row", () => ({
  RECORDER_LEVEL_SAMPLES: 18,
  useRecorderLevels: () => null,
  useRecorderRow: ({ place }: { place: RecorderPlace }) => {
    state.place = place;
    return {
      view: { text: state.rowText, tone: "quiet", clock: null },
      primary: state.primary,
      actions: state.actions,
      run: state.run,
      record: state.record,
      finish: state.finish,
      busy: false,
      keptFile: null,
      start: state.primary?.does === "record" ? state.start : null,
    };
  },
}));
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useRecordingScreen: () => ({
    notes: state.notes,
    canNote: true,
    draft: "",
    write: vi.fn(),
    unsaved: false,
    add: vi.fn(),
    retry: vi.fn(),
    remove: vi.fn(),
  }),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import { RECORDING_SCREEN_WORDS as WORDS } from "@repo/hooks/meeting-capture";
import { useRecorderOnPage } from "@/frapp/recorder/recorder-on-page";
import { type EventRecorder, useEventRecorder } from "./event-recorder";

const subject = {
  meetingId: "m1",
  eventId: "e1",
  eventName: "Chapter",
  maxSeconds: 7200,
};
const recording = { phase: "recording", subject, seconds: 1120, paused: null };
let recorder: EventRecorder;

function Page() {
  recorder = useEventRecorder({
    eventId: "e1",
    eventName: "Chapter",
    draftId: "m1",
    draftingShown: false,
    notesShown: () => false,
    onViewNotes: vi.fn(),
  });
  const onPage = useRecorderOnPage();
  return (
    <>
      {recorder.capsule?.(false)}
      {recorder.status}
      {recorder.notes}
      {recorder.dialogs}
      <p>{onPage ? "The sidebar's row is aside" : "The sidebar's row shows"}</p>
    </>
  );
}
const button = (name: string) => screen.queryByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    recorder: { phase: "idle", refusal: null },
    held: true,
    meetingNotes: true,
    server: null,
    primary: null,
    actions: [],
    rowText: "",
    notes: [],
  });
});
afterEach(cleanup);

describe("recording a meeting from its page on the web", () => {
  it("asks at the press, then starts", async () => {
    state.primary = { label: "Record", does: "record" };
    render(<Page />);
    expect(recorder.capsule).toBeNull();
    await act(async () => recorder.record!(Promise.resolve("m1")));
    expect(screen.getByRole("dialog", { name: WORDS.askTitle })).toBeTruthy();
    await userEvent.click(button(WORDS.record)!);
    expect(state.start).toHaveBeenCalledTimes(1);
  });

  it("offers no Record in a tab that doesn't hold the recorder, or where nothing is written out", () => {
    state.held = false;
    const { rerender } = render(<Page />);
    expect(recorder.record).toBeUndefined();
    state.held = true;
    rerender(<Page />);
    expect(recorder.record).toBeDefined();
    // The web keeps no sound to play back, so there would be nothing left.
    state.meetingNotes = false;
    rerender(<Page />);
    expect(recorder.record).toBeUndefined();
    expect(state.place?.keeps).toBe(false);
  });

  it("holds the recorder, its notes, and the sidebar's row while it records", async () => {
    state.recorder = recording;
    render(<Page />);
    expect(screen.getByRole("timer").textContent).toBe("18:40");
    expect(
      screen.getByRole("textbox", { name: WORDS.addNoteLabel }),
    ).toBeTruthy();
    expect(screen.getByText("The sidebar's row is aside")).toBeTruthy();
    expect(recorder).toMatchObject({
      holding: true,
      recording: true,
      underWay: true,
    });
    await userEvent.click(button(WORDS.pause)!);
    expect(state.run).toHaveBeenCalledWith("pause");
  });

  it("ends the meeting with no question, and says so with an Undo", async () => {
    state.recorder = { ...recording, paused: "user" };
    render(<Page />);
    await userEvent.click(button(WORDS.endMeeting)!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.end).toHaveBeenCalledTimes(1);
    const said = state.toast.mock.lastCall?.[0] as {
      line: string;
      action: { label: string; onAction: () => void };
    };
    expect([said.line, said.action.label]).toEqual([
      WORDS.meetingEnded,
      WORDS.undo,
    ]);
    said.action.onAction();
    expect(state.undoEnd).toHaveBeenCalledTimes(1);
  });

  it("offers a recording kept here its ways on, asking before it is deleted", async () => {
    state.recorder = {
      phase: "kept",
      subject,
      file: { uri: "recording:1" },
      reason: "recovered",
      seconds: 1120,
    };
    state.rowText = "Frapp closed while it was recording.";
    state.primary = { label: "Upload", does: "upload" };
    state.actions = [{ label: "Delete", does: "remove" }];
    render(<Page />);
    expect(screen.getByText(state.rowText)).toBeTruthy();
    await userEvent.click(button("Upload")!);
    expect(state.run).toHaveBeenCalledWith("upload");
    // The question the row asks is the page's own dialog, answered once.
    const ask = () =>
      state.place!.confirm({
        title: "Delete the recording?",
        body: "It can't be brought back.",
        confirmLabel: "Delete it",
        destructive: true,
      } as Parameters<RecorderPlace["confirm"]>[0]);
    let answer!: Promise<boolean>;
    act(() => {
      answer = ask();
    });
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete it" }),
    );
    expect(await answer).toBe(true);
    act(() => {
      answer = ask();
    });
    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel" }),
    );
    expect(await answer).toBe(false);
  });
});
