import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "./event-page";
import type { MeetingNotesState } from "./use-meetings";

/**
 * The Minutes bar's gate and the notes taken while recording (#7282), with
 * their reads stood in for at their own paths.
 */
const notesState = vi.hoisted(() => (notes: string): MeetingNotesState => ({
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
}));
const state = vi.hoisted(() => ({
  meetingsOn: true,
  chatOnly: false,
  permissions: ["meetings:record"] as string[],
  meetings: [] as unknown[],
  meetingsReading: false,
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
    /** The server said no, with this status. */
    refuse: (status?: number) => void;
  }[],
}));

vi.mock("./chapter-gates", () => ({
  useMeetingsOn: () => state.meetingsOn,
  useChatOnly: () => state.chatOnly,
}));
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
  useMeetings: () => ({
    data: state.meetingsReading ? undefined : state.meetings,
    isLoading: state.meetingsReading,
  }),
  // The server's own answer, typed from the SDK, so a read of a field it
  // doesn't have fails to compile instead of passing against a fake shaped
  // like the mistake (#8045).
  useMeetingNotes: (): {
    data: MeetingNotesState | null | undefined;
    dataUpdatedAt: number;
    refetch: () => Promise<{
      data: MeetingNotesState | null | undefined;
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
        data: state.notes == null ? null : notesState(state.notes),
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
          refuse: (status = 403) =>
            reject({
              statusCode: status,
              message: "These minutes are posted.",
            }),
        });
      }),
  }),
}));

import {
  clearNoteDesks,
  keepNoteDesksIn,
  NOTE_DESK_KEY_PREFIX,
  NOTE_DESK_WRITE_MS,
  queueMeetingNote,
  type NoteDeskStorage,
  NOTE_RETRY_MAX_MS,
  NOTE_RETRY_MS,
  timedNoteLine,
  useMinutesBar,
  useRecordingScreen,
} from "./meeting-capture";

type Ready = Extract<EventPage, { status: "ready" }>;
const page = (phase: string) =>
  ({
    status: "ready",
    phase,
    event: { id: "e1", name: "Chapter" },
  }) as unknown as Ready;
const draft = (created_by: string, status = "draft") => ({
  id: `m-${created_by}`,
  event_id: "e1",
  status,
  created_by,
});

beforeEach(() => {
  state.meetingsOn = true;
  state.chatOnly = false;
  state.permissions = ["meetings:record"];
  state.meetings = [];
  state.meetingsReading = false;
  state.notes = "";
  state.readAt = 1;
  state.rereads = 0;
  state.rereadFails = false;
  state.saves = [];
  clearNoteDesks();
});
afterEach(() => {
  vi.useRealTimers();
  keepNoteDesksIn(null);
});

describe("the Minutes bar", () => {
  it("shows only while the meeting is on, minutes are kept, and the viewer may record, with no line while nobody writes them", () => {
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toEqual({
      line: null,
      draftId: null,
      reading: false,
    });
    expect(
      renderHook(() => useMinutesBar(page("upcoming"))).result.current,
    ).toBeNull();
    expect(renderHook(() => useMinutesBar(null)).result.current).toBeNull();
    state.meetingsOn = false;
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toBeNull();
    state.meetingsOn = true;
    state.permissions = [];
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toBeNull();
  });

  it("is gone while the chapter is chat only (#8877)", () => {
    state.chatOnly = true;
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toBeNull();
  });

  it("waits for whose minutes these are before offering to start any", () => {
    state.meetings = [draft("u-me")];
    state.meetingsReading = true;
    const bar = renderHook(() => useMinutesBar(page("live")));
    expect(bar.result.current?.reading).toBe(true);
    state.meetingsReading = false;
    bar.rerender();
    expect(bar.result.current).toMatchObject({
      draftId: "m-u-me",
      reading: false,
    });
  });

  it("opens the viewer's own draft, names another's writer, and goes once they're posted", () => {
    state.meetings = [draft("u-me")];
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toEqual({
      line: "You're writing them",
      draftId: "m-u-me",
      reading: false,
    });
    state.meetings = [draft("u-tess")];
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toEqual({
      line: "Tess Vaughn is writing them",
      draftId: null,
      reading: false,
    });
    state.meetings = [draft("u-tess", "posted")];
    expect(
      renderHook(() => useMinutesBar(page("live"))).result.current,
    ).toBeNull();
  });

  it("offers none at a study session, but still opens ones already started (#8758)", () => {
    const session = { ...page("live"), studySession: true } as Ready;
    expect(renderHook(() => useMinutesBar(session)).result.current).toBeNull();
    state.meetings = [draft("u-me")];
    expect(
      renderHook(() => useMinutesBar(session)).result.current?.draftId,
    ).toBe("m-u-me");
  });
});

