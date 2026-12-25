// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  EMPTY_SEMESTER_DRAFT,
  SEMESTER_PAGE_WORDS,
  isDraftStarted,
  newSemesterForm,
  useSemesterDraft,
} from "./semester-draft";
import { createHookWrapper } from "./test-utils";
import type { SemesterArchive } from "./use-semesters";

const client = createFrappClient({ baseUrl: "http://localhost" });

function inChapter(chapterId: string, userId = "user-1") {
  return createHookWrapper({ client, chapterId, userId });
}

afterEach(() => dropAllKeptDrafts());

const spring: SemesterArchive = {
  id: "a1",
  label: "Spring 2026",
  start_date: "2026-01-12",
  end_date: "2026-05-09",
  created_at: "2026-05-10T12:00:00.000Z",
};

describe("isDraftStarted", () => {
  it("is false for an untouched form and a name of spaces", () => {
    expect(isDraftStarted(undefined)).toBe(false);
    expect(isDraftStarted(EMPTY_SEMESTER_DRAFT)).toBe(false);
    expect(isDraftStarted({ ...EMPTY_SEMESTER_DRAFT, label: "  " })).toBe(
      false,
    );
  });

  it("is true once a name, a day or the switch is set", () => {
    expect(isDraftStarted({ ...EMPTY_SEMESTER_DRAFT, label: "Fall" })).toBe(
      true,
    );
    expect(
      isDraftStarted({ ...EMPTY_SEMESTER_DRAFT, start: "2026-08-24" }),
    ).toBe(true);
    expect(
      isDraftStarted({ ...EMPTY_SEMESTER_DRAFT, promoteNewMembers: true }),
    ).toBe(true);
  });
});

describe("useSemesterDraft (#7446)", () => {
  it("keeps the draft when the page unmounts, and every reader sees it", () => {
    const wrapper = inChapter("chapter-1");
    const page = renderHook(() => useSemesterDraft(), { wrapper });
    const row = renderHook(() => useSemesterDraft(), { wrapper });
    act(() => page.result.current.update({ label: "Fall 2026" }));
    expect(row.result.current.started).toBe(true);
    page.unmount();
    const again = renderHook(() => useSemesterDraft(), { wrapper });
    expect(again.result.current.draft.label).toBe("Fall 2026");
  });

  it("keeps nothing once every field is cleared by hand", () => {
    const wrapper = inChapter("chapter-1");
    const { result } = renderHook(() => useSemesterDraft(), { wrapper });
    act(() => result.current.update({ label: "Fall" }));
    act(() => result.current.update({ label: "" }));
    expect(result.current.started).toBe(false);
    expect(result.current.draft).toBe(EMPTY_SEMESTER_DRAFT);
  });

  it("clears on clear (a started semester, or Discard)", () => {
    const wrapper = inChapter("chapter-1");
    const { result } = renderHook(() => useSemesterDraft(), { wrapper });
    act(() =>
      result.current.update({ label: "Fall", promoteNewMembers: true }),
    );
    act(() => result.current.clear());
    expect(result.current.started).toBe(false);
  });

  it("keeps one chapter's draft out of another's", () => {
    const a = renderHook(() => useSemesterDraft(), {
      wrapper: inChapter("chapter-1"),
    });
    act(() => a.result.current.update({ label: "Fall" }));
    const b = renderHook(() => useSemesterDraft(), {
      wrapper: inChapter("chapter-2"),
    });
    expect(b.result.current.started).toBe(false);
  });

  it("drops with every kept draft on sign-out", () => {
    const wrapper = inChapter("chapter-1");
    const { result } = renderHook(() => useSemesterDraft(), { wrapper });
    act(() => result.current.update({ label: "Fall" }));
    dropAllKeptDrafts();
    const again = renderHook(() => useSemesterDraft(), { wrapper });
    expect(again.result.current.started).toBe(false);
  });
});

describe("newSemesterForm", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  it("waits for the archives before it can start", () => {
    const form = newSemesterForm({
      draft: { ...EMPTY_SEMESTER_DRAFT, label: "Fall 2026" },
      status: "loading",
      archives: [],
      today: "2026-12-10",
      now,
    });
    expect(form.unmet).toBe("Loading past semesters");
    expect(form.start).toBe("");
  });

  it("says a failed read rather than guessing", () => {
    expect(
      newSemesterForm({
        draft: EMPTY_SEMESTER_DRAFT,
        status: "error",
        archives: [],
        today: "2026-12-10",
        now,
      }).unmet,
    ).toBe("Couldn't load past semesters");
  });

  it("fills the days the archives imply and asks for a name first", () => {
    const form = newSemesterForm({
      draft: EMPTY_SEMESTER_DRAFT,
      status: "ready",
      archives: [spring],
      today: "2026-12-10",
      now,
    });
    expect(form.start).toBe("2026-05-10");
    expect(form.end).toBe("2026-12-10");
    expect(form.unmet).toBe("Name the semester first");
  });

  it("is ready with a name, and the draft's own days win", () => {
    const form = newSemesterForm({
      draft: {
        ...EMPTY_SEMESTER_DRAFT,
        label: " Fall 2026 ",
        end: "2026-12-12",
      },
      status: "ready",
      archives: [spring],
      today: "2026-12-10",
      now,
    });
    expect(form).toMatchObject({
      name: "Fall 2026",
      end: "2026-12-12",
      unmet: null,
      opensOn: null,
    });
  });

  it("holds Start until next month once this month's is spent", () => {
    const form = newSemesterForm({
      draft: { ...EMPTY_SEMESTER_DRAFT, label: "Fall 2026" },
      status: "ready",
      archives: [{ ...spring, created_at: "2026-12-02T12:00:00.000Z" }],
      today: "2026-12-10",
      now,
    });
    expect(form.opensOn).toMatch(/^From January 1/);
    expect(form.unmet).toBe(form.opensOn);
  });
});

describe("SEMESTER_PAGE_WORDS", () => {
  it("writes an archive's days as the board does", () => {
    expect(SEMESTER_PAGE_WORDS.range("2026-01-12", "2026-05-09")).toMatch(
      /^January 12.* to May 9/,
    );
  });

  it("says since when the current semester runs", () => {
    expect(SEMESTER_PAGE_WORDS.since(null)).toBe("Since the chapter joined");
    expect(SEMESTER_PAGE_WORDS.since("2026-08-24")).toMatch(
      /^Since Monday, August 24/,
    );
  });
});
