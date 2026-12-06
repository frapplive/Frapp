import { describe, expect, it, vi } from "vitest";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeFirstMessage,
} from "./first-message";

describe("a new message's first words", () => {
  it("are handed to the conversation once, and say when they were taken", () => {
    const onTaken = vi.fn();
    stageFirstMessage("c1", "Rides at six?", onTaken);
    expect(onTaken).not.toHaveBeenCalled();
    expect(takeFirstMessage("c1")).toBe("Rides at six?");
    expect(onTaken).toHaveBeenCalledTimes(1);
    expect(takeFirstMessage("c1")).toBeNull();
    expect(onTaken).toHaveBeenCalledTimes(1);
  });

  it("are only the conversation's they were staged for", () => {
    stageFirstMessage("c2", "Hello");
    expect(takeFirstMessage("other")).toBeNull();
    expect(takeFirstMessage("c2")).toBe("Hello");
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
    expect(takeFirstMessage("c4", "me")).toBe("Mine");
    stageFirstMessage("c4", "Mine", undefined, "me");
    expect(takeFirstMessage("c4")).toBe("Mine");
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
