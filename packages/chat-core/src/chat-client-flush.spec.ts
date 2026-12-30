import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OutboxRow, OutboxStore } from "./adapters";
import {
  flushOutbox,
  SEND_WAIT_MS,
  sendMessage,
  type ChatActionContext,
} from "./chat-client";
import { OUTBOX_ANALYTICS_EVENTS } from "./outbox-analytics";
import { createOutbox } from "./outbox";
import { deviceDisk } from "./test/device-disk";
import { stubOutbox } from "./test/outbox-stub";

/**
 * Both apps ask for a flush from two places on a reconnect (#9094), so these
 * drive overlapping `flushOutbox` calls and count what was posted.
 */

/** A store over `rows`. Two over the same array are one queue, as on web. */
function outboxOver(rows: OutboxRow[]): OutboxStore {
  const change = (clientId: string, patch: Partial<OutboxRow>) => {
    const row = rows.find((held) => held.clientId === clientId);
    if (row) Object.assign(row, patch);
  };
  return stubOutbox({
    enqueue: async (row) => {
      const full: OutboxRow = {
        attempts: 0,
        status: "queued",
        queuedAt: Date.now(),
        ...row,
      };
      const at = rows.findIndex((held) => held.clientId === row.clientId);
      if (at < 0) rows.push(full);
      else rows[at] = full;
      return full;
    },
    dequeue: async (clientId) => {
      const at = rows.findIndex((held) => held.clientId === clientId);
      if (at >= 0) rows.splice(at, 1);
    },
    markFailed: async (clientId) => change(clientId, { status: "failed" }),
    bumpAttempt: async (clientId) => {
      const row = rows.find((held) => held.clientId === clientId);
      change(clientId, { attempts: (row?.attempts ?? 0) + 1 });
    },
    listQueued: async () =>
      rows
        .filter((row) => row.status === "queued")
        .sort((a, b) => a.queuedAt - b.queuedAt)
        .map((row) => ({ ...row })),
  });
}

const held = (
  clientId: string,
  queuedAt: number,
  channelId = "chan-1",
): OutboxRow => ({
  clientId,
  channelId,
  body: clientId,
  attempts: 0,
  status: "queued",
  queuedAt,
});

/** A network that answers each POST only when the test says so. */
function heldNetwork() {
  const posted: string[] = [];
  const waiting: { id: string; answer: (ok: boolean) => void }[] = [];
  const POST = vi.fn(
    (_path: string, { body }: { body: { client_message_id: string } }) => {
      const id = body.client_message_id;
      posted.push(id);
      return new Promise((resolve, reject) => {
        waiting.push({
          id,
          answer: (ok) =>
            ok
              ? resolve({
                  data: {
                    message: {
                      id: `server-${id}`,
                      channel_id: "chan-1",
                      sender_id: "user-1",
                      content: id,
                      created_at: "2026-01-01T00:00:00.000Z",
                      client_message_id: id,
                    },
                  },
                  error: null,
                  response: { status: 201 },
                })
              : reject(new TypeError("Network request failed")),
        });
      });
    },
  );
  /** Answers the POST for `id` that is out, once it is. */
  const answer = async (id: string, ok = true) => {
    await vi.waitFor(() =>
      expect(waiting.some((post) => post.id === id)).toBe(true),
    );
    const at = waiting.findIndex((post) => post.id === id);
    waiting.splice(at, 1)[0]!.answer(ok);
  };
  return { posted, POST, answer };
}

