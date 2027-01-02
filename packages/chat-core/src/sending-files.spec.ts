import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxDisk, OutboxRow } from "./adapters";
import {
  flushOutbox,
  hydrateOutboxIntoCache,
  retryOutboxRow,
  type ChatActionContext,
} from "./chat-client";
import { OUTBOX_ANALYTICS_EVENTS } from "./outbox-analytics";
import { createOutbox, OUTBOX_FILES_GONE_COPY } from "./outbox";
import { filesOnTheirWay, type FilesFailedNotice } from "./sending-files";
import { stagedUploads } from "./staged-uploads";
import { deviceDisk } from "./test/device-disk";
import {
  attached,
  claim,
  failingOnline,
  file,
  heard,
  network,
  refused,
} from "./test/staged-file";
import { chatMessagesKey, type ChannelCache } from "./types";

type Own = { name: string };

const CHAN = "chan-1";
const BOX = "me|chan-1";

function app(
  disk = deviceDisk(),
  {
    online = true,
    filesHere,
  }: { online?: boolean; filesHere?: OutboxDisk["filesHere"] } = {},
) {
  const { net, go } = network(online);
  const release = vi.fn();
  const uploads = stagedUploads<Own>({ atOnce: 3, net, release });
  const sending = filesOnTheirWay<Own>(uploads, {
    keep: ({ name }) => ({ name }),
    release,
  });
  const posts: { body: Record<string, unknown>; answer: () => void }[] = [];
  const POST = vi.fn(
    (_path: string, { body }: { body: Record<string, unknown> }) =>
      new Promise((resolve) => {
        posts.push({
          body,
          answer: () =>
            resolve({
              data: {
                message: {
                  id: `server-${String(body.client_message_id)}`,
                  client_message_id: body.client_message_id,
                  channel_id: CHAN,
                  sender_id: "me",
                  content: body.content,
                  kind: "text",
                  created_at: "2027-01-02T00:00:00.000Z",
                },
              },
              response: { status: 201 },
            }),
        });
      }),
  );
  const track = vi.fn();
  const queryClient = new QueryClient();
  const ctx = {
    queryClient,
    apiClient: { POST },
    supabase: {},
    userId: "me",
    chapterId: "ch",
    outbox: createOutbox({ ...disk.disk, filesHere }),
    net,
    track,
    onHeld: vi.fn(),
  } as unknown as ChatActionContext & { onHeld: ReturnType<typeof vi.fn> };
  const failures: FilesFailedNotice[] = [];
  /** The messages whose failure is no longer so. */
  const over: string[] = [];
  sending.onFailed((notice) => {
    failures.push(notice);
    return () => void over.push(notice.clientId);
  });
  return {
    ctx,
    disk,
    uploads,
    sending,
    release,
    posts,
    track,
    failures,
    over,
    go,
    stage: (...files: ReturnType<typeof file>[]) =>
      uploads.stage(
        BOX,
        files.map(({ picked }) => picked),
      ),
    send: (content: string, clientMessageId: string) =>
      sending.send(ctx, BOX, { channelId: CHAN, content, clientMessageId }),
    message: (clientId: string) =>
      Object.values(
        queryClient.getQueryData<ChannelCache>(chatMessagesKey(CHAN))?.byId ??
          {},
      ).find((row) => row.client_message_id === clientId),
    row: (clientId: string) => ctx.outbox.get(clientId) as Promise<OutboxRow>,
    told: () => track.mock.calls.map(([event]) => event as string),
  };
}
let here: ReturnType<typeof app>;
beforeEach(() => {
  here = app();
});

