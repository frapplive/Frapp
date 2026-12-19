import type {
  BidPnm,
  ClassBidCounts,
  IRushBidRepository,
  RushBidConfirmation,
  RushBidTransition,
} from '#domain/repositories/rush-bid.repository.interface';
import type { Invite } from '#domain/entities/invite.entity';
import type {
  RushCandidateRow,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';

/*
 * One bid in memory for the bid service specs (#5973, #6561): the candidate,
 * its pending confirmation and the PNMs, with each write's compare-and-set
 * applied the way `SupabaseRushBidRepository` writes it.
 */

export const CHAPTER = 'ch-1';
export const MEMBER = 'member-1';
export const NOW = new Date('2026-11-24T15:00:00Z');

export function row(
  over: Partial<RushCandidateTableRow> = {},
): RushCandidateTableRow {
  return {
    id: 'cand-1',
    chapter_id: CHAPTER,
    display_name: 'Jake Smith',
    name_key: 'jake smith',
    user_id: null,
    stage: 'bid_ready',
    closed_reason: null,
    bid_status: 'none',
    bid_state: 'none',
    created_by: MEMBER,
    created_at: '2026-11-01T00:00:00Z',
    owner_id: null,
    last_contact_on: null,
    last_contact_by: null,
    follow_up_on: null,
    follow_up_note: null,
    follow_up_user_id: null,
    bid_extended_at: null,
    bid_extended_by: null,
    bid_expires_at: null,
    bid_acceptance_recorded_at: null,
    bid_acceptance_recorded_by: null,
    bid_answered_at: null,
    bid_answered_by: null,
    bid_answered_via: null,
    bid_rescind_reason: null,
    bid_invite_sent: null,
    bid_token_hash: null,
    bid_invite_id: null,
    pledge_class_id: null,
    bid_decline_note: null,
    bid_disowned_at: null,
    pnm_id: null,
    origin: 'manual',
    ...over,
  };
}

/** A seat as `InviteService.createSeatForAcceptedProspect` answers it. */
export function seat(id = 'inv-seat'): Invite {
  return {
    id,
    token: `tok-${id}`,
    chapter_id: CHAPTER,
    role: 'New member',
    role_id: 'role-new-member',
    extra_role_ids: [],
    expires_at: '2026-12-31T00:00:00.000Z',
    created_by: MEMBER,
    used_at: null,
    created_at: NOW.toISOString(),
    email: 'jake@rpi.edu',
    revoked_at: null,
    email_failed_at: null,
    reusable: false,
  };
}

/**
 * The bid columns in memory, applying each transition's compare-and-set the
 * way `SupabaseRushBidRepository` writes it: the `from` states, an open bid
 * by `now`, and a recorded acceptance or none.
 */
export class FakeBids implements IRushBidRepository {
  candidate: RushCandidateTableRow = row();
  pnms: BidPnm[] = [];
  confirmation: RushBidConfirmation | null = null;

  transition(
    _id: string,
    _chapter: string,
    t: RushBidTransition,
  ): Promise<RushCandidateRow | null> {
    const c = this.candidate;
    const open = c.bid_expires_at === null || c.bid_expires_at > t.now;
    if (
      !t.from.includes(c.bid_state) ||
      (t.open && !open) ||
      (t.recorded === true && c.bid_acceptance_recorded_at === null) ||
      (t.recorded === false && c.bid_acceptance_recorded_at !== null)
    ) {
      return Promise.resolve(null);
    }
    const state = t.set.bid_state ?? c.bid_state;
    this.candidate = {
      ...c,
      ...t.set,
      bid_status:
        state === 'extended' || state === 'accepted' ? 'extended' : 'none',
    };
    return Promise.resolve(this.candidate);
  }

  saveConfirmation(r: {
    candidateId: string;
    chapterId: string;
    email: string | null;
    tokenHash: string | null;
  }): Promise<void> {
    this.confirmation = {
      candidate_id: r.candidateId,
      chapter_id: r.chapterId,
      email: r.email,
      token_hash: r.tokenHash,
      emailed_at: null,
      created_at: NOW.toISOString(),
    };
    return Promise.resolve();
  }

  markConfirmationEmailed(_c: string, _ch: string, at: string): Promise<void> {
    if (this.confirmation) this.confirmation.emailed_at = at;
    return Promise.resolve();
  }

  setSeat(
    _c: string,
    _ch: string,
    inviteId: string | null,
    previous?: string | null,
  ): Promise<RushCandidateRow | null> {
    if (this.candidate.bid_state !== 'accepted') return Promise.resolve(null);
    if (previous !== undefined && this.candidate.bid_invite_id !== previous) {
      return Promise.resolve(null);
    }
    this.candidate = {
      ...this.candidate,
      bid_invite_id: inviteId,
      bid_invite_sent: inviteId !== null,
    };
    return Promise.resolve(this.candidate);
  }

  findByBidTokenHash(hash: string): Promise<RushCandidateTableRow | null> {
    return Promise.resolve(
      this.candidate.bid_token_hash === hash ? this.candidate : null,
    );
  }

  findForRecipient(
    pnmIds: readonly string[],
    userId: string,
  ): Promise<RushCandidateTableRow[]> {
    const c = this.candidate;
    return Promise.resolve(
      (c.pnm_id && pnmIds.includes(c.pnm_id)) || c.user_id === userId
        ? [c]
        : [],
    );
  }

  findBySeatInvite(inviteId: string): Promise<RushCandidateTableRow | null> {
    return Promise.resolve(
      this.candidate.bid_invite_id === inviteId ? this.candidate : null,
    );
  }

  countClassBids(
    _ch: string,
    classId: string | null,
    now: string,
  ): Promise<ClassBidCounts> {
    const c = this.candidate;
    const counts: ClassBidCounts = { yes: 0, out: 0, expired: 0 };
    if (c.pledge_class_id !== classId) return Promise.resolve(counts);
    if (c.bid_state === 'accepted') counts.yes += 1;
    else if (c.bid_state === 'expired') counts.expired += 1;
    else if (c.bid_state === 'extended') {
      if (c.bid_expires_at !== null && c.bid_expires_at <= now) {
        counts.expired += 1;
      } else counts.out += 1;
    }
    return Promise.resolve(counts);
  }

  findPnms(ids: readonly string[]): Promise<BidPnm[]> {
    return Promise.resolve(this.pnms.filter((pnm) => ids.includes(pnm.id)));
  }

  findVerifiedPnmIdsByEmail(email: string): Promise<string[]> {
    return Promise.resolve(
      this.pnms
        .filter(
          (pnm) =>
            pnm.email_verified_at !== null &&
            pnm.school_email === email.trim().toLowerCase(),
        )
        .map((pnm) => pnm.id),
    );
  }

  /** `pnm_id:chapter_id` of each withdrawn interest. */
  withdrawn = new Set<string>();

  hasWithdrawnInterest(pnmId: string, chapterId: string): Promise<boolean> {
    return Promise.resolve(this.withdrawn.has(`${pnmId}:${chapterId}`));
  }

  findConfirmation(): Promise<RushBidConfirmation | null> {
    return Promise.resolve(this.confirmation);
  }

  findConfirmationByTokenHash(
    hash: string,
  ): Promise<RushBidConfirmation | null> {
    return Promise.resolve(
      this.confirmation?.token_hash === hash ? this.confirmation : null,
    );
  }

  deleteConfirmation(): Promise<void> {
    this.confirmation = null;
    return Promise.resolve();
  }

  candidatesWithConfirmationEmail(): Promise<Set<string>> {
    return Promise.resolve(
      new Set(
        this.confirmation?.emailed_at ? [this.confirmation.candidate_id] : [],
      ),
    );
  }
}
