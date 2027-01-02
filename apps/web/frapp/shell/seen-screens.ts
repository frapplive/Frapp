/**
 * Which notifications a page shows the subject of, read by each page on
 * screen for its own address (`ReadsNotices`).
 *
 * A place reads every row for the screens it lists, by `data.target.screen`
 * (`spec/behavior/notifications.md` § Deep Linking), and a record the rows
 * about itself alone (§ The in-app list): the bell's `destinationAddress`
 * the other way round. Which of the two an address is, `opens-as.ts` says.
 *
 * Chat is absent on purpose: a chat row is read by reading its channel, which
 * the API does on `POST /v1/channels/{id}/read`. So is Settings, one window
 * however many pages it has: billing's row is read when it is opened, and the
 * report queue (#3837), School and council (#8916) and the card channel mark
 * their own read while they are open (`read-notices.tsx`). So does the list of
 * who asked to join a council, once it has loaded over the Directory's
 * members: its notice points at `members` too, and the API never reads one for
 * a visit to the Directory (#9332).
 */
import type { NoticesShown } from "@repo/hooks";
import type { NoticeSubject } from "@repo/hooks/notification-rows";
import { COUNCIL_NOTICE_SCREENS } from "@repo/validation";
import { isUnderPlace, partsOf, recordAt, type RecordKind } from "./opens-as";
import { PAGE_PATHS, PLACE_PATHS } from "./pages";

const AT_PLACE: ReadonlyMap<string, readonly string[]> = new Map([
  // The chapter's events and, on their days, its tasks.
  [PLACE_PATHS.calendar, ["events", "tasks"]],
  [PLACE_PATHS.directory, ["members"]],
  // Recruitment follow-ups and stale alerts (#5934) open on the pipeline.
  [PLACE_PATHS.recruitment, ["rush"]],
  // The chapters asking to join, or answering the council (#8916).
  [PAGE_PATHS.chapters, [COUNCIL_NOTICE_SCREENS.council]],
]);

/**
 * Calendar's Tasks: every task, the reviews and requests for more time waiting
 * on the member, the suggested ones (#7460) and the weekly recap (#4985).
 */
const ON_TASKS: readonly string[] = ["tasks", "activity", "ai_suggestions"];

/**
 * What a record is to a notice, or the screens one that is a whole page lists.
 * A form, and a record no notice names, reads none.
 */
const OF_RECORD: Readonly<
  Partial<Record<RecordKind, NoticeSubject["to"] | readonly string[]>>
> = {
  event: "event",
  task: "task",
  posting: "posting",
  // Posted minutes, and the tasks suggested from them (#7811). One about a
  // draft opens where it is written.
  minutes: "minutes",
  "edit-minutes": "minutes",
  prospect: "prospect",
  "bid-vote": "bid-vote",
  suggestion: "suggestion",
  // What Frapp answered or built (#8869), on the board it is on.
  suggestions: ["suggestions"],
  // A member's own points and service hours (3D7, #7439).
  profile: ["points", "service"],
};

const NONE: readonly string[] = [];

/** What the page at an address shows, for the notices about it to be read. */
export function noticesShownAt(address: string): NoticesShown {
  const record = recordAt(address);
  if (record) {
    const shown = OF_RECORD[record.kind] ?? NONE;
    return typeof shown === "string" ? { to: shown, id: record.id } : shown;
  }
  if (isUnderPlace(address)) return ON_TASKS;
  return AT_PLACE.get(partsOf(address).pathname) ?? NONE;
}
