import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BID_PATH,
  RUSH_BID_DECLINE_NOTE_MAX,
  assertHttpsJoinOrigin,
  maskRushEmail,
} from '@repo/validation';
import { sha256Hex } from '#domain/utils/token-hash';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  isRefusal,
} from '#domain/errors/domain-error';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import type {
  BidPnm,
  IRushBidRepository,
} from '#domain/repositories/rush-bid.repository.interface';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { RushCandidateTableRow } from '#domain/entities/rush-candidate.entity';
import type { Member } from '#domain/entities/member.entity';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import {
  InviteCardService,
  type InviteHouse,
  type InviteSharer,
} from './invite-card.service';
import { InviteService } from './invite.service';
import { RushBidService, prospectFirstName } from './rush-bid.service';
import { RushSettingsService } from './rush-settings.service';
import { BidWelcomeService } from './bid-welcome.service';

/** Where a bid stands, as its page tells it (#6561). */
export type BidStatus =
  'open' | 'accepted' | 'declined' | 'expired' | 'rescinded';

/** Why a bid can't take an answer now. */
export type BidClosedReason = 'expired' | 'declined' | 'rescinded';

export interface BidClass {
  id: string;
  name: string;
}

/**
 * `POST /v1/bids/preview`: the bid page before sign-in (#6561). Nothing in it
 * names a member in full or the prospect beyond their first name.
 */
export interface BidPreview {
  status: BidStatus;
  chapter: { id: string; name: string; accent_color: string | null };
  /** The prospect's preferred (else first) name, and nothing more. */
  first_name: string | null;
  class: BidClass | null;
  /**
   * The class's bids accepted, this one included once it is. Only while the
   * bid is open: an accepted or closed bid's preview answers 0, since a
   * link that answers nothing more shouldn't keep reporting the class.
   */
  class_yes: number;
  /** The class's bids still extended and open; 0 unless the bid is open. */
  class_out: number;
  /**
   * The anonymous house (the invite card's), only while the bid is open. An
   * accepted bid's page draws the house from `GET /v1/house` once its
   * member is signed in, never from a link anyone may hold.
   */
  house: InviteHouse | null;
  /**
   * Who extended it: first name, last initial, office, and their face only
   * while the bid is open.
   */
  extended_by: InviteSharer | null;
  /** The rush email to sign in with, masked ("l•••@state.edu"). */
  masked_email: string | null;
  expires_at: string | null;
}

/** `GET /v1/bids/mine`: one open bid to the caller's verified address. */
export interface MyBid extends BidPreview {
  bid_id: string;
}

export interface BidJoined {
  status: 'joined';
  chapter_id: string;
  member_id: string;
  class: BidClass | null;
  class_yes: number;
  class_size: number;
  /**
   * The class's own channel, which the welcome ends in; null when none was
   * made (no class, no group for it, or nobody to post as).
   */
  class_channel_id: string | null;
  /** For the name step: the PNM record's names, or nulls. */
  prefill: { first_name: string | null; last_name: string | null };
}

export interface BidWrongAccount {
  status: 'wrong_account';
  masked_email: string | null;
}

export interface BidClosed {
  status: 'closed';
  reason: BidClosedReason;
}

export type BidAcceptResult = BidJoined | BidWrongAccount | BidClosed;
export type BidDeclineResult =
  { status: 'declined' } | BidWrongAccount | BidClosed;

/** `GET /v1/rush/bid-night`: counts only, never names. */
export interface BidNight {
  class: BidClass | null;
  yes: number;
  out: number;
  expired: number;
  house: InviteHouse | null;
  bid_url: string;
}

/** One answer for any token or id that opens no bid. */
const BID_GONE = "This bid link doesn't work";

const BID_NIGHT_OFF =
  'Bid night is turned off. Turn it on in Recruitment settings.';

/** How long a losing tap waits, in turn, for the winner's membership. */
const MEMBERSHIP_WAITS_MS = [25, 50, 100, 200, 400];

