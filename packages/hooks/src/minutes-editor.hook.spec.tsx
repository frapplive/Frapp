/**
 * `useMinutesEditor` (3B6, #7288): a draft saves itself once typing rests,
 * a save someone else's beat keeps the typing and says so, Load their
 * version takes theirs, Post saves first, and posted minutes wait for Save.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_MEETING_CONTENT,
  MINUTES_AUTOSAVE_MS,
  MINUTES_EDITOR_COPY,
} from "@repo/validation";
import {
  useMinutesFailureToast,
  useMinutesEditor,
  type MinutesEditorRead,
} from "./minutes-editor";
import { dropAllKeptDrafts } from "./kept-drafts";
import { sayLateFailuresWith } from "./use-failure-line";

type Meeting = Record<string, unknown> & { updated_at: string };

const state = vi.hoisted(() => ({
  meeting: undefined as Record<string, unknown> | undefined,
  error: null as unknown,
  refetch: vi.fn(),
  update: vi.fn(),
  post: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  chatOnly: false,
}));

vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
}));

vi.mock("./use-meetings", () => ({
  useMeeting: () => ({
    data: state.meeting,
    error: state.error,
    isError: state.error !== null,
    isFetching: false,
    refetch: state.refetch,
  }),
  useUpdateMeeting: () => ({ mutateAsync: state.update }),
  usePostMeeting: () => ({ mutateAsync: state.post }),
  useLinkMeetingEvent: () => ({ mutateAsync: state.link }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: state.unlink }),
}));

vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useViewerUserId: () => "me",
}));

function minutes(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: "m1",
    event_id: "e1",
    event_name: "Chapter",
    status: "draft",
    can_edit: true,
    meeting_type: "chapter",
    other_label: null,
    updated_at: "2026-11-29T22:00:00.000Z",
    content: { ...EMPTY_MEETING_CONTENT },
    ...overrides,
  };
}

function ready(result: { current: MinutesEditorRead }) {
  const current = result.current;
  if (current.status !== "ready")
    throw new Error(`not ready: ${current.status}`);
  return current;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.chatOnly = false;
  state.meeting = minutes();
  state.error = null;
  state.refetch = vi.fn();
  state.update = vi.fn(async ({ body }: { body: { content: unknown } }) =>
    minutes({ updated_at: "2026-11-29T22:05:00.000Z", content: body.content }),
  );
  state.post = vi.fn(async () =>
    minutes({ status: "posted", updated_at: "2026-11-29T22:06:00.000Z" }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  dropAllKeptDrafts();
});

describe("words left unsent", () => {
  const posted = (overrides: Partial<Meeting> = {}) =>
    minutes({ status: "posted", ...overrides });
  const open = () => renderHook(() => useMinutesEditor("m1"));
  /** Types in the minutes, and leaves. */
  const leave = (tldr: string) => {
    const { result, unmount } = open();
    act(() => ready(result).edit({ tldr }));
    unmount();
  };
  const stale = { code: "meeting.stale", status: 409 };

  it("keeps what was typed in posted minutes, and lets it go on Cancel or the mark's Discard", () => {
    state.meeting = posted();
    leave("Formal moves");
    const back = open();
    expect(ready(back.result)).toMatchObject({ restored: true, unsent: true });
    expect(ready(back.result).draft.content.tldr).toBe("Formal moves");
    act(() => ready(back.result).revert());
    expect(ready(back.result)).toMatchObject({
      restored: false,
      unsent: false,
    });
    back.unmount();
    expect(ready(open().result)).toMatchObject({
      restored: false,
      dirty: false,
    });
  });

  it("keeps none once they are saved", async () => {
    state.meeting = posted();
    leave("Formal moves");
    const back = open();
    await act(async () => void (await ready(back.result).save()));
    expect(ready(back.result).restored).toBe(false);
    back.unmount();
    expect(ready(open().result).restored).toBe(false);
  });

  it("keeps what was typed after Save, when left before it lands", async () => {
    state.meeting = posted();
    const answer = state.update;
    let land = () => {};
    state.update = vi.fn(
      (...sent: Parameters<typeof answer>) =>
        new Promise((resolve) => {
          land = () => resolve(answer(...sent));
        }),
    );
    const { result, rerender, unmount } = open();
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    act(() => void ready(result).save());
    act(() => ready(result).edit({ tldr: "Formal moves to May" }));
    rerender();
    unmount();
    await act(async () => land());
    const back = open();
    expect(ready(back.result)).toMatchObject({ restored: true, unsent: true });
    expect(ready(back.result).draft.content.tldr).toBe("Formal moves to May");
  });

  it("keeps them when the save they left during is refused", async () => {
    state.meeting = posted();
    state.update = vi.fn(async () => {
      throw stale;
    });
    const { result, unmount } = open();
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    await act(async () => {
      const saving = ready(result).save();
      unmount();
      await saving;
    });
    expect(ready(open().result).draft.content.tldr).toBe("Formal moves");
  });

  it("never goes over someone else's newer words: it says so, and a save names the version it was typed on", async () => {
    state.meeting = posted();
    leave("Formal moves");
    const theirs = posted({
      updated_at: "2026-11-29T22:10:00.000Z",
      content: { ...EMPTY_MEETING_CONTENT, tldr: "Theirs" },
    });
    state.meeting = theirs;
    state.update = vi.fn(async () => {
      throw stale;
    });
    const { result } = open();
    expect(ready(result)).toMatchObject({ stale: true, restored: true });
    expect(ready(result).draft.content.tldr).toBe("Formal moves");
    await act(async () => void (await ready(result).save()));
    expect(state.update.mock.calls[0]?.[0].body.expected_updated_at).toBe(
      "2026-11-29T22:00:00.000Z",
    );
    // Discard shows theirs, and nothing is left to say of it.
    act(() => ready(result).revert());
    expect(ready(result)).toMatchObject({ stale: false, restored: false });
    expect(ready(result).draft.content.tldr).toBe("Theirs");
  });

  it("goes on over a newer version whose words are the ones it was typed on", async () => {
    state.meeting = posted();
    leave("Formal moves");
    state.meeting = posted({
      updated_at: "2026-11-29T22:10:00.000Z",
      meeting_type: "exec",
    });
    const { result } = open();
    expect(ready(result)).toMatchObject({ stale: false, restored: true });
    await act(async () => void (await ready(result).save()));
    expect(state.update.mock.calls[0]?.[0].body).toMatchObject({
      expected_updated_at: "2026-11-29T22:10:00.000Z",
      meeting_type: "exec",
    });
  });

  it("keeps a draft's words when what it sends on leaving doesn't land, and sends them once it is back", async () => {
    state.update = vi.fn(async () => {
      throw { status: 500 };
    });
    leave("Formal moves");
    await act(async () => {});
    state.update = vi.fn(async ({ body }) =>
      minutes({
        updated_at: "2026-11-29T22:05:00.000Z",
        content: body.content,
      }),
    );
    const back = open();
    expect(ready(back.result).draft.content.tldr).toBe("Formal moves");
    // It saves itself, so nothing is marked as waiting.
    expect(ready(back.result).restored).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS));
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(ready(back.result).dirty).toBe(false);
  });
});

