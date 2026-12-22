/**
 * Taking attendance at an event that counts study hours (#8758;
 * `spec/behavior/study-hours.md` § A session a host marks): the host presses
 * Here, which gives the whole session, and can change how long beside the
 * name. Pure: `take-attendance-page.ts` reads and writes, and both apps'
 * `frapp/events/take-attendance.tsx` draw it.
 */
import { formatWeekdayDay } from "@repo/formatting";
import { studyMarkChoices } from "@repo/validation";
import { durationWords, studyDueDay } from "./profile-records";
import { studyProgress, type StudyWeekRead } from "./study-hours";

export const STUDY_MARKING_WORDS = {
  here: "Here",
  /** Here, read aloud: whose. */
  hereFor: (name: string) => `Mark ${name} here`,
  /** The amount's menu, read aloud. */
  lengthFor: (name: string, length: string) =>
    `${name}, ${length}. Change how long`,
  notHere: "Not here",
  nobodyHere: "Nobody is marked here yet.",
  owe: (thisWeek: boolean) =>
    `Owe hours ${thisWeek ? "this week" : "that week"}`,
  else: "Everyone else",
  seeWeek: "See the week",
} as const;

/** What a row here needs of a roll call's person (`TakeAttendancePerson`). */
interface MarkedPerson {
  userId: string;
  /** The study time their mark gave, or `null` when it gave none. */
  minutes: number | null;
  invited: boolean;
  line: { text: string; tone: "muted" | "warn" } | null;
}

/** One amount in the menu beside a name. */
export interface StudyMarkChoice {
  minutes: number;
  /** "1 hour 30 minutes". */
  label: string;
}

/** What Here gives at this event, and what a host can change it to. */
export interface StudyMarking {
  minutes: number;
  choices: StudyMarkChoice[];
  /**
   * Who owes hours the week the event is in, by user id, with how far along
   * they are: only for a host who manages study hours, `null` for any other.
   */
  owing: ReadonlyMap<string, string> | null;
  /** Whether the event is in the week running now. */
  thisWeek: boolean;
}

export function studyMarking(
  minutes: number,
  week: StudyWeekRead | null,
  thisWeek: boolean,
  now: Date,
): StudyMarking {
  return {
    minutes,
    choices: studyMarkChoices(minutes).map((choice) => ({
      minutes: choice,
      label: durationWords(choice),
    })),
    owing: week
      ? new Map(
          week.members.map(({ user_id, owed }) => {
            const { spoken } = studyProgress(owed);
            // The heading over them says which week.
            if (owed.kind !== "once" || !owed.due_on) return [user_id, spoken];
            const day = studyDueDay(owed.due_on, now, formatWeekdayDay);
            return [user_id, `${spoken} by ${day ?? owed.due_on}`];
          }),
        )
      : null,
    thisWeek,
  };
}

/** The amounts beside one name, the one given ticked even when it's not listed. */
export function studyMarkMenu(
  study: StudyMarking,
  person: Pick<MarkedPerson, "minutes" | "invited">,
): (StudyMarkChoice & { checked: boolean })[] {
  // Someone the event no longer invites keeps only Not here.
  if (!person.invited) return [];
  const given = person.minutes;
  const listed = study.choices.some((choice) => choice.minutes === given);
  const choices =
    given === null || listed
      ? study.choices
      : [
          ...study.choices,
          { minutes: given, label: durationWords(given) },
        ].sort((a, b) => a.minutes - b.minutes);
  return choices.map((choice) => ({
    ...choice,
    checked: choice.minutes === given,
  }));
}

export interface StudyMarkingGroup<Person> {
  key: "owe" | "else" | "all";
  /** `null` when there is one list and nothing to tell apart. */
  title: string | null;
  people: Person[];
}

/** Who owes hours first, then everyone else, each in the roll call's order. */
export function studyMarkingGroups<Person extends Pick<MarkedPerson, "userId">>(
  people: readonly Person[],
  study: StudyMarking,
): StudyMarkingGroup<Person>[] {
  const owing = study.owing;
  const owe = people.filter((person) => owing?.has(person.userId));
  if (owe.length === 0)
    return [{ key: "all", title: null, people: [...people] }];
  const rest = people.filter((person) => !owing?.has(person.userId));
  return [
    { key: "owe", title: STUDY_MARKING_WORDS.owe(study.thisWeek), people: owe },
    ...(rest.length > 0
      ? [
          {
            key: "else" as const,
            title: STUDY_MARKING_WORDS.else,
            people: rest,
          },
        ]
      : []),
  ];
}

/**
 * A row's quiet line here: how far along someone who owes hours is, with an
 * excuse that waits after it. Who marked someone isn't said: the hours beside
 * the name say they are marked.
 */
export function studyMarkingLine(
  person: MarkedPerson,
  study: StudyMarking,
): MarkedPerson["line"] {
  const owes = study.owing?.get(person.userId);
  const line = person.minutes === null ? person.line : null;
  if (!owes) return line;
  return {
    text: line ? `${owes} · ${line.text}` : owes,
    tone: line?.tone ?? "muted",
  };
}
