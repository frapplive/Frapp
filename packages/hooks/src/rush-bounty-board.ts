import {
  RUSH_BOUNTY_DETAILS_MAX,
  RUSH_BOUNTY_FORM_WORDS,
  RUSH_BOUNTY_PER_MEMBER_MAX,
  RUSH_BOUNTY_POINTS_MAX,
  RUSH_BOUNTY_POINTS_MIN,
  RUSH_BOUNTY_PROOF_WORDS,
  RUSH_BOUNTY_SEATS_MAX,
  RUSH_BOUNTY_SEND_BACK_REASON_MAX,
  RUSH_BOUNTY_STATUS_WORDS,
  RUSH_BOUNTY_TITLE_MAX,
  RUSH_BOUNTY_WORDS,
} from "@repo/validation";
import { formatDayWords, parseBareDateLocalNoon } from "@repo/formatting";
import type {
  ChangeRushBountyInput,
  PostRushBountyInput,
  RushBountyBoard,
  RushBountyClaimRow,
  RushBountyNotice,
} from "./use-rush-bounties";

/**
 * The bounty board's pure parts (#9507), shared by web's Recruitment page and
 * the phone's screen: what a notice says, what a reader hears, which step the
 * viewer can take, and the post form's draft and check.
 */

/** "1,250", as a seal and a total say it. */
export const rushPoints = (points: number) => points.toLocaleString("en-US");

/** "recruitment points", in the chapter's own word for recruitment. */
export const rushPointsUnit = (term: string) => `${term.toLowerCase()} points`;

/** One quiet line: "Up to 3 times · 1 of 3 places left · Last day January 9". */
export function rushBountyFacts(
  bounty: RushBountyNotice,
  today: string,
): string {
  const facts: string[] = [];
  if (bounty.per_member !== null) {
    facts.push(
      bounty.per_member === 1
        ? "Once each"
        : `Up to ${bounty.per_member} times`,
    );
  }
  if (bounty.seats !== null && bounty.seats_left !== null) {
    facts.push(
      bounty.seats_left === 0
        ? "Every place taken"
        : `${bounty.seats_left} of ${bounty.seats} places left`,
    );
  }
  if (bounty.needs_prospect) facts.push("Name the prospect");
  if (bounty.ends_on) {
    const last = parseBareDateLocalNoon(bounty.ends_on);
    const now = parseBareDateLocalNoon(today) ?? new Date();
    if (last) facts.push(`Last day ${formatDayWords(last, now)}`);
  }
  return facts.join(" · ");
}

/** What a reader hears for a notice, in one line. */
export function rushBountySpoken(
  bounty: RushBountyNotice,
  unit: string,
  facts: string,
  state: string | null,
): string {
  return [bounty.title, `${rushPoints(bounty.points)} ${unit}`, facts, state]
    .filter(Boolean)
    .join(", ");
}

/** The viewer's claim in play on a bounty, if any. */
export function rushOpenClaim(
  bounty: RushBountyNotice,
  mine: readonly RushBountyClaimRow[],
): RushBountyClaimRow | null {
  return (
    mine.find(
      (claim) =>
        claim.bounty_id === bounty.id &&
        (claim.status === "working" ||
          claim.status === "turned_in" ||
          claim.status === "sent_back"),
    ) ?? null
  );
}

const IN_PLAY = new Set<RushBountyClaimRow["status"]>([
  "working",
  "turned_in",
  "sent_back",
]);

/**
 * What a notice says of the viewer under its seal: why their claim was sent
 * back, where it stands, or how often they have been paid for it.
 */
export function rushNoticeState(
  bounty: RushBountyNotice,
  claim: RushBountyClaimRow | null,
): string | null {
  if (claim?.status === "sent_back" && claim.sent_back_reason) {
    return RUSH_BOUNTY_PROOF_WORDS.sentBackBecause(claim.sent_back_reason);
  }
  if (claim) return RUSH_BOUNTY_STATUS_WORDS[claim.status];
  return bounty.mine > 0 ? RUSH_BOUNTY_WORDS.youDidIt(bounty.mine) : null;
}

/** The notice's quiet line: what counts, then its facts. */
export function rushNoticeFacts(
  bounty: RushBountyNotice,
  today: string,
): string | null {
  return (
    [bounty.details, rushBountyFacts(bounty, today)]
      .filter(Boolean)
      .join(" · ") || null
  );
}

/** The viewer can give a claim back until it is paid. */
export const rushCanGiveBack = (claim: RushBountyClaimRow | null) =>
  claim !== null && IN_PLAY.has(claim.status);

/**
 * The notices on the board: those still open, one the viewer still has a
 * claim in play on, and, for whoever runs bounties, any not taken down, so
 * one past its last day can still be changed.
 */
export function rushBoardNotices(board: RushBountyBoard): RushBountyNotice[] {
  return board.bounties.filter(
    (bounty) =>
      bounty.open ||
      rushOpenClaim(bounty, board.mine) !== null ||
      (board.can_run && !bounty.taken_down),
  );
}

/** What a claim waiting for a check says under its member's name. */
export const rushCheckLine = (claim: RushBountyClaimRow) =>
  [claim.bounty_title, claim.prospect_name, claim.proof_note]
    .filter(Boolean)
    .join(" · ");

/**
 * The viewer's own claims in the groups the board names them by: Working on
 * (sent back ones too, since they are the member's to fix), Waiting for a
 * check, and Paid. Empty groups are left out; given back ones aren't shown.
 */
