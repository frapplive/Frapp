import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesNotYet as MinutesNotYetState,
  MinutesStartCard,
} from "@repo/hooks/minutes-not-yet";
import {
  MEETING_RECORDER_COPY,
  MEETING_TRANSCRIPT_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_REQUEST_COPY,
} from "@repo/validation";
import { MinutesNotYet } from "./minutes-not-yet";

/**
 * The minutes' slot on an event's page while nothing is posted (3B5,
 * #7281): the member's Ask for them, someone else's line, the start card,
 * the drafting row and the draft's row. What each state is, and when, is
 * `useMinutesNotYet`'s (`minutes-not-yet.hook.spec.tsx` in `@repo/hooks`);
 * this proves the page draws each and does what its buttons say.
 */

const state = vi.hoisted(() => ({
  notYet: { status: "hidden" } as unknown,
  card: null as unknown,
  pushHref: vi.fn(),
  toast: vi.fn(),
  recording: null as null | { status: string; failure_message?: string | null },
}));

vi.mock("@/lib/address/address", () => ({
  pushAddressHref: state.pushHref,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => state.notYet,
  useMinutesStartCard: () => state.card,
}));
vi.mock("@repo/hooks/use-meetings", () => ({
  useMeetingRecording: () => ({ data: state.recording }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "u1",
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Tess Vaughn" },
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

const EVENT = { id: "e1", name: "Chapter", start: "2026-11-29T23:48:00Z" };

function card(overrides: Partial<MinutesStartCard> = {}): MinutesStartCard {
  return {
    notes: "",
    saveStatus: "idle",
    unsaved: false,
    loadingNotes: false,
    notesError: null,
    retryNotes: vi.fn(),
    change: vi.fn(),
    canDraft: false,
    drafting: false,
    draft: vi.fn(async () => {}),
    addTranscript: vi.fn(async () => {}),
    canAddTranscript: true,
    transcriptUnmet: null,
    addingTranscript: false,
    byHand: vi.fn(async () => "m9"),
    others: [],
    noteTakersLine: "Only you",
    canAddNoteTaker: true,
    addNoteTaker: vi.fn(async () => true),
    takerIds: [],
    meetingId: null,
    starting: false,
    problem: null,
    failure: null,
    retry: vi.fn(),
    clearProblem: vi.fn(),
    ...overrides,
  };
}

function show(next: MinutesNotYetState) {
  state.notYet = next;
  return render(<MinutesNotYet event={EVENT} />);
}

beforeEach(() => {
  state.notYet = { status: "hidden" };
  state.card = card();
  state.pushHref.mockReset();
  state.toast.mockReset();
  state.recording = null;
});
afterEach(cleanup);

describe("a meeting with no posted minutes", () => {
  it("draws nothing when there is nothing to say", () => {
    const { container } = show({ status: "hidden" });
    expect(container.textContent).toBe("");
  });

  it("holds the row's place while it loads", () => {
    show({ status: "loading", own: false });
    expect(
      screen
        .getByLabelText(MINUTES_NOT_YET_COPY.loading)
        .getAttribute("aria-busy"),
    ).toBe("true");
  });

  it("lets a member ask, then reads Asked", async () => {
    const ask = vi.fn(async () => ({ pinged: true }));
    show({
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask,
    });
    expect(screen.getByText("Minutes")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Ask for them" }));
    expect(ask).toHaveBeenCalled();
    const asked = screen.getByRole("button", {
      name: MINUTES_NOT_YET_COPY.askedLabel,
    });
    expect(asked.textContent).toBe("Asked");
    expect((asked as HTMLButtonElement).disabled).toBe(true);
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_REQUEST_COPY.sentBody,
    });
  });

  it("says the reminder was held when nobody was pinged", async () => {
    show({
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask: async () => ({ pinged: false }),
    });
    await userEvent.click(screen.getByRole("button", { name: "Ask for them" }));
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_REQUEST_COPY.heldBody,
    });
  });

  it("offers the ask again when it failed", async () => {
    show({
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask: async () => {
        throw new Error("offline");
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Ask for them" }));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: `${MINUTES_NOT_YET_COPY.askFailed}.`,
        tone: "error",
      }),
    );
    expect(screen.getByRole("button", { name: "Ask for them" })).toBeTruthy();
  });

  it("reads Asked for a member who already asked", () => {
    show({
      status: "ask",
      meetingId: "m1",
      requested: true,
      asking: false,
      ask: vi.fn(),
    });
    expect(
      screen.getByRole("button", { name: MINUTES_NOT_YET_COPY.askedLabel }),
    ).toBeTruthy();
  });

  it("says who is writing them, and offers nothing", () => {
    show({ status: "others", line: "Elias Brandt is drafting" });
    expect(screen.getByText("Elias Brandt is drafting")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  // A card opened while the recording was sent was taken away mid-sentence
  // when its draft landed (#8011).
  it("has nothing to start while a recording is on its way, and is back if it isn't", () => {
    const start = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    } as const;
    const { rerender, container } = show(start);
    expect(screen.getByRole("textbox")).toBeTruthy();
    rerender(<MinutesNotYet event={EVENT} recordingComing />);
    expect(container.textContent).toBe("");
    // Its draft is said here, as any draft is.
    state.notYet = { status: "drafting", meetingId: "m1" };
    rerender(<MinutesNotYet event={EVENT} recordingComing />);
    expect(
      screen.getAllByText(MEETING_RECORDER_COPY.status.drafting).length,
    ).toBeGreaterThan(0);
    state.notYet = start;
    rerender(<MinutesNotYet event={EVENT} />);
    expect(screen.getByRole("textbox")).toBeTruthy();
  });

  it("opens the member's own draft from its row", async () => {
    show({ status: "draft", meetingId: "m1" });
    expect(screen.getByText("Draft")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m1");
  });

  it("shows one status row while the minutes are drafted (#8045)", () => {
    show({ status: "drafting", meetingId: "m1" });
    expect(
      screen.getByText(MEETING_RECORDER_COPY.status.drafting),
    ).toBeTruthy();
    expect(
      screen.getByText(MEETING_RECORDER_COPY.status.draftingNote),
    ).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});

describe("the start card", () => {
  const start: MinutesNotYetState = {
    status: "start",
    meetingId: null,
    role: "author",
    authorName: null,
  };

  /** Minutes nobody started are one quiet line until it is pressed. */
  function showOpened(next: MinutesNotYetState) {
    const shown = show(next);
    fireEvent.click(
      screen.getByRole("button", { name: MINUTES_NOT_YET_COPY.takeNotes }),
    );
    return shown;
  }

  it("says in an error toast what the start card couldn't do, whose Try again does it", () => {
    const retry = vi.fn();
    state.card = card({
      failure: { line: "Couldn't start the minutes", retry: true, of: "start" },
      retry,
    });
    showOpened(start);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't start the minutes",
      }),
    );
    state.toast.mock.calls[0]![0].retry();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("is one quiet line until pressed, then the card with its box ready (Paul, 2026-12-16)", () => {
    show(start);
    expect(
      screen.queryByPlaceholderText(MINUTES_NOT_YET_COPY.notesPlaceholder),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Draft the minutes" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: MINUTES_NOT_YET_COPY.takeNotes }),
    );
    const box = screen.getByPlaceholderText(
      MINUTES_NOT_YET_COPY.notesPlaceholder,
    );
    expect(document.activeElement).toBe(box);
  });

  it("opens straight on the card for minutes already started, or a note-taker", () => {
    const { unmount } = show({ ...start, meetingId: "m1" });
    expect(
      screen.getByPlaceholderText(MINUTES_NOT_YET_COPY.notesPlaceholder),
    ).toBeTruthy();
    unmount();
    show({ ...start, role: "note_taker", authorName: "Tess Vaughn" });
    expect(
      screen.getByPlaceholderText(MINUTES_NOT_YET_COPY.notesPlaceholder),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: MINUTES_NOT_YET_COPY.takeNotes }),
    ).toBeNull();
  });

  it("keeps Draft the minutes grey until there are notes", async () => {
    const empty = card();
    state.card = empty;
    const { unmount } = showOpened(start);
    const draft = screen.getByRole("button", { name: "Draft the minutes" });
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(draft);
    expect(empty.draft).not.toHaveBeenCalled();
    unmount();

    const filled = card({ notes: "Formal moves", canDraft: true });
    state.card = filled;
    showOpened(start);
    const ready = screen.getByRole("button", { name: "Draft the minutes" });
    expect(ready.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(ready);
    expect(filled.draft).toHaveBeenCalled();
  });

  it("hands what is typed to the card, and says where the save is", async () => {
    const typing = card({ saveStatus: "saved" });
    state.card = typing;
    showOpened(start);
    const box = screen.getByPlaceholderText(
      MINUTES_NOT_YET_COPY.notesPlaceholder,
    );
    await userEvent.type(box, "F");
    expect(typing.change).toHaveBeenCalledWith("F");
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("starts the minutes and opens the editor for Own notes only", async () => {
    const byHand = card();
    state.card = byHand;
    showOpened(start);
    await userEvent.click(
      screen.getByRole("button", { name: "Own notes only" }),
    );
    expect(byHand.byHand).toHaveBeenCalled();
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m9");
  });

  it("offers Upload a transcript, and names the note-takers", () => {
    state.card = card({ noteTakersLine: "You and Tess Vaughn" });
    showOpened(start);
    expect(
      screen.getByRole("button", { name: "Upload a transcript" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Upload a recording" }),
    ).toBeNull();
    expect(screen.getByText("You and Tess Vaughn")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add a note-taker" }),
    ).toBeTruthy();
  });

  it("hands a picked transcript's words to the card, cleaned of its timings (#8045)", async () => {
    const taking = card();
    state.card = taking;
    showOpened(start);
    const vtt =
      "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Tess>Call to order\n";
    fireEvent.change(screen.getByTestId("transcript-file"), {
      target: { files: [new File([vtt], "call.vtt", { type: "text/vtt" })] },
    });
    await waitFor(() =>
      expect(taking.addTranscript).toHaveBeenCalledWith("Tess: Call to order"),
    );
  });

  it("says why a recording couldn't be written out, and leaves where it stands to the page's status row (#8045)", () => {
    state.card = card({ meetingId: "m1" });
    state.recording = { status: "transcribing" };
    const { unmount } = showOpened(start);
    expect(screen.queryByText(/Drafting minutes/)).toBeNull();
    unmount();
    state.recording = {
      status: "failed",
      failure_message: "The audio couldn't be read.",
    };
    showOpened(start);
    expect(screen.getByText("The audio couldn't be read.")).toBeTruthy();
  });

  it("records from the start card, handing over the minutes it starts, where the window can (#8011)", async () => {
    const recording = card();
    state.card = recording;
    showOpened(start);
    const name = MINUTES_NOT_YET_COPY.record;
    expect(screen.queryByRole("button", { name })).toBeNull();
    cleanup();
    const onRecord = vi.fn();
    state.notYet = start;
    render(<MinutesNotYet event={EVENT} onRecord={onRecord} />);
    fireEvent.click(
      screen.getByRole("button", { name: MINUTES_NOT_YET_COPY.takeNotes }),
    );
    await userEvent.click(screen.getByRole("button", { name }));
    expect(recording.byHand).toHaveBeenCalledTimes(1);
    expect(await onRecord.mock.calls[0]?.[0]).toBe("m9");
  });

  it("refuses a file it can't read as a transcript, and drafts nothing", async () => {
    const taking = card();
    state.card = taking;
    showOpened(start);
    fireEvent.change(screen.getByTestId("transcript-file"), {
      target: { files: [new File(["x"], "minutes.docx")] },
    });
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: MEETING_TRANSCRIPT_COPY.wrongType,
        }),
      ),
    );
    expect(taking.addTranscript).not.toHaveBeenCalled();
  });

  it("adds a note-taker from the chapter's members", async () => {
    const adding = card();
    state.card = adding;
    showOpened(start);
    await userEvent.click(
      screen.getByRole("button", { name: "Add a note-taker" }),
    );
    // The viewer is never offered.
    expect(screen.queryByRole("option", { name: "Elias Brandt" })).toBeNull();
    await userEvent.click(screen.getByRole("option", { name: "Tess Vaughn" }));
    expect(adding.addNoteTaker).toHaveBeenCalledWith("u2");
  });

  it("says what went wrong, and keeps the notes", () => {
    state.card = card({
      notes: "Formal moves",
      problem: "Couldn't start the minutes",
    });
    showOpened(start);
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn't start the minutes",
    );
    expect(
      (
        screen.getByPlaceholderText(
          MINUTES_NOT_YET_COPY.notesPlaceholder,
        ) as HTMLTextAreaElement
      ).value,
    ).toBe("Formal moves");
  });

  it("gives a note-taker the box only", () => {
    show({
      status: "start",
      meetingId: "m1",
      role: "note_taker",
      authorName: "Elias Brandt",
    });
    expect(screen.getByText("Notes for Elias Brandt's minutes")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Draft the minutes" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Upload a transcript" }),
    ).toBeNull();
    expect(screen.queryByText("Note-takers")).toBeNull();
  });

  it("draws Try again in place of a box whose saved notes didn't load (#8740)", async () => {
    const retryNotes = vi.fn();
    state.card = card({
      notesError: Object.assign(new Error("no"), { status: 500 }),
      retryNotes,
      noteTakersLine: null,
      meetingId: "m1",
    });
    show({
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    });
    expect(
      screen.getByText(MINUTES_NOT_YET_COPY.notesLoadFailed),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(MINUTES_NOT_YET_COPY.notesLabel)).toBeNull();
    expect(screen.queryByText(MINUTES_NOT_YET_COPY.noteTakers)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retryNotes).toHaveBeenCalled();
  });

  it("takes no typing until the saved notes are read, which it would overwrite", () => {
    state.card = card({ loadingNotes: true, meetingId: "m1" });
    show({
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    });
    expect(
      screen.getByLabelText<HTMLTextAreaElement>(
        MINUTES_NOT_YET_COPY.notesLabel,
      ).disabled,
    ).toBe(true);
  });
});
