import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MEMBERS_READ, type MembersChapter, type MembersData, type ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const chapter = (letter: string, over: Partial<MembersChapter> = {}): MembersChapter => ({
  key: letter,
  name: `Chapter ${letter}`,
  chip: null,
  sub: "24 members · started November 24",
  big: "17 of 24 did something this week",
  lines: ["15 can get notifications"],
  end: "17 of 24",
  weeks: null,
  ...over,
});
const WEEKS = {
  bars: [
    { week: "2026-12-14", people: 16, off: false, partial: false },
    { week: "2026-12-21", people: 0, off: true, partial: false },
  ],
  from: "Dec 14",
  to: "Dec 21",
  said: "People who did something each week: 16, 0",
};
const DATA: MembersData = {
  line: { symbol: "ok", word: "Working", title: "27 members did something this week, in 3 chapters", detail: "Updated at 12:00 PM · newest record 11:59 AM" },
  sections: [
    { key: "stuck", title: "Stuck", chapters: [chapter("C", { big: "Nobody has joined in 9 days" })] },
    { key: "rest", title: "Other chapters", chapters: [chapter("A", { weeks: WEEKS }), chapter("K", { chip: "Council" })] },
  ],
  places: { title: "3 of 25 free places taken", detail: "No card on file yet" },
};

function opened(data: MembersData, at = "/members") {
  liveStream();
  answer({ "/shell.json": SHELL, "/members.json": data });
  return drawApp(at);
}

