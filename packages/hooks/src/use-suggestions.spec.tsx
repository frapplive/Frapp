import { act, renderHook, waitFor } from "@testing-library/react";
import {
  SUGGESTION_COMMENT_MAX,
  SUGGESTION_WORDS as WORDS,
  type SuggestionView,
} from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  fakeSuggestionServer,
  suggestionCommentFixture,
  suggestionFixture,
  suggestionPersonFixture,
  suggestionRefusal,
  SUGGESTION_VIEWER,
} from "./suggestion-fixtures";
import { createHookWrapper } from "./test-utils";
import { sayLateFailuresWith } from "./use-failure-line";
import { useCurrentUser } from "./use-user";
import {
  useReportSuggestion,
  useSetSuggestionState,
  useSuggestion,
  useSuggestionAsk,
  useSuggestionBoard,
  useSuggestionComment,
  useSuggestionForm,
  useSuggestionMatches,
  useSuggestionUpvote,
  type SuggestionAsk,
} from "./use-suggestions";

type Server = ReturnType<typeof fakeSuggestionServer>;

function show<Result, Props>(
  server: Server,
  hook: (props: Props) => Result,
  initialProps: Props,
) {
  return renderHook(hook, {
    initialProps,
    wrapper: createHookWrapper({
      client: server.client,
      chapterId: "chapter-1",
      userId: "me",
    }),
  });
}

const tell = vi.fn();
const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);

beforeEach(() => {
  tell.mockReset();
  dropAllKeptDrafts();
});

describe("the board's list (#8869)", () => {
  const board = (server: Server, chosen: SuggestionView | null = null) =>
    show(
      server,
      (props: { chosen: SuggestionView | null; typed: string }) =>
        useSuggestionBoard(props.chosen, props.typed),
      { chosen, typed: "" },
    );

  it("opens a member on Top, and picking Top reads nothing more", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1")],
    });
    const { result, rerender } = board(server);
    await waitFor(() => expect(ids(result.current.items)).toEqual(["1"]));
    expect(result.current).toMatchObject({ view: "top", team: false });
    rerender({ chosen: "top", typed: "" });
    expect(result.current.turning).toBe(false);
    expect(server.reads()).toHaveLength(1);
  });

  it("opens Frapp's team on Unanswered, and says how many", async () => {
    const server = fakeSuggestionServer({
      team: true,
      suggestions: [
        suggestionFixture("1"),
        suggestionFixture("2", { answered: true }),
      ],
    });
    const { result } = board(server);
    await waitFor(() => expect(result.current.view).toBe("unanswered"));
    expect(ids(result.current.items)).toEqual(["1"]);
    expect(result.current.views[0]).toMatchObject({ count: 1 });
  });

  it("puts a member with a link to Unanswered on Top", async () => {
    const { result } = board(
      fakeSuggestionServer({ suggestions: [suggestionFixture("1")] }),
      "unanswered",
    );
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.view).toBe("top");
    expect(result.current.views.map(({ value }) => value)).not.toContain(
      "unanswered",
    );
  });

  it("holds the last view's rows, and says so, while another is read", async () => {
    const server = fakeSuggestionServer({
      suggestions: [
        suggestionFixture("1"),
        suggestionFixture("2", { mine: true }),
      ],
    });
    const { result, rerender } = board(server);
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    const letGo = server.hold("GET /v1/suggestions");
    rerender({ chosen: "yours", typed: "" });
    expect(result.current).toMatchObject({ view: "yours", turning: true });
    expect(result.current.items).toHaveLength(2);
    act(letGo);
    await waitFor(() => expect(ids(result.current.items)).toEqual(["2"]));
    expect(result.current.turning).toBe(false);
  });

  it("looks through every suggestion in a search, whatever the view", async () => {
    const server = fakeSuggestionServer({
      suggestions: [
        suggestionFixture("1", { title: "Dark icons" }),
        suggestionFixture("2", { title: "Carpool list", state: "built" }),
      ],
    });
    const { result, rerender } = board(server, "yours");
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
    rerender({ chosen: "yours", typed: "  carpool " });
    await waitFor(() => expect(ids(result.current.items)).toEqual(["2"]));
    expect(result.current.query).toBe("carpool");
    expect(server.reads().at(-1)?.params?.query).toEqual({ q: "carpool" });
  });

  it("shows a row two pages both held only once", async () => {
    const server = fakeSuggestionServer({
      pageSize: 2,
      suggestions: ["1", "2", "2", "3"].map((id) => suggestionFixture(id)),
    });
    const { result } = board(server);
    await waitFor(() => expect(result.current.read.hasNextPage).toBe(true));
    await act(() => result.current.read.fetchNextPage());
    await waitFor(() =>
      expect(ids(result.current.items)).toEqual(["1", "2", "3"]),
    );
    expect(result.current.read.hasNextPage).toBe(false);
  });
});

