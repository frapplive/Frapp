import { act, create } from "react-test-renderer";
import { useCallback, useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskPostStage } from "@repo/hooks/ask-channel-turns";
import type { ChatMessage } from "@repo/chat-core/types";
import { NO_DRAFT_PICKS } from "@repo/validation";
import { useComposerTarget } from "./use-composer-target";

const errorToast = vi.hoisted(() => vi.fn());
vi.mock("../ui/toast", () => ({ errorToast }));
vi.mock("@repo/hooks", async () => {
  const [turns, names] = await Promise.all([
    vi.importActual<typeof import("@repo/hooks/ask-channel-turns")>(
      "@repo/hooks/ask-channel-turns",
    ),
    vi.importActual<typeof import("@repo/hooks/display-names")>(
      "@repo/hooks/display-names",
    ),
  ]);
  return {
    useAskPostInComposer: turns.useAskPostInComposer,
    resolveAuthorLabel: names.resolveAuthorLabel,
  };
});

type Phase = AskPostStage["flow"]["stage"];
type Box = ReturnType<typeof useComposerTarget>;

const message = (id: string, over: Partial<ChatMessage> = {}) =>
  ({
    id,
    content: `Words of ${id}`,
    sender_id: "u1",
    ...over,
  }) as unknown as ChatMessage;
const FORWARD = {
  kind: "forward",
  messageId: "f1",
  name: null,
  text: "Passed on",
} as const;

const send = vi.fn(async () => true);
const setDraft = vi.fn();
const setDraftPicks = vi.fn();
/** The screen's box as last drawn, and what the specs change under it. */
const live = {} as {
  box: Box;
  /** The turn whose answer is on its way to being posted. */
  turnId: string | null;
  setAt: (
    next: (was: { id: string | null; phase: Phase; posted: number }) => {
      id: string | null;
      phase: Phase;
      posted: number;
    },
  ) => void;
  setMessages: (next: (all: ChatMessage[]) => ChatMessage[]) => void;
};
const answer = (id: string | null, phase: Phase, posted?: number) =>
  act(() => live.setAt((was) => ({ id, phase, posted: posted ?? was.posted })));
const deleteMessage = (id: string) =>
  act(() =>
    live.setMessages((all) =>
      all.map((one) => (one.id === id ? { ...one, is_deleted: true } : one)),
    ),
  );

function Screen() {
  const [messages, setMessages] = useState([message("m1"), message("m2")]);
  const [at, setAt] = useState({
    id: null as string | null,
    phase: "idle" as Phase,
    posted: 0,
  });
  const cancel = useCallback(
    () => setAt((was) => ({ ...was, id: null, phase: "idle" })),
    [],
  );
  const stage = {
    turnId: at.id,
    turn: at.id ? { id: at.id, question: "When?", answer: null } : null,
    posted: at.posted,
    stage: () => undefined,
    cancel,
    flow: {
      stage: at.phase,
      restricted: [],
      changed: false,
      failure: null,
      start: () => undefined,
      confirm: () => setAt((was) => ({ ...was, phase: "posting" })),
      cancel,
    },
  } as unknown as AskPostStage;
  const box = useComposerTarget({
    chat: { messages, send, setDraft, setDraftPicks } as unknown as Parameters<
      typeof useComposerTarget
    >[0]["chat"],
    stage,
    nameFor: () => "Jordan Ellis",
    authorOf: (() => ({
      src: "https://a.test/face",
      tint: null,
    })) as unknown as Parameters<typeof useComposerTarget>[0]["authorOf"],
  });
  useEffect(() => {
    Object.assign(live, { box, turnId: at.id, setAt, setMessages });
  }, [box, at.id]);
  return null;
}

const waiting = () => {
  const { target } = live.box;
  if (!target) return null;
  if (target.kind === "ask") return `ask ${target.turnId}`;
  return target.kind === "card" ? "card" : `${target.kind} ${target.messageId}`;
};
const press = (work: () => unknown) =>
  act(async () => {
    await work();
  });

beforeEach(() => {
  vi.clearAllMocks();
  send.mockImplementation(async () => true);
  act(() => void create(<Screen />));
});

