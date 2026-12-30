import { describe, expect, it, vi } from "vitest";
import { FIRST_MESSAGE_WORDS } from "@repo/validation";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  requestIdOfDraft,
  sendFirstMessage,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeFirstMessage,
  takeOutsideFromDraft,
  writeDraftToOutside,
  type OutsidePerson,
} from "./first-message";

describe("a new message's first words", () => {
  it("are handed to the conversation once, and let the draft go only once queued (#7064)", () => {
    const onTaken = vi.fn();
    stageFirstMessage("c1", "Rides at six?", onTaken);
    const first = takeFirstMessage("c1");
    expect(first?.text).toBe("Rides at six?");
    // Taken is not queued: the kept draft stays until `sent`.
    expect(onTaken).not.toHaveBeenCalled();
    expect(takeFirstMessage("c1")).toBeNull();
    first?.sent();
    first?.sent();
    expect(onTaken).toHaveBeenCalledTimes(1);
  });

  it("are only the conversation's they were staged for", () => {
    stageFirstMessage("c2", "Hello");
    expect(takeFirstMessage("other")).toBeNull();
    expect(takeFirstMessage("c2")?.text).toBe("Hello");
  });
});

describe("a new message's first words, and who wrote them", () => {
  it("are never handed to another member", () => {
    const onTaken = vi.fn();
    stageFirstMessage("c3", "Mine", onTaken, "me");
    expect(takeFirstMessage("c3", "them")).toBeNull();
    expect(onTaken).not.toHaveBeenCalled();
    // Dropped, not kept for whoever asks next.
    expect(takeFirstMessage("c3", "me")).toBeNull();
  });

  it("are handed to their writer, and to a caller that names nobody", () => {
    stageFirstMessage("c4", "Mine", undefined, "me");
    expect(takeFirstMessage("c4", "me")?.text).toBe("Mine");
    stageFirstMessage("c4", "Mine", undefined, "me");
    expect(takeFirstMessage("c4")?.text).toBe("Mine");
  });
});

describe("sending a new message's first words (#7064)", () => {
  const take = (onTaken: () => void) => {
    stageFirstMessage("c5", "Rides at six?", onTaken);
    return takeFirstMessage("c5")!;
  };
  type Send = (
    text: string,
    opts: { keepDraft: true; onQueued: () => void },
  ) => Promise<unknown>;
  const how = (send: Send, composerEmpty: boolean) => ({
    send: vi.fn(send),
    composerEmpty: () => composerEmpty,
    putInComposer: vi.fn(),
    toast: vi.fn(),
  });

  it("lets the kept draft go the moment the outbox holds the words, before the send resolves", async () => {
    const onTaken = vi.fn();
    let posted: (value: unknown) => void = () => undefined;
    const ways = how(
      (_text, opts) =>
        new Promise((resolve) => {
          opts.onQueued();
          posted = resolve;
        }),
      true,
    );
    const sending = sendFirstMessage(take(onTaken), ways);
    expect(ways.send).toHaveBeenCalledWith("Rides at six?", {
      keepDraft: true,
      onQueued: expect.any(Function),
    });
    // Queued, the POST still out: the pencil no longer holds the words.
    expect(onTaken).toHaveBeenCalledTimes(1);
    posted(undefined);
    await sending;
    expect(onTaken).toHaveBeenCalledTimes(1);
    expect(ways.putInComposer).not.toHaveBeenCalled();
    expect(ways.toast).not.toHaveBeenCalled();
  });

  it("go under the id they were asked with, so they arrive once", async () => {
    stageFirstMessage("c5", "Mixer?", undefined, "me", "asked-1");
    const ways = how(async () => true, true);
    await sendFirstMessage(takeFirstMessage("c5", "me")!, ways);
    expect(ways.send).toHaveBeenCalledWith(
      "Mixer?",
      expect.objectContaining({ clientMessageId: "asked-1" }),
    );
  });

  it("keeps the kept draft when the send resolves without queueing anything", async () => {
    const onTaken = vi.fn();
    const ways = how(async () => false, true);
    await sendFirstMessage(take(onTaken), ways);
    expect(onTaken).not.toHaveBeenCalled();
  });

  it("puts refused words in an empty composer, and keeps them under the pencil too", async () => {
    const onTaken = vi.fn();
    const ways = how(async () => {
      throw new Error("full");
    }, true);
    await sendFirstMessage(take(onTaken), ways);
    expect(ways.putInComposer).toHaveBeenCalledWith("Rides at six?");
    // The composer's own save uses the storage that just failed.
    expect(onTaken).not.toHaveBeenCalled();
    expect(ways.toast).toHaveBeenCalledWith(FIRST_MESSAGE_WORDS.inComposer);
  });

  it("keeps refused words as New message's draft over a composer that holds words", async () => {
    const onTaken = vi.fn();
    // Dexie's quota failure is an AbortError, which reads as "offline"
    // elsewhere: the line says where the words are regardless.
    const abort = Object.assign(new Error("quota"), { name: "AbortError" });
    const ways = how(async () => {
      throw abort;
    }, false);
    await sendFirstMessage(take(onTaken), ways);
    expect(ways.putInComposer).not.toHaveBeenCalled();
    expect(onTaken).not.toHaveBeenCalled();
    expect(ways.toast).toHaveBeenCalledWith(FIRST_MESSAGE_WORDS.inNewMessage);
  });
});