describe("one suggestion", () => {
  it("shows what the list holds while it is on its way", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { title: "Dark icons" })],
    });
    const { result, rerender } = show(
      server,
      ({ id }: { id: string | null }) => ({
        board: useSuggestionBoard(null, ""),
        one: useSuggestion(id),
      }),
      { id: null as string | null },
    );
    await waitFor(() => expect(result.current.board.items).toHaveLength(1));
    const letGo = server.hold("GET /v1/suggestions/{id}");
    rerender({ id: "1" });
    expect(result.current.one).toMatchObject({
      suggestion: null,
      card: { title: "Dark icons" },
    });
    act(letGo);
    await waitFor(() => expect(result.current.one.suggestion).not.toBeNull());
  });

  it("says one that isn't there is gone", async () => {
    const server = fakeSuggestionServer();
    const { result } = show(server, () => useSuggestion("nope"), null);
    await waitFor(() => expect(result.current.gone).toBe(true));
  });

  it("follows a link to a merged one to where it went", async () => {
    const server = fakeSuggestionServer();
    const into = suggestionFixture("into");
    server.client.GET = () =>
      Promise.resolve({ data: into, response: new Response() });
    const { result } = show(server, () => useSuggestion("merged"), null);
    await waitFor(() => expect(result.current.movedTo).toBe("into"));
  });
});

describe("an upvote", () => {
  const upvoting = (server: Server) =>
    show(
      server,
      () => ({
        // Your own name, which goes first among your chapter's.
        user: useCurrentUser(),
        board: useSuggestionBoard(null, ""),
        one: useSuggestion("1"),
        press: useSuggestionUpvote(tell),
      }),
      null,
    );
  const ready = async (server: Server) => {
    const view = upvoting(server);
    await waitFor(() => {
      expect(view.result.current.user.data).toBeDefined();
      expect(view.result.current.board.items).toHaveLength(1);
      expect(view.result.current.one.suggestion).not.toBeNull();
    });
    return view.result;
  };

  it("shows at once, on the row and on its own page", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { upvotes: 3 })],
    });
    const result = await ready(server);
    const letGo = server.hold("PUT /v1/suggestions/{id}/upvote");
    act(() => result.current.press(result.current.board.items[0]!));
    await waitFor(() =>
      expect(result.current.board.items[0]).toMatchObject({
        upvoted: true,
        upvotes: 4,
        own_chapter_upvoters: [{ user_id: SUGGESTION_VIEWER.user_id }],
      }),
    );
    expect(result.current.one.card).toMatchObject({ upvotes: 4 });
    act(letGo);
    await waitFor(() => expect(server.row("1")?.upvoted).toBe(true));
    expect(result.current.board.items[0]).toMatchObject({ upvotes: 4 });
  });

  it("is put back when it wasn't saved, says so, and can be tried again", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { upvotes: 3 })],
    });
    const result = await ready(server);
    server.refuse("PUT /v1/suggestions/{id}/upvote");
    act(() => result.current.press(result.current.board.items[0]!));
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    expect(result.current.board.items[0]).toMatchObject({
      upvoted: false,
      upvotes: 3,
    });
    const [said, kind, again] = tell.mock.calls[0]!;
    expect(said).toContain(WORDS.upvoteFailed);
    expect(kind).toBe("failed");
    act(() => again());
    await waitFor(() => expect(server.row("1")?.upvoted).toBe(true));
  });

  it("is put back on its own row while another row's is still on its way", async () => {
    const server = fakeSuggestionServer({
      suggestions: ["1", "2"].map((id) =>
        suggestionFixture(id, { upvotes: 3 }),
      ),
    });
    const { result } = upvoting(server);
    await waitFor(() => expect(result.current.board.items).toHaveLength(2));
    const letGo = server.hold("PUT /v1/suggestions/{id}/upvote");
    server.refuse("PUT /v1/suggestions/{id}/upvote");
    act(() => result.current.press({ id: "1", upvoted: false }));
    act(() => result.current.press({ id: "2", upvoted: false }));
    act(letGo);
    await waitFor(() => expect(server.row("2")?.upvoted).toBe(true));
    expect(result.current.board.items).toMatchObject([
      { id: "1", upvoted: false, upvotes: 3 },
      { id: "2", upvoted: true, upvotes: 4 },
    ]);
  });

  it("ends as the last of several presses left it", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { upvotes: 3 })],
    });
    const result = await ready(server);
    const letGo = server.hold("PUT /v1/suggestions/{id}/upvote");
    act(() => result.current.press({ id: "1", upvoted: false }));
    act(() => result.current.press({ id: "1", upvoted: true }));
    act(letGo);
    await waitFor(() => expect(server.writes()).toHaveLength(2));
    await waitFor(() => expect(server.row("1")?.upvoted).toBe(false));
    expect(result.current.board.items[0]).toMatchObject({
      upvoted: false,
      upvotes: 3,
    });
  });
});

