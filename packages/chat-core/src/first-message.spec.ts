import { describe, expect, it, vi } from "vitest";
import { FIRST_MESSAGE_WORDS } from "@repo/validation";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  sendFirstMessage,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeFirstMessage,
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
  const how = (send: () => Promise<unknown>, composerEmpty: boolean) => ({
    send: vi.fn(send),
    composerEmpty: () => composerEmpty,
    putInComposer: vi.fn(),
    toast: vi.fn(),
  });

  it("lets the kept draft go once the words are queued", async () => {
    const onTaken = vi.fn();
    const ways = how(async () => undefined, true);
    await sendFirstMessage(take(onTaken), ways);
    expect(ways.send).toHaveBeenCalledWith("Rides at six?", {
      keepDraft: true,
    });
    expect(onTaken).toHaveBeenCalledTimes(1);
    expect(ways.putInComposer).not.toHaveBeenCalled();
    expect(ways.toast).not.toHaveBeenCalled();
  });

  it("puts refused words in an empty composer, and lets the kept draft go", async () => {
    const onTaken = vi.fn();
    const full = new Error("full");
    const ways = how(async () => {
      throw full;
    }, true);
    await sendFirstMessage(take(onTaken), ways);
    expect(ways.putInComposer).toHaveBeenCalledWith("Rides at six?");
    expect(onTaken).toHaveBeenCalledTimes(1);
    expect(ways.toast).toHaveBeenCalledWith(
      full,
      FIRST_MESSAGE_WORDS.inComposer,
    );
  });

  it("keeps refused words as New message's draft over a composer that holds words", async () => {
    const onTaken = vi.fn();
    const full = new Error("full");
    const ways = how(async () => {
      throw full;
    }, false);
    await sendFirstMessage(take(onTaken), ways);
    expect(ways.putInComposer).not.toHaveBeenCalled();
    expect(onTaken).not.toHaveBeenCalled();
    expect(ways.toast).toHaveBeenCalledWith(
      full,
      FIRST_MESSAGE_WORDS.inNewMessage,
    );
  });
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

    // Only spaces, and nobody picked: nothing worth keeping.
    keepNewMessageDraft("me", "ch", { to: [], text: "  " });
    expect(hasNewMessageDraft("me", "ch")).toBe(false);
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
