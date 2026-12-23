import { describe, expect, it, vi } from "vitest";
import { createAskThreadStore, type AskThreadStore } from "./ask-thread-store";
import type { AskExchange } from "./use-ask";

let ids = 0;

function turn(question: string, extra: Partial<AskExchange> = {}): AskExchange {
  return {
    id: `t${(ids += 1)}`,
    question,
    phase: "done",
    step: null,
    preview: "",
    answer: null,
    proposal: null,
    resolution: null,
    failure: null,
    ...extra,
  };
}

/** Puts a question in a thread as asking does, and leaves it being answered. */
function asking(
  store: AskThreadStore,
  key: string,
  question: string,
  extra: Partial<AskExchange> = {},
) {
  const thread = store.turnsOf(key);
  const abort = thread.begin()!;
  const asked = turn(question, { phase: "working", ...extra });
  thread.write((now) => [...now, asked]);
  const patch = (change: Partial<AskExchange>) =>
    thread.write((now) =>
      now.map((t) => (t.id === asked.id ? { ...t, ...change } : t)),
    );
  return {
    id: asked.id,
    abort,
    stream: (preview: string) => patch({ preview }),
    kept: (id: string) => thread.keep({ id, title: question }),
    finish: () => {
      patch({ phase: "done" });
      thread.end(abort);
    },
  };
}

const inChannel = (channelId: string, at: string) => ({
  origin: { channelId, at, after: null },
});

const row = (conversationId: string, title = "What is quorum?") => ({
  key: "list-key",
  conversationId,
  title,
});

/** The threads open since the app started (#8548). */
describe("a blank thread", () => {
  it("is what a key nothing was asked under reads as", () => {
    const store = createAskThreadStore();
    expect(store.get("nobody")).toEqual({
      exchanges: [],
      conversationId: null,
      title: null,
      from: null,
      reading: "ready",
    });
    expect(store.get("nobody")).toBe(store.get("someone"));
  });

  it("is reused by New thread, with its words, until something is asked in it", () => {
    const store = createAskThreadStore();
    const key = store.start();
    store.keepDraft(key, "What did we");
    expect(store.start()).toBe(key);
    expect(store.draft(key)).toBe("What did we");
    expect(store.held()).toEqual([]);
    asking(store, key, "What did we decide?");
    expect(store.start()).not.toBe(key);
  });

  it("takes the record of whatever started it last", () => {
    const store = createAskThreadStore();
    const from = { kind: "event" as const, id: "e1" };
    const key = store.start({ from });
    expect(store.get(key).from).toEqual(from);
    store.start();
    expect(store.get(key).from).toBeNull();
  });

  it("started with words is one of its own, holding them unsent", () => {
    const store = createAskThreadStore();
    const first = store.start();
    const second = store.start({ words: "quorum" });
    expect(second).not.toBe(first);
    expect(store.draft(second)).toBe("quorum");
    expect(store.get(second).exchanges).toEqual([]);
    // Only spaces are no words.
    expect(store.start({ words: "  " })).toBe(second);
  });

  it("keeps the words typed under a key not started here", () => {
    const store = createAskThreadStore();
    store.keepDraft("restored", "");
    store.keepDraft("restored", "half a question");
    expect(store.draft("restored")).toBe("half a question");
  });
});

describe("a thread asked in", () => {
  it("is named by its first question, then as the server named it", () => {
    const store = createAskThreadStore();
    const key = store.start();
    const first = asking(store, key, "What is\n quorum?");
    expect(store.get(key).title).toBe("What is quorum?");
    store.turnsOf(key).keep({ id: "chat-1", title: "Quorum" });
    first.finish();
    asking(store, key, "And to expel a member?");
    expect(store.get(key).title).toBe("Quorum");
  });

  it("is listed before the server has kept it", () => {
    const store = createAskThreadStore();
    const key = store.start();
    asking(store, key, "What is quorum?");
    expect(store.held()).toEqual([
      expect.objectContaining({
        key,
        conversationId: null,
        title: "What is quorum?",
        questions: 1,
        working: true,
      }),
    ]);
  });

  it("answers one question at a time, and leaves the other threads alone", () => {
    const store = createAskThreadStore();
    const one = asking(store, "one", "First?");
    expect(store.turnsOf("one").begin()).toBeNull();
    const two = asking(store, "two", "Second?");
    store.start();
    store.open(row("chat-9"));
    expect(one.abort.signal.aborted).toBe(false);
    expect(two.abort.signal.aborted).toBe(false);
    one.finish();
    expect(store.turnsOf("one").begin()).not.toBeNull();
  });

  it("lists the same rows while an answer streams, and new ones when it ends", () => {
    const store = createAskThreadStore();
    const asked = asking(store, "one", "First?", inChannel("c1", "2026-12-01"));
    const heard = vi.fn();
    store.subscribe(heard);
    const [held, busy] = [store.held(), store.busyChannels()];
    asked.stream("Quo");
    asked.stream("Quorum");
    expect(heard).toHaveBeenCalledTimes(2);
    expect(store.held()).toBe(held);
    expect(store.busyChannels()).toBe(busy);
    asked.finish();
    expect(store.held()).not.toBe(held);
  });

  it("changes a turn by its id, whichever thread it is in", () => {
    const store = createAskThreadStore();
    asking(store, "one", "First?").finish();
    const second = asking(store, "two", "Second?");
    const before = store.get("one");
    store.patchTurn(second.id, (t) => ({ ...t, preview: "patched" }));
    expect(store.get("two").exchanges[0]!.preview).toBe("patched");
    expect(store.get("one")).toBe(before);
    expect(store.withTurn(second.id)).toBe("two");
    expect(store.withTurn("none")).toBeNull();
  });
});

