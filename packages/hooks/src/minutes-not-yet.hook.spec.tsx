/**
 * `useMinutesNotYet` (3B5, #7281): every state a meeting with no posted
 * minutes shows on its event page, in the order the hook decides them.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_MEETING_CONTENT,
  MEETING_NOTES_MAX_LENGTH,
} from "@repo/validation";
import { useMinutesNotYet, useMinutesStartCard } from "./minutes-not-yet";

const state = vi.hoisted(() => ({
  on: true,
  chatOnly: false,
  permissions: ["meetings:record"] as string[],
  list: [] as unknown[] | undefined,
  listError: null as unknown,
  meeting: undefined as Record<string, unknown> | undefined,
  draft: null as Record<string, unknown> | null,
  taking: [] as unknown[] | undefined,
  live: [] as unknown[] | undefined,
  request: null as Record<string, unknown> | null | undefined,
  recording: null as Record<string, unknown> | null,
  mutate: vi.fn(),
  start: vi.fn(),
  save: vi.fn(),
  invalidate: vi.fn(),
  requestDraft: vi.fn(),
}));

const query = (data: unknown, error: unknown = null) => ({
  data,
  error,
  isError: error !== null,
  isPending: data === undefined && error === null,
  isSuccess: data !== undefined && error === null,
  isFetching: false,
  refetch: vi.fn(async () => ({ data })),
});

vi.mock("./chapter-gates", () => ({
  useMeetingsOn: () => state.on,
  useChatOnly: () => state.chatOnly,
}));
vi.mock("./use-user", () => ({
  useViewerUserId: () => "me",
  usePermissionList: () => state.permissions,
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "elias" ? "Elias Brandt" : null),
  }),
}));
vi.mock("./use-minutes-request", () => ({
  useMinutesRequest: (options: { enabled?: boolean }) =>
    query(options.enabled === false ? undefined : state.request),
  useRequestMinutes: () => ({ isPending: false, mutateAsync: state.mutate }),
}));
vi.mock("./start-minutes", () => ({
  MinutesStartError: class MinutesStartError extends Error {
    constructor(
      message: string,
      readonly alreadyStarted: boolean,
    ) {
      super(message);
    }
  },
  useStartMinutes: () => ({ start: state.start, isPending: false }),
}));
vi.mock("./use-frapp-client", () => ({ useActiveChapterId: () => "c1" }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock("./use-meetings", () => ({
  useMeetings: () => query(state.list, state.listError),
  useMeeting: (id: string | null) => query(id ? state.meeting : undefined),
  useMeetingDraft: (id: string | null) => query(id ? state.draft : undefined),
  useMeetingNoteTaking: (options: { enabled?: boolean }) =>
    query(options.enabled === false ? undefined : state.taking),
  useLiveMeetingRecordings: (options: { enabled?: boolean }) =>
    query(options.enabled === false ? undefined : state.live),
  useMeetingNotes: () => query(undefined),
  useMeetingRecording: () => query(state.recording),
  useAddMeetingNoteTaker: () => ({ mutateAsync: vi.fn() }),
  useRequestMeetingDraft: () => ({
    mutateAsync: state.requestDraft,
    isPending: false,
  }),
  useSaveMeetingNotes: () => ({ mutateAsync: state.save }),
}));

const status = () => renderHook(() => useMinutesNotYet("e1")).result.current;

beforeEach(() => {
  state.on = true;
  state.chatOnly = false;
  state.permissions = ["meetings:record"];
  state.list = [];
  state.listError = null;
  state.meeting = undefined;
  state.draft = null;
  state.taking = [];
  state.live = [];
  state.request = null;
  state.mutate = vi.fn();
  state.recording = null;
  state.start = vi.fn();
  state.save = vi.fn(answerWithWhatWasSaved);
  state.invalidate = vi.fn();
});

const answerWithWhatWasSaved = async ({ notes }: { notes: string }) => ({
  mine: { notes },
});

describe("useMinutesNotYet", () => {
  it("is hidden with the meetings module off, on a failed read, and once posted", () => {
    state.on = false;
    expect(status()).toEqual({ status: "hidden" });
    state.on = true;
    state.listError = new Error("down");
    state.list = undefined;
    expect(status()).toEqual({ status: "hidden" });
    state.listError = null;
    state.list = [{ id: "m1", status: "posted", created_by: "me" }];
    expect(status()).toEqual({ status: "hidden" });
  });

  it("holds a recorder's place while the list loads, and nobody else's", () => {
    state.list = undefined;
    expect(status()).toEqual({ status: "loading", own: false });
    state.permissions = [];
    expect(status()).toEqual({ status: "hidden" });
  });

  it("offers a recorder the start card on an event with no minutes", () => {
    expect(status()).toEqual({
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    });
  });

  it("offers nothing while the chapter is chat only (#8877)", () => {
    state.chatOnly = true;
    expect(status()).toEqual({ status: "hidden" });
  });

  it("keeps the start card on the member's own empty draft, and its place for the page's own draft once written", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = { id: "m1", content: EMPTY_MEETING_CONTENT };
    expect(status()).toMatchObject({ status: "start", meetingId: "m1" });
    state.meeting = {
      id: "m1",
      content: { ...EMPTY_MEETING_CONTENT, tldr: "Formal moves" },
    };
    expect(status()).toEqual({ status: "loading", own: true });
  });

  it("says drafting while the member's own draft is written (one status row, #8045)", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.draft = { status: "drafting", requested_at: "2026-11-30T00:52:00Z" };
    expect(status()).toEqual({ status: "drafting", meetingId: "m1" });
  });

  it("never hands someone else's draft over as the member's own, named or not", () => {
    // The roster hasn't named the author yet.
    state.list = [{ id: "m1", status: "draft", created_by: "tess" }];
    state.meeting = { id: "m1", content: EMPTY_MEETING_CONTENT };
    expect(status()).toEqual({ status: "others", line: "Someone is drafting" });
    // Being drafted is someone else's steps, not this member's.
    state.list = [{ id: "m1", status: "draft", created_by: "elias" }];
    state.draft = { status: "drafting", requested_at: "2026-11-30T00:52:00Z" };
    expect(status()).toEqual({
      status: "others",
      line: "Elias Brandt is drafting",
    });
    state.list = [
      { id: "m1", status: "draft", created_by: "elias", recording_by: "elias" },
    ];
    expect(status()).toEqual({
      status: "others",
      line: "Elias Brandt is recording",
    });
  });

  it("holds the row while the member's own draft or the other reads load", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    expect(status()).toEqual({ status: "loading", own: true });
    state.list = [];
    state.taking = undefined;
    expect(status()).toEqual({ status: "loading", own: false });
    state.permissions = [];
    expect(status()).toEqual({ status: "hidden" });
  });

  it("names whoever else is drafting minutes this member may read", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "elias" }];
    expect(status()).toEqual({
      status: "others",
      line: "Elias Brandt is drafting",
    });
  });

  it("gives a note-taker the author added their notes", () => {
    state.taking = [{ meeting_id: "m9", author_name: "Elias Brandt" }];
    expect(status()).toEqual({
      status: "start",
      meetingId: "m9",
      role: "note_taker",
      authorName: "Elias Brandt",
    });
  });

  it("says who is recording, before offering anything", () => {
    state.live = [{ event_id: "e1", user_id: "elias" }];
    state.request = { meeting_id: "m1", event_id: "e1", requested: false };
    expect(status()).toEqual({
      status: "others",
      line: "Elias Brandt is recording",
    });
  });

  it("lets a member ask once, and reads Asked after", async () => {
    state.permissions = [];
    state.request = { meeting_id: "m1", event_id: "e1", requested: false };
    state.mutate.mockResolvedValue({ pinged: true });
    const answer = status();
    expect(answer).toMatchObject({ status: "ask", requested: false });
    if (answer.status !== "ask") return;
    await expect(answer.ask()).resolves.toEqual({ pinged: true });
    expect(state.mutate).toHaveBeenCalledWith("m1");
    state.request = { meeting_id: "m1", event_id: "e1", requested: true };
    expect(status()).toMatchObject({ status: "ask", requested: true });
  });

  it("is hidden for a member with nothing to ask for", () => {
    state.permissions = [];
    expect(status()).toEqual({ status: "hidden" });
  });
});

describe("useMinutesStartCard", () => {
  const card = () =>
    renderHook(() =>
      useMinutesStartCard({
        eventId: "e1",
        eventName: "Chapter",
        eventStart: "2026-11-29T23:48:00Z",
        meetingId: "m1",
        role: "author",
      }),
    ).result.current;

  it("keeps Draft the minutes grey with no notes and no recording", () => {
    expect(card().canDraft).toBe(false);
  });

  it("drafts from a recording that is written out, with no notes typed", () => {
    state.recording = { status: "ready", transcript: "Elias: Next is crews." };
    expect(card().canDraft).toBe(true);
  });
});

describe("useMinutesStartCard, starting the minutes", () => {
  const mount = () =>
    renderHook(() =>
      useMinutesStartCard({
        eventId: "e1",
        eventName: "Chapter",
        eventStart: "2026-11-29T23:48:00Z",
        meetingId: null,
        role: "author",
      }),
    );

  it("starts once on the first keystroke and saves what was typed to them", async () => {
    let land!: (value: unknown) => void;
    state.start.mockReturnValue(new Promise((resolve) => (land = resolve)));
    const card = mount();
    act(() => card.result.current.change("F"));
    act(() => card.result.current.change("Formal moves"));
    expect(state.start).toHaveBeenCalledTimes(1);
    expect(state.start).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e1", name: "Chapter" },
    });
    await act(async () =>
      land({ id: "m1", eventName: "Chapter", existing: false }),
    );
    // The latest words, not the box as it was when the start was asked for.
    expect(state.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1", notes: "Formal moves" }),
    );
    expect(card.result.current.meetingId).toBe("m1");
    expect(card.result.current.saveStatus).toBe("saved");
  });

  it("doesn't start again on every key after a start failed, and re-reads on already started", async () => {
    const { MinutesStartError } = await import("./start-minutes");
    state.start.mockRejectedValue(
      new (
        MinutesStartError as unknown as new (m: string, a: boolean) => Error
      )("already", true),
    );
    const card = mount();
    await act(async () => card.result.current.change("F"));
    act(() => card.result.current.change("Fo"));
    act(() => card.result.current.change("For"));
    expect(state.start).toHaveBeenCalledTimes(1);
    expect(state.invalidate).toHaveBeenCalledWith({
      queryKey: ["meetings", "c1"],
    });
    expect(card.result.current.failure).toMatchObject({
      line: expect.stringMatching(/Someone else started minutes/),
      retry: false,
    });
  });
});

describe("useMinutesStartCard, Upload a transcript (#8045 step 5)", () => {
  const mount = (meetingId: string | null = null) =>
    renderHook(() =>
      useMinutesStartCard({
        eventId: "e1",
        eventName: "Chapter",
        eventStart: "2026-11-29T23:48:00Z",
        meetingId,
        role: "author",
      }),
    );

  beforeEach(() => {
    state.requestDraft.mockReset();
    state.requestDraft.mockResolvedValue({ status: "drafting" });
    state.start.mockResolvedValue({
      id: "m1",
      eventName: "Chapter",
      existing: false,
    });
    state.save.mockImplementation(answerWithWhatWasSaved);
    state.meeting = {
      id: "m1",
      updated_at: "v1",
      content: EMPTY_MEETING_CONTENT,
    };
  });

  it("puts the transcript under the notes in the box and drafts from both", async () => {
    const card = mount();
    // The first keystroke starts the minutes; the card has their id after.
    await act(async () => card.result.current.change("Dues talk"));
    expect(card.result.current.meetingId).toBe("m1");
    expect(card.result.current.canAddTranscript).toBe(true);
    await act(async () =>
      card.result.current.addTranscript("Tess: Call to order"),
    );
    const joined = "Dues talk\n\nTess: Call to order";
    expect(card.result.current.notes).toBe(joined);
    expect(state.requestDraft).toHaveBeenCalledWith({
      id: "m1",
      body: expect.objectContaining({
        expected_updated_at: "v1",
      }),
    });
  });

  it("refuses notes and transcript past the limit, leaving the box as it was", async () => {
    const card = mount();
    act(() => card.result.current.change("Dues talk"));
    await act(async () =>
      card.result.current.addTranscript("a".repeat(MEETING_NOTES_MAX_LENGTH)),
    );
    expect(card.result.current.notes).toBe("Dues talk");
    expect(card.result.current.problem).toMatch(/up to 160,000 characters/);
    expect(state.requestDraft).not.toHaveBeenCalled();
  });

  it("holds while saved notes are still being read, so nothing is written over them", async () => {
    // Started minutes whose notes and draft reads haven't answered: the box
    // isn't seeded.
    state.draft = undefined as unknown as null;
    const card = mount("m1");
    expect(card.result.current.loadingNotes).toBe(true);
    expect(card.result.current.canAddTranscript).toBe(false);
    await act(async () => card.result.current.addTranscript("Tess: Hi"));
    expect(card.result.current.notes).toBe("");
    expect(state.save).not.toHaveBeenCalled();
    expect(state.requestDraft).not.toHaveBeenCalled();
    state.draft = null;
  });

  it("is grey on Draft's terms when the chapter has drafting off", () => {
    state.draft = { status: "none", blocked: "chapter_off" };
    const card = mount("m1");
    expect(card.result.current.canAddTranscript).toBe(false);
    state.draft = null;
  });
});
