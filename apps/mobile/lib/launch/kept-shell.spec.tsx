/** @vitest-environment jsdom */
/**
 * #6061 step 4 (the phone's half): a cold launch names people and draws the
 * Calendar from the roster and events this phone last read, only for the
 * signed-in member's own chapter, and never puts them in the query cache.
 */
import type { ReactNode } from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createFrappClient } from "@repo/api-sdk";
import {
  FrappClientProvider,
  eventsQueryKey,
  rosterQueryKey,
  useMemberDisplayNames,
} from "@repo/hooks";
import { useKeptShell } from "@repo/hooks/kept-shell";
import { KEPT_ROW_MAX_AGE_MS, KEPT_ROW_SHAPE } from "@repo/hooks/kept-rows";
import { taskKeys } from "@repo/hooks/use-tasks";

const session = vi.hoisted(() => ({
  value: {
    status: "authenticated" as string,
    userId: "auth-1" as string | null,
    chapterId: "chapter-1" as string | null,
    isChapterResolving: false,
  },
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => session.value,
}));
vi.mock("@/lib/session-store", () => ({
  sessionStore: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

import {
  firstPaintGeneration,
  firstPaintKey,
  forgetFirstPaint,
} from "./first-paint-cache";
import {
  forgetKeptShell,
  writeKeptShellRow,
  keepShellAnswers,
  readKeptShell,
  type KeptShellScope,
} from "./kept-shell";
import {
  KeptShellProvider,
  useKeptCopy,
  useKeptShellRuntime,
} from "./kept-shell-provider";

const store = new Map<string, string>();
const storage = vi.mocked(AsyncStorage) as unknown as Record<
  "getItem" | "setItem" | "removeItem" | "getAllKeys" | "multiGet",
  ReturnType<typeof vi.fn>
>;

const SCOPE: KeptShellScope = {
  authUserId: "auth-1",
  chapterId: "chapter-1",
};

const SAM = { user_id: "u-sam", display_name: "Sam Lee" };

function put(
  part: "roster" | "events" | "tasks" | "home",
  data: unknown,
  { user = "auth-1", chapter = "chapter-1", at = Date.now() - 60_000 } = {},
  shape = KEPT_ROW_SHAPE,
) {
  store.set(
    firstPaintKey(user, chapter, part),
    JSON.stringify({ at, shape, data }),
  );
}

function stored(
  part: "roster" | "events" | "tasks" | "home",
  user = "auth-1",
  chapter = "chapter-1",
) {
  const raw = store.get(firstPaintKey(user, chapter, part));
  return raw ? (JSON.parse(raw) as { data: unknown; shape: number }) : null;
}

async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Runs `queryFn` for `key` through the client, as a screen's read would. */
async function fetchFor(
  client: QueryClient,
  key: readonly unknown[],
  data: unknown,
) {
  await client.fetchQuery({ queryKey: key, queryFn: async () => data });
  await settled();
}

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  session.value = {
    status: "authenticated",
    userId: "auth-1",
    chapterId: "chapter-1",
    isChapterResolving: false,
  };
  storage.getItem.mockImplementation(
    async (key: string) => store.get(key) ?? null,
  );
  storage.setItem.mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  storage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });
  storage.getAllKeys.mockImplementation(async () => [...store.keys()]);
  storage.multiGet.mockImplementation(async (keys: string[]) =>
    keys.map((key) => [key, store.get(key) ?? null]),
  );
});

describe("readKeptShell", () => {
  it("reads only the signed-in member's rows for this chapter", async () => {
    put("roster", [SAM]);
    put("roster", [{ user_id: "other member" }], { user: "auth-2" });
    put("roster", [{ user_id: "other chapter" }], { chapter: "chapter-2" });

    expect(await readKeptShell(SCOPE)).toEqual({ roster: [SAM] });
  });

  it("drops a row of another shape, so an answer it can't read is never drawn", async () => {
    put("roster", [SAM], {}, KEPT_ROW_SHAPE - 1);
    put("events", [{ id: "e1" }]);

    expect(await readKeptShell(SCOPE)).toEqual({ events: [{ id: "e1" }] });
  });

  it("drops a row from before rows said their shape", async () => {
    store.set(
      firstPaintKey("auth-1", "chapter-1", "roster"),
      JSON.stringify({ at: Date.now(), build: "ios/1.0.0+1", data: [SAM] }),
    );
    expect(await readKeptShell(SCOPE)).toEqual({});
  });

  it("drops a row older than a week, one from the future and a broken one", async () => {
    const now = Date.now();
    put("roster", [SAM], { at: now - KEPT_ROW_MAX_AGE_MS - 1 });
    put("events", [{ id: "e1" }], { at: now + 120_000 });
    expect(await readKeptShell(SCOPE, now)).toEqual({});

    store.set(firstPaintKey("auth-1", "chapter-1", "roster"), "{not json");
    expect(await readKeptShell(SCOPE, now)).toEqual({});
  });

  it("deletes its own rows that can't be drawn, after the read", async () => {
    put("roster", [SAM]);
    put("events", [{ id: "e1" }], {}, KEPT_ROW_SHAPE - 1);
    expect(await readKeptShell(SCOPE)).toEqual({ roster: [SAM] });
    await settled();

    expect([...store.keys()]).toEqual([
      firstPaintKey("auth-1", "chapter-1", "roster"),
    ]);
  });

  it("reads as nothing when the store throws", async () => {
    storage.multiGet.mockRejectedValueOnce(new Error("disk"));
    expect(await readKeptShell(SCOPE)).toEqual({});
  });
});