describe("opening a kept thread", () => {
  const chat = (question: string) => ({
    id: "chat-1",
    title: "Quorum",
    exchanges: [turn(question, { kept: true })],
  });

  it("answers its key at once, named, while the server reads it", () => {
    const store = createAskThreadStore();
    const key = store.open(row("chat-1"));
    expect(key).toBe(store.keyFor("chat-1"));
    expect(store.get(key)).toMatchObject({
      reading: "loading",
      title: "What is quorum?",
      conversationId: "chat-1",
      exchanges: [],
    });
    // Nothing is asked before its turns are there: they go with a question.
    expect(store.turnsOf(key).begin()).toBeNull();
    const { abort } = store.opening(key)!;
    expect(store.open(row("chat-1"))).toBe(key);
    expect(store.opening(key)!.abort).toBe(abort);
    store.opened(key, abort, chat("What is quorum?"));
    expect(store.get(key)).toMatchObject({ reading: "ready", title: "Quorum" });
    expect(store.opening(key)).toBeNull();
  });

  it("fills only its own thread, however late the answer", () => {
    const store = createAskThreadStore();
    const first = store.open(row("chat-1"));
    const second = store.open(row("chat-2", "Dues?"));
    store.opened(first, store.opening(first)!.abort, chat("What is quorum?"));
    expect(store.get(second)).toMatchObject({
      reading: "loading",
      title: "Dues?",
      exchanges: [],
    });
  });

  it("reads again one that was only read back, and not one asked in here", () => {
    const store = createAskThreadStore();
    const key = store.open(row("chat-1"));
    store.opened(key, store.opening(key)!.abort, chat("What is quorum?"));
    store.open(row("chat-1"));
    expect(store.get(key).reading).toBe("loading");
    store.opened(key, store.opening(key)!.abort, chat("What is quorum?"));
    asking(store, key, "And to expel a member?").finish();
    store.open(row("chat-1"));
    expect(store.get(key).reading).toBe("ready");
    expect(store.get(key).exchanges).toHaveLength(2);
  });

  it("says a read that failed, or a thread that is gone, and reads the first again", () => {
    const store = createAskThreadStore();
    const key = store.open(row("chat-1"));
    store.opened(key, store.opening(key)!.abort, "failed");
    expect(store.get(key).reading).toBe("failed");
    store.openAgain(key);
    expect(store.get(key).reading).toBe("loading");
    store.opened(key, store.opening(key)!.abort, "gone");
    store.openAgain(key);
    expect(store.get(key).reading).toBe("gone");
  });

  it("keeps its unsent words and its place", () => {
    const store = createAskThreadStore();
    const key = store.open(row("chat-1"));
    store.keepDraft(key, "And then");
    store.keepPlace(key, { top: 240, atEnd: false });
    store.start();
    store.open(row("chat-1"));
    expect(store.draft(key)).toBe("And then");
    expect(store.place(key)).toEqual({ top: 240, atEnd: false });
  });

  it("goes by the key it was started under once the server keeps it", () => {
    const store = createAskThreadStore();
    const key = store.start();
    const asked = asking(store, key, "What is quorum?");
    asked.kept("chat-1");
    asked.finish();
    expect(store.keyFor("chat-1")).toBe(key);
    expect(store.open(row("chat-1"))).toBe(key);
    // One deleted elsewhere is kept as a new chat: the old id is not its.
    store.turnsOf(key).keep({ id: "chat-2", title: "What is quorum?" });
    expect(store.keyFor("chat-2")).toBe(key);
    expect(store.keyFor("chat-1")).not.toBe(key);
  });
});