describe("posting and editing", () => {
  const form = (
    server: Server,
    editing: Parameters<typeof useSuggestionForm>[0]["editing"] = null,
  ) => {
    const onSaved = vi.fn();
    const view = show(
      server,
      () => useSuggestionForm({ editing, onSaved }),
      null,
    );
    return { ...view, onSaved };
  };

  it("needs a title, and posts it tidied", async () => {
    const server = fakeSuggestionServer();
    const { result, onSaved } = form(server);
    expect(result.current.unmet).toBe(WORDS.titleNeeded);
    act(() => result.current.submit());
    expect(server.writes()).toHaveLength(0);
    act(() => result.current.set({ title: "  Dark   icons ", details: "  " }));
    act(() => result.current.submit());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("made-1"));
    expect(server.writes()).toMatchObject([
      { method: "POST", body: { title: "Dark icons", details: null } },
    ]);
  });

  it("keeps what was typed when the post fails", async () => {
    const server = fakeSuggestionServer();
    const { result, onSaved } = form(server);
    act(() => result.current.set({ title: "Dark icons" }));
    server.refuse("POST /v1/suggestions");
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.failure).not.toBeNull());
    expect(result.current.draft.title).toBe("Dark icons");
    expect(onSaved).not.toHaveBeenCalled();
    act(() => result.current.set({ details: "on the phone" }));
    expect(result.current.failure).toBeNull();
  });

  it("says a post that failed once the form has gone, and leads nowhere when it lands", async () => {
    const errorToast = vi.fn<
      (said: { line: string; retry?: () => void }) => number
    >(() => 1);
    sayLateFailuresWith({ errorToast, dismissToast: vi.fn(() => true) });
    const server = fakeSuggestionServer();
    const { result, onSaved, unmount } = form(server);
    act(() => result.current.set({ title: "Dark icons" }));
    server.refuse("POST /v1/suggestions");
    act(() => result.current.submit());
    unmount();
    await waitFor(() => expect(errorToast).toHaveBeenCalledOnce());
    sayLateFailuresWith(null);
    expect(errorToast.mock.calls[0]![0].line).toContain(WORDS.postFailed);
    expect(form(server).result.current.draft.title).toBe("Dark icons");

    const second = form(server);
    act(() => second.result.current.submit());
    second.unmount();
    await waitFor(() => expect(server.writes()).toHaveLength(2));
    await act(async () => {});
    expect(onSaved).not.toHaveBeenCalled();
    expect(second.onSaved).not.toHaveBeenCalled();
  });

  it("opens an edit as it stands, and saving no change sends nothing", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { mine: true, title: "Icons" })],
    });
    const { result, onSaved } = form(server, server.row("1"));
    expect(result.current.draft).toEqual({ title: "Icons", details: "" });
    act(() => result.current.submit());
    expect(onSaved).toHaveBeenCalledWith("1");
    expect(server.writes()).toHaveLength(0);
  });

  it("comes back with what you left half typed", () => {
    const server = fakeSuggestionServer();
    const first = form(server);
    act(() => first.result.current.set({ title: "Half a tho" }));
    first.unmount();
    expect(form(server).result.current.draft.title).toBe("Half a tho");
  });

  it("looks for the same idea only once there is enough to go on", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1", { title: "Dark icons" })],
      matches: ["1"],
    });
    const { result, rerender } = show(
      server,
      ({ title }: { title: string }) => useSuggestionMatches(title),
      { title: "Dar" },
    );
    rerender({ title: "Dark icon" });
    await waitFor(() => expect(ids(result.current)).toEqual(["1"]));
    expect(server.reads("/v1/suggestions/matches")).toHaveLength(1);
    rerender({ title: "" });
    await waitFor(() => expect(result.current).toEqual([]));
  });
});