function contextOver(
  outbox: OutboxStore,
  POST: ReturnType<typeof heldNetwork>["POST"],
  more: Partial<ChatActionContext> = {},
): ChatActionContext {
  return {
    queryClient: new QueryClient(),
    apiClient: { POST } as unknown as ChatActionContext["apiClient"],
    supabase: {} as ChatActionContext["supabase"],
    userId: "user-1",
    outbox,
    net: { isOffline: () => false, subscribe: () => () => {} },
    ...more,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("two flushes at once", () => {
  it("post each held message once, though each has its own store", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const first = flushOutbox(contextOver(outboxOver(rows), POST));
    const second = flushOutbox(contextOver(outboxOver(rows), POST));
    await answer("a");
    await answer("b");
    await Promise.all([first, second]);

    expect(posted).toEqual(["a", "b"]);
    expect(rows).toEqual([]);
  });

  it("post a message once that fails, too", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const both = [flushOutbox(ctx), flushOutbox(ctx)];
    await answer("a", false);
    await answer("b");
    await Promise.all(both);

    expect(posted).toEqual(["a", "b"]);
    expect(rows).toMatchObject([{ clientId: "a", attempts: 1 }]);
  });

  it("send what was queued after the first one read its list", async () => {
    const rows = [held("a", 1)];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const first = flushOutbox(ctx);
    await vi.waitFor(() => expect(posted).toEqual(["a"]));
    rows.push(held("b", 2), held("c", 3, "chan-2"));
    const second = flushOutbox(ctx);
    await answer("a");
    await answer("b");
    await answer("c");
    await Promise.all([first, second]);

    expect([...posted].sort()).toEqual(["a", "b", "c"]);
    expect(rows).toEqual([]);
  });

  it("don't post one again whose send ended while the queue was read", async () => {
    const rows = [held("a", 1)];
    const { posted, POST, answer } = heldNetwork();
    const outbox = outboxOver(rows);
    const first = flushOutbox(contextOver(outbox, POST));
    await vi.waitFor(() => expect(posted).toEqual(["a"]));

    // The second one's list is from before "a" was sent, and arrives after.
    const slow = outboxOver(rows);
    const { listQueued } = slow;
    let reads = 0;
    let arrive = () => {};
    slow.listQueued = async () => {
      const list = await listQueued();
      if ((reads += 1) === 2) {
        await new Promise<void>((resolve) => (arrive = resolve));
      }
      return list;
    };
    const second = flushOutbox(contextOver(slow, POST));
    await vi.waitFor(() => expect(reads).toBe(2));
    await answer("a");
    await first;
    arrive();
    await second;

    expect(posted).toEqual(["a"]);
  });

  it("try a message the first one failed at again, before the ones after it", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const first = flushOutbox(ctx);
    await vi.waitFor(() => expect(posted).toEqual(["a"]));
    const second = flushOutbox(ctx);
    await answer("a", false);
    await answer("a");
    await answer("b");
    await Promise.all([first, second]);

    expect(posted).toEqual(["a", "a", "b"]);
    expect(rows).toEqual([]);
  });

  it("post under the clients of whoever asked last", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const [before, after] = [heldNetwork(), heldNetwork()];
    const outbox = outboxOver(rows);
    const first = flushOutbox(contextOver(outbox, before.POST));
    await vi.waitFor(() => expect(before.posted).toEqual(["a"]));
    const second = flushOutbox(contextOver(outbox, after.POST));
    await before.answer("a");
    await after.answer("b");
    await Promise.all([first, second]);

    expect(before.posted).toEqual(["a"]);
    expect(after.posted).toEqual(["b"]);
  });

  it("leave the sending to the one asked for last, whichever reads its list first", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const [before, after] = [heldNetwork(), heldNetwork()];
    const slow = outboxOver(rows);
    const { listQueued } = slow;
    let arrive = () => {};
    slow.listQueued = async () => {
      await new Promise<void>((resolve) => (arrive = resolve));
      return listQueued();
    };
    const first = flushOutbox(contextOver(slow, before.POST));
    const second = flushOutbox(contextOver(outboxOver(rows), after.POST));
    await vi.waitFor(() => expect(after.posted).toEqual(["a"]));
    arrive();
    await first;
    await after.answer("a");
    await after.answer("b");
    await second;

    expect(before.posted).toEqual([]);
    expect(after.posted).toEqual(["a", "b"]);
  });

  it.each([
    ["fails", () => Promise.reject(new Error("VersionError"))],
    ["never ends", () => new Promise<OutboxRow[]>(() => {})],
  ])("send everything when the first one's read %s", async (_how, read) => {
    const rows = [held("a", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const stuck = outboxOver(rows);
    const { listQueued } = stuck;
    // Its second read, so it is already the one sending this channel.
    let reads = 0;
    stuck.listQueued = () => ((reads += 1) === 2 ? read() : listQueued());
    const first = flushOutbox(contextOver(stuck, POST)).catch(() => {});
    await vi.waitFor(() => expect(reads).toBe(2));
    const second = flushOutbox(contextOver(outboxOver(rows), POST));
    await answer("a");
    await answer("b");
    await second;

    expect(posted).toEqual(["a", "b"]);
    expect(rows).toEqual([]);
    void first;
  });
});