describe("the thread a channel builds on (#8548)", () => {
  it("is the one holding the newest question still shown there", () => {
    const store = createAskThreadStore();
    const general = store.forChannel("c1", { kind: "channel", id: "c1" });
    expect(store.get(general).from).toEqual({ kind: "channel", id: "c1" });
    const first = asking(
      store,
      general,
      "When is formal?",
      inChannel("c1", "2026-12-01T10:00:00Z"),
    );
    first.finish();
    expect(store.forChannel("c1", null)).toBe(general);
    const social = store.forChannel("c2", null);
    expect(social).not.toBe(general);
    // Out of the channel, out of what its next question builds on.
    store.patchTurn(first.id, (t) => ({
      ...t,
      origin: { ...t.origin!, dismissed: true },
    }));
    expect(store.forChannel("c1", null)).not.toBe(general);
    expect(store.get(general).exchanges).toHaveLength(1);
  });

  it("is never the blank thread a member may have words waiting in", () => {
    const store = createAskThreadStore();
    const blank = store.start();
    expect(store.forChannel("c1", null)).not.toBe(blank);
    expect(store.start()).toBe(blank);
  });

  it("is busy for that channel alone, whichever screen asked in it", () => {
    const store = createAskThreadStore();
    asking(store, "one", "A?", inChannel("c1", "2026-12-01T10:00:00Z"));
    asking(
      store,
      "two",
      "B?",
      inChannel("c2", "2026-12-01T10:01:00Z"),
    ).finish();
    expect([...store.busyChannels()]).toEqual(["c1"]);
    const followUp = asking(store, "two", "From the panel?");
    expect([...store.busyChannels()].sort()).toEqual(["c1", "c2"]);
    followUp.finish();
    expect([...store.busyChannels()]).toEqual(["c1"]);
  });

  it("gives channels their turns from every thread, in the order asked", () => {
    const store = createAskThreadStore();
    asking(store, "two", "Later?", inChannel("c2", "2026-12-01T10:05:00Z"));
    asking(store, "one", "First?", inChannel("c1", "2026-12-01T10:00:00Z"));
    asking(store, "three", "Not from a channel?");
    expect(store.channelTurns().map((t) => t.question)).toEqual([
      "First?",
      "Later?",
    ]);
  });
});

describe("dropping threads", () => {
  it("stops a deleted thread's question, and a screen closing can't revive it", () => {
    const store = createAskThreadStore();
    const asked = asking(store, "one", "What is quorum?");
    asked.kept("chat-1");
    store.forget("chat-1");
    expect(asked.abort.signal.aborted).toBe(true);
    expect(store.held()).toEqual([]);
    expect(store.get("one").exchanges).toEqual([]);
    store.keepDraft("one", "left in the field");
    expect(store.draft("one")).toBe("");
    // The key a list gives that chat again is not the dropped thread's.
    expect(store.keyFor("chat-1")).not.toBe("one");
  });

  it("drops every thread asked in when all are deleted, and keeps a blank one", () => {
    const store = createAskThreadStore();
    asking(store, "one", "Kept?").kept("chat-1");
    asking(store, "two", "Not kept yet?");
    const read = store.open(row("chat-2"));
    const blank = store.start();
    store.keepDraft(blank, "unsent");
    store.forgetSaved();
    expect(store.held()).toEqual([]);
    expect(store.get(read).reading).toBe("ready");
    expect(store.start()).toBe(blank);
    expect(store.draft(blank)).toBe("unsent");
  });

  it("stops everything in flight when nothing is left to show it", () => {
    const store = createAskThreadStore();
    const asked = asking(store, "one", "What is quorum?");
    const { abort } = store.opening(store.open(row("chat-9")))!;
    store.stopAll();
    expect(asked.abort.signal.aborted).toBe(true);
    expect(abort.signal.aborted).toBe(true);
  });

  it("renames an open thread without moving it in the list", () => {
    const store = createAskThreadStore();
    const first = asking(store, "one", "What is quorum?");
    first.kept("chat-1");
    const before = store.held()[0]!.updatedAt;
    store.rename("chat-1", "Quorum rules");
    expect(store.get("one").title).toBe("Quorum rules");
    expect(store.held()[0]).toMatchObject({
      title: "Quorum rules",
      updatedAt: before,
    });
  });
});
