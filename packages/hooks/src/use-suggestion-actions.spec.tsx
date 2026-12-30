import { act, renderHook, waitFor } from "@testing-library/react";
import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeSuggestionServer,
  suggestionCommentFixture,
  suggestionFixture,
} from "./suggestion-fixtures";
import type { SuggestionAction } from "./suggestions-board";
import { createHookWrapper } from "./test-utils";
import {
  useSuggestionActions,
  type SuggestionMenuRow,
} from "./use-suggestion-actions";

const tell = vi.fn();
const app = {
  copy: vi.fn(),
  openUrl: vi.fn(),
  onEdit: vi.fn(),
  onGone: vi.fn(),
  onMerged: vi.fn(),
};
beforeEach(() => {
  for (const mock of [tell, ...Object.values(app)]) mock.mockReset();
});

const comment = suggestionCommentFixture("c1", { body: "yes please" });
const card = suggestionFixture("1", { title: "Dark icons", thread: [comment] });

function menus(team = false) {
  const server = fakeSuggestionServer({
    team,
    suggestions: [card, suggestionFixture("2")],
  });
  const { result } = renderHook(
    () =>
      useSuggestionActions({
        team,
        origin: () => "https://app.example",
        tell,
        ...app,
      }),
    {
      wrapper: createHookWrapper({
        client: server.client,
        chapterId: "chapter-1",
      }),
    },
  );
  const press = (rows: SuggestionMenuRow[], action: SuggestionAction) =>
    act(() => {
      const row = rows.find(
        (each) => each !== "separator" && each.action === action,
      );
      if (!row || row === "separator") throw new Error(`No ${action} row`);
      row.onSelect();
    });
  return { server, result, press };
}

describe("the board's menus (#8869)", () => {
  it("copies a link the web app opens, and a comment's own words", () => {
    const { result, press } = menus();
    press(result.current.cardRows(card), "copyLink");
    expect(app.copy.mock.calls[0]?.slice(0, 2)).toEqual([
      "https://app.example/suggestions?suggestion=1",
      WORDS.linkCopied,
    ]);
    press(result.current.commentRows(card, comment), "copyText");
    expect(app.copy.mock.calls[1]?.[0]).toBe("yes please");
  });

  it("starts a GitHub issue with a link back and none of what a member wrote", () => {
    const { result, press } = menus(true);
    press(result.current.cardRows(card), "issue");
    const opened = decodeURIComponent(app.openUrl.mock.calls[0]?.[0]);
    expect(opened).toContain("/suggestions?suggestion=1");
    expect(opened).not.toContain("Dark icons");
    expect(opened).not.toContain("yes please");
  });

  it("asks before it deletes, blocks or removes, and does nothing till then", async () => {
    const { server, result, press } = menus();
    press(result.current.cardRows(card), "block");
    expect(result.current.ask).toMatchObject({
      open: true,
      title: WORDS.blockTitle,
    });
    expect(server.writes()).toHaveLength(0);
    act(() => result.current.ask.onClose());
    expect(result.current.ask.open).toBe(false);
    expect(server.writes()).toHaveLength(0);

    press(result.current.cardRows(card), "block");
    await act(() => result.current.ask.run());
    expect(app.onGone).toHaveBeenCalledWith("1");
  });

  it("marks one as building with no question", async () => {
    const { server, result, press } = menus(true);
    press(result.current.cardRows(card), "building");
    await waitFor(() => expect(server.row("1")?.state).toBe("building"));
    expect(result.current.ask.open).toBe(false);
  });

  it("asks before it marks one as built, which tells people", async () => {
    const { server, result, press } = menus(true);
    press(result.current.cardRows(card), "built");
    expect(result.current.ask).toMatchObject({
      open: true,
      title: WORDS.builtTitle,
    });
    expect(server.writes()).toHaveLength(0);
    await act(() => result.current.ask.run());
    expect(server.row("1")?.state).toBe("built");
    // It is still there to read.
    expect(app.onGone).not.toHaveBeenCalled();
  });

  it("merges in two steps: pick where, then say yes", async () => {
    const { result, press } = menus(true);
    press(result.current.cardRows(card), "merge");
    expect(result.current.merge.from?.id).toBe("1");
    act(() => result.current.merge.onPick({ id: "2", title: "Other" }));
    expect(result.current.merge.from).toBeNull();
    expect(result.current.ask).toMatchObject({
      open: true,
      title: WORDS.mergeConfirmTitle,
    });
    await act(() => result.current.ask.run());
    expect(app.onMerged).toHaveBeenCalledWith("1", "2");
  });

  it("sends a report, says it went to Frapp, and closes", async () => {
    const { server, result, press } = menus();
    press(result.current.commentRows(card, comment), "report");
    expect(result.current.report).toMatchObject({
      open: true,
      title: WORDS.reportComment,
    });
    const settle = vi.fn();
    act(() => result.current.report.onSend("spam", "", settle));
    await waitFor(() => expect(tell).toHaveBeenCalledWith(WORDS.reportSent));
    expect(settle.mock.calls).toEqual([[true]]);
    expect(server.writes()[0]?.body).toEqual({
      reason: "spam",
      comment_id: "c1",
    });
  });

  it("leaves a report open when it didn't go", async () => {
    const { server, result, press } = menus();
    press(result.current.cardRows(card), "report");
    server.refuse("POST /v1/suggestions/{id}/reports");
    const settle = vi.fn();
    act(() => result.current.report.onSend("spam", "", settle));
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    expect(tell.mock.calls[0]?.[1]).toBe("failed");
    expect(settle.mock.calls).toEqual([[false]]);
  });

  it("gives every row its own name for PostHog", () => {
    const { result } = menus(true);
    const tracks = result.current
      .cardRows(card)
      .flatMap((row) => (row === "separator" ? [] : [row.track]));
    expect(new Set(tracks).size).toBe(tracks.length);
    expect(tracks).toContain("Suggestion merge");
  });
});
