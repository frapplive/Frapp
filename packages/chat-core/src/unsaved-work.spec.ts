import { describe, expect, it, vi } from "vitest";
import { keepNewMessageDraft, stageFirstMessage } from "./first-message";
import { stagedUploads } from "./staged-uploads";
import { countsAsUnsaved, hasUnsavedWork } from "./unsaved-work";

describe("unsaved work", () => {
  it("is held while any store says it holds some", () => {
    expect(hasUnsavedWork()).toBe(false);
    let held = false;
    const stop = countsAsUnsaved(() => held);
    expect(hasUnsavedWork()).toBe(false);
    held = true;
    expect(hasUnsavedWork()).toBe(true);
    stop();
    expect(hasUnsavedWork()).toBe(false);
  });

  it("counts a new message being written until it is let go", () => {
    keepNewMessageDraft("me", "chapter", { to: [], text: "Hey" });
    expect(hasUnsavedWork()).toBe(true);
    keepNewMessageDraft("me", "chapter", { to: [], text: "" });
    expect(hasUnsavedWork()).toBe(false);
  });

  it("counts a photo waiting in the message box until it is dropped", () => {
    const staged = stagedUploads<{ filename: string }>();
    staged.stage("channel", [
      { filename: "a.jpg", upload: vi.fn(() => new Promise<never>(() => {})) },
    ]);
    expect(hasUnsavedWork()).toBe(true);
    staged.dropAll();
    expect(hasUnsavedWork()).toBe(false);
  });

  it("counts a first message its conversation hasn't taken", () => {
    stageFirstMessage("channel", "Hey");
    expect(hasUnsavedWork()).toBe(true);
  });
});