/** How a seat that couldn't be made reads to the prospect. */
const NO_SEAT =
  "Your room couldn't be saved yet. Ask the chapter to invite you from Members.";

/**
 * The prospect's side of a bid (#6561, Cutover 4.3;
 * `spec/behavior/ifc-recruitment.md` § Bids): the bid link's page, the yes
 * that walks them into the house, the no with a note, and the open bids
 * waiting for their verified address. Plus the chair's bid-night counts.
 *
 * **Who may answer.** The link's token opens the page and a no: it is the
 * inbox credential, as the paper confirm's is. A yes takes more: the caller
 * signed in, with a verified address that is the bid's rush email (the
 * PNM's verified school address, else the account a member linked them to).
 * Anyone else hears `wrong_account`, and nothing changes.
 *
 * **One membership, whatever the taps.** A yes is a compare-and-set on the
 * bid, then the seat's redeem, which claims the invite once
 * (`markUsedAtomically`) under the one-membership-per-chapter key. A second
 * tap, a retry after a dropped answer, or the loser of two at once reads the
 * membership the winner made and answers `joined` too.
 */
@Injectable()
export class BidService {
  private readonly logger = new Logger(BidService.name);

  constructor(
    @Inject(RUSH_BID_REPOSITORY) private readonly bidRepo: IRushBidRepository,
    @Inject(RUSH_PIPELINE_REPOSITORY)
    private readonly pipelineRepo: IRushPipelineRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly rushBids: RushBidService,
    private readonly settings: RushSettingsService,
    private readonly inviteService: InviteService,
    private readonly inviteCard: InviteCardService,
    private readonly welcome: BidWelcomeService,
    private readonly config: ConfigService,
  ) {}

  /** The bid page before sign-in. Any token that opens no bid is one 404. */
  async preview(token: string, now = new Date()): Promise<BidPreview> {
    return this.describe(await this.byToken(token), now);
  }

  /**
   * A yes (see the class comment). `token` or `bidId` finds the bid; an id
   * is answered only when it is one of the caller's own bids, which the
   * address check decides anyway.
   */
  async accept(
    input: { token?: string | null; bidId?: string | null },
    userId: string,
    verifiedEmail: string | null,
    acceptTerms: boolean,
    now = new Date(),
  ): Promise<BidAcceptResult> {
    const row = await this.locate(input, userId, verifiedEmail);
    const rushEmail = await this.rushBids.rushEmailOf(row);
    if (!sameAddress(verifiedEmail, rushEmail)) {
      return {
        status: 'wrong_account',
        masked_email: maskRushEmail(rushEmail),
      };
    }
    const email = rushEmail as string;
    let current = row;
    let won = false;
    if (statusOf(current, now) === 'open') {
      try {
        await this.rushBids.acceptByPnm(
          current,
          current.chapter_id,
          email,
          now,
        );
        won = true;
      } catch (error) {
        if (!isRefusal(error) || error.getStatus() !== 409) throw error;
      }
      current = await this.reread(current);
    }
    const status = statusOf(current, now);
    if (status !== 'accepted') {
      return { status: 'closed', reason: closedReason(status) };
    }
    return this.walkIn(current, userId, email, acceptTerms, won, now);
  }

