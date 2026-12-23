import {
  isRushFollowUpForViewer,
  sortRushStages,
  type RushStageCategory,
} from "@repo/validation";
import { anyFilterRow, type FilterRow } from "./filter-rows";
import {
  RUSH_BID_STATE_WORDS,
  RUSH_CLOSED_LABEL,
  rushStanding,
  type RushStanding,
} from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import { RUSH_FIELD_WORDS } from "./rush-work";

/**
 * Recruitment's filters (#6457, 3G1b), built once for web's Filter button and
 * the phone's filter sheet (3G7), so both list the same rows in one order
 * with the same words: Owner, Tag, Follow-up, then Stage on the list.
 *
 * R14Board draws them as a row of chips under the header, and R14List draws
 * the stages as tabs there. The page keeps
 * nothing between the header and the first row at rest, so they are rows of
 * the one Filter button, and the filters that are on show as removable chips
 * under the header. Today's All / Follow up switch is the Follow-up row: the
 * header's switch is already Board, List, Summary and Sign-ups.
 */

/** What is picked: `null` for any. */
export type RushFilterPicks = {
  /** An owner's user id, or {@link RUSH_NO_OWNER}. */
  owner: string | null;
  /** A tag's id. */
  tag: string | null;
  /** Only the viewer's follow-ups that are due, and the stale ones they own. */
  followUp: boolean;
  /**
   * A working stage's key, {@link RUSH_BID_GIVEN}, {@link RUSH_JOINED} or
   * {@link RUSH_CLOSED_STAGES} (List only).
   */
  stage: string | null;
};

export const RUSH_NO_FILTERS: RushFilterPicks = {
  owner: null,
  tag: null,
  followUp: false,
  stage: null,
};

/** The Owner row's "nobody owns them"; no user id can be it. */
export const RUSH_NO_OWNER = "\u0000none";
/** The Stage row's everyone given a bid, whatever stage they were in. */
export const RUSH_BID_GIVEN = "\u0000given";
/** The Stage row's everyone who joined; the header's "2 joined" picks it. */
export const RUSH_JOINED = "\u0000joined";
/** The Stage row's every Closed stage; the header's "23 closed" picks it. */
export const RUSH_CLOSED_STAGES = "\u0000closed";
const STANDING_PICKS: Record<string, RushStanding> = {
  [RUSH_BID_GIVEN]: "given",
  [RUSH_JOINED]: "joined",
  [RUSH_CLOSED_STAGES]: "closed",
};
const DUE = "due";

export const RUSH_FILTER_WORDS = {
  owner: RUSH_FIELD_WORDS.owner,
  anyOwner: "Anyone",
  you: RUSH_FIELD_WORDS.you,
  noOwner: RUSH_FIELD_WORDS.noOwner,
  formerMember: RUSH_FIELD_WORDS.formerMember,
  tag: "Tag",
  anyTag: "Any tag",
  followUp: RUSH_FIELD_WORDS.followUp,
  anyFollowUp: "Any",
  dueForYou: "Due for you",
  stage: RUSH_FIELD_WORDS.stage,
  allOpen: "All open",
  bidGiven: RUSH_BID_STATE_WORDS.extended,
  joined: RUSH_BID_STATE_WORDS.accepted,
  closed: RUSH_CLOSED_LABEL,
} as const;

type StageLike = {
  key: string;
  label: string;
  category: RushStageCategory;
  position: number;
  hidden: boolean;
};

type Candidate = Pick<
  RushPipelineCandidate,
  | "stage"
  | "owner_id"
  | "owner_name"
  | "tag_ids"
  | "closed_reason"
  | "bid_state"
  | "created_at"
  | "last_contact_on"
  | "follow_up_on"
  | "follow_up_user_id"
>;

/**
 * The prospects the picks leave. With no stage picked the list holds the
 * prospects still in play, those given a bid included, as the header's open
 * count does; Joined and Closed hold the rest. A stage holds only those it
 * places, as its column does. The board ignores the stage, since its columns
 * are the stages.
 */
export function rushFilter<C extends Candidate>(
  candidates: readonly C[],
  picks: RushFilterPicks,
  context: {
    stages: readonly StageLike[];
    viewerId: string | null;
    staleDays: number;
    today: string;
    /** The board draws every stage; only the list filters by one. */
    byStage: boolean;
  },
): C[] {
  const { viewerId } = context;
  return candidates.filter((c) => {
    if (picks.owner !== null) {
      const owner = c.owner_id ?? RUSH_NO_OWNER;
      if (owner !== picks.owner) return false;
    }
    if (picks.tag !== null && !c.tag_ids.includes(picks.tag)) return false;
    if (picks.followUp) {
      if (
        viewerId === null ||
        !isRushFollowUpForViewer(c, viewerId, context.staleDays, context.today)
      ) {
        return false;
      }
    }
    if (context.byStage) {
      const standing = rushStanding(c, context.stages);
      if (picks.stage === null) {
        return standing === "open" || standing === "given";
      }
      const group = STANDING_PICKS[picks.stage];
      if (group) return standing === group;
      return standing === "open" && c.stage === picks.stage;
    }
    return true;
  });
}

/**
 * The picks the read in hand can still honour: a tag the chapter has since
 * deleted, or an owner who no longer owns anyone (and isn't the viewer), is
 * dropped. Its row would offer no such option, so its chip couldn't name it
 * and Clear all couldn't reach it, while the filter went on hiding everyone.
 * The page filters, counts and draws rows from these, never the raw picks.
 */