describe("a flush", () => {
  it("doesn't hold one channel's messages for another's", async () => {
    // One queue, as on the phone, which keeps every chapter's in one.
    const rows = [held("stuck", 1), held("mine", 2, "chan-2")];
    const { posted, POST, answer } = heldNetwork();
    void flushOutbox(contextOver(outboxOver(rows), POST));
    await answer("mine");

    expect(posted).toEqual(["stuck", "mine"]);
    await vi.waitFor(() =>
      expect(rows.map((row) => row.clientId)).toEqual(["stuck"]),
    );
    await answer("stuck");
  });

  it("goes on without a send that never ends", async () => {
    vi.useFakeTimers();
    const rows = [held("hangs", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const flush = flushOutbox(contextOver(outboxOver(rows), POST));
    await vi.advanceTimersByTimeAsync(SEND_WAIT_MS - 1);
    expect(posted).toEqual(["hangs"]);
    await vi.advanceTimersByTimeAsync(1);
    await answer("b");
    await flush;

    expect(posted).toEqual(["hangs", "b"]);
    expect(rows.map((row) => row.clientId)).toEqual(["hangs"]);
  });

  it("sends a message whose own send has hung again, after the ones behind it", async () => {
    vi.useFakeTimers();
    const rows: OutboxRow[] = [];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    void sendMessage(ctx, {
      channelId: "chan-1",
      content: "hi",
      clientMessageId: "hung",
    });
    await vi.advanceTimersByTimeAsync(SEND_WAIT_MS - 1000);
    rows.push(held("b", Date.now()));
    const flush = flushOutbox(ctx);
    // From when that send began, not from when the flush did.
    await vi.advanceTimersByTimeAsync(1000);
    await answer("b");
    await vi.waitFor(() => expect(posted).toEqual(["hung", "b", "hung"]));
    await answer("hung");
    await answer("hung");
    await flush;

    expect(rows).toEqual([]);
  });

  it("gets past a message that always hangs, however often one is asked for", async () => {
    vi.useFakeTimers();
    const rows = [held("hangs", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    for (let asked = 0; asked < 5; asked += 1) {
      void flushOutbox(ctx);
      await vi.advanceTimersByTimeAsync(SEND_WAIT_MS / 4);
    }
    await answer("b");

    expect(posted.slice(0, 2)).toEqual(["hangs", "b"]);
  });

  it("waits for the second send of a message whose first one failed", async () => {
    const rows: OutboxRow[] = [];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const send = () =>
      sendMessage(ctx, {
        channelId: "chan-1",
        content: "hi",
        clientMessageId: "twice",
      });
    const sends = [send(), send()];
    await vi.waitFor(() => expect(posted).toHaveLength(2));
    await answer("twice", false);
    await sends[0];
    const flush = flushOutbox(ctx);
    await answer("twice");
    await Promise.all([...sends, flush]);

    expect(posted).toHaveLength(2);
    expect(rows).toEqual([]);
  });

  it("doesn't post a message whose own send is still going", async () => {
    const rows: OutboxRow[] = [];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const send = sendMessage(ctx, {
      channelId: "chan-1",
      content: "hi",
      clientMessageId: "live-1",
    });
    await vi.waitFor(() => expect(posted).toEqual(["live-1"]));
    const flush = flushOutbox(ctx);
    await answer("live-1");
    await Promise.all([send, flush]);

    expect(posted).toEqual(["live-1"]);
    expect(rows).toEqual([]);
  });

  it("sends that message when its own send lost the connection", async () => {
    const rows: OutboxRow[] = [];
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(outboxOver(rows), POST);
    const send = sendMessage(ctx, {
      channelId: "chan-1",
      content: "hi",
      clientMessageId: "live-2",
    });
    await vi.waitFor(() => expect(posted).toEqual(["live-2"]));
    const flush = flushOutbox(ctx);
    await answer("live-2", false);
    await answer("live-2");
    await Promise.all([send, flush]);

    expect(posted).toEqual(["live-2", "live-2"]);
    expect(rows).toEqual([]);
  });

  it("sends what waits on a device that has since filled up, once", async () => {
    const { disk, device } = deviceDisk(held("a", 1), held("b", 2));
    device.full = true;
    const { posted, POST, answer } = heldNetwork();
    const ctx = contextOver(createOutbox(disk), POST);
    const flush = flushOutbox(ctx);
    await answer("a");
    await answer("b");
    await flush;
    await flushOutbox(ctx);

    expect(posted).toEqual(["a", "b"]);
  });

  it("stops when the connection goes, and leaves the rest as they were", async () => {
    const rows = [held("a", 1), held("b", 2)];
    const { posted, POST, answer } = heldNetwork();
    let offline = false;
    const onHeld = vi.fn();
    const flush = flushOutbox(
      contextOver(outboxOver(rows), POST, {
        net: { isOffline: () => offline, subscribe: () => () => {} },
        onHeld,
      }),
    );
    await vi.waitFor(() => expect(posted).toEqual(["a"]));
    offline = true;
    await answer("a", false);
    await flush;

    expect(posted).toEqual(["a"]);
    expect(rows.map((row) => [row.clientId, row.queuedAt])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    // Held once already, when it was written.
    expect(onHeld).not.toHaveBeenCalled();
  });

  it("says how long the message waited since it was written, and how often it failed", async () => {
    const track = vi.fn();
    const { POST, answer } = heldNetwork();
    const ctx = contextOver(
      outboxOver([held("a", Date.now() - 60_000)]),
      POST,
      { track },
    );
    for (const ok of [false, false, true]) {
      const flush = flushOutbox(ctx);
      await answer("a", ok);
      await flush;
    }

    const [, confirmed] = track.mock.calls.find(
      ([event]) => event === OUTBOX_ANALYTICS_EVENTS.confirmed,
    )!;
    expect(confirmed.elapsed_ms).toBeGreaterThanOrEqual(60_000);
    expect(confirmed.attempts).toBe(2);
  });
});