  /**
   * A no. With the token (the inbox credential) no account is needed; with
   * `bidId` the caller must be signed in as the bid's rush email.
   */
  async decline(
    input: { token?: string | null; bidId?: string | null },
    note: string | null | undefined,
    caller: { userId: string; verifiedEmail: string | null } | null,
    now = new Date(),
  ): Promise<BidDeclineResult> {
    const clean = (note ?? '').trim();
    if (clean.length > RUSH_BID_DECLINE_NOTE_MAX) {
      throw new InvalidInputError(
        `A note can be up to ${RUSH_BID_DECLINE_NOTE_MAX} characters`,
      );
    }
    let row: RushCandidateTableRow;
    if (input.token) {
      row = await this.byToken(input.token);
    } else {
      if (!caller) throw new NotFoundError(BID_GONE);
      row = await this.locate(input, caller.userId, caller.verifiedEmail);
      const rushEmail = await this.rushBids.rushEmailOf(row);
      if (!sameAddress(caller.verifiedEmail, rushEmail)) {
        return {
          status: 'wrong_account',
          masked_email: maskRushEmail(rushEmail),
        };
      }
    }
    if (statusOf(row, now) !== 'open') {
      const status = statusOf(row, now);
      return status === 'declined'
        ? { status: 'declined' }
        : { status: 'closed', reason: closedReason(status) };
    }
    try {
      await this.rushBids.declineByPnm(row, row.chapter_id, clean, now);
      return { status: 'declined' };
    } catch (error) {
      if (!isRefusal(error) || error.getStatus() !== 409) throw error;
      const status = statusOf(await this.reread(row), now);
      return status === 'declined'
        ? { status: 'declined' }
        : { status: 'closed', reason: closedReason(status) };
    }
  }

  /**
   * The open bids waiting for the caller (the link with no token): those
   * extended to a PNM whose verified school address is the caller's
   * verified address, and those to a prospect linked to this account, each
   * kept only when its rush email is the caller's verified address, the
   * check a yes makes, so nothing is listed that the yes would refuse.
   * Empty with no verified address.
   */
  async mine(
    userId: string,
    verifiedEmail: string | null,
    now = new Date(),
  ): Promise<MyBid[]> {
    if (!verifiedEmail) return [];
    const pnmIds = await this.bidRepo.findVerifiedPnmIdsByEmail(verifiedEmail);
    const rows = await this.bidRepo.findForRecipient(pnmIds, userId);
    const open = rows.filter((row) => statusOf(row, now) === 'open');
    const described = await Promise.all(
      open.map(async (row): Promise<MyBid | null> => {
        const pnm = await this.rushBids.pnmOf(row);
        const rushEmail = await this.rushBids.rushEmailOf(row, pnm);
        if (!sameAddress(verifiedEmail, rushEmail)) return null;
        return {
          bid_id: row.id,
          ...(await this.describe(row, now, { pnm, rushEmail })),
        };
      }),
    );
    return described.filter((bid): bid is MyBid => bid !== null);
  }

  /**
   * Bid night for the chair: the current class's yeses, bids still out and
   * bids that expired, the house without names, and the link to project.
   * Refused while the chapter has the screen off.
   */
  async bidNight(chapterId: string, now = new Date()): Promise<BidNight> {
    if (!(await this.settings.bidNightScreen(chapterId))) {
      throw new NotAllowedError(BID_NIGHT_OFF);
    }
    const klass = await this.settings.bidClass(chapterId);
    const [{ counts }, house] = await Promise.all([
      this.welcome.tally(chapterId, klass?.id ?? null, now),
      this.inviteCard
        .anonymousHouse(chapterId, now)
        .catch((error: unknown) => this.cosmetic('house', chapterId, error)),
    ]);
    return {
      class: klass ? { id: klass.id, name: klass.name } : null,
      yes: counts.yes,
      out: counts.out,
      expired: counts.expired,
      house,
      bid_url: this.bidUrl(),
    };
  }

