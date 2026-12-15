import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "./event-page";
import type { MeetingNotesState } from "./use-meetings";

/**
 * The Minutes bar's gate and the recording screen's notes (#7282), with
 * their reads stood in for at their own paths.
 */
const notesState = vi.hoisted(
  () =>
    (notes: string): MeetingNotesState => ({
      meeting: {
        id: "m1",
        event_id: null,
        event_name: "Chapter",
        event_start_time: "2026-11-29T19:00:00.000Z",
        meeting_type: "chapter",
        author_name: "Tess Vaughn",
      },
      role: "editor",
      mine: { notes, updated_at: null, held: null },
      takers: [],
      others_count: 0,
      can_add: true,
      joined: true,
    }),
);
const state = vi.hoisted(() => ({
  meetingsOn: true,
  permissions: ["meetings:record"] as string[],
  meetings: [] as unknown[],
  // `undefined` is the read still loading; `null`, a member who can't take notes.
  notes: "" as string | null | undefined,
  readAt: 1,
  /** How many times the notes were read again, and whether that read fails. */
  rereads: 0,
  rereadFails: false,
  saves: [] as {
    notes: string;
    /** The save lands and the notes read holds it. */
    resolve: () => void;
    /** The save's answer comes back before the screen has drawn the new read. */
    answer: () => void;
    /** No answer came: the connection dropped. */
    reject: () => void;
    /** The server said no. */
    refuse: () => void;
  }[],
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
  useMeetingNotes: (): {
    data: MeetingNotesState | null | undefined;
    dataUpdatedAt: number;
    refetch: () => Promise<{
      data: MeetingNotesState | undefined;
      isError: boolean;
      error: Error | null;
      dataUpdatedAt: number;
    }>;
  } => ({
    data: state.notes == null ? state.notes : notesState(state.notes),
    dataUpdatedAt: state.readAt,
    refetch: async () => {
      state.rereads += 1;
      if (state.rereadFails) {
        return {
          data: undefined,
          isError: true,
          error: new TypeError("Network request failed"),
          dataUpdatedAt: state.readAt,
        };
      }
      state.readAt += 1;
      return {
        data: notesState(state.notes ?? ""),
        isError: false,
        error: null,
        dataUpdatedAt: state.readAt,
      };
    },
  }),
  useSaveMeetingNotes: () => ({
    isPending: false,
    isSuccess: false,
    mutateAsync: ({ notes }: { notes: string }) =>
      new Promise<MeetingNotesState>((resolve, reject) => {
        state.saves.push({
          notes,
          // A save that lands is what the read then holds, as the real
          // mutation writes its answer into the notes read.
          resolve: () => {
            state.notes = notes;
            state.readAt += 1;
            resolve(notesState(notes));
          },
          answer: () => resolve(notesState(notes)),
          reject: () => reject(new TypeError("Network request failed")),
          refuse: () => reject({ statusCode: 403, message: "Forbidden" }),
        });
      }),
  }),
}));