export function rushQuestGroups(
  mine: readonly RushBountyClaimRow[],
): { title: string; claims: RushBountyClaimRow[] }[] {
  const groups = [
    { title: RUSH_BOUNTY_STATUS_WORDS.working, of: ["working", "sent_back"] },
    { title: RUSH_BOUNTY_STATUS_WORDS.turned_in, of: ["turned_in"] },
    { title: RUSH_BOUNTY_STATUS_WORDS.confirmed, of: ["confirmed"] },
  ];
  return groups
    .map(({ title, of }) => ({
      title,
      claims: mine.filter((claim) => of.includes(claim.status)),
    }))
    .filter((group) => group.claims.length > 0);
}

/** The prospects a turn-in can name, as a picker lists them. */
export const rushProspectOptions = (
  candidates: readonly { id: string; display_name: string }[],
) =>
  candidates.map((candidate) => ({
    value: candidate.id,
    label: candidate.display_name,
  }));

/** What stops a send-back from being sent; null when none. */
export function rushReasonProblem(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return RUSH_BOUNTY_PROOF_WORDS.missingReason;
  return trimmed.length > RUSH_BOUNTY_SEND_BACK_REASON_MAX
    ? RUSH_BOUNTY_PROOF_WORDS.missingReason
    : null;
}

/**
 * The one step the viewer can take on a notice: take a place, turn it in
 * (again, after a send-back), give it back, or nothing.
 */
export type RushBountyStep = "take" | "turnIn" | "waiting" | null;

export function rushBountyStep(
  bounty: RushBountyNotice,
  claim: RushBountyClaimRow | null,
): RushBountyStep {
  if (claim?.status === "turned_in") return "waiting";
  // A claim in play can be turned in, or in again, after the bounty ends.
  if (claim) return "turnIn";
  if (!bounty.can_start) return null;
  return bounty.seats === null ? "turnIn" : "take";
}

// The post and edit form ------------------------------------------------------

export type RushBountyDraft = {
  title: string;
  details: string;
  points: string;
  perMember: string;
  seats: string;
  needsProspect: boolean;
  endsOn: string;
};

export const EMPTY_RUSH_BOUNTY_DRAFT: RushBountyDraft = {
  title: "",
  details: "",
  points: "100",
  perMember: "",
  seats: "",
  needsProspect: false,
  endsOn: "",
};

export function rushBountyDraftOf(bounty: RushBountyNotice): RushBountyDraft {
  return {
    title: bounty.title,
    details: bounty.details ?? "",
    points: String(bounty.points),
    perMember: bounty.per_member === null ? "" : String(bounty.per_member),
    seats: bounty.seats === null ? "" : String(bounty.seats),
    needsProspect: bounty.needs_prospect,
    endsOn: bounty.ends_on ?? "",
  };
}

const whole = (text: string) =>
  /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;

/** What stops the form from being sent, first problem first; null when none. */
export function rushBountyDraftProblem(draft: RushBountyDraft): string | null {
  const title = draft.title.trim();
  if (!title) return RUSH_BOUNTY_FORM_WORDS.missingTitle;
  if (
    title.length > RUSH_BOUNTY_TITLE_MAX ||
    draft.details.length > RUSH_BOUNTY_DETAILS_MAX
  )
    return RUSH_BOUNTY_FORM_WORDS.missingTitle;
  const points = whole(draft.points);
  if (
    !Number.isInteger(points) ||
    points < RUSH_BOUNTY_POINTS_MIN ||
    points > RUSH_BOUNTY_POINTS_MAX
  ) {
    return RUSH_BOUNTY_FORM_WORDS.badPoints(
      RUSH_BOUNTY_POINTS_MIN,
      RUSH_BOUNTY_POINTS_MAX,
    );
  }
  for (const [text, max] of [
    [draft.perMember, RUSH_BOUNTY_PER_MEMBER_MAX],
    [draft.seats, RUSH_BOUNTY_SEATS_MAX],
  ] as const) {
    if (text.trim() === "") continue;
    const count = whole(text);
    if (!Number.isInteger(count) || count < 1 || count > max)
      return RUSH_BOUNTY_FORM_WORDS.badCount(max);
  }
  return null;
}

/** The body the form sends. Call once `rushBountyDraftProblem` is null. */
export function rushBountyBody(draft: RushBountyDraft): PostRushBountyInput {
  const count = (text: string) => (text.trim() === "" ? null : whole(text));
  return {
    title: draft.title.trim(),
    details: draft.details.trim() || null,
    points: whole(draft.points),
    per_member: count(draft.perMember),
    seats: count(draft.seats),
    needs_prospect: draft.needsProspect,
    ends_on: draft.endsOn || null,
  };
}

/** Whether the form differs from where it started: closing it then asks first. */
export const rushBountyDraftChanged = (
  draft: RushBountyDraft,
  from: RushBountyDraft,
) =>
  (Object.keys(draft) as (keyof RushBountyDraft)[]).some(
    (key) => draft[key] !== from[key],
  );

/** The body an edit sends: every field the form shows. */
export function rushBountyChangeBody(
  draft: RushBountyDraft,
): ChangeRushBountyInput {
  const body = rushBountyBody(draft);
  return {
    title: body.title,
    details: body.details,
    points: body.points,
    per_member: body.per_member,
    seats: body.seats,
    needs_prospect: body.needs_prospect,
    ends_on: body.ends_on,
  };
}

/** What stops a turn-in from being sent; null when none. */
export function rushProofProblem(
  proof: string,
  candidateId: string | null,
  needsProspect: boolean,
): string | null {
  if (!proof.trim()) return RUSH_BOUNTY_PROOF_WORDS.missingProof;
  if (needsProspect && !candidateId)
    return RUSH_BOUNTY_PROOF_WORDS.missingProspect;
  return null;
}
