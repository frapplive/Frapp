import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDirectoryAnswer, useFindChapterFunnel } from "./find-chapter";
import type { ChapterDirectoryResult } from "./use-chapter-directory";

/*
 * Find your chapter's rules (#8311), which web and the phone both draw.
 * Chapters, schools and people are made up (the TV show Greek's).
 */
const row = (id: string): ChapterDirectoryResult => ({
  id,
  org_letters: "ΚΤΓ",
  org_name: "Kappa Tau Gamma",
  archetype: "ifc",
  chapter_designation: id,
  university: "Cyprus-Rhodes University",
  university_short: "CRU",
  founded_year: null,
  default_colors: null,
  website: null,
});

describe("useDirectoryAnswer", () => {
  const answered = (rows: ChapterDirectoryResult[]) => ({
    isError: false,
    isPending: false,
    isPlaceholderData: false,
    data: rows,
  });
  const pending = {
    isError: false,
    isPending: true,
    isPlaceholderData: false,
    data: undefined,
  };
  type Props = Parameters<typeof useDirectoryAnswer>[0];
  const render = (initialProps: Props) =>
    renderHook((props: Props) => useDirectoryAnswer(props), { initialProps });

  it("is off while too little is typed, and first until an answer lands", () => {
    const { result, rerender } = render({
      on: false,
      typed: "k",
      asked: "k",
      search: pending,
    });
    expect(result.current).toEqual({ kind: "off" });
    rerender({ on: true, typed: "ka", asked: "ka", search: pending });
    expect(result.current).toEqual({ kind: "first" });
  });

  it("reads an answer for what is typed as it is", () => {
    const { result, rerender } = render({
      on: true,
      typed: "ka",
      asked: "ka",
      search: answered([row("Alpha")]),
    });
    expect(result.current).toEqual({
      kind: "rows",
      rows: [row("Alpha")],
      behind: false,
    });
    rerender({ on: true, typed: "ka", asked: "ka", search: answered([]) });
    expect(result.current).toEqual({ kind: "nothing", behind: false });
  });

  it("marks the last answer behind while the search waits for typing to pause", () => {
    const { result, rerender } = render({
      on: true,
      typed: "zeta xi",
      asked: "zeta xi",
      search: answered([]),
    });
    expect(result.current).toEqual({ kind: "nothing", behind: false });
    // More is typed; `asked` is still the last query until the wait is over.
    rerender({
      on: true,
      typed: "zeta xi cyprus",
      asked: "zeta xi",
      search: answered([]),
    });
    expect(result.current).toEqual({ kind: "nothing", behind: true });
  });

  it("marks an earlier query's rows behind while the next answer is out", () => {
    const { result } = render({
      on: true,
      typed: "kap",
      asked: "kap",
      search: { ...answered([row("Alpha")]), isPlaceholderData: true },
    });
    expect(result.current).toEqual({
      kind: "rows",
      rows: [row("Alpha")],
      behind: true,
    });
  });

  it("starts from first after the search switched off, whatever is cached for the query before", () => {
    const { result, rerender } = render({
      on: true,
      typed: "sigma",
      asked: "sigma",
      search: answered([row("Alpha")]),
    });
    expect(result.current.kind).toBe("rows");
    // The field is cleared, then "ka" typed before the wait is over: `asked`
    // is still "sigma", whose answer is in the cache.
    rerender({
      on: false,
      typed: "",
      asked: "sigma",
      search: answered([row("Alpha")]),
    });
    expect(result.current).toEqual({ kind: "off" });
    rerender({
      on: true,
      typed: "ka",
      asked: "sigma",
      search: answered([row("Alpha")]),
    });
    expect(result.current).toEqual({ kind: "first" });
    rerender({ on: true, typed: "ka", asked: "ka", search: pending });
    expect(result.current).toEqual({ kind: "first" });
    rerender({
      on: true,
      typed: "ka",
      asked: "ka",
      search: answered([row("Beta")]),
    });
    expect(result.current).toEqual({
      kind: "rows",
      rows: [row("Beta")],
      behind: false,
    });
  });

  it("says the directory failed", () => {
    const { result } = render({
      on: true,
      typed: "ka",
      asked: "ka",
      search: { isError: true, isPending: false, isPlaceholderData: false },
    });
    expect(result.current).toEqual({ kind: "failed" });
  });
});

describe("useFindChapterFunnel", () => {
  const base = {
    ready: true,
    searching: false,
    adding: false,
    hasChapter: false as boolean | undefined,
    chaptersError: null as unknown,
    searchError: null as unknown,
    offline: false,
    inFront: true,
  };
  const reached = (step: string) =>
    expect.objectContaining({ step, outcome: "reached" });
  function follow(first: Partial<typeof base> = {}) {
    const record = vi.fn(() => true);
    const { result, rerender } = renderHook(
      (props: typeof base) => useFindChapterFunnel({ record, ...props }),
      { initialProps: { ...base, ...first } },
    );
    return {
      result,
      now: (props: Partial<typeof base>) => rerender({ ...base, ...props }),
      sent: () => record.mock.calls.map(([input]: unknown[]) => input),
    };
  }

  it("counts nothing until the page's reads are in", () => {
    const { sent, now } = follow({ ready: false });
    expect(sent()).toEqual([]);
    now({});
    expect(sent()).toEqual([reached("choose-way-in")]);
  });

  it("counts starting to search as the way in taken, then the search", () => {
    const { sent, now } = follow();
    now({ searching: true });
    now({ searching: true });
    expect(sent()).toEqual([
      reached("choose-way-in"),
      {
        step: "choose-way-in",
        outcome: "finished",
        way: "start-chapter",
        has_chapter: false,
      },
      reached("find-chapter"),
    ]);
  });

  it("counts only the search when the page comes back with one typed", () => {
    expect(follow({ searching: true }).sent()).toEqual([
      reached("find-chapter"),
    ]);
  });

  it("follows Add your chapter as its own step, and its Back to the search", () => {
    const { result, sent, now } = follow({ searching: true });
    act(() => result.current.found("by-hand"));
    now({ searching: true, adding: true });
    now({ searching: true });
    expect(sent()).toEqual([
      reached("find-chapter"),
      { step: "find-chapter", outcome: "finished", how: "by-hand" },
      reached("describe-chapter"),
      reached("find-chapter"),
    ]);
  });

  it("counts each read's failure once, against its own step", () => {
    const down = { statusCode: 503 };
    const { sent, now } = follow({ searching: true, searchError: down });
    now({ searching: true, searchError: down });
    expect(sent()).toEqual([
      reached("find-chapter"),
      { step: "find-chapter", outcome: "failed", reason: "server" },
    ]);
    expect(
      follow({
        ready: false,
        hasChapter: undefined,
        chaptersError: down,
      }).sent(),
    ).toEqual([{ step: "choose-way-in", outcome: "failed", reason: "server" }]);
  });

  it("counts coming back from a screen opened over it as a new arrival", () => {
    const { sent, now } = follow({ searching: true });
    now({ searching: true, inFront: false });
    now({ searching: true });
    expect(sent()).toEqual([reached("find-chapter"), reached("find-chapter")]);
  });
});