describe("keepShellAnswers", () => {
  it("keeps a fetched roster whole and the events cut to what the list draws", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    await fetchFor(client, rosterQueryKey("chapter-1"), [SAM]);
    await fetchFor(client, eventsQueryKey("chapter-1"), [
      {
        id: "e1",
        name: "Chapter meeting",
        start_time: "2026-12-01T18:00:00Z",
        end_time: "2026-12-01T19:00:00Z",
        description: "Dues are due",
        notes: "Private",
        check_in_zone: { lat: 1, lng: 2 },
        no_base_role: "not_invited",
        base_role_ids: ["r-member"],
        unheld_role_ids: ["r-alumni"],
      },
    ]);
    stop();

    expect(stored("roster")).toEqual(
      expect.objectContaining({ data: [SAM], shape: KEPT_ROW_SHAPE }),
    );
    expect(stored("events")?.data).toEqual([
      {
        id: "e1",
        name: "Chapter meeting",
        start_time: "2026-12-01T18:00:00Z",
        end_time: "2026-12-01T19:00:00Z",
        // Who it asks, so the list files it as the live one will.
        no_base_role: "not_invited",
        base_role_ids: ["r-member"],
        unheld_role_ids: ["r-alumni"],
      },
    ]);
  });

  it("keeps the member's own tasks and nobody else's, and none before it knows who they are", async () => {
    const mine = {
      id: "t1",
      title: "Dues form",
      status: "TODO",
      assignee_id: "u-me",
      created_by: "u-officer",
    };
    const theirs = { ...mine, id: "t2", assignee_id: "u-sam" };
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    await fetchFor(client, taskKeys.lists("chapter-1"), [mine, theirs]);
    expect(stored("tasks")).toBeNull();

    client.setQueryData(["user", "me"], { id: "u-me" });
    await fetchFor(client, taskKeys.lists("chapter-1"), [mine, theirs]);
    stop();
    expect(stored("tasks")?.data).toEqual([mine]);
  });

  it("keeps nothing written by hand (an optimistic update) or for another chapter", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    client.setQueryData(rosterQueryKey("chapter-1"), [SAM]);
    await fetchFor(client, rosterQueryKey("chapter-2"), [SAM]);
    stop();

    expect(store.size).toBe(0);
  });

  it("keeps nothing written by hand onto an answer it did keep", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    await fetchFor(client, rosterQueryKey("chapter-1"), [SAM]);
    client.setQueryData(rosterQueryKey("chapter-1"), [
      { user_id: "u-ana", display_name: "Ana (optimistic)" },
    ]);
    await settled();
    stop();

    expect(stored("roster")?.data).toEqual([SAM]);
  });

  it("keeps nothing a cleared query answers late", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    let answer!: (rows: unknown) => void;
    const pending = client
      .fetchQuery({
        queryKey: rosterQueryKey("chapter-1"),
        queryFn: () => new Promise((resolve) => (answer = resolve)),
      })
      .catch(() => undefined);
    // A chapter switch clears the cache while the read is out.
    client.getQueryCache().clear();
    answer([SAM]);
    await pending;
    await settled();
    stop();

    expect(store.size).toBe(0);
  });

  it("keeps nothing whose fetch started before this scope began", async () => {
    const client = new QueryClient();
    let answer!: (rows: unknown) => void;
    const pending = client.fetchQuery({
      queryKey: rosterQueryKey("chapter-1"),
      queryFn: () => new Promise((resolve) => (answer = resolve)),
    });
    const stop = keepShellAnswers(client, SCOPE);
    answer([SAM]);
    await pending;
    await settled();
    stop();

    expect(store.size).toBe(0);
  });

  it("drops a write still pending when the member signs out", async () => {
    const client = new QueryClient();
    const stop = keepShellAnswers(client, SCOPE);
    forgetFirstPaint();
    await fetchFor(client, rosterQueryKey("chapter-1"), [SAM]);
    stop();

    expect(store.size).toBe(0);
  });

  it("drops a write already on its way when the member signs out before it lands", async () => {
    writeKeptShellRow(
      firstPaintGeneration(),
      SCOPE,
      "roster",
      [SAM],
      Date.now(),
    );
    forgetFirstPaint();
    await settled();

    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("is deleted with the rest of the first-paint rows at sign-out", async () => {
    put("roster", [SAM]);
    put("events", [{ id: "e1" }], { chapter: "chapter-2" });
    store.set("unrelated", "kept");

    forgetFirstPaint();
    await settled();

    expect([...store.keys()]).toEqual(["unrelated"]);
  });
});

