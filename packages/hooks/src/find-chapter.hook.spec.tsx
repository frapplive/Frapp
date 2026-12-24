import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FIND_CHAPTER_WORDS } from "@repo/validation";
import {
  ADD_CHAPTER_KINDS,
  addChapterChoice,
  addChapterDraft,
  addChapterDraftFromChoice,
  findChapterPage,
  findChapterWaiting,
  useDirectoryAnswer,
  useFindChapterFunnel,
  useFindOver,
  type FindOver,
} from "./find-chapter";
import { CHAPTER_TYPE_OPTIONS } from "./chapter-profile-model";
import { choiceFromDirectoryRow } from "./founding";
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
const read = <T,>(
  data: T,
  over: Partial<{ isPending: boolean; isError: boolean }> = {},
) => ({
  data,
  isPending: false,
  isError: false,
  ...over,
});
const offer = (chapter_id: string) => ({
  chapter_id,
  token: `tok-${chapter_id}`,
});

describe("findChapterWaiting", () => {
  const base = {
    known: true,
    current: null,
    userId: "u1",
    offers: read([offer("c1")]),
    school: read([]),
  };

  it("is settled with the invites once every read is in", () => {
    expect(findChapterWaiting(base)).toEqual({
      settled: true,
      waiting: [offer("c1")],
    });
  });

  it("waits for the account's chapters, its invites and its school", () => {
    expect(findChapterWaiting({ ...base, known: false }).settled).toBe(false);
    expect(
      findChapterWaiting({
        ...base,
        offers: read(undefined, { isPending: true }),
      }),
    ).toEqual({ settled: false, waiting: [] });
    expect(
      findChapterWaiting({
        ...base,
        school: read(undefined, { isPending: true }),
      }).settled,
    ).toBe(false);
  });

  it("goes on without the invites or the school when their read failed", () => {
    expect(
      findChapterWaiting({
        ...base,
        offers: read(undefined, { isPending: true, isError: true }),
      }),
    ).toEqual({ settled: true, waiting: [] });
  });

  it("never waits on the school for a member, whose read is off", () => {
    expect(
      findChapterWaiting({
        ...base,
        current: "Kappa Tau Gamma",
        school: read(undefined, { isPending: true }),
      }).settled,
    ).toBe(true);
  });

  it("holds while the screen has a wait of its own", () => {
    expect(findChapterWaiting({ ...base, holding: true })).toEqual({
      settled: false,
      waiting: [],
    });
  });
});

