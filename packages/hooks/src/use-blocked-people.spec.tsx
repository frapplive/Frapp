import { act, renderHook, waitFor } from "@testing-library/react";
import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSuggestionServer } from "./suggestion-fixtures";
import { createHookWrapper } from "./test-utils";
import {
  useBlockedPeople,
  useUnblockPersonAsk,
  type BlockedPerson,
} from "./use-blocked-people";

const member = (user_id: string, display_name: string) => ({
  id: `member-${user_id}`,
  user_id,
  display_name,
});

const row = (user_id: string, name: string, chapter_name: string) => ({
  user_id,
  name,
  avatar_url: null,
  chapter_name,
  created_at: "2026-12-01T12:00:00.000Z",
});

function blocked({
  members = [] as ReturnType<typeof row>[],
  blocks = [] as { id: string; created_at: string }[],
  kind = "chapter",
}) {
  const server = fakeSuggestionServer({
    blocks,
    also: {
      "/v1/blocks": { people: members },
      "/v1/members/roster": [member("tess", "Tess Vaughn")],
      "/v1/chapters/current": { id: "chapter-1", name: "Northfield", kind },
    },
  });
  const { result } = renderHook(
    () => {
      const list = useBlockedPeople();
      const other: BlockedPerson | null =
        list.people.find((person) => person.from === "suggestions") ?? null;
      return { list, ask: useUnblockPersonAsk(other) };
    },
    {
      wrapper: createHookWrapper({
        client: server.client,
        chapterId: "chapter-1",
        userId: "me",
      }),
    },
  );
  return { server, result };
}

const TESS = row("tess", "Tess Vaughn", "Northfield");
const elsewhere = { id: "b1", created_at: "2026-12-01T12:00:00.000Z" };

describe("Settings' Blocked members (#8869)", () => {
  // A date is said without its year only in that year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names your chapter's, and says only when for another chapter's", async () => {
    const { result } = blocked({ members: [TESS], blocks: [elsewhere] });
    await waitFor(() => expect(result.current.list.status).toBe("ready"));
    await waitFor(() =>
      expect(result.current.list.people.map(({ name }) => name)).toEqual([
        "Tess Vaughn",
        WORDS.someoneBlocked,
      ]),
    );
    expect(result.current.list.people[1]).toMatchObject({
      when: expect.stringContaining("December 1"),
    });
  });

  it("says which chapter someone is in only when it isn't this one", async () => {
    const { result } = blocked({
      members: [TESS, row("kai", "Kai Brooks", "Westfield")],
    });
    await waitFor(() =>
      expect(result.current.list.people).toMatchObject([
        { name: "Kai Brooks", where: "Westfield" },
        { name: "Tess Vaughn", where: null },
      ]),
    );
  });

  it("says Today for a block made today", async () => {
    const { result } = blocked({
      blocks: [{ id: "b1", created_at: new Date().toISOString() }],
    });
    await waitFor(() => expect(result.current.list.people).toHaveLength(1));
    expect(result.current.list.people[0]).toMatchObject({ when: "Today" });
  });

  it("never asks a council's space for the board's blocks", async () => {
    const { server, result } = blocked({ members: [TESS], kind: "council" });
    await waitFor(() => expect(result.current.list.status).toBe("ready"));
    expect(server.reads("/v1/suggestions/blocks")).toHaveLength(0);
  });

  it("unblocks someone with no name by the block, not by who they are", async () => {
    const { server, result } = blocked({ blocks: [elsewhere] });
    await waitFor(() => expect(result.current.list.people).toHaveLength(1));
    expect(result.current.ask.title).toBe(WORDS.unblockTitle);
    await act(() => result.current.ask.run());
    expect(server.writes()).toMatchObject([
      { method: "DELETE", params: { path: { blockId: "b1" } } },
    ]);
    await waitFor(() => expect(result.current.list.people).toHaveLength(0));
  });
});
