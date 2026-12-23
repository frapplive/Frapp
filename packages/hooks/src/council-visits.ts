import type { components } from "@repo/api-sdk";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { councilEventOver } from "./council-events";
import { formatEventTime } from "./up-next";

/**
 * A council's event as one of its chapters sees it (#8909,
 * `spec/behavior/council-events.md` § In a chapter): the rules and words web
 * and the phone share. The reads and writes are `use-council-visits.ts`.
 */
export type CouncilVisit = components["schemas"]["ChapterCouncilEventDto"];
export type CouncilVisitDetail =
  components["schemas"]["ChapterCouncilEventDetailDto"];
export type CouncilVisitGoing =
  components["schemas"]["ChapterCouncilEventGoingDto"];
export type CouncilVisitRole =
  components["schemas"]["ChapterCouncilEventRoleDto"];
export type CouncilVisitPerson =
  components["schemas"]["ChapterCouncilEventPersonDto"];
/** Whose event it is, for its mark. */
export type VisitCouncil = CouncilVisit["council"];

export const COUNCIL_VISIT_WORDS = {
  eyebrow: "Council event",
  loading: "Loading the event",
  cantLoad: "The event didn't load",
  gone: "This event isn't on the calendar any more",
  needed: (count: number) =>
    count === 1
      ? "1 of you has to be there"
      : `${count.toLocaleString()} of you have to be there`,
  here: (count: string) => `${count} here`,
  were: (count: string, people: number) =>
    people === 1 ? `${count} was there` : `${count} were there`,
  fromUs: (count: number) => `${count.toLocaleString()} from us`,
  // Who's going
  going: "Who's going",
  onlyYou: "only your chapter sees this",
  nobodyPicked: "Nobody yet",
  addPeople: "Add people",
  alreadyGoing: "Going",
  add: (count: number) => (count > 0 ? `Add ${count}` : "Add"),
  unmet: "Nobody picked",
  addFailed: "Couldn't add them",
  remove: (name: string) => `Take ${name} off`,
  removeWord: "Take off",
  removeFailed: "Couldn't take them off",
  cant: "Can't make it",
  youreGoing: "You're going",
  youCant: "You can't make it",
  pickedBy: (name: string) => `Picked by ${name}`,
  canAfterAll: "I can go",
  answerFailed: "Your answer wasn't saved",
  // Roles
  roles: "Roles",
  nobodyYet: "Nobody yet",
  choose: "Choose",
  chooseFor: (role: string) => `Choose the ${role}`,
  change: "Change",
  changeFor: (role: string) => `Change the ${role}`,
  chooseFailed: "Couldn't choose them",
  // Here
  hereList: "Here",
  notHere: "Not here",
  thereList: "Were there",
  notThere: "Weren't there",
  typed: "Typed",
  youreHere: "You're here",
  showAll: "Show all",
  showLess: "Show less",
} as const;

/** What a chapter's officers may do here: pick who goes and fill the roles. */
export const COUNCIL_VISIT_MANAGE = "events:update";

/** How far ahead a council's event joins Up next. */
const UP_NEXT_DAYS = 14;

/**
 * Whether the event asks this member to come: they were picked, a role they
 * hold is asked for, or it's asked of everyone. A number nobody has been
 * picked for yet still asks everyone, so it isn't missed; one who said they
 * can't make it isn't asked again.
 */
export function visitAsksMe(visit: CouncilVisit): boolean {
  if (visit.my_pick === "cant") return false;
  if (visit.my_pick === "going" || visit.my_roles.length > 0) return true;
  switch (visit.need_kind) {
    case "anyone":
    case "percent":
      return true;
    case "number":
      return visit.going === 0;
    case "roles":
      return false;
  }
}

/** Whether Now and Up next show it: to who it asks, and to every officer. */
function shownAtHome(visit: CouncilVisit, manages: boolean): boolean {
  return manages || visitAsksMe(visit);
}

const startOf = (visit: CouncilVisit) => Date.parse(visit.starts_at);

/** The council events under way that the member's home shows, soonest first. */
export function visitsOnNow(
  visits: readonly CouncilVisit[] | undefined,
  now: Date,
  manages: boolean,
): CouncilVisit[] {
  return (visits ?? [])
    .filter(
      (visit) =>
        startOf(visit) <= now.getTime() &&
        !councilEventOver(visit, now) &&
        shownAtHome(visit, manages),
    )
    .sort((a, b) => startOf(a) - startOf(b));
}

/** The next council event the member's home shows, inside two weeks. */
export function nextVisit(
  visits: readonly CouncilVisit[] | undefined,
  now: Date,
  manages: boolean,
): CouncilVisit | null {
  const until = now.getTime() + UP_NEXT_DAYS * 24 * 60 * 60_000;
  return (
    (visits ?? [])
      .filter(
        (visit) =>
          startOf(visit) > now.getTime() &&
          startOf(visit) <= until &&
          shownAtHome(visit, manages),
      )
      .sort((a, b) => startOf(a) - startOf(b))[0] ?? null
  );
}

/** "Tuesday at 7:00 PM · 8 from us", its place where nobody is counted. */
export function visitUpNextLine(visit: CouncilVisit, now: Date): string {
  const end =
    visit.needed > 0
      ? COUNCIL_VISIT_WORDS.fromUs(visit.needed)
      : visit.location?.trim();
  return [formatEventTime(visit.starts_at, now), end]
    .filter(Boolean)
    .join(" · ");
}