describe("useMinutesEditor", () => {
  it("is loading, then gone on a 404, then an error to retry", () => {
    state.meeting = undefined;
    expect(renderHook(() => useMinutesEditor("m1")).result.current.status).toBe(
      "loading",
    );
    state.error = { status: 404 };
    expect(renderHook(() => useMinutesEditor("m1")).result.current.status).toBe(
      "gone",
    );
    state.error = { status: 500 };
    expect(renderHook(() => useMinutesEditor("m1")).result.current.status).toBe(
      "error",
    );
  });

  it("is gone once the minutes it read are deleted, but keeps typing that isn't stored", () => {
    const opened = renderHook(() => useMinutesEditor("m1"));
    const typed = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(typed.result).edit({ tldr: "Formal moves" }));
    // Read again, the server has none; the last answer is still in hand.
    state.error = { status: 404 };
    opened.rerender();
    typed.rerender();
    expect(opened.result.current.status).toBe("gone");
    expect(ready(typed.result).draft.content.tldr).toBe("Formal moves");
  });

  it("sends nothing typed when the page is left right after its words are put back", async () => {
    const { result, unmount } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    act(() => {
      ready(result).revert();
      unmount();
    });
    await act(async () => {});
    expect(state.update).not.toHaveBeenCalled();
  });

  it("saves a draft once typing rests, naming the version it read", async () => {
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    expect(ready(result).dirty).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS - 1);
    });
    expect(state.update).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(state.update).toHaveBeenCalledTimes(1);
    const sent = state.update.mock.calls[0]?.[0];
    expect(sent.id).toBe("m1");
    expect(sent.body.expected_updated_at).toBe("2026-11-29T22:00:00.000Z");
    expect(sent.body.content.tldr).toBe("Formal moves");
    expect(ready(result).dirty).toBe(false);
    expect(ready(result).savedAt).toBeInstanceOf(Date);
  });

  it("keeps the typing and says stale when someone else saved first", async () => {
    state.update = vi.fn(async () => {
      throw { code: "meeting.stale", status: 409 };
    });
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Mine" }));
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS);
    });
    expect(ready(result).stale).toBe(true);
    expect(ready(result).draft.content.tldr).toBe("Mine");
    expect(ready(result).failure).toBeNull();
    // A stale draft stops saving itself: more typing waits for Load their version.
    act(() => ready(result).edit({ tldr: "Mine, more" }));
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS * 2);
    });
    expect(state.update).toHaveBeenCalledTimes(1);
  });

  it("says so as soon as someone else's words arrive under the typing, and Discard shows theirs", () => {
    state.meeting = minutes({ status: "posted" });
    const { result, rerender } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Mine" }));
    state.meeting = minutes({
      status: "posted",
      updated_at: "2026-11-29T22:10:00.000Z",
      content: { ...EMPTY_MEETING_CONTENT, tldr: "Theirs" },
    });
    rerender();
    expect(ready(result).stale).toBe(true);
    expect(ready(result).draft.content.tldr).toBe("Mine");
    act(() => ready(result).revert());
    expect(ready(result)).toMatchObject({ stale: false, dirty: false });
    expect(ready(result).draft.content.tldr).toBe("Theirs");
  });

  it("goes on from a newer version that changed none of the words", async () => {
    const { result, rerender } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Mine" }));
    state.meeting = minutes({ updated_at: "2026-11-29T22:10:00.000Z" });
    rerender();
    expect(ready(result).stale).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS));
    expect(state.update.mock.calls[0]?.[0].body).toMatchObject({
      expected_updated_at: "2026-11-29T22:10:00.000Z",
      content: { tldr: "Mine" },
    });
  });

  it("adopts their version on Load their version", async () => {
    state.update = vi.fn(async () => {
      throw { code: "meeting.stale" };
    });
    const theirs = minutes({
      updated_at: "2026-11-29T22:10:00.000Z",
      content: { ...EMPTY_MEETING_CONTENT, tldr: "Theirs" },
    });
    state.refetch = vi.fn(async () => ({ data: theirs }));
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Mine" }));
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS);
    });
    await act(async () => {
      await ready(result).loadTheirs();
    });
    expect(ready(result).stale).toBe(false);
    expect(ready(result).dirty).toBe(false);
    expect(ready(result).draft.content.tldr).toBe("Theirs");
  });

  it("saves what is typed before it posts, on the version the save made", async () => {
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    let posted = false;
    await act(async () => {
      posted = await ready(result).post();
    });
    expect(posted).toBe(true);
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.post).toHaveBeenCalledWith({
      id: "m1",
      expectedUpdatedAt: "2026-11-29T22:05:00.000Z",
      createTasks: true,
      sendMessages: true,
    });
    expect(state.update.mock.invocationCallOrder[0]).toBeLessThan(
      state.post.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("posts with nothing to save on the version it read", async () => {
    const { result } = renderHook(() => useMinutesEditor("m1"));
    await act(async () => {
      await ready(result).post();
    });
    expect(state.update).not.toHaveBeenCalled();
    expect(state.post).toHaveBeenCalledWith({
      id: "m1",
      expectedUpdatedAt: "2026-11-29T22:00:00.000Z",
      createTasks: true,
      sendMessages: true,
    });
  });

  it("says once why a post failed, in the app's toast", async () => {
    state.post = vi.fn(async () => {
      throw { status: 429 };
    });
    const errorToast = vi.fn(() => 1);
    const { result, rerender } = renderHook(() => {
      const editor = useMinutesEditor("m1");
      useMinutesFailureToast(
        errorToast,
        editor.status === "ready" ? editor : null,
      );
      return editor;
    });
    await act(async () => {
      await ready(result).post();
    });
    rerender();
    expect(errorToast).toHaveBeenCalledTimes(1);
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn.t post.*Too many/),
      }),
    );
    // Said, so the same failure again is said again.
    expect(ready(result).failure).toBeNull();
  });

  it("says a failed autosave once and waits for the next keystroke, keeping Not saved", async () => {
    state.update = vi.fn(async () => {
      throw { status: 500 };
    });
    const errorToast = vi.fn(() => 1);
    const { result } = renderHook(() => {
      const editor = useMinutesEditor("m1");
      useMinutesFailureToast(
        errorToast,
        editor.status === "ready" ? editor : null,
      );
      return editor;
    });
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS * 5);
    });
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(errorToast).toHaveBeenCalledTimes(1);
    expect(ready(result).failure?.kind).toBe("save");
  });

  it("says what didn't save once the editor has gone, until Try again saves it", async () => {
    const errorToast = vi.fn<
      (said: { line: string; retry?: () => void }) => number
    >(() => 1);
    sayLateFailuresWith({ errorToast, dismissToast: vi.fn(() => true) });
    const fails = (error: unknown) =>
      vi.fn(async () => {
        throw error;
      });
    const saves = state.update;
    const leave = async (error: unknown) => {
      errorToast.mockClear();
      state.update = fails(error);
      const { result, rerender, unmount } = renderHook(() =>
        useMinutesEditor("m1"),
      );
      act(() => ready(result).edit({ tldr: "Formal moves" }));
      rerender();
      unmount();
      await act(async () => {});
      expect(errorToast).toHaveBeenCalledOnce();
      return errorToast.mock.calls[0]![0];
    };
    const said = await leave(new TypeError("Failed to fetch"));
    expect(said.line).toContain(MINUTES_EDITOR_COPY.saveFailedTitle);
    state.update.mockImplementation(saves);
    await act(async () => said.retry!());
    expect(state.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          content: expect.objectContaining({ tldr: "Formal moves" }),
        }),
      }),
    );
    expect(await leave({ status: 409, code: "meeting.stale" })).toMatchObject({
      line: MINUTES_EDITOR_COPY.saveBeaten,
      retry: undefined,
    });
    sayLateFailuresWith(null);
  });

  it("reports a failed post and keeps every word", async () => {
    state.post = vi.fn(async () => {
      throw { status: 500 };
    });
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Formal moves" }));
    await act(async () => {
      await ready(result).post();
    });
    expect(ready(result).failure?.kind).toBe("post");
    expect(ready(result).draft.content.tldr).toBe("Formal moves");
    // Typing again is the next try: autosave picks up after a failed post.
    act(() => ready(result).edit({ tldr: "Formal moves, again" }));
    expect(ready(result).failure).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS);
    });
    expect(state.update).toHaveBeenCalledTimes(2);
  });

  it("saves a new kind at once on the version it holds, keeping the words typed (#7897)", async () => {
    state.update = vi.fn(async ({ body }: { body: Record<string, unknown> }) =>
      minutes({
        updated_at: "2026-11-29T22:05:00.000Z",
        meeting_type: body.meeting_type as string,
        other_label: body.other_label as string | null,
      }),
    );
    const { result } = renderHook(() => useMinutesEditor("m1"));
    act(() => ready(result).edit({ tldr: "Still typing" }));
    let landed = false;
    await act(async () => {
      landed = await ready(result).saveType({
        meeting_type: "other",
        other_label: " Retreat ",
      });
    });
    expect(landed).toBe(true);
    const sent = state.update.mock.calls[0]?.[0];
    expect(sent.body).toEqual({
      expected_updated_at: "2026-11-29T22:00:00.000Z",
      meeting_type: "other",
      other_label: "Retreat",
    });
    expect(ready(result).draft.meeting_type).toBe("other");
    expect(ready(result).draft.content.tldr).toBe("Still typing");
    // The next save names the version the kind's save made.
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS);
    });
    expect(state.update.mock.calls[1]?.[0].body.expected_updated_at).toBe(
      "2026-11-29T22:05:00.000Z",
    );
    expect(state.update.mock.calls[1]?.[0].body.meeting_type).toBe("other");
  });

  it("offers no form for minutes the member may read but not change", () => {
    state.meeting = minutes({ status: "posted", can_edit: false });
    const { result } = renderHook(() => useMinutesEditor("m1"));
    expect(result.current.status).toBe("readOnly");
  });

  it("offers no form while the chapter is chat only, and opens where the minutes read (#8877)", () => {
    state.chatOnly = true;
    state.meeting = minutes({
      status: "draft",
      can_edit: false,
      created_by: "me",
    });
    const { result } = renderHook(() => useMinutesEditor("m1"));
    expect(result.current).toMatchObject({
      status: "readOnly",
      opens: { kind: "event", eventId: "e1" },
    });
  });

  it("never saves posted minutes by itself: they wait for Save, and Cancel puts them back", async () => {
    state.meeting = minutes({ status: "posted" });
    const { result } = renderHook(() => useMinutesEditor("m1"));
    expect(ready(result).isDraft).toBe(false);
    act(() => ready(result).edit({ tldr: "Changed" }));
    await act(async () => {
      vi.advanceTimersByTime(MINUTES_AUTOSAVE_MS * 3);
    });
    expect(state.update).not.toHaveBeenCalled();
    act(() => ready(result).revert());
    expect(ready(result).dirty).toBe(false);
    act(() => ready(result).edit({ tldr: "Changed again" }));
    await act(async () => {
      await ready(result).save();
    });
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(ready(result).dirty).toBe(false);
  });

  it("saves a draft's readers on its version, and a refusal leaves the words' save alone", async () => {
    state.update = vi.fn(async () =>
      minutes({ updated_at: "2026-11-29T22:07:00.000Z" }),
    );
    const { result } = renderHook(() => useMinutesEditor("m1"));
    let ok = false;
    await act(async () => {
      ok = await ready(result).saveReaders(["role:new"]);
    });
    expect(ok).toBe(true);
    expect(state.update).toHaveBeenCalledWith({
      id: "m1",
      body: {
        expected_updated_at: "2026-11-29T22:00:00.000Z",
        readers_added: ["role:new"],
      },
    });

    const refusal = Object.assign(new Error("nope"), { status: 400 });
    state.update.mockImplementation(async () => {
      throw refusal;
    });
    let thrown: unknown = null;
    await act(async () => {
      try {
        await ready(result).saveReaders(null);
      } catch (error) {
        thrown = error;
      }
    });
    expect(thrown).toBe(refusal);
    expect(ready(result).failure).toBeNull();
    expect(ready(result).stale).toBe(false);
  });

  describe("linking a meeting (#8302)", () => {
    const linked = (content: unknown = { ...EMPTY_MEETING_CONTENT }) =>
      minutes({
        event_id: "e9",
        event_name: "Exec board",
        meeting_type: "exec",
        updated_at: "2026-11-29T22:10:00.000Z",
        content,
      });
    beforeEach(() => {
      state.meeting = minutes({ event_id: null, meeting_type: "other" });
      state.link = vi.fn(async () => linked());
      state.unlink = vi.fn(async () =>
        minutes({
          event_id: null,
          meeting_type: "other",
          updated_at: "2026-11-29T22:11:00.000Z",
        }),
      );
    });

    it("keeps what was typed and saves it over the linked version", async () => {
      const { result } = renderHook(() => useMinutesEditor("m1"));
      act(() => ready(result).edit({ tldr: "Formal moves" }));
      await act(async () => {
        await ready(result).linkEvent({ event_id: "e9" });
      });
      expect(state.link).toHaveBeenCalledWith({
        id: "m1",
        body: { event_id: "e9" },
      });
      expect(ready(result).draft.content.tldr).toBe("Formal moves");
      expect(ready(result).draft.meeting_type).toBe("exec");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS);
      });
      expect(state.update.mock.calls[0]?.[0].body).toMatchObject({
        expected_updated_at: "2026-11-29T22:10:00.000Z",
        content: { tldr: "Formal moves" },
      });
    });

    it("keeps typing through Undo when the meeting's agenda had a Tabled item", async () => {
      const tabled = [
        {
          text: "Parking lot",
          first_meeting_id: null,
          first_start_time: null,
          times: 1,
          agenda_item_id: "a1",
        },
      ];
      state.link = vi.fn(async () =>
        linked({ ...EMPTY_MEETING_CONTENT, tabled }),
      );
      const { result } = renderHook(() => useMinutesEditor("m1"));
      await act(async () => {
        await ready(result).linkEvent({ event_id: "e9" });
      });
      expect(ready(result).draft.content.tabled).toHaveLength(1);
      act(() => ready(result).edit({ tldr: "Formal moves" }));
      await act(async () => {
        await ready(result).unlinkEvent();
      });
      expect(ready(result).draft.content).toMatchObject({
        tldr: "Formal moves",
        tabled: [],
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS);
      });
      expect(state.update.mock.calls[0]?.[0].body).toMatchObject({
        expected_updated_at: "2026-11-29T22:11:00.000Z",
        content: { tldr: "Formal moves" },
      });
    });

    it("leaves the next save to be refused when someone saved in between", async () => {
      state.link = vi.fn(async () =>
        linked({ ...EMPTY_MEETING_CONTENT, tldr: "Theirs" }),
      );
      const { result } = renderHook(() => useMinutesEditor("m1"));
      act(() => ready(result).edit({ tldr: "Mine" }));
      await act(async () => {
        await ready(result).linkEvent({ event_id: "e9" });
      });
      expect(ready(result).draft.content.tldr).toBe("Mine");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS);
      });
      expect(state.update.mock.calls[0]?.[0].body.expected_updated_at).toBe(
        "2026-11-29T22:00:00.000Z",
      );
    });

    it("throws a refusal, and saves again after it", async () => {
      state.link = vi.fn(async () => {
        throw new Error("no");
      });
      const { result } = renderHook(() => useMinutesEditor("m1"));
      await act(async () => {
        await expect(
          ready(result).linkEvent({ event_id: "e9" }),
        ).rejects.toThrow("no");
      });
      act(() => ready(result).edit({ tldr: "Still here" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MINUTES_AUTOSAVE_MS);
      });
      expect(state.update).toHaveBeenCalledTimes(1);
    });

    it("puts the type back on Undo", async () => {
      const { result } = renderHook(() => useMinutesEditor("m1"));
      await act(async () => {
        await ready(result).linkEvent({ event_id: "e9" });
        await ready(result).unlinkEvent();
      });
      expect(ready(result).draft.meeting_type).toBe("other");
      expect(ready(result).dirty).toBe(false);
    });
  });
});
