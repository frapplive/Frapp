/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatActionContext } from "@repo/chat-core/chat-client";
import { stubOutbox } from "@repo/chat-core/test/outbox-stub";
import {
  attached,
  failingOnline,
  heard,
  refused,
} from "@repo/chat-core/test/staged-file";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { pickInto } from "@/tests/picked-files";
import { sendingDropNotice, sendingFiles } from "./sending-files";
import { stagedFiles } from "./staged-files";

/**
 * What web adds to a message sent before its files are up (#9543): they go
 * with the page, so the browser, a chapter switch and a sign-out ask first.
 */
const outbox = stubOutbox();
const ctx = {
  queryClient: new QueryClient(),
  apiClient: { POST: vi.fn(async () => ({ data: undefined, error: {} })) },
  userId: "user-1",
  chapterId: "chapter-1",
  outbox,
  net: { isOffline: () => false, subscribe: () => () => undefined },
} as unknown as ChatActionContext;

const png = (name: string): [string, string] => [name, "image/png"];

/** Sends `names` from the box of `c1` while they are still going up. */
async function sendAhead(clientMessageId: string, ...names: string[]) {
  const files = pickInto("c1", ...names.map(png));
  await sendingFiles.send(ctx, "c1", {
    channelId: "c1",
    content: "rides",
    clientMessageId,
  });
  return files;
}

/** Whether the browser would ask before the tab closes. */
const asks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  useChapterStore.setState({ activeChapterId: "chapter-1" });
});
afterEach(() => {
  stagedFiles.dropAll();
  vi.clearAllMocks();
});

describe("leaving while a sent message's files go up (#9543)", () => {
  it("asks before the tab closes until they are in, and never for what is only in the box", async () => {
    pickInto("c2", png("later.png"));
    expect(asks()).toBe(false);

    const [one, two] = await sendAhead("m1", "a.png", "b.png");
    expect(asks()).toBe(true);
    await one!.settle(attached("a.png"));
    expect(asks()).toBe(true);
    await two!.settle(attached("b.png"));
    expect(asks()).toBe(false);
  });

  it("still asks over one that failed and can be sent again, not over one that can't", async () => {
    const [lost] = await sendAhead("m1", "a.png");
    await failingOnline(() => lost!.settle(refused("No connection", true)));
    expect(asks()).toBe(true);
    stagedFiles.dropAll();

    const [no] = await sendAhead("m2", "b.png");
    await no!.settle(refused("Too large"));
    expect(asks()).toBe(false);
  });

  it("says how many a switch or a sign-out would drop", async () => {
    expect(sendingDropNotice("switch")).toBeNull();
    const [one] = await sendAhead("m1", "a.png", "b.png");
    expect(sendingDropNotice("sign-out")).toBe(
      "2 files you sent aren't uploaded yet. Signing out drops them.",
    );
    await one!.settle(attached("a.png"));
    expect(sendingDropNotice("switch")).toBe(
      "1 file you sent isn't uploaded yet. Switching chapters drops it.",
    );
  });
});

describe("another chapter (#9543)", () => {
  it("stops what the last one's messages were sending, and keeps what is only in a box", async () => {
    const [going] = await sendAhead("m1", "a.png");
    const [waiting] = pickInto("c2", png("later.png"));
    useChapterStore.getState().setActiveChapterId("chapter-2");
    await heard();
    expect(going!.cancel).toHaveBeenCalledOnce();
    expect(sendingFiles.filesOf("m1")).toEqual([]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:a.png");
    expect(outbox.letFilesGo).toHaveBeenCalledWith("m1");
    expect(asks()).toBe(false);
    expect(waiting!.cancel).not.toHaveBeenCalled();
    expect(stagedFiles.rowsIn("c2").map(({ filename }) => filename)).toEqual([
      "later.png",
    ]);
  });

  it("keeps them while the first chapter is only being read", async () => {
    useChapterStore.setState({ activeChapterId: null });
    await sendAhead("m1", "a.png");
    useChapterStore.getState().setActiveChapterId("chapter-1");
    expect(sendingFiles.filesOf("m1")).toHaveLength(1);
  });
});