describe("what waits in the box", () => {
  it("counts as waiting, whatever it is", async () => {
    for (const start of [
      () => live.box.startReply(message("m1")),
      () => live.box.startEdit(message("m1")),
      () => live.box.replace(FORWARD),
    ]) {
      expect(live.box.isWaiting()).toBe(false);
      await press(start);
      expect(live.box.isWaiting()).toBe(true);
      await press(() => live.box.cancel());
    }
    answer("t1", "confirm");
    expect(live.box.isWaiting()).toBe(true);
  });

  it("keeps an answer that arrives as a reply's message is deleted", async () => {
    await press(() => live.box.startReply(message("m1")));
    answer("t1", "checking");
    act(() => {
      live.setAt((was) => ({ ...was, phase: "confirm" }));
      live.setMessages((all) =>
        all.map((one) => ({ ...one, is_deleted: true })),
      );
    });
    expect(waiting()).toBe("ask t1");
    expect(live.turnId).toBe("t1");
  });

  it("gives up an answer being posted when a reply starts, its note with it", async () => {
    answer("t1", "confirm");
    await press(() => live.box.askPost!.post("See you there", []));
    await press(() => live.box.startReply(message("m1")));
    expect(live.turnId).toBeNull();
    answer(null, "idle", 1);
    await press(() => undefined);
    expect(send).not.toHaveBeenCalled();
    expect(setDraft).not.toHaveBeenCalled();
    expect(waiting()).toBe("reply m1");
  });

  it("is one thing: each one started takes the place of the last", async () => {
    expect(waiting()).toBeNull();
    await press(() => live.box.startReply(message("m1")));
    expect(waiting()).toBe("reply m1");
    expect(live.box.target).toMatchObject({
      name: "Jordan Ellis",
      author: { src: "https://a.test/face" },
    });
    await press(() => live.box.startEdit(message("m2")));
    expect(waiting()).toBe("edit m2");
    expect(live.box.target).toMatchObject({ text: "Words of m2" });
    await press(() => live.box.replace(FORWARD));
    expect(waiting()).toBe("forward f1");
    answer("t1", "confirm");
    expect(waiting()).toBe("ask t1");
    expect(live.box.askPost).not.toBeNull();
    await press(() => live.box.startReply(message("m1")));
    expect(waiting()).toBe("reply m1");
    expect(live.box.askPost).toBeNull();
  });

  it("gives up an answer still being checked, so it can't take the box back", async () => {
    for (const start of [
      () => live.box.startReply(message("m1")),
      () => live.box.startEdit(message("m1")),
      () => live.box.replace(FORWARD),
    ]) {
      answer("t1", "checking");
      await press(start);
      expect(live.turnId).toBeNull();
      expect(waiting()).not.toBeNull();
    }
  });

  it("goes with its message when that is deleted, except a forward", async () => {
    await press(() => live.box.startReply(message("m1")));
    deleteMessage("m2");
    expect(waiting()).toBe("reply m1");
    deleteMessage("m1");
    expect(waiting()).toBeNull();
    await press(() => live.box.startEdit(message("m2")));
    // Started on one already deleted: nothing opens.
    expect(waiting()).toBeNull();
    await press(() => live.box.replace({ ...FORWARD, messageId: "m1" }));
    expect(waiting()).toBe("forward m1");
  });

  it("is taken out by its own button, an answer's post with it", async () => {
    for (const start of [
      () => live.box.startReply(message("m1")),
      () => live.box.startEdit(message("m1")),
      () => live.box.replace(FORWARD),
    ]) {
      await press(start);
      await press(() => live.box.cancel());
      expect(waiting()).toBeNull();
    }
    answer("t1", "confirm");
    await press(() => live.box.cancel());
    expect(waiting()).toBeNull();
    expect(live.box.askPost).toBeNull();
  });
});

describe("the remove, with an answer on its way", () => {
  it("gives up an answer being posted, so its note stays in the box", async () => {
    answer("t1", "confirm");
    await press(() => live.box.askPost!.post("See you there", []));
    await press(() => live.box.cancel());
    expect(live.turnId).toBeNull();
    answer(null, "idle", 1);
    await press(() => undefined);
    expect(send).not.toHaveBeenCalled();
    expect(setDraft).not.toHaveBeenCalled();
  });

  it("on a reply, leaves an answer being checked to arrive", async () => {
    await press(() => live.box.startReply(message("m1")));
    answer("t1", "checking");
    await press(() => live.box.cancel());
    expect(live.turnId).toBe("t1");
    answer("t1", "confirm");
    expect(waiting()).toBe("ask t1");
  });
});