describe("a message sent before its files are up", () => {
  it("shows at once, keeps its place, and goes only once every file is in", async () => {
    const [a, b] = [file("a"), file("b")];
    here.stage(a, b);
    await a.settle(attached("a"));
    await here.send("Look", "m1");
    expect(here.uploads.rowsIn(BOX)).toEqual([]);
    expect(here.message("m1")).toMatchObject({
      _status: "pending",
      _uploading: true,
      attachment_count: 2,
      content: "Look",
    });
    expect(await here.row("m1")).toMatchObject({
      status: "waiting",
      chapterId: "ch",
      files: [
        { attachment: claim("a"), local: { name: "a" } },
        { attachment: null, local: { name: "b" } },
      ],
    });
    // A reconnect's flush can't send it without the second file.
    await flushOutbox(here.ctx);
    expect(here.posts).toHaveLength(0);
    const drawnAt = here.message("m1")!.created_at;

    await b.settle(attached("b"));
    expect(here.posts).toHaveLength(1);
    expect(here.posts[0]!.body).toMatchObject({
      client_message_id: "m1",
      content: "Look",
      attachments: [{ storage_path: "a" }, { storage_path: "b" }],
    });
    expect(here.message("m1")).toMatchObject({
      _status: "pending",
      created_at: drawnAt,
    });
    expect(here.message("m1")).not.toHaveProperty("_uploading");
    here.posts[0]!.answer();
    await heard();
    expect(here.message("m1")).toMatchObject({ _status: "confirmed" });
    expect(await here.row("m1")).toBeUndefined();
    // Still drawn from the device, its pictures not let go.
    expect(here.sending.filesOf("m1").map(({ name }) => name)).toEqual([
      "a",
      "b",
    ]);
    expect(here.uploads.all()).toEqual([]);
    expect(here.release).not.toHaveBeenCalled();
    expect(here.told()).toEqual([
      OUTBOX_ANALYTICS_EVENTS.waiting,
      OUTBOX_ANALYTICS_EVENTS.queued,
      OUTBOX_ANALYTICS_EVENTS.confirmed,
    ]);
    expect(here.track).toHaveBeenCalledWith(OUTBOX_ANALYTICS_EVENTS.waiting, {
      channel_id: CHAN,
      files: 2,
      to_go: 1,
    });
  });

  it("lets the next message go first", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("With a photo", "m1");
    void here.send("Just words", "m2");
    await heard();
    expect(here.posts.map(({ body }) => body.content)).toEqual(["Just words"]);
    await a.settle(attached("a"));
    expect(here.posts.map(({ body }) => body.content)).toEqual([
      "Just words",
      "With a photo",
    ]);
  });

  it("goes as it always did when everything is already up", async () => {
    const a = file("a");
    here.stage(a);
    await a.settle(attached("a"));
    void here.send("Look", "m1");
    await heard();
    expect(here.posts).toHaveLength(1);
    expect(here.told()).toEqual([OUTBOX_ANALYTICS_EVENTS.queued]);
  });

  it("hears a file that came in while the message was being saved", async () => {
    const a = file("a");
    here.stage(a);
    const sent = here.send("Look", "m1");
    a.run().settle(attached("a"));
    await sent;
    await heard();
    expect(here.posts).toHaveLength(1);
  });
});

describe("a file that doesn't go up", () => {
  it("fails the message at once, and Retry sends up only that file", async () => {
    const [a, b] = [file("a"), file("b")];
    here.stage(a, b);
    await here.send("Look", "m1");
    await a.settle(refused("No answer.", true));
    // The device never went offline, so after its wait it has failed.
    await vi.waitFor(() => expect(here.failures).toHaveLength(1), 5_000);
    expect(here.message("m1")).toMatchObject({ _status: "failed" });
    expect(here.message("m1")!._final).toBeUndefined();
    await b.settle(attached("b"));
    expect(here.posts).toHaveLength(0);
    expect(await here.row("m1")).toMatchObject({
      status: "failed",
      files: [{ attachment: null }, { attachment: claim("b") }],
    });
    // Nothing that isn't this module's retry can send it without its file.
    await retryOutboxRow(here.ctx, await here.row("m1"));
    expect(here.posts).toHaveLength(0);

    here.failures[0]!.retry!();
    await heard();
    expect(here.message("m1")).toMatchObject({
      _status: "pending",
      _uploading: true,
    });
    expect(await here.row("m1")).toMatchObject({ status: "waiting" });
    expect(a.upload).toHaveBeenCalledTimes(2);
    expect(b.upload).toHaveBeenCalledTimes(1);
    await a.settle(attached("a"));
    expect(here.posts[0]!.body).toMatchObject({
      attachments: [{ storage_path: "a" }, { storage_path: "b" }],
    });
    expect(here.told()).toEqual([
      OUTBOX_ANALYTICS_EVENTS.waiting,
      OUTBOX_ANALYTICS_EVENTS.failedUpload,
      OUTBOX_ANALYTICS_EVENTS.retried,
      OUTBOX_ANALYTICS_EVENTS.queued,
    ]);
  }, 10_000);

  it("sends every failed file up again together, and says nothing more", async () => {
    const [a, b] = [file("a"), file("b")];
    here.stage(a, b);
    await here.send("Look", "m1");
    await failingOnline(async () => {
      a.run().settle(refused("No answer.", true));
      b.run().settle(refused("No answer.", true));
    });
    expect(here.failures).toHaveLength(1);
    expect(here.message("m1")).toMatchObject({ _status: "failed" });

    here.failures[0]!.retry!();
    await heard();
    expect([a, b].map(({ upload }) => upload.mock.calls.length)).toEqual([
      2, 2,
    ]);
    // The second was still to go when the first went: it isn't a new failure.
    expect(here.failures).toHaveLength(1);
    expect(here.over).toEqual(["m1"]);
    expect(here.message("m1")).toMatchObject({ _status: "pending" });
    expect(await here.row("m1")).toMatchObject({ status: "waiting" });
  });

  it("fails it for good when the file would be refused again", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    await a.settle(refused("Photos can be up to 25 MB."));
    expect(here.message("m1")).toMatchObject({
      _status: "failed",
      _final: true,
      _error: "Photos can be up to 25 MB.",
    });
    expect(here.failures).toMatchObject([{ channelId: CHAN, retry: null }]);
    // However it is asked.
    await here.sending.retry(here.ctx, await here.row("m1"));
    expect(a.upload).toHaveBeenCalledTimes(1);
    expect(here.message("m1")).toMatchObject({ _status: "failed" });
    expect(here.over).toEqual([]);
  });

  it("is no longer so once the message is deleted", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    await a.settle(refused("Photos can be up to 25 MB."));
    await here.sending.discard(here.ctx, await here.row("m1"));
    expect(here.over).toEqual(["m1"]);
  });
});

