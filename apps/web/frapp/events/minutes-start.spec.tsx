import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "@repo/hooks/event-page";

/**
 * Start minutes at the head's right while a meeting is on, the phone's
 * `minutes-bar.tsx`: Record, Own notes only and Upload a transcript (Paul,
 * 2026-12-15, #8045, #8011). When it shows is `useMinutesBar`'s, specified
 * where it lives; these pin the button, its menu and what each row does.
 */
const state = vi.hoisted(() => ({
  bar: null as { line: string | null; draftId: string | null } | null,
  start: vi.fn(),
  openEditor: vi.fn(),
  send: vi.fn(),
  toast: vi.fn(),
  meetingNotes: true,
}));

// The head's in-place editing is `event-page.spec.tsx`'s; it reads nothing
// here, so the page draws the head as a member reads it.
vi.mock("@repo/hooks/event-head-edit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-head-edit")>()),
  useEventHeadEdit: () => ({
    ready: false,
    draft: null,
    problem: null,
    pending: null,
    asking: null,
    save: async () => false,
    answer: () => undefined,
    cancel: () => undefined,
    clearProblem: () => undefined,
  }),
}));
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useMinutesBar: () => state.bar,
}));
vi.mock("@repo/hooks/start-minutes", () => ({
  MinutesStartError: class extends Error {},
  useStartMinutes: () => ({ start: state.start, isPending: false }),
}));
vi.mock("../minutes/open-minutes-editor", () => ({
  useOpenMinutesEditor: () => state.openEditor,
}));
vi.mock("@repo/hooks/meeting-transcript", () => ({
  useSendMeetingTranscript: () => ({ send: state.send, pending: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/use-ai-surfaces", () => ({
  useAiSurfaces: () => ({ meetingNotes: state.meetingNotes }),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: { kind: "chapter" } }),
}));

import { useMinutesStartButton } from "./minutes-start";

type Ready = Extract<EventPage, { status: "ready" }>;
const PAGE = {
  status: "ready",
  phase: "live",
  event: { id: "e1", name: "Chapter", start_time: "2026-12-15T23:00:00Z" },
} as unknown as Ready;

function Host({
  onRecord,
}: {
  onRecord?: (minutes: Promise<string | null>) => void;
}) {
  return <>{useMinutesStartButton(PAGE, { onRecord }).node}</>;
}

beforeEach(() => {
  state.bar = null;
  state.start.mockReset();
  state.openEditor.mockReset();
  state.send.mockReset();
  state.toast.mockReset();
  state.meetingNotes = true;
});
afterEach(cleanup);

describe("Start minutes on the web", () => {
  it("draws nothing when it doesn't show", () => {
    render(<Host />);
    expect(screen.queryByRole("button", { name: "Start minutes" })).toBeNull();
  });

  it("asks Own notes only or Upload a transcript, and starts the minutes for Own notes only", async () => {
    state.bar = { line: null, draftId: null };
    state.start.mockResolvedValue({
      id: "m9",
      eventName: "Chapter",
      existing: false,
    });
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.queryByText("Nobody yet")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start minutes" }));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(2);
    screen.getByRole("menuitem", { name: "Upload a transcript" });
    expect(
      screen.queryByRole("menuitem", { name: "Upload a recording" }),
    ).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: "Own notes only" }));
    expect(state.start).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e1", name: "Chapter" },
    });
    expect(state.openEditor).toHaveBeenCalledWith("m9");
  });

  it("leads with Record where the window records, handed the minutes while they start (#8011)", async () => {
    state.bar = { line: null, draftId: null };
    let started!: (minutes: object) => void;
    state.start.mockReturnValue(
      new Promise((resolve) => {
        started = resolve;
      }),
    );
    const onRecord = vi.fn();
    const user = userEvent.setup();
    render(<Host onRecord={onRecord} />);
    await user.click(screen.getByRole("button", { name: "Start minutes" }));
    const rows = await screen.findAllByRole("menuitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "RecordAdd your own notes",
      "Own notes only",
      "Upload a transcript",
    ]);
    // Each row's symbol is drawn: the menu takes one, not its name.
    for (const row of rows) expect(row.querySelector("svg")).not.toBeNull();
    await user.click(rows[0]!);
    // The press is answered before the minutes exist, so its notice opens.
    expect(onRecord).toHaveBeenCalledTimes(1);
    started({ id: "m9", eventName: "Chapter", existing: false });
    expect(await onRecord.mock.calls[0]?.[0]).toBe("m9");
    expect(state.openEditor).not.toHaveBeenCalled();
  });

  it("reads Minutes on the officer's own draft and opens it without starting another", async () => {
    state.bar = { line: "You're writing them", draftId: "m1" };
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Minutes" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Own notes only" }),
    );
    expect(state.start).not.toHaveBeenCalled();
    expect(state.openEditor).toHaveBeenCalledWith("m1");
  });

  it("starts the minutes for a picked transcript and sends its words to be drafted (#8045)", async () => {
    state.bar = { line: null, draftId: null };
    state.start.mockResolvedValue({
      id: "m9",
      eventName: "Chapter",
      existing: false,
    });
    state.send.mockResolvedValue({ ok: true });
    render(<Host />);
    fireEvent.change(screen.getByTestId("transcript-file"), {
      target: {
        files: [
          new File(["1\n00:00:01,000 --> 00:00:02,000\nHello\n"], "call.srt"),
        ],
      },
    });
    await waitFor(() =>
      expect(state.send).toHaveBeenCalledWith({
        meetingId: "m9",
        eventStart: "2026-12-15T23:00:00Z",
        transcript: "Hello",
      }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Transcript added. Drafting the minutes.",
        }),
      ),
    );
  });

  it("says why a draft was refused, and the transcript stays in the notes", async () => {
    state.bar = { line: null, draftId: "m1" };
    state.send.mockResolvedValue({
      ok: false,
      problem: "Turn on Frapp Intelligence first",
    });
    render(<Host />);
    fireEvent.change(screen.getByTestId("transcript-file"), {
      target: { files: [new File(["Tess: Hi"], "call.txt")] },
    });
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Turn on Frapp Intelligence first" }),
      ),
    );
    expect(state.start).not.toHaveBeenCalled();
  });

  it("offers Own notes only alone where drafting is off (#8045)", async () => {
    state.bar = { line: null, draftId: null };
    state.meetingNotes = false;
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Start minutes" }));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
    screen.getByRole("menuitem", { name: "Own notes only" });
  });
});
