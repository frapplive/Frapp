// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { createHookWrapper } from "./test-utils";
import {
  dropAllKeptDrafts,
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
  writeKeptDraft,
} from "./kept-drafts";

const client = createFrappClient({ baseUrl: "http://localhost" });

function inChapter(chapterId: string, userId = "user-1") {
  return createHookWrapper({ client, chapterId, userId });
}

afterEach(() => dropAllKeptDrafts());

describe("kept drafts (#4593)", () => {
  it("keeps a chapter's draft out of another chapter's form", () => {
    const a = renderHook(() => useKeptDraftKeys(), {
      wrapper: inChapter("chapter-a"),
    }).result.current;
    const b = renderHook(() => useKeptDraftKeys(), {
      wrapper: inChapter("chapter-b"),
    }).result.current;
    const otherUser = renderHook(() => useKeptDraftKeys(), {
      wrapper: inChapter("chapter-a", "user-2"),
    }).result.current;
    writeKeptDraft(a.draft("event-create"), { name: "Rush" });
    expect(hasKeptDraft(a.draft("event-create"))).toBe(true);
    expect(hasKeptDraft(b.draft("event-create"))).toBe(false);
    // Nor out of the same chapter for another account on the same tab.
    expect(hasKeptDraft(otherUser.draft("event-create"))).toBe(false);
    expect(hasUnsavedWork()).toBe(true);
    dropAllKeptDrafts();
    expect(hasUnsavedWork()).toBe(false);
  });

  it("holds a draft out of the store while a save runs, and puts it back if it fails", () => {
    const wrapper = inChapter("chapter-a");
    const key = renderHook(() => useKeptDraftKeys(), {
      wrapper,
    }).result.current.draft("note");
    const form = renderHook(
      ({ value }: { value: { text: string } }) =>
        useKeptFormDraft("note", true, value),
      { wrapper, initialProps: { value: { text: "" } } },
    );
    act(() => {
      form.result.current.take();
    });
    form.rerender({ value: { text: "" } });
    form.rerender({ value: { text: "Hi" } });
    act(() => form.result.current.hold());
    expect(hasKeptDraft(key)).toBe(false);
    act(() => form.result.current.release());
    expect(readKeptDraft(key)).toEqual({ text: "Hi" });
  });

  it("reopens on what it sent while the save is in flight, and the outcome settles it", () => {
    const wrapper = inChapter("chapter-a");
    const key = renderHook(() => useKeptDraftKeys(), {
      wrapper,
    }).result.current.draft("note");
    const form = renderHook(
      ({ value, open }: { value: { text: string }; open: boolean }) =>
        useKeptFormDraft("note", open, value),
      { wrapper, initialProps: { value: { text: "" }, open: true } },
    );
    act(() => {
      form.result.current.take();
    });
    form.rerender({ value: { text: "" }, open: true });
    form.rerender({ value: { text: "Hi" }, open: true });
    act(() => form.result.current.hold());
    // Closed and reopened before the save lands: the form opens on what it
    // sent, not a blank, and nothing goes back to the store meanwhile.
    form.rerender({ value: { text: "Hi" }, open: false });
    let reopened: { text: string } | undefined;
    act(() => {
      reopened = form.result.current.take();
    });
    expect(reopened).toEqual({ text: "Hi" });
    form.rerender({ value: { text: "Hi" }, open: true });
    form.rerender({ value: { text: "Hi" }, open: true });
    expect(hasKeptDraft(key)).toBe(false);
    act(() => form.result.current.release());
    expect(readKeptDraft(key)).toEqual({ text: "Hi" });
  });

  it("puts a failed save back as it was sent once the form has become another one", () => {
    const wrapper = inChapter("chapter-a");
    const keys = renderHook(() => useKeptDraftKeys(), { wrapper }).result
      .current;
    const form = renderHook(
      ({ name, value }: { name: string; value: { text: string } }) =>
        useKeptFormDraft(name, true, value),
      { wrapper, initialProps: { name: "zone:a", value: { text: "" } } },
    );
    act(() => {
      form.result.current.take();
    });
    form.rerender({ name: "zone:a", value: { text: "" } });
    form.rerender({ name: "zone:a", value: { text: "Library" } });
    const sentFrom = form.result.current;
    act(() => sentFrom.hold());
    // The officer opens zone B before zone A's save fails.
    form.rerender({ name: "zone:b", value: { text: "Library" } });
    act(() => {
      form.result.current.take();
    });
    form.rerender({ name: "zone:b", value: { text: "Gym" } });
    act(() => sentFrom.release());
    expect(readKeptDraft(keys.draft("zone:a"))).toEqual({ text: "Library" });
    // Zone B keeps its own.
    form.rerender({ name: "zone:b", value: { text: "Gym" } });
    expect(readKeptDraft(keys.draft("zone:b"))).toEqual({ text: "Gym" });
  });

  it("keeps an edited form, and nothing for one left as it opened", () => {
    const wrapper = inChapter("chapter-a");
    const key = renderHook(() => useKeptDraftKeys(), {
      wrapper,
    }).result.current.draft("note");
    const form = renderHook(
      ({ value }: { value: { text: string } }) => {
        const kept = useKeptFormDraft("note", true, value);
        return kept;
      },
      { wrapper, initialProps: { value: { text: "" } } },
    );
    act(() => {
      form.result.current.take();
    });
    form.rerender({ value: { text: "" } });
    expect(hasKeptDraft(key)).toBe(false);
    form.rerender({ value: { text: "Hi" } });
    expect(readKeptDraft(key)).toEqual({ text: "Hi" });
    // Back to how it opened: nothing worth keeping.
    form.rerender({ value: { text: "" } });
    expect(hasKeptDraft(key)).toBe(false);
  });

  it("drops everything on sign-out or a chapter switch", () => {
    writeKeptDraft("k", { a: 1 });
    dropAllKeptDrafts();
    expect(hasKeptDraft("k")).toBe(false);
  });
});
