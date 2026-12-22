import { studyMarkedHere } from "./study-marking";
import type { TakeAttendancePage } from "./take-attendance-page";

/**
 * For specs only: Take attendance's ready page and its people, as web's and
 * the phone's `frapp/events/take-attendance` specs build them. Each spec
 * keeps its own names, lines and words, and passes them in.
 */

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;
type Person = Ready["list"]["people"][number];

/** One person on the list, named by their id, invited, unnumbered and with no line. */
export function attendancePersonFixture(
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person {
  return {
    userId,
    name: userId,
    fullName: userId,
    place: null,
    avatarUrl: null,
    mark,
    checkedIn: false,
    line: null,
    minutes: null,
    length: null,
    invited: true,
    ...over,
  };
}

/**
 * A ready, numbered page for "Chapter" holding these people in this order,
 * under Everyone: Mark all N here offers everyone not marked, and the tally
 * reads one here, one late and five not marked. `rest` holds the spec's own
 * title, when, taps and overrides.
 */
export function takeAttendanceReadyFixture(
  people: Person[],
  rest: Pick<Ready, "title" | "when" | "tap" | "markAllHere" | "setFilter"> &
    Partial<Ready>,
): Ready {
  const unmarked = people.filter((entry) => entry.mark === null);
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    list: {
      people,
      numbered: true,
      notMarked: unmarked.length,
      here: people.filter(studyMarkedHere).length,
      markAllIds: unmarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: people.length,
    },
    filter: "everyone",
    shown: people,
    markingAll: false,
    study: null,
    give: () => {},
    ...rest,
  };
}