  /**
   * Into the house from an accepted bid: the membership if the caller already
   * has it (a retry, or the loser of two taps), else the seat redeemed. The
   * redeem puts them in the bid's class (`InviteService.redeem`). The class
   * channel follows the first walk-in (it is made once, whoever asks). The
   * # Rush card goes up from the call whose yes won and from the call that
   * made the membership, so a winning yes whose redeem failed (Terms not
   * yet ticked, say) still gets its card from the retry that walks in; the
   * card's one key keeps it to one (`BidWelcomeService.postAcceptedCard`),
   * a paper yes's card included.
   */
  private async walkIn(
    row: RushCandidateTableRow,
    userId: string,
    email: string,
    acceptTerms: boolean,
    won: boolean,
    now: Date,
  ): Promise<BidJoined> {
    const chapterId = row.chapter_id;
    let member = await this.memberRepo.findByUserAndChapter(userId, chapterId);
    const walkedIn = !member;
    // This call's redeem made the membership (not a loser's read of it).
    let redeemed = false;
    if (!member) {
      const seat = await this.rushBids.ensureSeat(row, chapterId, email);
      if (!seat) throw new ConflictError(NO_SEAT);
      try {
        await this.inviteService.redeem(seat.token, userId, acceptTerms);
        redeemed = true;
      } catch (error) {
        // Two taps at once: the other claimed the seat first. Its membership
        // is ours, landing a round trip after its claim.
        const status = isRefusal(error) ? error.getStatus() : null;
        if (status !== 409 && status !== 410) throw error;
        member = await this.awaitMembership(userId, chapterId);
        if (!member) throw error;
      }
      member ??= await this.memberRepo.findByUserAndChapter(userId, chapterId);
      if (!member) throw new ConflictError(NO_SEAT);
    }
    if (walkedIn || won) {
      await this.welcome.ensureClassChannel(chapterId, row.pledge_class_id, [
        row.bid_extended_by,
        row.bid_acceptance_recorded_by,
      ]);
    }
    if (redeemed || won) {
      const after = (await this.reread(row).catch(() => null)) ?? row;
      await this.welcome.postAcceptedCard(after, chapterId, now);
    }
    return this.joined(row, member, now);
  }