describe("findChapterPage", () => {
  const base = {
    ready: true,
    current: null,
    email: "rusty@cru.edu",
    waiting: [] as { chapter_id: string }[],
    school: read([{ id: "c1" }, { id: "c2" }]),
    query: "",
  };

  it("lists the school's chapters, less the ones that already invited them", () => {
    const page = findChapterPage({ ...base, waiting: [offer("c1")] });
    expect(page.atSchool).toEqual([{ id: "c2" }]);
    expect(page.title).toBe(FIND_CHAPTER_WORDS.title);
  });

  it("lists none before it is ready, when the read failed, or for a member", () => {
    expect(findChapterPage({ ...base, ready: false }).atSchool).toEqual([]);
    expect(
      findChapterPage({ ...base, school: read(undefined, { isError: true }) })
        .atSchool,
    ).toEqual([]);
    const member = findChapterPage({ ...base, current: "Kappa Tau Gamma" });
    expect(member.atSchool).toEqual([]);
    expect(member.title).toBe(FIND_CHAPTER_WORDS.anotherTitle);
  });

  it("puts the cursor in the search only when it is all the page is for", () => {
    expect(findChapterPage({ ...base, school: read([]) }).focusSearch).toBe(
      true,
    );
    expect(findChapterPage(base).focusSearch).toBe(false);
    expect(
      findChapterPage({ ...base, school: read([]), waiting: [offer("c1")] })
        .focusSearch,
    ).toBe(false);
    expect(
      findChapterPage({ ...base, school: read([]), ready: false }).focusSearch,
    ).toBe(false);
  });

  it("says why nothing is waiting for an account behind Hide My Email", () => {
    const hidden = {
      ...base,
      school: read([]),
      email: "x@privaterelay.appleid.com",
    };
    const page = findChapterPage(hidden);
    expect(page.relay).toBe(true);
    expect(page.focusSearch).toBe(false);
    expect(findChapterPage({ ...hidden, waiting: [offer("c1")] }).relay).toBe(
      false,
    );
    expect(
      findChapterPage({ ...hidden, current: "Kappa Tau Gamma" }).relay,
    ).toBe(false);
  });

  it("asks the directory from two letters, and never for a member", () => {
    expect(findChapterPage({ ...base, query: " k " }).searching).toBe(false);
    expect(findChapterPage({ ...base, query: "ka" }).searching).toBe(true);
    expect(
      findChapterPage({ ...base, query: "ka", current: "Kappa Tau Gamma" })
        .searching,
    ).toBe(false);
  });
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

describe("useFindOver", () => {
  const kappaTau: FindOver = {
    chapter: {
      name: "Kappa Tau Gamma · Alpha",
      school: "Cyprus-Rhodes University",
    },
  };
  const render = (over: FindOver | null) =>
    renderHook((props: { over: FindOver | null }) => useFindOver(props.over), {
      initialProps: { over },
    });

  it("shows a chapter's card, then the paste form once asked", () => {
    const { result } = render(kappaTau);
    expect(result.current.chapter).toEqual(kappaTau.chapter);
    act(() => result.current.paste());
    expect(result.current.chapter).toBeNull();
  });

  it("goes straight to the paste form for Paste an invite link", () => {
    expect(render({ chapter: null }).result.current.chapter).toBeNull();
  });

  it("keeps the chapter while it closes, and opens the next one afresh", () => {
    const { result, rerender } = render(kappaTau);
    rerender({ over: null });
    expect(result.current.chapter).toEqual(kappaTau.chapter);
    // Pasting from one card doesn't carry to the next chapter's.
    rerender({ over: kappaTau });
    act(() => result.current.paste());
    rerender({ over: null });
    const next: FindOver = {
      chapter: { name: "Omega Chi Delta", school: null },
    };
    rerender({ over: next });
    expect(result.current.chapter).toEqual(next.chapter);
  });
});

describe("Add your chapter's draft", () => {
  it("opens with what was searched for as the organization", () => {
    expect(addChapterDraft(" omega chi delta ", null)).toEqual({
      from: "omega chi delta",
      org: "Omega Chi Delta",
      chapter: "",
      school: "",
      kind: null,
    });
  });

  it("is as it was left when opened again from the same search", () => {
    const kept = {
      from: "omega chi",
      org: "Omega Chi Delta",
      chapter: "Beta",
      school: "Cyprus-Rhodes University",
      kind: "ifc" as const,
    };
    expect(addChapterDraft("omega chi", kept)).toBe(kept);
  });

  it("takes a new search as the organization and keeps the rest", () => {
    const kept = {
      from: "omega chi",
      org: "Omega Chi",
      chapter: "Beta",
      school: "Cyprus-Rhodes University",
      kind: "ifc" as const,
    };
    expect(addChapterDraft("zeta beta zeta", kept)).toEqual({
      ...kept,
      from: "zeta beta zeta",
      org: "Zeta Beta Zeta",
    });
  });

  it("makes the founder's choice, complete once the chapter, school and type are in", () => {
    const draft = addChapterDraft("kappa tau gamma", null);
    expect(addChapterChoice(draft).complete).toBe(false);
    const filled = {
      ...draft,
      chapter: "Alpha",
      school: "Cyprus-Rhodes University",
      kind: "ifc" as const,
    };
    const { choice, complete } = addChapterChoice(filled);
    expect(complete).toBe(true);
    expect(choice.directoryId).toBeNull();
    // And back: a page taken down while the founder's path was open comes
    // back to the form as it was.
    expect(addChapterDraftFromChoice(choice, "kappa tau gamma")).toEqual(
      filled,
    );
  });

  it("has no draft to come back to for a chapter picked from the directory", () => {
    expect(
      addChapterDraftFromChoice(
        choiceFromDirectoryRow(row("Alpha"), null),
        "ka",
      ),
    ).toBeNull();
    expect(addChapterDraftFromChoice(null, "ka")).toBeNull();
  });

  it("offers the types School and council does", () => {
    expect(ADD_CHAPTER_KINDS.map((kind) => kind.value)).toEqual(
      CHAPTER_TYPE_OPTIONS.map((option) => option.value),
    );
    expect(ADD_CHAPTER_KINDS.map((kind) => kind.label)).toEqual(
      CHAPTER_TYPE_OPTIONS.map((option) => option.title),
    );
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
