import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  EVENT_PAGE_WORDS,
  type EventPage,
  type EventPagePerson,
} from "./event-page";
import { EVENT_PEOPLE_SHOWN } from "./event-roster";
import { useEventPeopleList } from "./event-people-view";

/**
 * The event page's People list: the first eight, then "Show all N"; a new
 * choice on the switch starts its list folded again.
 */
type Ready = Extract<EventPage, { status: "ready" }>;

function person(index: number, came: boolean): EventPagePerson {
  return {
    userId: `u${index}`,
    name: `Person ${index}`,
    avatarUrl: null,
    came,
    late: false,
    excused: false,
  };
}

function page(
  rows: EventPagePerson[],
  kind: "roster" | "invitees",
  phase: Ready["phase"] = "live",
): Ready {
  return {
    status: "ready",
    phase,
    people: { kind, rows, count: `${rows.length} required` },
  } as unknown as Ready;
}

// Twelve on the roster: ten here, two not.
const rows = Array.from({ length: 12 }, (_, index) =>
  person(index, index < 10),
);

describe("useEventPeopleList", () => {
  it("is null while the list loads", () => {
    const loading = { status: "ready", phase: "live", people: null };
    const { result } = renderHook(() =>
      useEventPeopleList(loading as unknown as Ready),
    );
    expect(result.current).toBeNull();
  });

  it("shows the first eight, then Show all N", () => {
    const { result } = renderHook(() =>
      useEventPeopleList(page(rows, "roster")),
    );
    expect(result.current?.visible).toHaveLength(EVENT_PEOPLE_SHOWN);
    expect(result.current?.shown).toHaveLength(12);
    expect(result.current?.moreLabel).toBe(EVENT_PAGE_WORDS.showAll(12));

    act(() => result.current?.toggleMore());
    expect(result.current?.visible).toHaveLength(12);
    expect(result.current?.moreLabel).toBe(EVENT_PAGE_WORDS.showFewer);
  });

  it("names each choice in one word, live and after (#9106)", () => {
    const labels = (phase: Ready["phase"]) =>
      renderHook(() =>
        useEventPeopleList(page(rows, "roster", phase)),
      ).result.current?.options.map(({ label, count }) => `${label} ${count}`);
    expect(labels("live")).toEqual(["All 12", "Here 10", "Absent 2"]);
    expect(labels("past")).toEqual(["All 12", "Came 10", "Absent 2"]);
  });

  it("says nobody is absent under Absent, not that nobody is here", () => {
    const { result } = renderHook(() =>
      useEventPeopleList(page(rows.slice(0, 3), "roster")),
    );
    act(() => result.current?.choose("not_here"));
    expect(result.current?.shown).toHaveLength(0);
    expect(result.current?.emptyLine).toBe("Nobody absent.");
  });

  it("has no Show all when everyone fits", () => {
    const { result } = renderHook(() =>
      useEventPeopleList(page(rows.slice(0, 3), "invitees")),
    );
    expect(result.current?.visible).toHaveLength(3);
    expect(result.current?.moreLabel).toBeNull();
  });

  it("folds an opened list again when a new choice is made", () => {
    const { result } = renderHook(() =>
      useEventPeopleList(page(rows, "roster")),
    );
    act(() => result.current?.toggleMore());
    act(() => result.current?.choose("here"));
    expect(result.current?.filter).toBe("here");
    expect(result.current?.shown).toHaveLength(10);
    expect(result.current?.visible).toHaveLength(EVENT_PEOPLE_SHOWN);
    expect(result.current?.moreLabel).toBe(EVENT_PAGE_WORDS.showAll(10));
  });
});
