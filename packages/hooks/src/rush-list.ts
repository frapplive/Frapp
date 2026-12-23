import { sortRushStages, toastLine } from "@repo/validation";
import {
  rushClosedReasonLabel,
  rushStanding,
  type RushPipelineAccess,
  type RushStageView,
} from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import { rushOwnerProblem, rushRowMark, RUSH_FIELD_WORDS } from "./rush-work";
import { errorCopy } from "./error-copy";

/**
 * Recruitment's List (#5924, R14List, step 3G2 of #6457): its sort, who a
 * row's Give to offers, and its words. Web's legacy list, web's new list and
 * the phone's list when 3G7 builds it read these, so the three sort and word
 * a prospect the same way.
 */

export type RushListSortKey =
  | "name"
  | "stage"
  | "owner"
  | "follow_up"
  | "last_contact"
  | "rating"
  | "added"
  | "closed_reason";

export type RushListSort = { key: RushListSortKey; dir: "asc" | "desc" };

/** The list opens newest first. */
export const RUSH_LIST_DEFAULT_SORT: RushListSort = {
  key: "added",
  dir: "desc",
};

/**
 * Pressing a column's header: the same column flips, another starts in its
 * own first direction, highest or latest first for a day or a rating, A to
 * Z for the rest.
 */
export function rushListNextSort(
  current: RushListSort,
  key: RushListSortKey,
): RushListSort {
  if (current.key === key) {
    return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  }
  const latestFirst =
    key === "added" || key === "rating" || key === "last_contact";
  return { key, dir: latestFirst ? "desc" : "asc" };
}

type SortCandidate = Pick<
  RushPipelineCandidate,
  | "display_name"
  | "stage"
  | "rating_average"
  | "owner_name"
  | "created_at"
  | "closed_reason"
  | "bid_state"
  | "last_contact_on"
  | "follow_up_on"
>;

/**
 * The list's rows in the sort picked. Stage is the board's order: the
 * working stages, bid given, joined, closed. Owner puts nobody last going up;
 * Follow-up puts the prospects that need one first, then follow-ups by day,
 * then prospects with nothing due; Last contact puts never-contacted last
 * going down. Descending is the ascending order turned round.
 */
export function rushListSorted<C extends SortCandidate>(
  candidates: readonly C[],
  stages: readonly Pick<RushStageView, "key" | "category" | "position">[],
  sort: RushListSort,
  staleDays: number,
  today: string,
): C[] {
  const order = new Map(
    sortRushStages(stages).map((stage, index) => [stage.key, index]),
  );
  const stageRank = (candidate: C) => {
    const past = ["open", "given", "joined", "closed"].indexOf(
      rushStanding(candidate, stages),
    );
    return past * stages.length + (order.get(candidate.stage) ?? 0);
  };
  const followUpKey = (candidate: C) => {
    const work = rushRowMark(
      candidate,
      staleDays,
      today,
      rushStanding(candidate, stages) === "closed",
    );
    if (work?.tone === "stale") return "0";
    if (work) return `1${candidate.follow_up_on}`;
    return "2";
  };
  const compare = (a: C, b: C): number => {
    switch (sort.key) {
      case "name":
        return a.display_name.localeCompare(b.display_name);
      case "stage":
        return stageRank(a) - stageRank(b);
      case "rating":
        return (a.rating_average ?? 0) - (b.rating_average ?? 0);
      case "owner":
        return (a.owner_name ?? "￿").localeCompare(b.owner_name ?? "￿");
      case "follow_up":
        return followUpKey(a).localeCompare(followUpKey(b));
      case "last_contact":
        return (a.last_contact_on ?? "").localeCompare(b.last_contact_on ?? "");
      case "closed_reason":
        return (rushClosedReasonLabel(a) ?? "￿").localeCompare(
          rushClosedReasonLabel(b) ?? "￿",
        );
      case "added":
        return a.created_at.localeCompare(b.created_at);
    }
  };
  const sorted = [...candidates].sort(compare);
  return sort.dir === "desc" ? sorted.reverse() : sorted;
}

/** One row of Give to: who the prospect goes to, or nobody. */
export type RushGiveToChoice = {
  ownerId: string | null;
  ownerName: string | null;
  label: string;
};

/**
 * Who a prospect's Give to offers, by the owner rule (`rush.md` § Contacts,
 * owner and follow-ups): `rush:manage` gives them to any member but their
 * owner and the prospect themself, or to nobody; `rush:add` alone claims an
 * unowned prospect for the viewer, or lets go of the viewer's own. Empty when
 * there is nothing to offer, so the menu draws no Give to.
 */
export function rushGiveToChoices(
  candidate: Pick<RushPipelineCandidate, "owner_id" | "user_id"> & {
    owner_name?: string | null;
  },
  members: readonly { user_id: string; display_name: string }[],
  access: Pick<RushPipelineAccess, "add" | "manage">,
  viewerId: string | null,
  options?: {
    /**
     * For a picker that shows the value it holds (the prospect's Owner
     * row): with `rush:manage`, the current owner leads the list, a former
     * member by the name the prospect still carries. Off, as Give to asks.
     */
    withCurrent?: boolean;
  },
): RushGiveToChoice[] {
  const nobody: RushGiveToChoice = {
    ownerId: null,
    ownerName: null,
    label: RUSH_LIST_WORDS.noOwner,
  };
  const choice = (m: { user_id: string; display_name: string }) => ({
    ownerId: m.user_id,
    ownerName: m.display_name,
    label:
      m.user_id === viewerId
        ? RUSH_LIST_WORDS.you(m.display_name)
        : m.display_name,
  });
  if (access.manage) {
    const others = members
      .filter(
        (m) =>
          m.user_id !== candidate.owner_id && m.user_id !== candidate.user_id,
      )
      .map(choice);
    if (!candidate.owner_id) return others;
    if (!options?.withCurrent) return [...others, nobody];
    const owner = members.find((m) => m.user_id === candidate.owner_id);
    const current = owner
      ? choice(owner)
      : {
          ownerId: candidate.owner_id,
          ownerName: candidate.owner_name ?? null,
          label: candidate.owner_name ?? RUSH_FIELD_WORDS.formerMember,
        };
    return [current, ...others, nobody];
  }
  if (!access.add || viewerId === null) return [];
  if (candidate.owner_id === viewerId) return [nobody];
  // Nobody owns themself as a prospect.
  if (candidate.owner_id || candidate.user_id === viewerId) return [];
  const me = members.find((m) => m.user_id === viewerId);
  return me ? [choice(me)] : [];
}

/** The List's words (R14List), web's now and the phone's at 3G7. */
export const RUSH_LIST_WORDS = {
  label: "Prospects",
  name: "Name",
  stage: RUSH_FIELD_WORDS.stage,
  owner: RUSH_FIELD_WORDS.owner,
  followUp: RUSH_FIELD_WORDS.followUp,
  lastContact: "Last contact",
  rating: "Rating",
  closedReason: "Closed reason",
  actions: "Actions",
  noOwner: RUSH_FIELD_WORDS.noOwner,
  none: "None",
  giveTo: "Give to",
  /** A member's row in Give to when it is the viewer. */
  you: (name: string) => `${name} (you)`,
} as const;

/** The toast when an owner change made away from their page is refused. */
export function rushGiveFailedLine(prospect: string, error: unknown): string {
  const what = `Couldn't change ${prospect}'s owner.`;
  return toastLine(what, rushOwnerProblem(error) ?? errorCopy(error, what));
}
