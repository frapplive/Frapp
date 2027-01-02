import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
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
  draftRead: null as null | {
    status: string;
    failure?: string;
    failure_message?: string | null;
  },
  /** The minutes' version when they are read again. */
  refetch: vi.fn(async () => ({
    data: {
      updated_at: "2026-12-15T23:40:00Z",
      // 5 PM where the reader is, so its day is the 15th in every zone.
      event_start_time: new Date(2026, 11, 15, 17).toISOString(),
    },
  })),
  askDraft: vi.fn(async () => ({})),
  /** The AI question, while it is asked. */
  consentDialog: null as null | string,
  primary: null as { label: string; does: string } | null,
  actions: [] as { label: string; does: string }[],
  rowText: "",
  limit: null as null | string,
  run: vi.fn(async () => undefined),
  record: vi.fn(async () => true),
  finish: vi.fn(async () => true),
  start: vi.fn(),
  end: vi.fn(),
  undoEnd: vi.fn(),
  place: null as null | RecorderPlace,
  notes: [] as NoteRow[],
  toast: vi.fn<(said?: object) => number>(() => 7),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeeting: (id: string | null) => ({
    isPending: !id,
    data: id ? { id, status: "draft", can_edit: true } : undefined,
    refetch: state.refetch,
  }),
  useMeetings: () => ({ data: [] }),
  useMeetingRecording: () => ({
    data: state.server,
    isSuccess: true,
    isPending: false,
    refetch: vi.fn(async () => undefined),
  }),
  useMeetingDraft: () => ({ data: state.draftRead }),
  useRequestMeetingDraft: () => ({ mutateAsync: state.askDraft }),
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
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: vi.fn(),
    consentDialog: state.consentDialog,
    asking: state.consentDialog !== null,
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
      limit: state.limit,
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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import { RECORDING_SCREEN_WORDS as WORDS } from "@repo/hooks/meeting-capture";
import {
  MEETING_DRAFT_FAILURE_COPY,
  MINUTES_NOT_YET_COPY,
  WEB_MEETING_RECORDER_COPY,
} from "@repo/validation";
import { useRecorderOnPage } from "@/frapp/recorder/recorder-on-page";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { paneKeyOf } from "../shell/screen";
import { moveTo, resize } from "../shell/screen-history";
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
  const mine = useEventRecorder({
    eventId: "e1",
    eventName: "Chapter",
    draftId: "m1",
    draftingShown: false,
    live: false,
    notesShown: () => false,
    onViewNotes: vi.fn(),
  });
  useEffect(() => {
    recorder = mine;
  });
  const onPage = useRecorderOnPage();
  return (
    <section aria-label="Chapter">
      {mine.capsule?.(false)}
      {mine.status}
      {mine.notes}
      {mine.dialogs}
      <p>{onPage ? "The sidebar's row is aside" : "The sidebar's row shows"}</p>
    </section>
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
    draftRead: null,
    consentDialog: null,
    primary: null,
    actions: [],
    rowText: "",
    limit: null,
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

  it("at the AI limit, says to type notes instead of a recording it can't send (#8890)", async () => {
    state.limit = WEB_MEETING_RECORDER_COPY.limitRefuses;
    render(<Page />);
    await act(async () => recorder.record!(Promise.resolve("m1")));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: WEB_MEETING_RECORDER_COPY.limitRefuses }),
    );
    expect(screen.queryByRole("dialog", { name: WORDS.askTitle })).toBeNull();
    expect(state.start).not.toHaveBeenCalled();
  });

  it("says what became of a recording the server took and couldn't write out (#8890)", () => {
    state.server = {
      status: "failed",
      failure: "unreadable",
      failure_message: "The audio couldn't be read.",
    } as unknown as typeof state.server;
    render(<Page />);
    expect(screen.getByText("The audio couldn't be read.")).toBeTruthy();
  });

  // The review of #8011: Record, Pause and End meeting each dropped the
  // keyboard's place to the top of the window.
  it("keeps the keyboard's place from Record to the end of the meeting", async () => {
    state.primary = { label: "Record", does: "record" };
    state.start.mockImplementation(() => {
      state.recorder = { phase: "starting", subject };
    });
    const { rerender } = render(<Page />);
    await act(async () => recorder.record!(Promise.resolve("m1")));
    screen.getByRole("button", { name: WORDS.record }).focus();
    await userEvent.keyboard("{Enter}");
    // On the recorder, not on Pause: a stray Space pauses nothing.
    const capsule = screen.getByRole("group", { name: WORDS.recording });
    await waitFor(() => expect(document.activeElement).toBe(capsule));

    state.recorder = recording;
    rerender(<Page />);
    await userEvent.tab();
    expect(document.activeElement).toBe(button(WORDS.pause));
    state.recorder = { ...recording, paused: "user" };
    rerender(<Page />);
    expect(document.activeElement).toBe(button(WORDS.resume));
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(button(WORDS.endMeeting));
    await userEvent.keyboard("{Enter}");
    state.recorder = { ...recording, paused: "ending" };
    rerender(<Page />);
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Chapter" }),
    );
  });

  it("asks the AI question on this page, the notice aside for it", async () => {
    state.primary = { label: "Record", does: "record" };
    const { rerender } = render(<Page />);
    await act(async () => recorder.record!(Promise.resolve("m1")));
    state.consentDialog = "Use Frapp Intelligence?";
    rerender(<Page />);
    expect(screen.getByText("Use Frapp Intelligence?")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: WORDS.askTitle })).toBeNull();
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

  describe("whatever is open", () => {
    const aside = () => screen.queryByText("The sidebar's row is aside");
    const EVENT = "/events?event=e1";
    /** Calendar, and each of these opened from the one before. */
    const opened = async (
      options: Partial<Parameters<typeof inShell>[0]>,
      ...addresses: string[]
    ) => {
      state.recorder = recording;
      inShell({
        at: "/events",
        draw: ({ address }) =>
          address === EVENT ? <Page /> : <p>{address}</p>,
        ...options,
      });
      for (const address of addresses) {
        await act(async () =>
          moveTo(address, { key: paneKeyOf(shown()), mode: "push" }),
        );
      }
      return spotOf(screen.getByRole("timer", { hidden: true }));
    };

    it("has the sidebar's row aside only for a recorder on screen", async () => {
      expect(await opened({}, EVENT)).toBe("side");
      expect(aside()).toBeTruthy();
      // Edit takes the middle, and the meeting keeps its place at the side.
      cleanup();
      expect(await opened({}, EVENT, `${EVENT}&edit=1`)).toBe("side");
      expect(aside()).toBeTruthy();
      // The whole window for the form, which leaves the meeting none.
      await act(async () => resize({ size: "full" }));
      expect(aside()).toBeNull();
    });

    it("shows the row under a form where there is room for one page", async () => {
      expect(await opened({ form: "narrow" }, EVENT)).toBe("middle");
      expect(aside()).toBeTruthy();
      cleanup();
      await opened({ form: "narrow" }, EVENT, `${EVENT}&edit=1`);
      expect(aside()).toBeNull();
    });

    it("leaves the meeting to Settings' own row, over the page and the sidebar", async () => {
      await opened({}, EVENT, "/settings");
      expect(aside()).toBeNull();
    });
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

  // A draft that failed under words already in the minutes had nothing on the
  // page to say so, and no way to ask again.
  it("says why a recording's draft failed, and asks again against the minutes as they are", async () => {
    state.server = { status: "ready" };
    state.draftRead = {
      status: "failed",
      failure: "failed",
      failure_message: "Frapp couldn't draft these minutes.",
    };
    render(<Page />);
    expect(
      screen.getByText("Frapp couldn't draft these minutes."),
    ).toBeTruthy();
    await userEvent.click(button(MINUTES_NOT_YET_COPY.draft)!);
    expect(state.askDraft).toHaveBeenCalledWith({
      id: "m1",
      body: {
        expected_updated_at: "2026-12-15T23:40:00Z",
        meeting_date: "2026-12-15",
      },
    });
    // Not the recorder's own button.
    expect(state.run).not.toHaveBeenCalled();

    state.askDraft.mockRejectedValueOnce({ code: "ai.chapter_off" });
    await userEvent.click(button(MINUTES_NOT_YET_COPY.draft)!);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: MEETING_DRAFT_FAILURE_COPY.chapter_off,
      }),
    );
  });
});
