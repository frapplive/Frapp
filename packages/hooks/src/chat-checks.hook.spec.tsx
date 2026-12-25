import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { memberFallbackLabel } from "@repo/validation";
import { useChatChecks, type ChatReads, type Placed } from "./chat-checks";
import { FrappClientProvider, type FrappClient } from "./use-frapp-client";
import { CachedRosterProvider, rosterQueryKey } from "./use-members";

const ANA = "2f4a1c00-0000-4000-8000-000000000001";
const BEN = "7b000000-0000-4000-8000-000000000002";

let recorded: ReturnType<typeof recordRows>;
beforeEach(() => {
  vi.useFakeTimers();
  recorded = recordRows();
});
afterEach(() => {
  setRecorder(null);
  vi.useRealTimers();
});
/** What was found wrong, by now. */
const told = async () =>
  (await recorded.soFar()).map(({ name, code }) => `${name}: ${code}`);
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);

const NOWHERE: Placed = {
  row: null,
  seen: { top: 0, height: 500 },
  last: true,
};
const THERE: Placed = { ...NOWHERE, row: NOWHERE.seen };
/** One of Ana's, sent before anybody read the roster. */
const FROM_ANA = {
  id: "m1",
  client_message_id: "c1",
  sender_id: ANA,
  author_name: null,
  created_at: "2020-01-01T00:00:00Z",
} as ChatMessage;
const reads = (over: Partial<ChatReads> = {}): ChatReads => ({
  messages: () => [FROM_ANA],
  rows: () => [],
  names: () => [
    { on: "message", messageId: "m1", drawn: memberFallbackLabel(ANA) },
  ],
  place: (_id, found) => found(NOWHERE),
  scrolling: () => false,
  ...over,
});

type Opened = {
  id: string | null;
  people?: object;
  more?: Partial<ChatReads>;
};
type Held = { user_id: string; display_name: string }[];

function open({ kept = null as Held | null, roster = null as Held | null }) {
  const queries = new QueryClient();
  if (roster) queries.setQueryData(rosterQueryKey("c1"), roster);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queries}>
      <FrappClientProvider
        client={{} as FrappClient}
        userId={ANA}
        chapterId="c1"
      >
        <CachedRosterProvider value={kept as never}>
          {children}
        </CachedRosterProvider>
      </FrappClientProvider>
    </QueryClientProvider>
  );
  const nobody = {};
  const view = renderHook(
    ({ id, people = nobody, more }: Opened) =>
      useChatChecks(id, people, reads(more)),
    { wrapper, initialProps: { id: "one" } as Opened },
  );
  return { ...view, queries };
}

it("holds the names on the screen to the roster as it is then, and to the one the device kept", async () => {
  // Nobody can say who that is.
  open({});
  await after(5_000);
  expect(await told()).toEqual([]);

  open({ roster: [{ user_id: ANA, display_name: "Ana Lima" }] });
  await after(5_000);
  expect(await told()).toEqual(["real-names: message"]);

  open({ kept: [{ user_id: ANA, display_name: "Ana Lima" }] });
  await after(5_000);
  expect(await told()).toHaveLength(2);
});

it("holds them to when the roster was read, once it was", async () => {
  const sentAt = new Date(Date.now() + 60_000).toISOString();
  const more = {
    messages: () => [{ ...FROM_ANA, sender_id: BEN, created_at: sentAt }],
    names: () => [
      {
        on: "message" as const,
        messageId: "m1",
        drawn: memberFallbackLabel(BEN),
      },
    ],
  };
  const kept = open({ kept: [] });
  kept.rerender({ id: "one", more });
  await after(5_000);
  expect(await told()).toEqual([]);
  // It is looking again, as it should.
  const reading = open({ roster: [] });
  void reading.queries.fetchQuery({
    queryKey: rosterQueryKey("c1"),
    queryFn: () => new Promise(() => {}),
  });
  reading.rerender({ id: "one", more });
  await after(5_000);
  expect(await told()).toEqual([]);
  const read = open({ roster: [] });
  read.rerender({ id: "one", more });
  await after(5_000);
  expect(await told()).toEqual(["real-names: message"]);
});

it("checks each conversation by itself, with what it reads now, and none that is covered", async () => {
  const { result, rerender } = open({});
  const checks = result.current;
  const send = () => checks.send(async () => true);
  await send();
  // Another is opened within the second.
  rerender({ id: "two" });
  await after(5_000);
  expect(await told()).toEqual([]);

  expect(result.current).toBe(checks);
  await send();
  await after(2_000);
  await send();
  await after(2_000);
  expect(await told()).toEqual(["mine-on-screen: not-drawn"]);

  rerender({ id: "three" });
  await send();
  rerender({ id: "three", more: { place: (_id, found) => found(THERE) } });
  await after(5_000);
  rerender({ id: null });
  await send();
  checks.changed();
  await after(5_000);
  expect(await told()).toHaveLength(1);
});

it("looks for a message by the id it was sent with, and not for one that was refused", async () => {
  const placed: string[] = [];
  const { result, rerender } = open({});
  rerender({ id: "one", more: { place: (id) => void placed.push(id) } });
  const { send } = result.current;
  await expect(send(async () => false)).resolves.toBe(false);
  await expect(send(async () => ({ ok: false }))).resolves.toEqual({
    ok: false,
  });
  const gone = new Error("gone");
  await expect(send(() => Promise.reject(gone))).rejects.toBe(gone);
  await after(5_000);
  expect(placed).toEqual([]);

  const ids: string[] = [];
  const answers = [undefined, true, { ok: true }];
  for (const answer of answers) {
    await send(async (id) => {
      ids.push(id);
      return answer;
    });
  }
  // One that is refused takes no other with it.
  await send(async () => false);
  await after(1_000);
  expect(placed).toEqual(ids);
  expect(new Set(ids).size).toBe(3);
});

it("looks again when who is typing changes, or a name is learned, and not at every key", async () => {
  const names = vi.fn((): [] => []);
  const { result, rerender } = open({
    roster: [{ user_id: ANA, display_name: "Ana Lima" }],
  });
  rerender({ id: "one", more: { names } });
  await after(5_000);
  names.mockClear();
  for (let key = 0; key < 5; key += 1) {
    result.current.setTypists([{ id: ANA, name: "Ana Lima" }]);
    await after(2_000);
  }
  expect(names).toHaveBeenCalledOnce();
  rerender({ id: "one", more: { names }, people: { [ANA]: "Ana Lima" } });
  await after(2_000);
  expect(names).toHaveBeenCalledTimes(2);
  expect(await told()).toEqual([]);
  result.current.setTypists([{ id: ANA, name: memberFallbackLabel(ANA) }]);
  await after(2_000);
  expect(await told()).toEqual(["real-names: typing"]);
});