const kai: OutsidePerson = {
  user_id: "kai",
  name: "Kai Reyes",
  avatar_url: null,
  title: "President",
  chapter: {
    id: "dnr",
    name: "Delta Nu Rho",
    mark_text: "ΔΝΡ",
    color: "#7a4a2b",
    kind: "chapter",
  },
  reach: "open",
};
const lee = { ...kai, user_id: "lee", name: "Lee Park" };

describe("a new message left unsent", () => {
  it("is kept per member and chapter, and let go once emptied", () => {
    expect(hasNewMessageDraft("me", "ch")).toBe(false);
    expect(readNewMessageDraft("me", "ch")).toEqual({ to: [], text: "" });

    keepNewMessageDraft("me", "ch", { to: ["u1"], text: "" });
    expect(hasNewMessageDraft("me", "ch")).toBe(true);
    expect(readNewMessageDraft("me", "ch")).toEqual({ to: ["u1"], text: "" });
    expect(hasNewMessageDraft("me", "other")).toBe(false);
    expect(hasNewMessageDraft("them", "ch")).toBe(false);

    // Only spaces, and nobody picked: nothing worth keeping.
    keepNewMessageDraft("me", "ch", { to: [], text: "  " });
    expect(hasNewMessageDraft("me", "ch")).toBe(false);
  });

  it("puts someone at another chapter in To alone, and never sends them words meant for others", () => {
    const draft = () => readNewMessageDraft("me", "ch3");
    // Written to nobody yet: the words are for them.
    keepNewMessageDraft("me", "ch3", { to: [], text: "Hi" });
    writeDraftToOutside("me", "ch3", kai);
    expect(draft()).toEqual({ to: [], text: "Hi", outside: kai });
    // The same person again changes nothing.
    writeDraftToOutside("me", "ch3", { ...kai });
    expect(draft()).toEqual({ to: [], text: "Hi", outside: kai });
    // Out of To again, with nobody waiting behind them.
    takeOutsideFromDraft("me", "ch3");
    expect(draft()).toEqual({ to: [], text: "Hi" });

    // Meant for a member: set aside whole, and back once they leave To.
    const toMember = { to: ["u1"], text: "Dues are late" };
    keepNewMessageDraft("me", "ch3", toMember);
    writeDraftToOutside("me", "ch3", kai);
    expect(draft()).toEqual({
      to: [],
      text: "",
      outside: kai,
      aside: toMember,
    });
    // Someone else in their place, before a word is written.
    writeDraftToOutside("me", "ch3", lee);
    expect(draft()).toMatchObject({ outside: lee, aside: toMember });
    takeOutsideFromDraft("me", "ch3");
    expect(draft()).toEqual(toMember);

    // Words written to them since aren't lost, and aren't for the next one.
    writeDraftToOutside("me", "ch3", kai);
    keepNewMessageDraft("me", "ch3", { ...draft(), text: "Mixer?" });
    writeDraftToOutside("me", "ch3", lee);
    expect(draft()).toMatchObject({ text: "", outside: lee });
    takeOutsideFromDraft("me", "ch3");
    expect(draft()).toMatchObject({ text: "Mixer?", outside: kai });
    takeOutsideFromDraft("me", "ch3");
    expect(draft()).toEqual({ to: ["u1"], text: "Dues are late\nMixer?" });

    // Back to someone whose message is the one waiting: it is theirs again,
    // and whoever else is waiting still is.
    writeDraftToOutside("me", "ch3", kai);
    keepNewMessageDraft("me", "ch3", { ...draft(), text: "Rides?" });
    writeDraftToOutside("me", "ch3", lee);
    writeDraftToOutside("me", "ch3", kai);
    expect(draft()).toMatchObject({ outside: kai, text: "Rides?" });
    expect(draft().aside?.to).toEqual(["u1"]);
    writeDraftToOutside("me", "ch3", lee);
    keepNewMessageDraft("me", "ch3", { ...draft(), text: "Formal?" });
    writeDraftToOutside("me", "ch3", kai);
    expect(draft()).toMatchObject({
      outside: kai,
      text: "Rides?",
      aside: { outside: lee, text: "Formal?", aside: { to: ["u1"] } },
    });

    keepNewMessageDraft("me", "ch3", { to: [], text: "", outside: kai });
    expect(hasNewMessageDraft("me", "ch3")).toBe(true);
    keepNewMessageDraft("me", "ch3", { to: [], text: "" });
    expect(hasNewMessageDraft("me", "ch3")).toBe(false);
  });

  it("keeps the id a request went under for as long as it is the same request", () => {
    const at = ["me", "ch4"] as const;
    const asked = { to: [], text: "Mixer?", outside: kai };
    keepNewMessageDraft(...at, asked);
    const id = requestIdOfDraft(...at);
    // Pressed again, closed and opened, or read from a newer card.
    keepNewMessageDraft(...at, {
      ...asked,
      outside: { ...kai, title: "Secretary" },
    });
    expect(requestIdOfDraft(...at)).toBe(id);
    // Set aside for someone else, and back.
    writeDraftToOutside(...at, lee);
    expect(readNewMessageDraft(...at).clientMessageId).toBeUndefined();
    takeOutsideFromDraft(...at);
    expect(requestIdOfDraft(...at)).toBe(id);
    writeDraftToOutside(...at, lee);
    writeDraftToOutside(...at, kai);
    expect(requestIdOfDraft(...at)).toBe(id);
    // Other words, or the same ones to someone else, are another request.
    keepNewMessageDraft(...at, { ...asked, text: "Mixer on Friday?" });
    const second = requestIdOfDraft(...at);
    expect(second).not.toBe(id);
    keepNewMessageDraft(...at, {
      ...asked,
      text: "Mixer on Friday?",
      outside: lee,
    });
    expect(requestIdOfDraft(...at)).not.toBe(second);
    keepNewMessageDraft(...at, { to: [], text: "" });
  });

  it("tells whoever listens when a draft is kept or let go", () => {
    const heard = vi.fn();
    const stop = subscribeNewMessageDrafts(heard);
    keepNewMessageDraft("me", "ch2", { to: [], text: "Hi" });
    keepNewMessageDraft("me", "ch2", { to: [], text: "" });
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    keepNewMessageDraft("me", "ch2", { to: [], text: "Hi" });
    expect(heard).toHaveBeenCalledTimes(2);
    keepNewMessageDraft("me", "ch2", { to: [], text: "" });
  });
});