/** The events with a role nobody fills, for Needs you, until they are over. */
export function visitsToFill(
  visits: readonly CouncilVisit[] | undefined,
  now: Date,
): CouncilVisit[] {
  return (visits ?? []).filter(
    (visit) => visit.open_roles.length > 0 && !councilEventOver(visit, now),
  );
}

/** "Social chair · Tuesday at 6:00 PM", under the event's name in Needs you. */
export function visitToFillLine(visit: CouncilVisit, now: Date): string {
  const [first, ...rest] = visit.open_roles;
  const roles = rest.length > 0 ? `${visit.open_roles.length} roles` : first;
  return [roles, formatEventTime(visit.starts_at, now)]
    .filter(Boolean)
    .join(" · ");
}

export type CouncilVisitPhase = "ahead" | "here" | "after";

/**
 * What the page is about: who goes until people arrive, who is here from when
 * check-in opens, and who came once it is over. An event whose check-in never
 * opened has nobody to show, so it stays on who was going.
 */
export function visitPhase(visit: CouncilVisit, now: Date): CouncilVisitPhase {
  if (councilEventOver(visit, now) && !visit.check_in_open) {
    return visit.check_in_used ? "after" : "ahead";
  }
  return visit.check_in_open || visit.people > 0 ? "here" : "ahead";
}

/** The page's one figure, with how full it is; `null` when nobody is counted. */
export function visitHeadline(
  visit: CouncilVisit,
  now: Date,
): { words: string; share: number | null; short: boolean } | null {
  const phase = visitPhase(visit, now);
  if (phase === "ahead") {
    if (visit.needed === 0 || councilEventOver(visit, now)) return null;
    return {
      words: COUNCIL_VISIT_WORDS.needed(visit.needed),
      share: null,
      short: false,
    };
  }
  const count =
    visit.needed === 0
      ? visit.people.toLocaleString()
      : `${visit.here.toLocaleString()} of ${visit.needed.toLocaleString()}`;
  const share =
    visit.needed === 0 ? null : Math.min(1, visit.here / visit.needed);
  return {
    words:
      phase === "after"
        ? COUNCIL_VISIT_WORDS.were(
            count,
            visit.needed === 0 ? visit.people : visit.needed,
          )
        : COUNCIL_VISIT_WORDS.here(count),
    share,
    short: phase === "after" && share !== null && share < 1,
  };
}

/** How many of the people who aren't here the page lists before Show all. */
export const NOT_HERE_SHOWN = 8;

/**
 * Who isn't here: everyone active at an event asked of a share of the chapter,
 * else whoever was picked and didn't say they can't make it.
 */
export function visitNotHere(
  visit: Pick<CouncilVisitDetail, "need_kind" | "here_people" | "going_people">,
  active: readonly { id: string; name: string }[],
): { id: string; name: string }[] {
  const here = new Set(visit.here_people.map((person) => person.user_id));
  const expected =
    visit.need_kind === "percent"
      ? active.map(({ id, name }) => ({ id, name }))
      : visit.going_people
          .filter((person) => !person.cant)
          .map((person) => ({ id: person.user_id, name: person.name }));
  return expected.filter((person) => !here.has(person.id));
}

/**
 * Whether the page lists who is going: where a number of people is asked for,
 * to whoever picks them, and to everyone once somebody is picked.
 */
export function visitShowsGoing(
  visit: CouncilVisitDetail,
  manages: boolean,
): boolean {
  return (
    visit.going_people.length > 0 || (manages && visit.need_kind === "number")
  );
}

/**
 * The member's own line at the top: they were picked and can say they can't
 * make it, or they are checked in. `null` when nothing is about them.
 */
export function visitMine(
  visit: CouncilVisitDetail,
  viewerId: string | null | undefined,
  now: Date,
  clock: (instant: string) => string,
): {
  title: string;
  detail: string | null;
  answer: { cant: boolean; label: string } | null;
} | null {
  if (councilEventOver(visit, now)) return null;
  if (visit.my_check_in_at) {
    return {
      title: COUNCIL_VISIT_WORDS.youreHere,
      detail: clock(visit.my_check_in_at),
      answer: null,
    };
  }
  if (!visit.my_pick) return null;
  const cant = visit.my_pick === "cant";
  const by = visit.going_people.find(
    (person) => person.user_id === viewerId,
  )?.picked_by_name;
  return {
    title: cant ? COUNCIL_VISIT_WORDS.youCant : COUNCIL_VISIT_WORDS.youreGoing,
    detail: by ? COUNCIL_VISIT_WORDS.pickedBy(by) : null,
    answer: {
      cant: !cant,
      label: cant ? COUNCIL_VISIT_WORDS.canAfterAll : COUNCIL_VISIT_WORDS.cant,
    },
  };
}

/** "Until 8:30 PM" and the member's own check-in, else the place, for Now. */
export function visitNowWords(
  visit: CouncilVisit,
  clock: (instant: string) => string,
): { until: string; rest: string | null; narrowRest: string | null } {
  const place = visit.location?.trim() || null;
  const at = visit.my_check_in_at;
  return {
    until: CHANNELS_HOME_WORDS.until(clock(visit.ends_at)),
    rest: at ? CHANNELS_HOME_WORDS.checkedIn(clock(at)) : place,
    narrowRest: at ? CHANNELS_HOME_WORDS.checkedIn(null) : place,
  };
}