describe("a message stopped before it goes", () => {
  it("stops its uploads, and nothing of it is left", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    await here.sending.discard(here.ctx, await here.row("m1"));
    expect(a.run().given[1].aborted).toBe(true);
    expect(here.message("m1")).toBeUndefined();
    expect(await here.row("m1")).toBeUndefined();
    expect(here.release).toHaveBeenCalledTimes(1);
    await a.settle(attached("a"));
    expect(here.posts).toHaveLength(0);
  });

  it("leaves one that had already gone to the server", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    const row = await here.row("m1");
    await a.settle(attached("a"));
    await here.sending.discard(here.ctx, row);
    here.posts[0]!.answer();
    await heard();
    expect(here.message("m1")).toMatchObject({ _status: "confirmed" });
  });
});

describe("with no connection", () => {
  it("waits, says it is held, and goes by itself", async () => {
    here = app(deviceDisk(), { online: false });
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    expect(here.ctx.onHeld).toHaveBeenCalledTimes(1);
    expect(a.upload).not.toHaveBeenCalled();
    await here.go(true);
    await a.settle(attached("a"));
    expect(here.posts).toHaveLength(1);
  });

  it("gives the files back when the message can't be kept", async () => {
    here = app(deviceDisk(), { online: false });
    here.disk.device.full = true;
    const a = file("a");
    here.stage(a);
    await expect(here.send("Look", "m1")).rejects.toThrow();
    expect(here.message("m1")).toBeUndefined();
    here.sending.giveBack("m1", BOX);
    expect(here.uploads.rowsIn(BOX)).toHaveLength(1);
    await here.go(true);
    await a.settle(attached("a"));
    expect(here.posts).toHaveLength(0);
    expect(here.uploads.rowsIn(BOX)[0]).toMatchObject({ status: "ready" });
  });
});