function Names() {
  const { nameFor } = useMemberDisplayNames();
  return <p>{nameFor("u-sam")}</p>;
}

function Events() {
  const events = useKeptShell()?.events;
  return <p>{events ? `${events.length} kept` : "none kept"}</p>;
}

/** An API whose reads never answer: the live roster stays out. */
const STALLED_CLIENT = {
  GET: () => new Promise(() => undefined),
} as unknown as ReturnType<typeof createFrappClient>;

describe("KeptShellProvider", () => {
  function wrapper(client = new QueryClient()) {
    return function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={client}>
          <FrappClientProvider
            client={STALLED_CLIENT}
            chapterId="chapter-1"
            userId="auth-1"
          >
            <KeptShellProvider>{children}</KeptShellProvider>
          </FrappClientProvider>
        </QueryClientProvider>
      );
    };
  }

  it("names members from the kept roster while the live one is out", async () => {
    put("roster", [SAM]);
    put("events", [{ id: "e1" }]);
    render(
      <>
        <Names />
        <Events />
      </>,
      { wrapper: wrapper() },
    );
    await act(settled);

    expect(screen.getByText("Sam Lee")).toBeTruthy();
    expect(screen.getByText("1 kept")).toBeTruthy();
  });

  it("puts nothing in the query cache", async () => {
    put("roster", [SAM]);
    const client = new QueryClient();
    render(<Names />, { wrapper: wrapper(client) });
    await act(settled);

    expect(client.getQueryData(rosterQueryKey("chapter-1"))).toBeUndefined();
  });

  it("disowns one chapter's rows the moment the chapter moves", async () => {
    put("events", [{ id: "e1" }]);
    const view = render(<Events />, { wrapper: wrapper() });
    await act(settled);
    expect(screen.getByText("1 kept")).toBeTruthy();

    session.value = { ...session.value, chapterId: "chapter-2" };
    view.rerender(<Events />);

    expect(screen.getByText("none kept")).toBeTruthy();
  });

  it("never offers rows from before a sign-out, even to the same member and chapter", async () => {
    put("events", [{ id: "e1" }]);
    const view = render(<Events />, { wrapper: wrapper() });
    await act(settled);
    expect(screen.getByText("1 kept")).toBeTruthy();

    // Sign-out wipes the rows (and bumps the generation); the same member
    // signs straight back in to the same chapter.
    session.value = {
      ...session.value,
      status: "unauthenticated",
      userId: null,
    };
    act(() => forgetFirstPaint());
    view.rerender(<Events />);
    // Signing back in takes a round trip; the wipe has landed by then.
    await act(settled);
    session.value = {
      ...session.value,
      status: "authenticated",
      userId: "auth-1",
    };
    view.rerender(<Events />);

    expect(screen.getByText("none kept")).toBeTruthy();
    await act(settled);
    expect(screen.getByText("none kept")).toBeTruthy();
  });

  it("offers nothing while signed out", async () => {
    put("roster", [SAM]);
    session.value = {
      ...session.value,
      status: "unauthenticated",
      userId: null,
    };
    render(<Events />, { wrapper: wrapper() });
    await act(settled);

    expect(screen.getByText("none kept")).toBeTruthy();
  });
});

describe("useKeptShellRuntime", () => {
  it("keeps what a screen's read fetched under the member's scope", async () => {
    const client = new QueryClient();
    renderHook(() => useKeptShellRuntime(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    const observer = new QueryObserver(client, {
      queryKey: rosterQueryKey("chapter-1"),
      queryFn: async () => [SAM],
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await act(settled);
    unsubscribe();

    expect(stored("roster")?.data).toEqual([SAM]);
  });
});

/** The gate's two hands on what this phone keeps (#8691), as web's. */
describe("useKeptCopy", () => {
  const hook = (client: QueryClient) =>
    renderHook(() => useKeptCopy(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }).result.current;

  it("records whether the gate opened, for this member and chapter", async () => {
    hook(new QueryClient()).keepOpen(true);
    await settled();
    expect((await readKeptShell(SCOPE)).open).toBe(true);
    expect(
      (await readKeptShell({ ...SCOPE, chapterId: "chapter-2" })).open,
    ).toBeUndefined();
  });

  it("deletes everything kept and drops a write still pending", async () => {
    const client = new QueryClient();
    client.setQueryData(eventsQueryKey("chapter-1"), []);
    put("roster", [SAM]);
    const copy = hook(client);
    copy.keepOpen(true);
    copy.forget();
    await settled();
    expect(stored("roster")).toBeNull();
    expect((await readKeptShell(SCOPE)).open).toBeUndefined();
    expect(client.getQueryData(eventsQueryKey("chapter-1"))).toBeUndefined();
  });
});

it("drops only the shell's rows for a screen that threw, every chapter's", async () => {
  put("events", []);
  put("home", {}, { chapter: "chapter-2" });
  const tails = firstPaintKey("auth-1", "chapter-1", "tails");
  store.set(tails, "{}");
  store.set("something.else.events", "1");
  await forgetKeptShell();
  expect([...store.keys()].sort()).toEqual(
    [tails, "something.else.events"].sort(),
  );
});
