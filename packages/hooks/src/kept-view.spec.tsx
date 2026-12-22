// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { createHookWrapper } from "./test-utils";
import { dropAllKeptDrafts } from "./kept-drafts";
import { useKeptMemory, useKeptShowAll, useKeptView } from "./kept-view";

const client = createFrappClient({ baseUrl: "http://localhost" });

function inChapter(chapterId = "chapter-a", userId = "user-1") {
  return createHookWrapper({ client, chapterId, userId });
}

function open<T>(
  name: string | null,
  start: T,
  asked?: T,
  wrapper = inChapter(),
) {
  return renderHook(() => useKeptView(name, start, asked), { wrapper });
}

afterEach(() => act(() => dropAllKeptDrafts()));

describe("a kept view (#8644)", () => {
  it("is as it was left when the page is opened again", () => {
    const first = open("calendar:month", "2026-12-22");
    expect(first.result.current[0]).toBe("2026-12-22");
    act(() => first.result.current[1]("2027-03-01"));
    first.unmount();
    expect(open("calendar:month", "2026-12-22").result.current[0]).toBe(
      "2027-03-01",
    );
  });

  it("never keeps where it starts, so an untouched page opens on today's", () => {
    open("calendar:month", "2026-12-31").unmount();
    expect(open("calendar:month", "2027-01-01").result.current[0]).toBe(
      "2027-01-01",
    );
  });

  it("shows what an address asks for over what was kept, and keeps that", () => {
    const first = open("calendar:view", "schedule");
    act(() => first.result.current[1]("month"));
    first.unmount();
    const linked = open("calendar:view", "schedule", "tasks");
    expect(linked.result.current[0]).toBe("tasks");
    linked.unmount();
    expect(open("calendar:view", "schedule").result.current[0]).toBe("tasks");
  });

  it("changes what the address asked for, once the member does", () => {
    const { result } = open("calendar:view", "schedule", "tasks");
    act(() => result.current[1]("month"));
    expect(result.current[0]).toBe("month");
  });

  it("keeps a cleared pick cleared", () => {
    const first = open<string | null>("look", "summary");
    act(() => first.result.current[1](null));
    first.unmount();
    expect(open<string | null>("look", "summary").result.current[0]).toBeNull();
  });

  it("changes from the value before it, twice in one press", () => {
    const { result } = open("count", 0);
    act(() => {
      result.current[1]((current) => current + 1);
      result.current[1]((current) => current + 1);
    });
    expect(result.current[0]).toBe(2);
  });

  it("follows its name, each with its own value", () => {
    const { result, rerender } = renderHook(
      ({ folder }) => useKeptView(`resources:${folder}`, ""),
      { wrapper: inChapter(), initialProps: { folder: "a" } },
    );
    act(() => result.current[1]("bylaws"));
    rerender({ folder: "b" });
    expect(result.current[0]).toBe("");
    rerender({ folder: "a" });
    expect(result.current[0]).toBe("bylaws");
  });

  it("is plain state with no name", () => {
    const first = open(null, "");
    act(() => first.result.current[1]("sam"));
    expect(first.result.current[0]).toBe("sam");
    first.unmount();
    expect(open(null, "").result.current[0]).toBe("");
  });

  it("stays out of another chapter and another account", () => {
    const first = open("directory:search", "");
    act(() => first.result.current[1]("sam"));
    expect(
      open("directory:search", "", undefined, inChapter("chapter-b")).result
        .current[0],
    ).toBe("");
    expect(
      open("directory:search", "", undefined, inChapter("chapter-a", "user-2"))
        .result.current[0],
    ).toBe("");
  });

  it("is gone after a sign-out, on a page still open too", () => {
    const { result } = open("directory:search", "");
    act(() => result.current[1]("sam"));
    act(() => dropAllKeptDrafts());
    expect(result.current[0]).toBe("");
  });

  it("follows what the memory of the same name is told", () => {
    const wrapper = inChapter();
    const view = open("place:/events", "/events", undefined, wrapper);
    const memory = renderHook(() => useKeptMemory(), { wrapper });
    expect(memory.result.current.read("place:/events")).toBeUndefined();
    act(() => memory.result.current.write("place:/events", "/events?day=1"));
    expect(view.result.current[0]).toBe("/events?day=1");
    expect(memory.result.current.read("place:/events")).toBe("/events?day=1");
  });

  it("shows all of a list for the search it was pressed on alone", () => {
    const list = (shown: string) =>
      renderHook(() => useKeptShowAll("backwork:all", shown), {
        wrapper: inChapter(),
      });
    const first = list("calc");
    expect(first.result.current[0]).toBe(false);
    act(() => first.result.current[1]());
    expect(first.result.current[0]).toBe(true);
    first.unmount();
    expect(list("physics").result.current[0]).toBe(false);
    expect(list("calc").result.current[0]).toBe(true);
  });
});
