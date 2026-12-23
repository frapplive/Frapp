import { act, renderHook, waitFor } from "@testing-library/react";
import { BLOCKED_MEMBERS_SCOPE } from "@repo/chat-core/block-copy";
import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { describe, expect, it } from "vitest";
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

function blocked({
  members = [] as string[],
  blocks = [] as { id: string; created_at: string }[],
  kind = "chapter",
}) {
  const server = fakeSuggestionServer({
    blocks,
    also: {
      "/v1/chat/blocks": { blocked_user_ids: members },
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

const elsewhere = { id: "b1", created_at: "2026-12-01T17:00:00.000Z" };

describe("Settings' Blocked members (#8869)", () => {
  it("names your chapter's, and says only when for another chapter's", async () => {
    const { result } = blocked({ members: ["tess"], blocks: [elsewhere] });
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
    expect(result.current.list.scope).toBe(WORDS.blocksScope);
  });

  it("keeps the usual line when everyone on it is in your chapter", async () => {
    const { result } = blocked({ members: ["tess"] });
    await waitFor(() => expect(result.current.list.status).toBe("ready"));
    expect(result.current.list.scope).toBe(BLOCKED_MEMBERS_SCOPE);
  });

  it("says nothing about your chapter's members when none is on it", async () => {
    const { result } = blocked({
      blocks: [{ id: "b1", created_at: new Date().toISOString() }],
    });
    await waitFor(() => expect(result.current.list.people).toHaveLength(1));
    expect(result.current.list.people[0]).toMatchObject({ when: "Today" });
    expect(result.current.list.scope).toBeNull();
  });

  it("never asks a council's space for the board's blocks", async () => {
    const { server, result } = blocked({ members: ["tess"], kind: "council" });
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
