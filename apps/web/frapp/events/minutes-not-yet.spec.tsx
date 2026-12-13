import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesNotYet as MinutesNotYetState,
  MinutesStartCard,
} from "@repo/hooks/minutes-not-yet";
import {
  MINUTES_NOT_YET_COPY,
  MINUTES_REQUEST_COPY,
  minutesDraftSteps,
} from "@repo/validation";
import { MinutesNotYet } from "./minutes-not-yet";

/**
 * The minutes' slot on an event's page while nothing is posted (3B5,
 * #7281): the member's Ask for them, someone else's line, the start card,
 * the drafting steps and the draft's row. What each state is, and when, is
 * `useMinutesNotYet`'s (`minutes-not-yet.hook.spec.tsx` in `@repo/hooks`);
 * this proves the page draws each and does what its buttons say.
 */

const state = vi.hoisted(() => ({
  notYet: { status: "hidden" } as unknown,
  card: null as unknown,
  pushHref: vi.fn(),
  toast: vi.fn(),
  blocked: null as string | null,
  ensureConsent: vi.fn(),
}));

vi.mock("../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: state.ensureConsent,
    // Drawn, so the spec proves the upload mounts the question.
    consentDialog: "Meet Frapp Intelligence dialog",
  }),
}));

vi.mock("@/lib/address/address", () => ({
  pushAddressHref: state.pushHref,
}));
vi.mock("../ui/toast", () => ({ toast: state.toast }));
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => state.notYet,
  useMinutesStartCard: () => state.card,
}));
vi.mock("@repo/hooks/use-meetings", () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useMeetingRecorderAvailability: () => ({
      data: {
        available: true,
        blocked: state.blocked,
        max_bytes: 500_000_000,
        max_seconds: 14_400,
      },
    }),
    useMeetingRecording: () => ({ data: null }),
    useStartMeetingRecording: mutation,
    useConfirmMeetingRecording: mutation,
    useRemoveMeetingRecording: mutation,
  };
});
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
    change: vi.fn(),
    canDraft: false,
    drafting: false,
    draft: vi.fn(async () => {}),
    byHand: vi.fn(async () => "m9"),
    others: [],
    noteTakersLine: "Only you",
    canAddNoteTaker: true,
    addNoteTaker: vi.fn(async () => true),
    takerIds: [],
    meetingId: null,
    starting: false,
    problem: null,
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
  state.blocked = null;
  state.ensureConsent.mockReset();
});
afterEach(cleanup);

describe("a meeting with no posted minutes", () => {
  it("draws nothing when there is nothing to say", () => {
    const { container } = show({ status: "hidden" });
    expect(container.textContent).toBe("");
  });

  it("holds the row's place while it loads", () => {
    show({ status: "loading" });
    expect(
      screen.getByLabelText(MINUTES_NOT_YET_COPY.loading).getAttribute("aria-busy"),
    ).toBe("true");
  });

  it("lets a member ask, then reads Asked", async () => {
    const ask = vi.fn(async () => ({ pinged: true }));
    show({ status: "ask", meetingId: "m1", requested: false, asking: false, ask });
    expect(screen.getByText("Minutes")).toBeTruthy();
    expect(screen.getByText("Not posted yet")).toBeTruthy();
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
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_NOT_YET_COPY.askFailed,
    });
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

  it("opens the member's own draft from its row", async () => {
    show({ status: "draft", meetingId: "m1" });
    expect(screen.getByText("Draft · Not posted yet")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m1");
  });

  it("shows the drafting steps, and no time left", () => {
    show({
      status: "drafting",
      meetingId: "m1",
      startedLine: "Started at 7:52 PM",
      steps: minutesDraftSteps("notes"),
    });
    expect(screen.getByText("Drafting the minutes")).toBeTruthy();
    expect(screen.getByText("Started at 7:52 PM")).toBeTruthy();
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "Saved your notesDone",
      "Writing the minutesUnder way",
      "Ready for you to readNext",
    ]);
    expect(steps[1]?.getAttribute("aria-current")).toBe("step");
    expect(screen.queryByText(/left/)).toBeNull();
  });
});

describe("the start card", () => {
  const start: MinutesNotYetState = {
    status: "start",
    meetingId: null,
    role: "author",
    authorName: null,
  };

  it("keeps Draft the minutes grey until there are notes", async () => {
    const empty = card();
    state.card = empty;
    const { unmount } = show(start);
    const draft = screen.getByRole("button", { name: "Draft the minutes" });
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(draft);
    expect(empty.draft).not.toHaveBeenCalled();
    unmount();

    const filled = card({ notes: "Formal moves", canDraft: true });
    state.card = filled;
    show(start);
    const ready = screen.getByRole("button", { name: "Draft the minutes" });
    expect(ready.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(ready);
    expect(filled.draft).toHaveBeenCalled();
  });

  it("hands what is typed to the card, and says where the save is", async () => {
    const typing = card({ saveStatus: "saved" });
    state.card = typing;
    show(start);
    const box = screen.getByPlaceholderText(MINUTES_NOT_YET_COPY.notesPlaceholder);
    await userEvent.type(box, "F");
    expect(typing.change).toHaveBeenCalledWith("F");
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("starts the minutes and opens the editor for Write them by hand", async () => {
    const byHand = card();
    state.card = byHand;
    show(start);
    await userEvent.click(screen.getByRole("button", { name: "Write them by hand" }));
    expect(byHand.byHand).toHaveBeenCalled();
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m9");
  });

  it("offers Upload a recording, and names the note-takers", () => {
    state.card = card({ noteTakersLine: "You and Tess Vaughn" });
    show(start);
    expect(screen.getByRole("button", { name: "Upload a recording" })).toBeTruthy();
    expect(screen.getByText("You and Tess Vaughn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a note-taker" })).toBeTruthy();
  });

  it("asks Meet Frapp Intelligence before an upload, and carries on on a yes (#7569)", async () => {
    state.blocked = "consent_required";
    state.card = card({ meetingId: "m1" });
    state.ensureConsent.mockResolvedValueOnce(false);
    show(start);
    expect(screen.getByText("Meet Frapp Intelligence dialog")).toBeTruthy();
    const upload = screen.getByRole("button", { name: "Upload a recording" });
    await userEvent.click(upload);
    expect(state.ensureConsent).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.queryByText("Turn on Frapp Intelligence to transcribe the recording."),
    ).toBeNull();

    state.ensureConsent.mockResolvedValueOnce(true);
    await userEvent.click(upload);
    expect(state.ensureConsent).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("adds a note-taker from the chapter's members", async () => {
    const adding = card();
    state.card = adding;
    show(start);
    await userEvent.click(screen.getByRole("button", { name: "Add a note-taker" }));
    // The viewer is never offered.
    expect(screen.queryByRole("option", { name: "Elias Brandt" })).toBeNull();
    await userEvent.click(screen.getByRole("option", { name: "Tess Vaughn" }));
    expect(adding.addNoteTaker).toHaveBeenCalledWith("u2");
  });

  it("says what went wrong, and keeps the notes", () => {
    state.card = card({ notes: "Formal moves", problem: "Couldn't start the minutes" });
    show(start);
    expect(screen.getByRole("alert").textContent).toBe("Couldn't start the minutes");
    expect(
      (screen.getByPlaceholderText(MINUTES_NOT_YET_COPY.notesPlaceholder) as HTMLTextAreaElement)
        .value,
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
    expect(screen.queryByRole("button", { name: "Draft the minutes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Upload a recording" })).toBeNull();
    expect(screen.queryByText("Note-takers")).toBeNull();
  });
});