export function rushLivePicks(
  picks: RushFilterPicks,
  context: {
    candidates: readonly Pick<Candidate, "owner_id">[];
    tags: readonly { id: string }[];
    viewerId: string | null;
  },
): RushFilterPicks {
  const tagGone =
    picks.tag !== null && !context.tags.some((tag) => tag.id === picks.tag);
  const ownerGone =
    picks.owner !== null &&
    picks.owner !== RUSH_NO_OWNER &&
    picks.owner !== context.viewerId &&
    !context.candidates.some((c) => c.owner_id === picks.owner);
  if (!tagGone && !ownerGone) return picks;
  return {
    ...picks,
    tag: tagGone ? null : picks.tag,
    owner: ownerGone ? null : picks.owner,
  };
}

/** How many filters are on, for the Filter button's count. */
export function rushFilterCount(
  picks: RushFilterPicks,
  byStage: boolean,
): number {
  return (
    (picks.owner !== null ? 1 : 0) +
    (picks.tag !== null ? 1 : 0) +
    (picks.followUp ? 1 : 0) +
    (byStage && picks.stage !== null ? 1 : 0)
  );
}

/**
 * The rows, in order. Owner lists the viewer first as "You", then nobody,
 * then everyone who owns someone now, by name; Tag lists the chapter's tags
 * and is left out while it has none; Follow-up is offered only to a viewer
 * the read knows; Stage (the list's) counts each open stage, Bid given and
 * Joined while they hold anyone, and Closed.
 */
export function rushFilterRows(input: {
  picks: RushFilterPicks;
  /**
   * One row's change, as a patch: Clear all sets every row in one tick, so
   * the page merges each into its latest picks (`setPicks((p) => ({ ...p,
   * ...patch }))`) rather than into the picks these rows were built from.
   */
  onChange: (patch: Partial<RushFilterPicks>) => void;
  candidates: readonly Candidate[];
  stages: readonly StageLike[];
  tags: readonly { id: string; label: string }[];
  viewerId: string | null;
  /** The list's Stage row. */
  byStage: boolean;
}): FilterRow[] {
  const { picks, onChange, candidates, stages, tags, viewerId } = input;
  const set = onChange;

  const owners = new Map<string, string>();
  for (const c of candidates) {
    if (c.owner_id && c.owner_id !== viewerId && !owners.has(c.owner_id)) {
      owners.set(c.owner_id, c.owner_name ?? RUSH_FILTER_WORDS.formerMember);
    }
  }
  const ownerOptions = [
    ...(viewerId ? [{ value: viewerId, label: RUSH_FILTER_WORDS.you }] : []),
    { value: RUSH_NO_OWNER, label: RUSH_FILTER_WORDS.noOwner },
    ...[...owners]
      .sort(([, a], [, b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label })),
  ];

  const rows: FilterRow[] = [
    anyFilterRow({
      key: "owner",
      label: RUSH_FILTER_WORDS.owner,
      anyLabel: RUSH_FILTER_WORDS.anyOwner,
      options: ownerOptions,
      value: picks.owner,
      onChange: (owner) => set({ owner }),
    }),
  ];
  if (tags.length > 0) {
    rows.push(
      anyFilterRow({
        key: "tag",
        label: RUSH_FILTER_WORDS.tag,
        anyLabel: RUSH_FILTER_WORDS.anyTag,
        options: tags.map((tag) => ({ value: tag.id, label: tag.label })),
        value: picks.tag,
        onChange: (tag) => set({ tag }),
      }),
    );
  }
  if (viewerId !== null) {
    rows.push(
      anyFilterRow({
        key: "follow-up",
        label: RUSH_FILTER_WORDS.followUp,
        anyLabel: RUSH_FILTER_WORDS.anyFollowUp,
        options: [{ value: DUE, label: RUSH_FILTER_WORDS.dueForYou }],
        value: picks.followUp ? DUE : null,
        onChange: (value) => set({ followUp: value === DUE }),
      }),
    );
  }
  if (input.byStage) {
    const counts = new Map<string, number>();
    const standings: Record<RushStanding, number> = {
      open: 0,
      given: 0,
      joined: 0,
      closed: 0,
    };
    for (const c of candidates) {
      const standing = rushStanding(c, stages);
      standings[standing] += 1;
      if (standing === "open") {
        counts.set(c.stage, (counts.get(c.stage) ?? 0) + 1);
      }
    }
    const working = sortRushStages(stages).filter(
      (s) =>
        s.category !== "closed" && (!s.hidden || (counts.get(s.key) ?? 0) > 0),
    );
    const option = (value: string, short: string, count: number) => ({
      value,
      label: rushCounted(short, count),
      short,
    });
    // One picked before the last of them left keeps its row, so its chip can
    // still name it.
    const whileAnyone = (value: string, short: string, count: number) =>
      count > 0 || picks.stage === value ? [option(value, short, count)] : [];
    rows.push(
      anyFilterRow({
        key: "stage",
        label: RUSH_FILTER_WORDS.stage,
        anyLabel: rushCounted(
          RUSH_FILTER_WORDS.allOpen,
          standings.open + standings.given,
        ),
        options: [
          ...working.map((s) => option(s.key, s.label, counts.get(s.key) ?? 0)),
          ...whileAnyone(
            RUSH_BID_GIVEN,
            RUSH_FILTER_WORDS.bidGiven,
            standings.given,
          ),
          ...whileAnyone(
            RUSH_JOINED,
            RUSH_FILTER_WORDS.joined,
            standings.joined,
          ),
          option(
            RUSH_CLOSED_STAGES,
            RUSH_FILTER_WORDS.closed,
            standings.closed,
          ),
        ],
        value: picks.stage,
        onChange: (stage) => set({ stage }),
      }),
    );
  }
  return rows;
}

/** "Engaged · 9": a stage and how many are in it. */
function rushCounted(label: string, count: number): string {
  return `${label} · ${count}`;
}