describe("a comment", () => {
  const box = (server: Server, asFrapp = false) =>
    show(
      server,
      () => ({
        one: useSuggestion("1"),
        box: useSuggestionComment({ id: "1", asFrapp, tell }),
      }),
      null,
    ).result;

  it("goes up under the suggestion and empties the box", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1")],
    });
    const result = box(server);
    await waitFor(() => expect(result.current.one.suggestion).not.toBeNull());
    act(() => result.current.box.setText("  yes please  "));
    act(() => result.current.box.send());
    await waitFor(() =>
      expect(result.current.one.suggestion?.thread).toHaveLength(1),
    );
    expect(result.current.box.text).toBe("");
    expect(server.writes()).toMatchObject([
      { path: "/v1/suggestions/{id}/comments", body: { body: "yes please" } },
    ]);
  });

  it("leaves what was typed while it was on its way", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1")],
    });
    const result = box(server);
    await waitFor(() => expect(result.current.one.suggestion).not.toBeNull());
    const letGo = server.hold("POST /v1/suggestions/{id}/comments");
    act(() => result.current.box.setText("yes please"));
    act(() => result.current.box.send());
    act(() => result.current.box.setText("yes please and on the phone"));
    act(letGo);
    await waitFor(() =>
      expect(result.current.one.suggestion?.thread).toHaveLength(1),
    );
    expect(result.current.box.text).toBe("and on the phone");
  });

  it("stays in the box when it wasn't posted", async () => {
    const server = fakeSuggestionServer({
      suggestions: [suggestionFixture("1")],
    });
    const result = box(server);
    act(() => result.current.box.setText("yes please"));
    server.refuse("POST /v1/suggestions/{id}/comments");
    act(() => result.current.box.send());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    expect(result.current.box.text).toBe("yes please");
  });

  it("can't be sent empty or too long", () => {
    const result = box(
      fakeSuggestionServer({ suggestions: [suggestionFixture("1")] }),
    );
    expect(result.current.box.reason).toBe(WORDS.commentNeeded);
    act(() =>
      result.current.box.setText("a".repeat(SUGGESTION_COMMENT_MAX + 1)),
    );
    expect(result.current.box.reason).toBe(WORDS.commentLong);
  });

  it("is Frapp's answer for its team", async () => {
    const server = fakeSuggestionServer({
      team: true,
      suggestions: [suggestionFixture("1")],
    });
    const result = box(server, true);
    act(() => result.current.box.setText("on it"));
    act(() => result.current.box.send());
    await waitFor(() => expect(server.row("1")?.answered).toBe(true));
    expect(server.writes()[0]?.path).toBe("/v1/suggestions/{id}/team/answers");
  });
});