  /**
   * The membership another tap is making: its seat claim and its insert are
   * two round trips apart, so the loser looks a few times before giving up.
   */
  private async awaitMembership(
    userId: string,
    chapterId: string,
  ): Promise<Member | null> {
    for (const wait of MEMBERSHIP_WAITS_MS) {
      const member = await this.memberRepo.findByUserAndChapter(
        userId,
        chapterId,
      );
      if (member) return member;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    return this.memberRepo.findByUserAndChapter(userId, chapterId);
  }

  private async joined(
    row: RushCandidateTableRow,
    member: Member,
    now: Date,
  ): Promise<BidJoined> {
    const [{ klass, counts, size }, pnm, channelId] = await Promise.all([
      this.welcome.tally(row.chapter_id, row.pledge_class_id, now),
      this.rushBids.pnmOf(row),
      this.welcome.classChannelId(row.chapter_id, row.pledge_class_id),
    ]);
    return {
      status: 'joined',
      chapter_id: row.chapter_id,
      member_id: member.id,
      class: klass ? { id: klass.id, name: klass.name } : null,
      class_yes: counts.yes,
      class_size: size,
      class_channel_id: channelId,
      prefill: {
        first_name: pnm ? prospectFirstName(pnm, row.display_name) : null,
        last_name: pnm?.last_name.trim() || null,
      },
    };
  }

  /**
   * The bid as its page shows it. The house, the extender's face and the
   * class's counts only while the bid is open: once it is accepted or
   * closed, a link that may sit in anyone's inbox answers the chapter, the
   * class's name and the state, and nothing about who is inside.
   */
  private async describe(
    row: RushCandidateTableRow,
    now: Date,
    known?: { pnm: BidPnm | null; rushEmail: string | null },
  ): Promise<BidPreview> {
    const status = statusOf(row, now);
    const live = status === 'open';
    const chapterId = row.chapter_id;
    const pnm = known ? known.pnm : await this.rushBids.pnmOf(row);
    const [chapter, tally, rushEmail, house, extendedBy] = await Promise.all([
      this.chapterRepo.findById(chapterId),
      this.welcome.tally(chapterId, row.pledge_class_id, now),
      known ? known.rushEmail : this.rushBids.rushEmailOf(row, pnm),
      live
        ? this.inviteCard
            .anonymousHouse(chapterId, now)
            .catch((error: unknown) => this.cosmetic('house', chapterId, error))
        : Promise.resolve(null),
      row.bid_extended_by
        ? this.inviteCard
            .sharerOf(chapterId, row.bid_extended_by, live)
            .catch((error: unknown) =>
              this.cosmetic('extender', chapterId, error),
            )
        : Promise.resolve(null),
    ]);
    if (!chapter) throw new NotFoundError(BID_GONE);
    return {
      status,
      chapter: {
        id: chapter.id,
        name: chapter.name,
        accent_color: chapter.accent_color ?? null,
      },
      first_name: prospectFirstName(pnm, row.display_name),
      class: tally.klass
        ? { id: tally.klass.id, name: tally.klass.name }
        : null,
      class_yes: live ? tally.counts.yes : 0,
      class_out: live ? tally.counts.out : 0,
      house,
      extended_by: extendedBy,
      masked_email: maskRushEmail(rushEmail),
      expires_at: row.bid_expires_at,
    };
  }

  private async byToken(token: string): Promise<RushCandidateTableRow> {
    const row = await this.bidRepo.findByBidTokenHash(sha256Hex(token));
    if (!row) throw new NotFoundError(BID_GONE);
    return row;
  }

  /** By token, or by id among the caller's own bids. */
  private async locate(
    input: { token?: string | null; bidId?: string | null },
    userId: string,
    verifiedEmail: string | null,
  ): Promise<RushCandidateTableRow> {
    if (input.token) return this.byToken(input.token);
    if (!input.bidId)
      throw new InvalidInputError('Send the bid link or its id');
    const pnmIds = verifiedEmail
      ? await this.bidRepo.findVerifiedPnmIdsByEmail(verifiedEmail)
      : [];
    const rows = await this.bidRepo.findForRecipient(pnmIds, userId);
    const row = rows.find(
      (candidate) => candidate.id.toLowerCase() === input.bidId?.toLowerCase(),
    );
    if (!row) throw new NotFoundError(BID_GONE);
    return row;
  }

  private async reread(
    row: RushCandidateTableRow,
  ): Promise<RushCandidateTableRow> {
    return (
      (await this.pipelineRepo.findCandidate(row.id, row.chapter_id)) ?? row
    );
  }

  /** `<origin>/bid`: the link with no token, for the projector. */
  private bidUrl(): string {
    const origin = resolveAppOrigin(this.config);
    return assertHttpsJoinOrigin(new URL(BID_PATH, origin)).toString();
  }

  private cosmetic(what: string, chapterId: string, error: unknown): null {
    logThrowable(
      this.logger,
      'warn',
      `Bid drawn without its ${what} (chapter ${chapterId})`,
      error,
    );
    return null;
  }
}

/** Where the bid stands now: an extended bid past its day reads expired. */
export function statusOf(
  row: Pick<RushCandidateTableRow, 'bid_state' | 'bid_expires_at'>,
  now: Date,
): BidStatus {
  switch (row.bid_state) {
    case 'extended':
      return row.bid_expires_at !== null && new Date(row.bid_expires_at) <= now
        ? 'expired'
        : 'open';
    case 'accepted':
    case 'declined':
    case 'rescinded':
    case 'expired':
      return row.bid_state;
    default:
      // A token outlives nothing but a bid; `none` is a bid taken back
      // before any answer existed.
      return 'rescinded';
  }
}

function closedReason(status: BidStatus): BidClosedReason {
  return status === 'declined' || status === 'rescinded' ? status : 'expired';
}

/** Two addresses alike, ignoring case; never alike when either is missing. */
function sameAddress(a: string | null, b: string | null): boolean {
  const left = a?.trim().toLowerCase();
  const right = b?.trim().toLowerCase();
  return !!left && !!right && left === right;
}