describe("a reply going with a send", () => {
  it("is taken once, however fast the second press, and only a reply is", async () => {
    await press(() => live.box.startReply(message("m1")));
    expect(live.box.isWaiting()).toBe(true);
    await press(() => {
      expect(live.box.takeReply()).toMatchObject({ messageId: "m1" });
      expect(live.box.takeReply()).toBeNull();
    });
    expect(live.box.isWaiting()).toBe(false);
    expect(waiting()).toBeNull();
    await press(() => live.box.startEdit(message("m1")));
    expect(live.box.takeReply()).toBeNull();
    expect(waiting()).toBe("edit m1");
  });

  it("comes back when it couldn't go, unless something else waits by then", async () => {
    await press(() => live.box.startReply(message("m1")));
    let reply: ReturnType<Box["takeReply"]> = null;
    await press(() => (reply = live.box.takeReply()));
    await press(() => live.box.giveBack(reply!));
    expect(waiting()).toBe("reply m1");
    await press(() => live.box.takeReply());
    await press(() => live.box.startEdit(message("m2")));
    await press(() => live.box.giveBack(reply!));
    expect(waiting()).toBe("edit m2");
    await press(() => live.box.replace(FORWARD));
    await press(() => live.box.giveBack(reply!));
    expect(waiting()).toBe("forward f1");
  });

  it("goes with the next send when it was taken and given back at once", async () => {
    await press(() => live.box.startReply(message("m1")));
    await press(() => live.box.giveBack(live.box.takeReply()!));
    expect(waiting()).toBe("reply m1");
    expect(live.box.isWaiting()).toBe(true);
    await press(() =>
      expect(live.box.takeReply()).toMatchObject({ messageId: "m1" }),
    );
  });
});

describe("a reply whose message was deleted while it was out", () => {
  it("doesn't come back, and nothing counts as waiting", async () => {
    await press(() => live.box.startReply(message("m1")));
    let reply: ReturnType<Box["takeReply"]> = null;
    await press(() => (reply = live.box.takeReply()));
    deleteMessage("m1");
    await press(() => live.box.giveBack(reply!));
    expect(waiting()).toBeNull();
    expect(live.box.isWaiting()).toBe(false);
  });
});

describe("an answer posted here", () => {
  const PICKS = [{ user_id: "u1", label: "Jordan Ellis" }];
  const post = async () => {
    answer("t1", "confirm");
    await press(() => live.box.askPost!.post("See you there", PICKS));
  };

  it("sends the note after it, keeping what the box hid, and empties the box", async () => {
    await post();
    expect(send).not.toHaveBeenCalled();
    answer(null, "idle", 1);
    await press(() => undefined);
    expect(send).toHaveBeenCalledExactlyOnceWith("See you there", {
      mentionPicks: PICKS,
      keepDraft: true,
    });
    expect(setDraft).toHaveBeenCalledExactlyOnceWith("");
    expect(setDraftPicks).toHaveBeenCalledOnce();
    const change = setDraftPicks.mock.calls[0]![0] as (was: unknown) => unknown;
    expect(change({ people: PICKS, links: [] })).toEqual(NO_DRAFT_PICKS);
    expect(waiting()).toBeNull();
  });

  it("says so when its note couldn't be sent", async () => {
    send.mockImplementation(async () => {
      throw new Error("no");
    });
    await post();
    answer(null, "idle", 1);
    await press(() => undefined);
    expect(errorToast).toHaveBeenCalledOnce();
  });
});

describe("something on its way", () => {
  it("counts until every request is answered, a failed one too", async () => {
    let fail = () => undefined as void;
    let land = () => undefined as void;
    const failed = vi.fn();
    await press(() => {
      live.box
        .whileOut(new Promise<void>((_, no) => (fail = () => no(new Error()))))
        .catch(failed);
      void live.box.whileOut(new Promise<void>((ok) => (land = ok)));
    });
    expect(live.box.isOut).toBe(true);
    await press(() => fail());
    expect(failed).toHaveBeenCalledOnce();
    expect(live.box.isOut).toBe(true);
    await press(() => land());
    expect(live.box.isOut).toBe(false);
  });
});