describe("notes taken while recording", () => {
  const at = new Date(2026, 10, 29, 19, 2);
  const screen = () => renderHook(() => useRecordingScreen("m1"));
  type Screen = ReturnType<typeof screen>["result"];
  /** Types a note into the box and presses its arrow. */
  const note = (result: Screen, text: string, when: Date = at) =>
    act(async () => {
      result.current.write(text);
      result.current.add(when);
    });
  const shown = (result: Screen) =>
    result.current.notes.map((row) => [row.text, row.state]);
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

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
    expect(result.current.unsaved).toBe(false);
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
    expect(result.current.unsaved).toBe(true);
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

  // The drafter quotes the notes a line at a time, and a later line that
  // began "6:30 setup" would read back as a note taken at 6:30.
  it("saves a note written on several lines as one line", async () => {
    const { result, rerender } = screen();
    await note(result, "Retreat schedule\n\n  6:30 setup crew arrives ");
    expect(state.saves[0]!.notes).toBe(
      "7:02 PM Retreat schedule 6:30 setup crew arrives",
    );
    await act(async () => state.saves[0]!.resolve());
    rerender();
    expect(result.current.notes).toHaveLength(1);
    expect(result.current.notes[0]).toMatchObject({
      time: "7:02 PM",
      text: "Retreat schedule 6:30 setup crew arrives",
    });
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

  it("takes the same words twice in one minute as two notes", async () => {
    const { result, rerender } = screen();
    await note(result, "Seconded");
    await act(async () => state.saves[0]!.resolve());
    rerender();
    await note(result, "Seconded");
    // The second shows while it saves, and is sent.
    expect(shown(result)).toEqual([
      ["Seconded", "saved"],
      ["Seconded", "waiting"],
    ]);
    // Its save fails; the try after it still writes it, a second time.
    await act(async () => state.saves[1]!.reject());
    await act(async () => result.current.retry());
    expect(state.saves[2]!.notes.split("\n")).toEqual([
      "7:02 PM Seconded",
      "7:02 PM Seconded",
    ]);
  });

  it("leaves a note whose save failed on the list, marked, and sends it with the next one", async () => {
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "failed"]]);
    expect(result.current.unsaved).toBe(true);
    // Its own time stays with it.
    expect(result.current.notes[0]!.time).toBe("7:02 PM");
    await note(
      result,
      "Formal moves to February 20",
      new Date(2026, 10, 29, 19, 9),
    );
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
    await wait(NOTE_RETRY_MS);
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
    expect(result.current.unsaved).toBe(false);
  });

  it("doesn't write it twice either when it landed with notes from another device", async () => {
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    state.notes = `Typed on the laptop\n${timedNoteLine("Kitchen crews vote: 31 to 5", at)}`;
    await act(async () => state.saves[0]!.reject());
    await act(async () => result.current.retry());
    rerender();
    expect(state.saves).toHaveLength(1);
    expect(result.current.unsaved).toBe(false);
  });

  it("shows a note as waiting again while Try again is asked", async () => {
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    await act(async () => result.current.retry());
    expect(state.saves).toHaveLength(2);
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "waiting"]]);
  });

  it("tries a note that didn't save again by itself, waiting longer each time, and stops once it has", async () => {
    vi.useFakeTimers();
    const { result, rerender } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    await wait(NOTE_RETRY_MS - 1);
    expect(state.saves).toHaveLength(1);
    await wait(1);
    expect(state.saves).toHaveLength(2);
    // It keeps its mark while it is asked by itself: nothing on the row jumps.
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "failed"]]);
    await act(async () => state.saves[1]!.reject());
    await wait(NOTE_RETRY_MS * 2 - 1);
    expect(state.saves).toHaveLength(2);
    await wait(1);
    expect(state.saves).toHaveLength(3);
    await act(async () => state.saves[2]!.resolve());
    rerender();
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "saved"]]);
    await wait(NOTE_RETRY_MAX_MS * 3);
    expect(state.saves).toHaveLength(3);
  });

  it("never waits longer than the longest wait between tries", async () => {
    vi.useFakeTimers();
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    state.rereadFails = true;
    await act(async () => state.saves[0]!.reject());
    for (let round = 0; round < 6; round += 1) await wait(NOTE_RETRY_MAX_MS);
    const before = state.rereads;
    await wait(NOTE_RETRY_MAX_MS);
    expect(state.rereads).toBe(before + 1);
  });

  it.each([
    ["a sign-in token that lapsed", 401],
    ["the throttler's limit", 429],
  ])("tries again after %s, which passes by itself", async (_what, status) => {
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.refuse(status));
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "failed"]]);
  });

  it("marks a note the server refused with why, and never sends it again", async () => {
    vi.useFakeTimers();
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.refuse());
    expect(result.current.notes).toMatchObject([
      { text: "Kitchen crews vote: 31 to 5", state: "refused" },
    ]);
    expect(result.current.notes[0]!.why).toBeTruthy();
    await wait(NOTE_RETRY_MAX_MS * 3);
    expect(state.saves).toHaveLength(1);
    expect(state.rereads).toBe(0);
    // A later note goes without it, so one refusal doesn't refuse the rest.
    await note(result, "Formal moves to February 20");
    expect(state.saves[1]!.notes).toBe(
      timedNoteLine("Formal moves to February 20", at),
    );
    // And it comes off the list when the member removes it.
    await act(async () => result.current.remove(result.current.notes[0]!.key!));
    expect(result.current.notes.map((row) => row.text)).toEqual([
      "Formal moves to February 20",
    ]);
  });

  it("still sends a note typed while a save that was refused was out", async () => {
    const { result } = screen();
    await act(async () => {
      result.current.write("Kitchen crews vote: 31 to 5");
      result.current.add(at);
      result.current.write("Formal moves to February 20");
      result.current.add(at);
    });
    await act(async () => state.saves[0]!.refuse(400));
    expect(state.saves[1]!.notes).toBe(
      timedNoteLine("Formal moves to February 20", at),
    );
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

  it("marks the notes refused when there are no notes to take here any more", async () => {
    const { result } = screen();
    await note(result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    // The minutes were posted meanwhile: the notes read answers with none.
    state.notes = null;
    await act(async () => result.current.retry());
    expect(state.saves).toHaveLength(1);
    expect(shown(result)).toEqual([["Kitchen crews vote: 31 to 5", "refused"]]);
  });

  // #8045: "notes went missing". Back to Messages and into the meeting
  // again while it records: what was typed and what hadn't saved are there.
  it("keeps the box's words and the unsaved notes when the page is left and opened again", async () => {
    vi.useFakeTimers();
    const first = screen();
    await note(first.result, "Kitchen crews vote: 31 to 5");
    await act(async () => state.saves[0]!.reject());
    await act(async () => first.result.current.write("Formal moves to"));
    first.unmount();
    const again = screen();
    expect(again.result.current.draft).toBe("Formal moves to");
    expect(shown(again.result)).toEqual([
      ["Kitchen crews vote: 31 to 5", "failed"],
    ]);
    // And the note is tried again from the page it came back to.
    await wait(NOTE_RETRY_MS);
    expect(state.saves).toHaveLength(2);
  });

  it("keeps one meeting's box and notes apart from another's", async () => {
    const one = screen();
    await act(async () => one.result.current.write("For the chapter meeting"));
    const other = renderHook(() => useRecordingScreen("m2"));
    expect(other.result.current.draft).toBe("");
    expect(other.result.current.notes).toEqual([]);
  });
});

// #8045 step 4: an unsent note outlives Frapp closing, and the recorder's
// gap line joins the notes the same way.
describe("notes kept on the phone", () => {
  const at = new Date(2026, 10, 29, 19, 2);
  const KEY = `${NOTE_DESK_KEY_PREFIX}u-me m1`;
  const disk = () => {
    const items = new Map<string, string>();
    const storage: NoteDeskStorage = {
      getItem: async (key) => items.get(key) ?? null,
      setItem: async (key, value) => {
        items.set(key, value);
      },
      removeItem: async (key) => {
        items.delete(key);
      },
    };
    return { items, storage };
  };
  const settle = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DESK_WRITE_MS + 1);
    });
  /** Frapp closes: memory goes, the phone's storage stays. */
  const relaunch = (storage: NoteDeskStorage) => {
    clearNoteDesks();
    keepNoteDesksIn(storage);
  };
  const shown = (result: { current: ReturnType<typeof useRecordingScreen> }) =>
    result.current.notes.map((row) => [row.text, row.state]);

  it("finds the box's words and an unsent note after a relaunch, and sends the note", async () => {
    vi.useFakeTimers();
    const { items, storage } = disk();
    keepNoteDesksIn(storage);
    const first = renderHook(() => useRecordingScreen("m1"));
    await act(async () => {
      first.result.current.write("Kitchen crews vote: 31 to 5");
      first.result.current.add(at);
    });
    await act(async () => state.saves[0]!.reject());
    await act(async () => first.result.current.write("Formal moves to"));
    await settle();
    expect(items.has(KEY)).toBe(true);
    first.unmount();

    relaunch(storage);
    const again = renderHook(() => useRecordingScreen("m1"));
    await settle();
    expect(again.result.current.draft).toBe("Formal moves to");
    expect(shown(again.result)).toEqual([
      ["Kitchen crews vote: 31 to 5", "failed"],
    ]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS);
    });
    // Read again first (its last save may have landed), then sent.
    expect(state.rereads).toBeGreaterThan(0);
    expect(state.saves.at(-1)!.notes).toBe(
      timedNoteLine("Kitchen crews vote: 31 to 5", at),
    );
  });

  it("takes the desk off the phone once nothing on it is unsaved", async () => {
    vi.useFakeTimers();
    const { items, storage } = disk();
    keepNoteDesksIn(storage);
    const { result } = renderHook(() => useRecordingScreen("m1"));
    await act(async () => {
      result.current.write("Roll call");
      result.current.add(at);
    });
    await settle();
    expect(items.has(KEY)).toBe(true);
    await act(async () => state.saves[0]!.resolve());
    await settle();
    expect(items.has(KEY)).toBe(false);
  });

  it("never writes over what was kept before the desk was read back", async () => {
    vi.useFakeTimers();
    const { items, storage } = disk();
    items.set(
      KEY,
      JSON.stringify({
        v: 1,
        draft: "",
        waiting: [
          {
            key: 1,
            line: "7:01 PM Kept from before",
            failed: "failed",
            why: null,
            sent: null,
          },
        ],
      }),
    );
    keepNoteDesksIn(storage);
    queueMeetingNote("u-me", "m1", "Not recorded 7:02 to 7:04 PM");
    await settle();
    const kept = JSON.parse(items.get(KEY)!) as { waiting: { line: string }[] };
    expect(kept.waiting.map((note) => note.line)).toEqual([
      "7:01 PM Kept from before",
      "Not recorded 7:02 to 7:04 PM",
    ]);
  });

  it("keeps another member's desk out of this member's notes", async () => {
    vi.useFakeTimers();
    const { items, storage } = disk();
    items.set(
      `${NOTE_DESK_KEY_PREFIX}u-other m1`,
      JSON.stringify({ v: 1, draft: "Not mine", waiting: [] }),
    );
    keepNoteDesksIn(storage);
    const { result } = renderHook(() => useRecordingScreen("m1"));
    await settle();
    expect(result.current.draft).toBe("");
  });

  it("saves a gap line after the notes already there, never before they are read", async () => {
    vi.useFakeTimers();
    state.notes = undefined;
    queueMeetingNote("u-me", "m1", "Not recorded 7:02 to 7:04 PM");
    const { result, rerender } = renderHook(() => useRecordingScreen("m1"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS);
    });
    expect(state.saves).toHaveLength(0);
    state.notes = "7:00 PM Roll call";
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_RETRY_MS);
    });
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]!.notes).toBe(
      "7:00 PM Roll call\nNot recorded 7:02 to 7:04 PM",
    );
    await act(async () => state.saves[0]!.resolve());
    rerender();
    expect(shown(result)).toEqual([
      ["Roll call", "saved"],
      ["Not recorded 7:02 to 7:04 PM", "saved"],
    ]);
  });
});
