import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_ROW_MAX_AGE_MS, KEPT_ROW_MAX_CHARS } from "@repo/hooks/kept-rows";
import {
  SHELL_CACHE_ROOT,
  closeShellCache,
  pruneOtherMembers,
  reopenShellCache,
} from "./shell-cache-clear";
import {
  clearShellCache,
  readShellRows,
  SHELL_CACHE_PREFIX,
  shellIdentityFrom,
  writeShellRow,
} from "./shell-cache";
import {
  keepShellAnswers,
  ShellCacheSync,
  useShellCached,
  useShellIdentity,
} from "./shell-cache-sync";

const A = { authUserId: "auth-a", chapterId: "chapter-1" };
const ROSTER = [{ user_id: "u-1", display_name: "Winston", avatar_url: null }];

function ownKeys(): string[] {
  return Object.keys(localStorage).filter((k) =>
    k.startsWith(SHELL_CACHE_PREFIX),
  );
}

beforeEach(() => {
  localStorage.clear();
  reopenShellCache();
});
afterEach(() => localStorage.clear());

describe("shell cache rows", () => {
  it("reads back only the scope a row was written under", () => {
    writeShellRow(A, "roster", ROSTER);
    expect(readShellRows(A).get("roster")?.data).toEqual(ROSTER);
    expect(
      readShellRows({ authUserId: "auth-b", chapterId: "chapter-1" }).size,
    ).toBe(0);
  });

  it("deletes another member's and another chapter's rows on a read", () => {
    writeShellRow(A, "roster", ROSTER);
    writeShellRow({ ...A, chapterId: "chapter-2" }, "roster", ROSTER);
    writeShellRow({ ...A, authUserId: "auth-b" }, "roster", ROSTER);
    readShellRows(A);
    expect(ownKeys()).toEqual([`${SHELL_CACHE_PREFIX}auth-a|chapter-1|roster`]);
  });

  it("drops a row older than seven days, or one dated in the future", () => {
    const now = Date.now();
    writeShellRow(A, "roster", ROSTER, now - KEPT_ROW_MAX_AGE_MS - 1);
    writeShellRow(A, "events", [], now + 10 * 60_000);
    expect(readShellRows(A, now).size).toBe(0);
    expect(ownKeys()).toEqual([]);
  });

  it("keeps no row over the size cap", () => {
    writeShellRow(A, "events", "x".repeat(KEPT_ROW_MAX_CHARS));
    expect(ownKeys()).toEqual([]);
  });

  it("drops a row it can't parse", () => {
    localStorage.setItem(`${SHELL_CACHE_PREFIX}auth-a|chapter-1|roster`, "{");
    expect(readShellRows(A).size).toBe(0);
    expect(ownKeys()).toEqual([]);
  });

  it("drops a row another build wrote, unread", () => {
    localStorage.setItem(
      `${SHELL_CACHE_PREFIX}auth-a|chapter-1|events`,
      JSON.stringify({ at: Date.now(), build: "an-older-deploy", data: [] }),
    );
    expect(readShellRows(A).size).toBe(0);
    expect(ownKeys()).toEqual([]);
  });

  it("clears and prunes another version's rows too", () => {
    const older = `${SHELL_CACHE_ROOT}v0|auth-a|chapter-1|roster`;
    localStorage.setItem(older, "{}");
    pruneOtherMembers("auth-a");
    expect(localStorage.getItem(older)).toBe(null);
    localStorage.setItem(older, "{}");
    clearShellCache();
    expect(localStorage.getItem(older)).toBe(null);
  });

  it("clears every row and leaves other storage alone", () => {
    writeShellRow(A, "roster", ROSTER);
    writeShellRow({ ...A, authUserId: "auth-b" }, "roster", ROSTER);
    localStorage.setItem("frapp.nav.collapsed", "1");
    clearShellCache();
    expect(ownKeys()).toEqual([]);
    expect(localStorage.getItem("frapp.nav.collapsed")).toBe("1");
  });

  it("keeps only the name and photo of the member's own record", () => {
    expect(
      shellIdentityFrom({
        id: "u-me",
        display_name: " Paul Carlson ",
        avatar_url: "https://x/a.png",
        email: "p@example.test",
        phone: "+15555550100",
      }),
    ).toEqual({ display_name: "Paul Carlson", avatar_url: "https://x/a.png" });
    expect(shellIdentityFrom({ display_name: " ", avatar_url: null })).toBe(
      null,
    );
  });
});

