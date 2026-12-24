import type { SubscriptionStatus, TenantKind } from '@repo/validation';

/**
 * What `lake_state` answers (#8969): how each chapter stands tonight. Every
 * day here is New York's, `YYYY-MM-DD`.
 */
export interface LakeState {
  chapters: (LakeChapterRecorded | LakeChapterOff)[];
  /** The user id of every account deleted since there were records. */
  deleted: string[];
}

/** Recording is off, so this is all that is said. */
interface LakeChapterOff {
  id: string;
  recording_off: true;
  /** Whether it holds one of the 25 free places. */
  free_place: boolean;
}

/** Whatever counts people leaves out the team's own accounts. */
interface LakeChapterRecorded {
  id: string;
  recording_off: false;
  free_place: boolean;
  name: string;
  started_on: string;
  /**
   * The day its record begins: `started_on`, or the day it last turned
   * recording back on. Nothing that happened before it is dated or counted,
   * only how many members, officers and phones there are tonight.
   */
  recorded_since: string;
  kind: TenantKind;
  plan: SubscriptionStatus;
  card_on_file: boolean;
  founding_number: number | null;
  members: number;
  officers: number;
  /** Joined at least a week ago, and no app seen since the day they joined. */
  never_returned: number;
  can_notify: number;
  last_joined_on: string | null;
  /** One-use invites nobody used, expired ones too, whoever sent them. */
  invites_unused: number;
  oldest_invite_days: number | null;
  first_invite_on: string | null;
  tenth_member_on: string | null;
  five_writing_on: string | null;
  first_event_on: string | null;
}

interface LakeActs {
  times: number;
  /** Who did it, whether or not they have left since. */
  people: number;
  /** How many of them are members tonight, so never more than `members`. */
  still_in: number;
  /** The most by one person. */
  most_by_one: number;
}

/** One of `chapter_weeks`' rows: a chapter's week, quiet ones too. */
export interface LakeChapterWeek {
  chapter_id: string;
  /** Its Monday. */
  week: string;
  /**
   * `any` is having done something at all: every kind but `event_made` and
   * `joined`. A kind nobody did is left out.
   */
  kinds: { any: LakeActs } & Partial<
    Record<
      | 'message'
      | 'reaction'
      | 'vote'
      | 'rsvp'
      | 'check_in'
      | 'task'
      | 'minutes'
      | 'event_made'
      | 'joined',
      LakeActs
    >
  >;
}
