import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "./event-page";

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
  useMeetingNotes: () => ({ data: { notes: state.notes } }),
  useSaveMeetingNotes: () => ({
    isPending: false,
    isSuccess: false,
    mutateAsync: ({ notes }: { notes: string }) =>
      new Promise<void>((resolve, reject) => {
        state.saves.push({ notes, resolve, reject: () => reject(new Error("offline")) });
      }),
  }),
}));

import { useMinutesBar, useRecordingScreen } from "./meeting-capture";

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
