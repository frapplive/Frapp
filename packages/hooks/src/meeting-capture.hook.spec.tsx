import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "./event-page";
import type { MeetingNotesState } from "./use-meetings";

/**
 * The Minutes bar's gate and the recording screen's notes (#7282), with
 * their reads stood in for at their own paths.
 */
const state = vi.hoisted(() => ({
  meetingsOn: true,
  permissions: ["meetings:record"] as string[],
  meetings: [] as unknown[],
  notes: "" as string | null,
  saves: [] as { notes: string; resolve: () => void; reject: () => void }[],
}));

vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => state.meetingsOn }));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useViewerUserId: () => "u-me",
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u-tess" ? "Tess Vaughn" : null),
  }),
}));
vi.mock("./use-events", () => ({ useEvent: () => ({ data: undefined }) }));
vi.mock("./use-event-invitees", () => ({ useEventInvitees: () => null }));
vi.mock("./use-meetings", () => ({
  useMeetings: () => ({ data: state.meetings }),
  // The server's own answer, typed from the SDK, so a read of a field it
  // doesn't have fails to compile instead of passing against a fake shaped
  // like the mistake (#8045).
  useMeetingNotes: (): { data: MeetingNotesState | null } => ({
    data:
      state.notes === null
        ? null
        : {
            meeting: {
              id: "m1",
              event_id: null,
              event_name: "Chapter",
              event_start_time: "2026-11-29T19:00:00.000Z",
              meeting_type: "chapter",
              author_name: "Tess Vaughn",
            },
            role: "editor",
            mine: { notes: state.notes, updated_at: null, held: null },
            takers: [],
            others_count: 0,
            can_add: true,
            joined: true,
          },
  }),
  useSaveMeetingNotes: () => ({
    isPending: false,
    isSuccess: false,
    mutateAsync: ({ notes }: { notes: string }) =>
      new Promise<void>((resolve, reject) => {
        state.saves.push({
          notes,
          // A save that lands is what the read then holds, as the real
          // mutation writes its answer into the notes read.
          resolve: () => {
            state.notes = notes;
            resolve();
          },
          reject: () => reject(new Error("offline")),
        });
      }),
  }),
}));

import {
  timedNoteLine,
  useMinutesBar,
  useRecordingScreen,
} from "./meeting-capture";

type Ready = Extract<EventPage, { status: "ready" }>;
const page = (phase: string) =>
  ({ status: "ready", phase, event: { id: "e1", name: "Chapter" } }) as unknown as Ready;
const draft = (created_by: string, status = "draft") => ({
  id: `m-${created_by}`,
  event_id: "e1",
  status,
  created_by,
});

beforeEach(() => {
  state.meetingsOn = true;
  state.permissions = ["meetings:record"];
  state.meetings = [];
  state.notes = "";
  state.saves = [];
});

describe("the Minutes bar", () => {
  it("shows only while the meeting is on, minutes are kept, and the viewer may record, with no line while nobody writes them", () => {
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toEqual({
      line: null,
      draftId: null,
    });
    expect(renderHook(() => useMinutesBar(page("upcoming"))).result.current).toBeNull();
    expect(renderHook(() => useMinutesBar(null)).result.current).toBeNull();
    state.meetingsOn = false;
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toBeNull();
    state.meetingsOn = true;
    state.permissions = [];
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toBeNull();
  });

  it("opens the viewer's own draft, names another's writer, and goes once they're posted", () => {
    state.meetings = [draft("u-me")];
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toEqual({
      line: "You're writing them",
      draftId: "m-u-me",
    });
    state.meetings = [draft("u-tess")];
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toEqual({
      line: "Tess Vaughn is writing them",
      draftId: null,
    });
    state.meetings = [draft("u-tess", "posted")];
    expect(renderHook(() => useMinutesBar(page("live"))).result.current).toBeNull();
  });
});

describe("the recording screen's notes", () => {
  it("sends a note typed while the last is saving with it, never over it", async () => {
    const { result } = renderHook(() => useRecordingScreen("m1", null));
    const at = new Date(2026, 10, 29, 19, 2);
    await act(async () => {
      result.current.add("Kitchen crews vote: 31 to 5", at);
      result.current.add("Formal moves to February 20", at);
    });
    // Shown at once, before either save lands.
    expect(result.current.notes.map((note) => note.text)).toEqual([
      "Kitchen crews vote: 31 to 5",
      "Formal moves to February 20",
    ]);
    // One save at a time; the second carries the first.
    expect(state.saves).toHaveLength(1);
    await act(async () => state.saves[0]!.resolve());
    expect(state.saves).toHaveLength(2);
    expect(state.saves[1]!.notes.split("\n")).toHaveLength(2);
  });

  it("keeps a note on the list once its save has landed", async () => {
    const { result, rerender } = renderHook(() => useRecordingScreen("m1", null));
    await act(async () => void result.current.add("Kitchen crews vote: 31 to 5"));
    await act(async () => state.saves[0]!.resolve());
    rerender();
    expect(result.current.notes.map((note) => note.text)).toEqual([
      "Kitchen crews vote: 31 to 5",
    ]);
  });

  it("shows the notes already saved, and sends them with the next one", async () => {
    const at = new Date(2026, 10, 29, 19, 2);
    state.notes = timedNoteLine("Kitchen crews vote: 31 to 5", at);
    const { result } = renderHook(() => useRecordingScreen("m1", null));
    expect(result.current.notes.map((note) => note.text)).toEqual([
      "Kitchen crews vote: 31 to 5",
    ]);
    await act(async () => void result.current.add("Formal moves to February 20", at));
    expect(state.saves[0]!.notes.split("\n")).toEqual([
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
      timedNoteLine("Formal moves to February 20", at),
    ]);
  });

  it("takes no note until the saved ones are read, so it can't replace them", async () => {
    state.notes = null;
    const { result } = renderHook(() => useRecordingScreen("m1", null));
    let taken = true;
    await act(async () => {
      taken = result.current.add("Formal moves to February 20");
    });
    expect(taken).toBe(false);
    expect(state.saves).toEqual([]);
  });

  it("says a note that didn't save back, so it can be added again", async () => {
    const { result } = renderHook(() => useRecordingScreen("m1", null));
    await act(async () => void result.current.add("Kitchen crews vote: 31 to 5"));
    await act(async () => state.saves[0]!.reject());
    expect(result.current.status).toBe(
      'Couldn\'t save "Kitchen crews vote: 31 to 5". Add it again.',
    );
    expect(result.current.notes).toEqual([]);
  });
});