describe("the Members page", () => {
  it("draws whether to trust it first, then each section's chapters, their weeks and the places", async () => {
    const { container } = opened(DATA);
    expect(await screen.findByText("27 members did something this week, in 3 chapters")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Working" }).className).toBe("s ok");
    expect(screen.getByRole("link", { name: "Chapters" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Members", "Stuck", "Chapter C", "Other chapters", "Chapter A", "Chapter KCouncil", "Places"]);
    const bars = screen.getByRole("img", { name: "People who did something each week: 16, 0" });
    expect(within(bars).getAllByText(/^\d+$/).map((text) => text.textContent)).toEqual(["16", "0"]);
    // The break is grey, and a week with nobody still has its line.
    expect([...bars.querySelectorAll("g")].map((bar) => [bar.getAttribute("class"), bar.querySelector("rect")?.getAttribute("height")])).toEqual([
      [null, "48"],
      ["off", "2"],
    ]);
    expect(container.querySelector("details.mbf")).toBeNull();
    expect(document.title).toBe("Chapters · Members · Frapp Console");
  });

  it("draws many chapters as rows that open, five until all are asked for, and Back closes them", async () => {
    const many = [..."ABCDEFG"].map((letter) => chapter(letter));
    const scrolled = vi.spyOn(window, "scrollTo");
    const { router, container } = opened({ ...DATA, sections: [{ key: "rest", title: "Other chapters", chapters: many }] });
    const all = await screen.findByRole("link", { name: "Show all 7" });
    const rows = () => container.querySelectorAll("details.mbf");
    expect(rows()).toHaveLength(5);
    expect(rows()[0]?.querySelector("summary")?.textContent).toBe("Chapter A 24 members · started November 2417 of 24");
    expect(within(rows()[0] as HTMLElement).getByText("15 can get notifications")).toBeTruthy();
    // Opening the page scrolled it to its top.
    scrolled.mockClear();
    fireEvent.click(all);
    await waitFor(() => expect(rows()).toHaveLength(7));
    expect(router.state.location.search).toBe("?all=rest");
    // The page stays where it was: the rows are added where the link stood.
    expect(scrolled).not.toHaveBeenCalled();
    // The link is gone, so the keyboard goes on from the first row it brought.
    expect(document.activeElement).toBe(rows()[5]?.querySelector("summary"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(rows()).toHaveLength(5));
  });

  it("never makes rows of those whose reason would be hidden in one, and opens one section at a time", async () => {
    const many = (letters: string, over?: Partial<MembersChapter>) => [...letters].map((letter) => chapter(letter, over));
    const stuck = many("ABCDEF", { big: "Nobody has joined in 9 days" });
    const { container } = opened({ ...DATA, sections: [{ key: "stuck", title: "Stuck", whole: true, chapters: stuck }, { key: "rest", title: "Other chapters", chapters: many("UVWXYZ") }] });
    fireEvent.click((await screen.findAllByRole("link", { name: "Show all 6" }))[1] as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll("details.mbf")).toHaveLength(6));
    expect(screen.getAllByText("Nobody has joined in 9 days")).toHaveLength(5);
    fireEvent.click(screen.getByRole("link", { name: "Show all 6" }));
    await waitFor(() => expect(screen.getAllByText("Nobody has joined in 9 days")).toHaveLength(6));
    expect(document.activeElement?.querySelector("h3")?.textContent).toBe("Chapter F");
  });

  it("keeps what is open when a new count changes a section's title", async () => {
    const rest = (title: string): MembersData => ({ ...DATA, sections: [{ key: "rest", title, chapters: [..."ABCDEFG"].map((letter) => chapter(letter)) }] });
    const { container, client } = opened(rest("Chapters"), "/members?all=rest");
    await screen.findByRole("heading", { name: "Chapters" });
    const row = container.querySelectorAll<HTMLDetailsElement>("details.mbf")[6] as HTMLDetailsElement;
    row.open = true;
    act(() => client.setQueryData(MEMBERS_READ.key, rest("Other chapters")));
    await screen.findByRole("heading", { name: "Other chapters" });
    expect(row.isConnected && row.open).toBe(true);
    expect(container.querySelectorAll("details.mbf")).toHaveLength(7);
  });

  it("says what a gray bar is, and draws a week too short to compare as one", async () => {
    const bars = [...WEEKS.bars, { week: "2026-12-28", people: 4, off: false, partial: true }];
    opened({ ...DATA, sections: [{ key: "rest", title: "Chapters", chapters: [chapter("A", { weeks: { ...WEEKS, bars, said: "With a break" } }), chapter("B", { weeks: { ...WEEKS, bars: WEEKS.bars.slice(0, 1), said: "Without" } })] }] });
    const drawn = await screen.findByRole("img", { name: "With a break" });
    expect([...drawn.querySelectorAll("g")].map((bar) => bar.getAttribute("class"))).toEqual([null, "off", "so"]);
    expect(screen.getAllByText("gray: break")).toHaveLength(1);
  });

  it("numbers every other bar where three digits would run into each other", async () => {
    const bars = Array.from({ length: 12 }, (_, index) => ({ week: `2027-01-${10 + index}`, people: 100 + index, off: false, partial: false }));
    opened({ ...DATA, sections: [{ key: "rest", title: "Other chapters", chapters: [chapter("A", { weeks: { ...WEEKS, bars, said: "Many" } })] }] });
    const drawn = within(await screen.findByRole("img", { name: "Many" })).getAllByText(/^\d+$/).map((text) => text.textContent);
    expect(drawn).toEqual(["101", "103", "105", "107", "109", "111"]);
  });

  it("keeps many chapters folded when one of them has nothing to open, and draws that one as a plain row", async () => {
    const many = [..."ABCDE"].map((letter) => chapter(letter));
    const small = chapter("K", { chip: "Council", big: null, lines: [], end: null, sub: "2 members" });
    const { container } = opened({ ...DATA, sections: [{ key: "rest", title: "Other chapters", chapters: [small, ...many] }] });
    expect(await screen.findByRole("link", { name: "Show all 6" })).toBeTruthy();
    expect(container.querySelectorAll("details.mbf")).toHaveLength(4);
    expect(screen.getByText("2 members").closest("details")).toBeNull();
  });

  it("draws the first line alone when nothing could be read", async () => {
    const { container } = opened({ line: { symbol: "bad", word: "Not read", title: "The numbers couldn't be read", detail: "BigQuery gave no answer the console could use" }, sections: [], places: null });
    expect(await screen.findByText("The numbers couldn't be read")).toBeTruthy();
    expect(container.querySelectorAll(".mb .grp")).toHaveLength(1);
  });
});