describe("what a menu asks first", () => {
  const devin = suggestionPersonFixture("devin", "Devin Okafor");
  const asking = (server: Server, ask: SuggestionAsk) => {
    const onGone = vi.fn();
    const onMerged = vi.fn();
    const { result } = show(
      server,
      () => ({
        board: useSuggestionBoard("top", ""),
        ask: useSuggestionAsk(ask, { onGone, onMerged }),
      }),
      null,
    );
    return { result, onGone, onMerged };
  };
  const server = (team = false) =>
    fakeSuggestionServer({
      team,
      suggestions: [
        suggestionFixture("1", {
          thread: [suggestionCommentFixture("c1", { mine: true })],
        }),
        suggestionFixture("2", { title: "Dark icons" }),
      ],
    });

  it.each([
    ["delete", "/v1/suggestions/{id}", WORDS.deleteTitle],
    ["remove", "/v1/suggestions/{id}/team", WORDS.removeTitle],
  ] as const)("%s takes the row away", async (of, path, title) => {
    const fake = server(of === "remove");
    const { result, onGone } = asking(fake, { of, id: "1" });
    await waitFor(() => expect(result.current.board.items).toHaveLength(2));
    expect(result.current.ask).toMatchObject({ title, danger: true });
    await act(() => result.current.ask.run());
    expect(onGone).toHaveBeenCalledOnce();
    expect(fake.writes()).toMatchObject([{ method: "DELETE", path }]);
    await waitFor(() => expect(ids(result.current.board.items)).toEqual(["2"]));
  });

  it("deleting a comment leaves the suggestion where it is", async () => {
    const fake = server();
    const { result, onGone } = asking(fake, {
      of: "deleteComment",
      id: "1",
      commentId: "c1",
    });
    expect(result.current.ask.title).toBe(WORDS.deleteCommentTitle);
    await act(() => result.current.ask.run());
    expect(fake.row("1")?.thread).toEqual([]);
    expect(onGone).not.toHaveBeenCalled();
  });

  it("merging names where it goes, then opens it", async () => {
    const fake = server(true);
    const { result, onMerged } = asking(fake, {
      of: "merge",
      id: "1",
      into: { id: "2", title: "Dark icons" },
    });
    expect(result.current.ask.line).toContain('"Dark icons"');
    await act(() => result.current.ask.run());
    expect(onMerged).toHaveBeenCalledWith("2");
    expect(fake.writes()[0]?.body).toEqual({ into_id: "2" });
  });

  it("blocks whoever wrote it, by the suggestion or by their comment", async () => {
    const fake = server();
    const whole = asking(fake, {
      of: "block",
      target: { id: "1", commentId: null },
      author: null,
    });
    await act(() => whole.result.current.ask.run());
    expect(whole.onGone).toHaveBeenCalledOnce();
    const comment = asking(fake, {
      of: "block",
      target: { id: "2", commentId: "c9" },
      author: devin,
    });
    await act(() => comment.result.current.ask.run());
    expect(comment.onGone).not.toHaveBeenCalled();
    expect(fake.writes().map(({ body }) => body)).toEqual([
      {},
      { comment_id: "c9" },
    ]);
  });

  it("passes a refusal on", async () => {
    const fake = server();
    const { result, onGone } = asking(fake, { of: "delete", id: "1" });
    fake.refuse("DELETE /v1/suggestions/{id}");
    await expect(result.current.ask.run()).rejects.toBeDefined();
    expect(onGone).not.toHaveBeenCalled();
  });
});

describe("the team's states, and a report", () => {
  it("changes the state everywhere it shows, and says when it couldn't", async () => {
    const server = fakeSuggestionServer({
      team: true,
      suggestions: [suggestionFixture("1")],
    });
    const { result } = show(
      server,
      () => ({
        one: useSuggestion("1"),
        set: useSetSuggestionState(tell),
      }),
      null,
    );
    await waitFor(() => expect(result.current.one.suggestion).not.toBeNull());
    act(() => result.current.set({ id: "1", state: "building" }));
    await waitFor(() =>
      expect(result.current.one.suggestion?.state).toBe("building"),
    );
    server.refuse(
      "PATCH /v1/suggestions/{id}/team/state",
      suggestionRefusal(403),
    );
    act(() => result.current.set({ id: "1", state: "built" }));
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    expect(result.current.one.suggestion?.state).toBe("building");
  });

  it("sends a report's reason, and its details only when there are some", async () => {
    const server = fakeSuggestionServer();
    const { result } = show(server, () => useReportSuggestion(), null);
    await act(() =>
      result.current.mutateAsync({
        target: { id: "1", commentId: null },
        reason: "spam",
        details: "  ",
      }),
    );
    await act(() =>
      result.current.mutateAsync({
        target: { id: "1", commentId: "c1" },
        reason: "spam",
        details: " an ad ",
      }),
    );
    expect(server.writes().map(({ body }) => body)).toEqual([
      { reason: "spam" },
      { reason: "spam", details: "an ad", comment_id: "c1" },
    ]);
  });
});
