import type { TakeAttendancePage } from "./take-attendance-page";

/**
 * For specs only: Take attendance's ready page and its people, as web's and
 * the phone's `frapp/events/take-attendance` specs build them. Each spec
 * keeps its own names, lines and words, and passes them in.
 */

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;
type Person = Ready["groups"]["marked"][number];

/** One person on the list, named by their id, invited and with no line. */
export function attendancePersonFixture(
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person {
  return {
    userId,
    name: userId,
    fullName: userId,
    avatarUrl: null,
    mark,
    line: null,
    invited: true,
    ...over,
  };
}

/**
 * A ready page for "Chapter" with these two groups: Mark all N here offers
 * everyone not marked, and the tally reads one here, one late and five not
 * marked. `rest` holds the spec's own title, when, taps and overrides.
 */
export function takeAttendanceReadyFixture(
  groups: { notMarked: Person[]; marked: Person[] },
  rest: Pick<Ready, "title" | "when" | "tap" | "markAllHere"> & Partial<Ready>,
): Ready {
  const { notMarked, marked } = groups;
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    groups: {
      notMarked,
      marked,
      markAllIds: notMarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: notMarked.length + marked.length,
      order: [...notMarked, ...marked].map((entry) => entry.userId),
    },
    markingAll: false,
    ...rest,
  };
}