describe("keeping and offering (#5049)", () => {
  it("keeps a fetched answer for this chapter, and never a manual write", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);

    await client.fetchQuery({
      queryKey: ["members", "chapter-1", "roster"],
      queryFn: () => ROSTER,
    });
    await client.fetchQuery({
      queryKey: ["user", "me"],
      queryFn: () => ({ display_name: "Paul", email: "p@example.test" }),
    });
    await client.fetchQuery({
      queryKey: ["chapters", "current", "chapter-1"],
      queryFn: () => ({
        name: "Beta Theta Omega",
        logo_url: null,
        subscription_status: "past_due",
        past_due_since: "2026-11-01",
      }),
    });
    // Another chapter's key, an optimistic write, and a key not kept.
    await client.fetchQuery({
      queryKey: ["members", "chapter-2", "roster"],
      queryFn: () => ROSTER,
    });
    client.setQueryData(["events", "chapter-1"], [{ id: "optimistic" }]);
    await client.fetchQuery({ queryKey: ["settings"], queryFn: () => ({}) });
    stop();

    const rows = readShellRows(A);
    expect([...rows.keys()].sort()).toEqual(["chapter", "me", "roster"]);
    expect(rows.get("me")?.data).toEqual({
      display_name: "Paul",
      avatar_url: null,
    });
    // The chapter head only: no billing state on disk.
    expect(rows.get("chapter")?.data).toEqual({
      name: "Beta Theta Omega",
      logo_url: null,
      branding: null,
      enabled_modules: null,
    });
  });

  it("keeps an event only as the list draws it: no notes, agenda or check-in zone", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);
    await client.fetchQuery({
      queryKey: ["events", "chapter-1"],
      queryFn: () => [
        {
          id: "e-1",
          name: "Chapter",
          start_time: "2026-12-01T00:00:00Z",
          end_time: "2026-12-01T01:00:00Z",
          required_role_ids: ["r-1"],
          notes: "Tabled: a motion about a brother",
          agenda: [{ title: "Discipline" }],
          description: "Private",
          attachments: [{ url: "https://x/doc" }],
          check_in_zone: { lat: 1, lng: 2 },
        },
      ],
    });
    stop();
    expect(readShellRows(A).get("events")?.data).toEqual([
      {
        id: "e-1",
        name: "Chapter",
        start_time: "2026-12-01T00:00:00Z",
        end_time: "2026-12-01T01:00:00Z",
        required_role_ids: ["r-1"],
      },
    ]);
  });

  it("keeps Activity as the member's own lists: no chat text, nobody else's words (#6131)", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);
    const task = { id: "t-1", title: "Book the venue" };
    await client.fetchQuery({
      queryKey: ["activity", "chapter-1"],
      queryFn: () => ({
        needs_you: {
          tasks: [task],
          task_confirmations: [task],
          task_extensions: [{ id: "x-1", reason: "My grandmother is ill" }],
          hours_approvals: [{ id: "h-1", description: "Therapy volunteering" }],
          polls: [{ question: "Q?", message: { body: "A DM's text" } }],
          cards: [{ title: "Sign-up" }],
          // A field the answer gains later isn't kept until someone says so.
          something_new: ["kept by nobody"],
        },
        coming_up: [{ id: "e-1", name: "Chapter" }],
        links: [{ url: "https://dm.example/private", title: "From a DM" }],
        reminders: [{ id: "r-1", preview: "Remind me about this DM" }],
        minutes: { to_write: [], drafts: [], taking_notes: [] },
        made_by_you: {
          polls: [{ question: "Mine?", message: { body: "text" } }],
          tasks: [task],
          task_items: [],
          task_items_total: 0,
          events: [],
        },
        needs_you_count: 3,
        unavailable: ["links"],
        week: { start: "s", end: "e" },
        unread_since: null,
        something_new: "kept by nobody",
      }),
    });
    stop();
    const kept = readShellRows(A).get("activity")?.data;
    expect(kept).toEqual({
      needs_you: {
        tasks: [task],
        task_confirmations: [task],
        task_extensions: [],
        hours_approvals: [],
        polls: [],
        cards: [],
      },
      coming_up: [{ id: "e-1", name: "Chapter" }],
      links: [],
      reminders: [],
      minutes: { to_write: [], drafts: [], taking_notes: [] },
      made_by_you: {
        polls: [],
        tasks: [task],
        task_items: [],
        task_items_total: 0,
        events: [],
      },
      needs_you_count: 3,
      unavailable: ["links"],
      week: { start: "s", end: "e" },
      unread_since: null,
    });
    const stored = Object.values(localStorage).join("");
    for (const text of ["DM", "grandmother", "Therapy", "Sign-up", "nobody"]) {
      expect(stored).not.toContain(text);
    }
  });

  it("keeps no Activity row for an answer that isn't the read's shape", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);
    await client.fetchQuery({
      queryKey: ["activity", "chapter-1"],
      queryFn: () => ({ needs_you: null }),
    });
    stop();
    expect(readShellRows(A).has("activity")).toBe(false);
  });

  it("doesn't write an unchanged answer again on a refetch", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);
    const fetchRoster = () =>
      client.fetchQuery({
        queryKey: ["members", "chapter-1", "roster"],
        queryFn: () => ROSTER.map((row) => ({ ...row })),
        staleTime: 0,
      });
    await fetchRoster();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await fetchRoster();
    stop();
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it("drops an answer from a query no longer in the cache", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, A);
    const cache = client.getQueryCache();
    const query = cache.build(client, {
      queryKey: ["members", "chapter-1", "roster"],
      queryFn: () => Promise.resolve(ROSTER),
    });
    // An identity change cleared the cache; the read still answers.
    cache.remove(query);
    await query.fetch();
    stop();
    expect(readShellRows(A).size).toBe(0);
  });

  it("writes nothing once sign-out has closed the store, until a scope starts", () => {
    closeShellCache();
    writeShellRow(A, "roster", ROSTER);
    expect(ownKeys()).toEqual([]);
    reopenShellCache();
    writeShellRow(A, "roster", ROSTER);
    expect(ownKeys()).toHaveLength(1);
  });

  it("deletes every other member's rows once the member is known", () => {
    writeShellRow(A, "roster", ROSTER);
    writeShellRow({ ...A, chapterId: "chapter-2" }, "roster", ROSTER);
    writeShellRow(
      { authUserId: "auth-b", chapterId: "chapter-9" },
      "roster",
      ROSTER,
    );
    pruneOtherMembers("auth-a");
    expect(ownKeys().sort()).toEqual([
      `${SHELL_CACHE_PREFIX}auth-a|chapter-1|roster`,
      `${SHELL_CACHE_PREFIX}auth-a|chapter-2|roster`,
    ]);
  });

  it("offers this scope's rows, never the query cache, and disowns them when the scope moves", async () => {
    writeShellRow(A, "me", { display_name: "Paul", avatar_url: null });
    writeShellRow(A, "events", [{ id: "e-1" }]);
    const client = new QueryClient();
    function Probe() {
      const me = useShellIdentity();
      const events = useShellCached<unknown[]>("events");
      return (
        <span data-testid="probe">
          {me?.display_name ?? "none"}|{events?.length ?? 0}
        </span>
      );
    }
    const tree = (authUserId: string | null) => (
      <QueryClientProvider client={client}>
        <ShellCacheSync authUserId={authUserId} chapterId="chapter-1">
          <Probe />
        </ShellCacheSync>
      </QueryClientProvider>
    );
    const { rerender } = render(tree("auth-a"));
    await waitFor(() =>
      expect(screen.getByTestId("probe").textContent).toBe("Paul|1"),
    );
    expect(client.getQueryData(["events", "chapter-1"])).toBeUndefined();
    expect(client.getQueryData(["user", "me"])).toBeUndefined();

    // Another account in this tab: the first render under it shows none of A's.
    rerender(tree("auth-b"));
    expect(screen.getByTestId("probe").textContent).toBe("none|0");
  });
});
