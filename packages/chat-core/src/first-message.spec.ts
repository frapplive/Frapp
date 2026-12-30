import { describe, expect, it, vi } from "vitest";
import { FIRST_MESSAGE_WORDS } from "@repo/validation";
import {
  draftKeyOf,
  hasNewMessageDraft,
  keepNewMessageDraft,
  leaveFirstMessage,
  NO_DRAFT,
  readNewMessageDraft,
  requestIdOfDraft,
  sameTo,
  sendFirstMessage,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeFirstMessage,
  withoutGone,
  withoutPeople,
  withPerson,
  withWords,
  writeDraftToOutside,
  type DraftPerson,
  type NewMessageDraft,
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

describe("words left for a conversation that takes none", () => {
  it("are never sent as it opens, and go to its box", () => {
    const onTaken = vi.fn();
    leaveFirstMessage("c5", "Rides?", onTaken, "me");
    expect(takeFirstMessage("c5", "me")).toBeNull();
    expect(takeFirstMessage("c5", "me", { held: true })).toMatchObject({
      text: "Rides?",
    });
    stageFirstMessage("c5", "Rides?");
    expect(takeFirstMessage("c5", "me", { held: true })).toBeNull();
    expect(takeFirstMessage("c5", "me")?.text).toBe("Rides?");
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
  can_group: true,
};
const lee = { ...kai, user_id: "lee", name: "Lee Park" };
const kaiElsewhere = { ...kai, chapter: { ...kai.chapter, id: "bto" } };
const without = (draft: NewMessageDraft, ...people: DraftPerson[]) =>
  withoutPeople(draft, new Set(people.map(draftKeyOf)));

/** The draft kept in `chapter`, and what is done to it. */
const draftIn = (chapter: string) => ({
  now: () => readNewMessageDraft("me", chapter),
  keep: (draft: NewMessageDraft) => keepNewMessageDraft("me", chapter, draft),
  writeTo: (...people: OutsidePerson[]) =>
    writeDraftToOutside("me", chapter, people),
  takeOut: (...people: DraftPerson[]) =>
    keepNewMessageDraft(
      "me",
      chapter,
      without(readNewMessageDraft("me", chapter), ...people),
    ),
});

describe("a new message left unsent", () => {
  it("is kept per member and chapter, and let go once emptied", () => {
    expect(hasNewMessageDraft("me", "ch")).toBe(false);
    expect(readNewMessageDraft("me", "ch")).toEqual({ to: [], text: "" });

    keepNewMessageDraft("me", "ch", { to: ["u1"], text: "" });
    expect(hasNewMessageDraft("me", "ch")).toBe(true);
    expect(readNewMessageDraft("me", "ch")).toEqual({ to: ["u1"], text: "" });
    expect(hasNewMessageDraft("me", "other")).toBe(false);
    expect(hasNewMessageDraft("them", "ch")).toBe(false);

    // A space typed first is held for the words after it, and is nothing yet.
    keepNewMessageDraft("me", "ch", { to: [], text: "  " });
    expect(readNewMessageDraft("me", "ch").text).toBe("  ");
    expect(hasNewMessageDraft("me", "ch")).toBe(false);
    keepNewMessageDraft("me", "ch", { to: [], text: "" });
    expect(readNewMessageDraft("me", "ch")).toBe(NO_DRAFT);
  });

  it("goes to someone at another chapter without words meant for others", () => {
    const { now, keep, writeTo, takeOut } = draftIn("ch3");
    // Written to nobody yet: the words are for them.
    keep({ to: [], text: "Hi" });
    writeTo(kai);
    expect(now()).toEqual({ to: [kai], text: "Hi" });
    const held = now();
    // Pressed again, they are as they are known now.
    writeTo({ ...kai, reach: "request" });
    expect(now()).toEqual({ ...held, to: [{ ...kai, reach: "request" }] });
    // Out of To again, with nobody waiting behind them.
    takeOut(kai);
    expect(now()).toEqual({ to: [], text: "Hi" });

    // Meant for a member: set aside whole, and back once they leave To.
    const toMember = { to: ["u1"], text: "Dues are late" };
    keep(toMember);
    writeTo(kai);
    expect(now()).toEqual({ to: [kai], text: "", aside: toMember });
    // Someone else in their place, before a word is written.
    writeTo(lee);
    expect(now()).toMatchObject({ to: [lee], aside: toMember });
    takeOut(lee);
    expect(now()).toEqual(toMember);

    // Words written to them since aren't lost, and aren't for the next one.
    writeTo(kai);
    keep(withWords(now(), "Mixer?"));
    writeTo(lee);
    expect(now()).toMatchObject({ text: "", to: [lee] });
    takeOut(lee);
    expect(now()).toMatchObject({ text: "Mixer?", to: [kai] });
    takeOut(kai);
    expect(now()).toEqual({ to: ["u1"], text: "Dues are late\nMixer?" });
    keep(NO_DRAFT);
  });

  it("comes back to people whose message is the one waiting, behind nobody else's", () => {
    const { now, keep, writeTo } = draftIn("ch5");
    keep({ to: ["u1"], text: "Dues" });
    writeTo(kai, lee);
    keep(withWords(now(), "Rides?"));
    writeTo(lee);
    keep(withWords(now(), "Formal?"));
    // The same two in another order, who aren't either of them alone.
    writeTo(lee, kai);
    expect(now()).toMatchObject({
      text: "Rides?",
      aside: { to: [lee], text: "Formal?", aside: { to: ["u1"] } },
    });
    expect(now().to).toHaveLength(2);
    keep(NO_DRAFT);
  });

  it("sets several people picked by hand aside, and nobody who is a press away", () => {
    const { now, keep, writeTo, takeOut } = draftIn("ch7");
    const picked = { to: [kai, lee], text: "" };
    keep(picked);
    writeTo(kaiElsewhere);
    expect(now()).toEqual({ to: [kaiElsewhere], text: "", aside: picked });
    takeOut(kaiElsewhere);
    expect(now()).toEqual(picked);
    // Behind Message all too, which is itself replaced while it is untouched.
    writeDraftToOutside("me", "ch7", [kaiElsewhere, lee], { all: true });
    writeTo(kai);
    expect(now()).toEqual({ to: [kai], text: "", aside: picked });
    writeTo(lee);
    expect(now()).toEqual({ to: [lee], text: "", aside: picked });
    keep(NO_DRAFT);
  });

  it("leaves words to nobody once whoever they were for can't be written to, never to another", () => {
    const { now, keep, writeTo } = draftIn("ch8");
    const aside = { to: [lee], text: "Dues" };
    const draft = { to: ["u1"], text: "Mixer?", aside };
    const gone = (from: NewMessageDraft) => withoutGone(from, new Set(["u1"]));
    expect(gone(draft)).toEqual({ to: [], text: "Mixer?", aside });
    expect(gone({ ...draft, to: ["u1", kai] })).toMatchObject({ to: [kai] });
    // With none written, there is nothing to give to anybody else.
    expect(gone({ ...draft, text: "" })).toEqual(aside);
    expect(gone(aside)).toBe(aside);

    // What waits comes back once those words are gone, and joins them for the
    // one it was to.
    keep(gone(draft));
    keep(withWords(now(), ""));
    expect(now()).toEqual(aside);
    keep(gone(draft));
    writeTo(lee);
    expect(now()).toEqual({ to: [lee], text: "Dues\nMixer?" });
    keep(NO_DRAFT);
  });

  it("holds several people, each once, whichever chapter they were picked in", () => {
    const both = withPerson(withPerson(NO_DRAFT, "u1"), kai);
    expect(both.to).toEqual(["u1", kai]);
    expect(withPerson(both, "u1")).toBe(both);
    expect(withPerson(both, kaiElsewhere)).toBe(both);
    expect(withPerson(both, "kai")).toBe(both);
    // One chapter's Kai isn't the other's to take out.
    expect(without(both, kaiElsewhere)).toBe(both);
    expect(without(both, kai).to).toEqual(["u1"]);
    expect(sameTo(both.to, [kai, "u1"])).toBe(true);
    expect(sameTo(both.to, ["u1", kaiElsewhere])).toBe(false);
    expect(sameTo(both.to, ["u1"])).toBe(false);
  });

  it("brings back what was set aside only once nobody is left in To", () => {
    const aside = { to: ["u1"], text: "Dues" };
    const draft = { to: [kai, lee], text: "", aside };
    const one = without(draft, kai);
    expect(one).toMatchObject({ to: [lee], aside });
    expect(without(one, lee)).toEqual(aside);
    expect(without(draft, kai, lee)).toEqual(aside);
  });

  it("is from Message all until To is changed by hand", () => {
    const { now, keep } = draftIn("ch6");
    writeDraftToOutside("me", "ch6", [kai, lee], { all: true });
    expect(now().fromAll).toBe(true);
    expect(withWords(now(), "Mixer?").fromAll).toBe(true);
    expect(without(now(), lee).fromAll).toBeUndefined();
    expect(withPerson(now(), "u1").fromAll).toBeUndefined();
    // And still is once it comes back from behind another.
    keep(withWords(now(), "Mixer?"));
    writeDraftToOutside("me", "ch6", [lee]);
    expect(now().fromAll).toBeUndefined();
    writeDraftToOutside("me", "ch6", [kai, lee]);
    expect(now().fromAll).toBe(true);
    keep(NO_DRAFT);
  });

  it("keeps the id a request went under for as long as it is the same request", () => {
    const at = ["me", "ch4"] as const;
    const { now, keep, writeTo, takeOut } = draftIn("ch4");
    keep({ to: [kai], text: "Mixer?" });
    const id = requestIdOfDraft(...at);
    expect(requestIdOfDraft(...at)).toBe(id);
    expect(withWords(now(), "Mixer?").clientMessageId).toBe(id);
    // Set aside for someone else, and back.
    writeTo(lee);
    expect(now().clientMessageId).toBeUndefined();
    takeOut(lee);
    expect(requestIdOfDraft(...at)).toBe(id);
    writeTo(lee);
    writeTo(kai);
    expect(requestIdOfDraft(...at)).toBe(id);
    // Other words, or the same ones to anyone else, are another request.
    const same = now();
    keep(withWords(now(), "Mixer on Friday?"));
    expect(requestIdOfDraft(...at)).not.toBe(id);
    expect(withPerson(same, lee).clientMessageId).toBeUndefined();
    expect(without(same, kai).clientMessageId).toBeUndefined();
    keep(NO_DRAFT);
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