import {
  NOTE_RETRY_MS,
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
  state.readAt = 1;
  state.rereads = 0;
  state.rereadFails = false;
  state.saves = [];
});
afterEach(() => {
  vi.useRealTimers();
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
  const at = new Date(2026, 10, 29, 19, 2);
  const screen = () => renderHook(() => useRecordingScreen("m1", null));
  type Screen = ReturnType<typeof screen>["result"];
  /** Types a note into the box and presses its arrow. */
  const note = (result: Screen, text: string, when: Date = at) =>
    act(async () => {
      result.current.write(text);
      result.current.add(when);
    });
  const shown = (result: Screen) =>
    result.current.notes.map((row) => [row.text, row.state]);

  it("sends a note typed while the last is saving with it, never over it", async () => {
    const { result } = screen();
    await act(async () => {
      result.current.write("Kitchen crews vote: 31 to 5");
      result.current.add(at);
      result.current.write("Formal moves to February 20");
      result.current.add(at);
    });
    // Shown at once, before either save lands, and the box is empty again.
    expect(shown(result)).toEqual([
      ["Kitchen crews vote: 31 to 5", "waiting"],
      ["Formal moves to February 20", "waiting"],
    ]);
    expect(result.current.draft).toBe("");
    // One save at a time; the second carries the first.
    expect(state.saves).toHaveLength(1);
    await act(async () => state.saves[0]!.resolve());
    expect(state.saves).toHaveLength(2);
    expect(state.saves[1]!.notes.split("\n")).toHaveLength(2);
  });

  it("keeps a note on the list once its save has landed", async () => {
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.resolve());
    rerender();
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
  });

  it("shows the notes already saved, and sends them with the next one", async () => {
    state.notes = timedNoteLine("Kitchen crews vote: 31 to 5", at);
    const { result } = screen();
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
    await note(result, "Formal moves to February 20");
    expect(state.saves[0]!.notes.split("\n")).toEqual([
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
      timedNoteLine("Formal moves to February 20", at),
    ]);
  });

  it.each([
    ["while the saved ones are still loading", undefined],
    ["from a member who can't take notes here", null],
  ])("takes no note %s, so it can't replace them", async (_when, read) => {
    state.notes = read;
    const { result } = screen();
    let taken = true;
    await act(async () => {
      result.current.write("Formal moves to February 20");
      taken = result.current.add(at);
    });
    expect(taken).toBe(false);
    expect(state.saves).toEqual([]);
    // What was typed is still in the box.
    expect(result.current.draft).toBe("Formal moves to February 20");
  });

  it("takes nothing from an empty box", async () => {
    const { result } = screen();
    let taken = true;
    await act(async () => {
      result.current.write("  \n ");
      taken = result.current.add(at);
    });
    expect(taken).toBe(false);
    expect(result.current.notes).toEqual([]);
    expect(state.saves).toEqual([]);
  });

  // Paul, 2026-12-15: the box took one line, and Return made the note
  // vanish. A note is as long as it is said, and Return is a new line.
  it("keeps a note of several lines as one note, before and after it saves", async () => {
    const { result, rerender } = screen();
    await note(result, "Budget\n\n  passed 12 to 3 ");
    expect(result.current.notes).toHaveLength(1);
    expect(result.current.notes[0]!.text).toBe("Budget\npassed 12 to 3");
    expect(state.saves[0]!.notes).toBe(
      `${timedNoteLine("Budget", at)}\npassed 12 to 3`,
    );
    await act(async () => state.saves[0]!.resolve());
    rerender();
    expect(shown(result)).toEqual([["Budget\npassed 12 to 3", "saved"]]);
  });

  it("builds a note added before the screen redraws on the save that just landed", async () => {
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    // The answer is back; the notes read the screen drew is still the old one.
    await act(async () => state.saves[0]!.answer());
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
    await note(result, "Formal moves to February 20");
    expect(state.saves[1]!.notes.split("\n")).toEqual([
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
      timedNoteLine("Formal moves to February 20", at),
    ]);
  });

  it("leaves a note whose save failed on the list, marked, and sends it with the next one", async () => {
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "failed"]]);
    // Its own time stays with it.
    expect(result.current.notes[0]!.time).toBe("7:02 PM");
    await note(result, "Formal moves to February 20", new Date(2026, 10, 29, 19, 9));
    // The notes are read again first, then both go, in the order taken.
    expect(state.rereads).toBe(1);
    expect(state.saves[1]!.notes.split("\n")).toEqual([
      "7:02 PM Kitchen crews vote: 31 to 5",
      "7:09 PM Formal moves to February 20",
    ]);
    await act(async () => state.saves[1]!.resolve());
    rerender();
    expect(shown(result)).toEqual([
      ["Kitchen crews vote: 31 to 5", "saved"],
      ["Formal moves to February 20", "saved"],
    ]);
  });

  it("keeps the notes typed after a failed save on the list, and sends them all on the next try", async () => {
    vi.useFakeTimers();
    const { result } = screen();
    await act(async () => {
      result.current.write("Kitchen crews vote: 31 to 5");
      result.current.add(at);
      result.current.write("Formal moves to February 20");
      result.current.add(at);
    });
    await act(async () => state.saves[0]!.reject());
    // Nothing leaves the list, and nothing is sent straight into the same
    // failure: the second waits for the first's next try.
    expect(shown(result)).toEqual([
      ["Kitchen crews vote: 31 to 5", "failed"],
      ["Formal moves to February 20", "waiting"],
    ]);
    expect(state.saves).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS);
    });
    expect(state.saves[1]!.notes.split("\n")).toEqual([
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
      timedNoteLine("Formal moves to February 20", at),
    ]);
  });

  it("doesn't write a note twice when its save landed and only the answer was lost", async () => {
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    // The server took it; the phone never heard.
    state.notes = timedNoteLine("Kitchen crews vote: 31 to 5", at);
    await act(async () => state.saves[0]!.reject());
    // On the list once, never twice.
    expect(result.current.notes).toHaveLength(1);
    await act(async () => result.current.retry());
    rerender();
    expect(state.saves).toHaveLength(1);
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
  });

  it("tries a note that didn't save again by itself, and stops once it has", async () => {
    vi.useFakeTimers();
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    expect(state.saves).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS);
    });
    expect(state.saves).toHaveLength(2);
    expect(state.saves[1]!.notes).toBe(
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
    );
    await act(async () => state.saves[1]!.resolve());
    rerender();
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS * 3);
    });
    expect(state.saves).toHaveLength(2);
  });

  it("doesn't keep asking for a note the server refused, and says it isn't saved", async () => {
    vi.useFakeTimers();
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.refuse());
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "refused"]]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS * 3);
    });
    expect(state.saves).toHaveLength(1);
    expect(state.rereads).toBe(0);
  });

  it("sends nothing while the notes can't be read again, and keeps the note", async () => {
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    state.rereadFails = true;
    await act(async () => result.current.retry());
    expect(state.saves).toHaveLength(1);
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "failed"]]);
  });
});