describe("after a restart", () => {
  const never = new AbortController().signal;
  const back = (files: Record<string, ReturnType<typeof file>>) =>
    vi.fn(async (row: OutboxRow) =>
      row.files!.map(({ attachment, local }) => ({
        ...files[String(local!.name)]!.picked,
        ...(attachment
          ? { ended: { status: "attached" as const, attachment } }
          : row.status === "failed"
            ? { ended: { status: "cancelled" as const } }
            : {}),
      })),
    );

  async function closedMidway() {
    const [a, b] = [file("a"), file("b")];
    here.stage(a, b);
    await a.settle(attached("a"));
    await here.send("Look", "m1");
    return app(here.disk);
  }

  it("carries on with what was left, once, in its own chapter", async () => {
    const next = await closedMidway();
    const [a, b] = [file("a"), file("b")];
    const bringBack = back({ a, b });
    await next.sending.resume(
      { ...next.ctx, chapterId: "another" },
      bringBack,
      never,
    );
    expect(bringBack).not.toHaveBeenCalled();
    await Promise.all([
      next.sending.resume(next.ctx, bringBack, never),
      next.sending.resume(next.ctx, bringBack, never),
    ]);
    await hydrateOutboxIntoCache(next.ctx, CHAN);
    expect(next.message("m1")).toMatchObject({
      _status: "pending",
      _uploading: true,
      attachment_count: 2,
    });
    expect(next.sending.filesOf("m1")).toHaveLength(2);
    expect(a.upload).not.toHaveBeenCalled();
    expect(b.upload).toHaveBeenCalledTimes(1);
    await b.settle(attached("b"));
    expect(next.posts).toHaveLength(1);
    expect(next.posts[0]!.body).toMatchObject({
      client_message_id: "m1",
      attachments: [{ storage_path: "a" }, { storage_path: "b" }],
    });
  });

  it("sends one whose files were all in when it closed", async () => {
    const next = await closedMidway();
    await next.ctx.outbox.fileIn("m1", 1, claim("b"));
    await next.sending.resume(
      next.ctx,
      back({ a: file("a"), b: file("b") }),
      never,
    );
    await heard();
    expect(next.posts).toHaveLength(1);
  });

  it("leaves one that had failed for its member to retry", async () => {
    const next = await closedMidway();
    await next.ctx.outbox.markFailed("m1", "No answer.");
    const b = file("b");
    await next.sending.resume(next.ctx, back({ a: file("a"), b }), never);
    expect(b.upload).not.toHaveBeenCalled();
    expect(next.failures).toEqual([]);
    await next.sending.retry(next.ctx, await next.row("m1"));
    await b.settle(attached("b"));
    expect(next.posts).toHaveLength(1);
  });

  it("brings nothing back for a member or a chapter that has gone", async () => {
    const next = await closedMidway();
    const gone = new AbortController();
    gone.abort();
    await next.sending.resume(
      next.ctx,
      back({ a: file("a"), b: file("b") }),
      gone.signal,
    );
    expect(next.sending.filesOf("m1")).toEqual([]);
  });

  it("stops everything when the app drops it, and keeps the words", async () => {
    const a = file("a");
    here.stage(a);
    await here.send("Look", "m1");
    here.uploads.dropAll();
    await a.settle(attached("a"));
    expect(here.posts).toHaveLength(0);
    expect(await here.row("m1")).toMatchObject({ status: "waiting" });
  });

  it("stops only what was sent when its chapter goes, not what waits in a box", async () => {
    const [a, b, c] = [file("a"), file("b"), file("c")];
    here.stage(a);
    await here.send("Look", "m1");
    here.stage(b);
    await here.send("And", "m2");
    await b.settle(refused("Photos can be up to 25 MB."));
    here.stage(c);
    here.sending.letAllGo();
    expect(a.run().given[1].aborted).toBe(true);
    expect(here.sending.filesOf("m1")).toEqual([]);
    expect(here.sending.filesOf("m2")).toEqual([]);
    expect(here.release).toHaveBeenCalledTimes(2);
    expect(here.over).toEqual(["m2"]);
    expect(c.run().given[1].aborted).toBe(false);
    expect(here.uploads.rowsIn(BOX)).toMatchObject([{ name: "c" }]);
    await a.settle(attached("a"));
    expect(here.posts).toHaveLength(0);
    expect(await here.row("m1")).toMatchObject({ status: "waiting" });
  });
});

describe("where a file goes with the page that picked it", () => {
  /** Two tabs of one browser: what one holds, the other can ask about. */
  const tabs = new Map<string, number>();
  const tab = (id: number) => ({
    hold: (clientId: string) => void tabs.set(clientId, id),
    letGo: (clientId: string) => void tabs.delete(clientId),
    elsewhere: async (clientId: string) =>
      tabs.has(clientId) && tabs.get(clientId) !== id,
  });
  beforeEach(() => tabs.clear());

  it("leaves another tab's message to that tab, and one from a closed tab as its words", async () => {
    const disk = deviceDisk();
    const first = app(disk, { filesHere: tab(1) });
    const second = app(disk, { filesHere: tab(2) });
    first.stage(file("a"));
    await first.send("Look", "m1");
    expect(await first.row("m1")).toMatchObject({ status: "waiting" });
    expect(await second.ctx.outbox.listForChannel(CHAN)).toEqual([]);
    expect(await second.row("m1")).toBeUndefined();

    tabs.clear();
    await hydrateOutboxIntoCache(second.ctx, CHAN);
    expect(second.message("m1")).toMatchObject({
      content: "Look",
      _status: "failed",
      _final: true,
      _error: OUTBOX_FILES_GONE_COPY,
    });
    await second.sending.discard(second.ctx, await second.row("m1"));
    expect(disk.saved.size).toBe(0);
  });

  it("gives its hold up once the message goes, or its member does", async () => {
    here = app(deviceDisk(), { filesHere: tab(1) });
    const [a, b] = [file("a"), file("b")];
    here.stage(a);
    await here.send("One", "m1");
    expect([...tabs.keys()]).toEqual(["m1"]);
    await a.settle(attached("a"));
    expect([...tabs.keys()]).toEqual([]);
    here.stage(b);
    await here.send("Two", "m2");
    here.uploads.dropAll();
    await heard();
    expect([...tabs.keys()]).toEqual([]);
  });
});
