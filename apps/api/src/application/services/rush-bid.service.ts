import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { sha256Hex } from '#domain/utils/token-hash';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import {
  BID_CONFIRM_PATH,
  BID_PATH,
  RUSH_BID_DECLINE_NOTE_MAX,
  RUSH_BID_RESCIND_REASON_MAX,
  assertHttpsJoinOrigin,
  canExtendRushBid,
  chapterInitials,
  chapterTextMark,
  displayNameOrNull,
  firstNameOf,
  maskRushEmail,
  memberLabel,
  nameParts,
  preferredFirstName,
} from '@repo/validation';
import { bidHouseInput } from '@repo/validation/bid-house';
import { readChapterAccent } from '@repo/chapter-theme';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import type {
  BidPnm,
  IRushBidRepository,
  RushBidTransition,
} from '#domain/repositories/rush-bid.repository.interface';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { EMAIL_PROVIDER } from '#domain/adapters/email.interface';
import type {
  BidEmailHouse,
  IEmailProvider,
} from '#domain/adapters/email.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import type {
  RushBidAnsweredVia,
  RushBidState,
  RushCandidateRow,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';
import type { Invite } from '#domain/entities/invite.entity';
import type { PledgeClass } from '#domain/entities/pledge-class.entity';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { InviteService } from './invite.service';
import { RushSettingsService } from './rush-settings.service';
import { BidWelcomeService } from './bid-welcome.service';
import { InviteCardService, type InviteHouse } from './invite-card.service';

/** A bid as a member reads it, with names in place of ids (#5973). */
export interface RushBidView {
  id: string;
  bid_state: RushBidState;
  bid_extended_at: string | null;
  bid_extended_by_name: string | null;
  bid_expires_at: string | null;
  /** A recorded acceptance waiting for confirmation, and who recorded it. */
  bid_acceptance_recorded_at: string | null;
  bid_acceptance_recorded_by_name: string | null;
  /**
   * Whether the PNM was emailed the one-tap confirmation. The address itself
   * never reaches a member (Winston, 2026-11-24).
   */
  bid_confirm_emailed: boolean;
  bid_answered_at: string | null;
  bid_answered_by_name: string | null;
  bid_answered_via: RushBidAnsweredVia | null;
  bid_rescind_reason: string | null;
  /**
   * On an accepted bid: whether the seat was saved (#6561), the invite bound
   * to the PNM's rush email that they walk in with; else null. No invite
   * email goes out.
   */
  bid_invite_sent: boolean | null;
  /**
   * When the PNM said "That wasn't me" to a recorded acceptance (#6561).
   * Always set; optional in the contract for older builds.
   */
  bid_disowned_at?: string | null;
  /**
   * The PNM's note with their decline (#6561). Only on a view built for a
   * `rush:manage` holder (the pipeline's); absent everywhere else.
   */
  bid_decline_note?: string | null;
}

/** A write's answer: the bid after, and what it sent. */
export interface RushBidResult extends RushBidView {
  /** On a confirmation: whether the accepted PNM's seat was saved (#6561). */
  invite_sent?: boolean;
}

/** "That wasn't me" (#6561): the recorded acceptance is cleared. */
export interface RushBidDisownResult {
  status: 'disowned';
  chapter_name: string;
}

/** What an acceptance did: the bid after, and its seat if one was saved. */
export interface RushBidAcceptance {
  row: RushCandidateRow;
  seat: Invite | null;
}

/** What the PNM's one-tap page shows before and after the tap. */
export interface RushBidConfirmationPreview {
  chapter_name: string;
  /**
   * The bid's chapter (#6561): after Yes and sign-in, the page checks the
   * account's waiting invites for a seat in it, else says Wrong account.
   */
  chapter_id?: string;
  /**
   * The address the seat is saved for (the email the member typed), masked
   * ("l•••@state.edu"), for the Wrong account line. Null with none.
   */
  masked_email?: string | null;
  recorded_by_name: string | null;
  expires_at: string | null;
  /**
   * The page's read only (#6561, `N-BidStates` "Paper bid, confirm it"):
   * when the member recorded the yes, the bid's class, and, only while the
   * confirm is waiting, its count ("3 of 5 in Spring 2027 have said yes")
   * and the chapter's house with no names. A confirmed or closed bid's read
   * carries neither (zero counts, no house). Left off the tap's and "That
   * wasn't me"'s answers.
   */
  recorded_at?: string | null;
  class?: { id: string; name: string } | null;
  class_yes?: number;
  class_size?: number;
  house?: InviteHouse | null;
  /**
   * `waiting`: the tap confirms it. `confirmed`: it already was. `closed`:
   * the bid expired, was declined or was rescinded, so there is nothing to do.
   */
  status: 'waiting' | 'confirmed' | 'closed';
  /** On the tap that confirmed it: whether the seat was saved (#6561). */
  invite_sent?: boolean;
}

const NOT_FOUND = 'Candidate not found';

/** A link that matches no waiting confirmation, the same answer for any. */
const LINK_GONE = "This link doesn't work any more";

/**
 * A chapter's bids (#5973, `spec/behavior/ifc-recruitment.md` § Bids): extend,
 * record a decline, record an acceptance, confirm it, rescind, and expire.
 *
 * Every write is a compare-and-set on the bid's state (`IRushBidRepository`),
 * so two members acting on one bid at once can't both win, and an old chat
 * card's Extend can't undo an answer: Extend is taken only from `none` or
 * `expired`, anything else is 409.
 *
 * **A recorded acceptance waits** (Paul, #4218). Every member holds
 * `rush:bid` by default, and an acceptance reaches other chapters once the
 * master list exists, so one member's mistaken tap must not. It stays
 * `extended` until the PNM confirms it with one tap from the email sent at
 * once, or a `rush:manage` holder confirms it; a bid nobody confirms expires
 * as usual. The PNM's email is stored apart from the candidate, only to send
 * that link, and is deleted once the bid is answered.
 *
 * **A yes saves a seat, not a second email** (#6561, Cutover 4.3). An
 * accepted bid makes an invite bound to the PNM's rush email that emails
 * no one: the prospect walks in through the bid itself (`BidService`), and an
 * older build's join screen lists the seat to their verified address. Extend
 * also emails the prospect their bid link when they have a rush email, and
 * picks the class the bid saves a room in.
 */
@Injectable()
export class RushBidService {
  private readonly logger = new Logger(RushBidService.name);

  constructor(
    @Inject(RUSH_BID_REPOSITORY) private readonly bidRepo: IRushBidRepository,
    @Inject(RUSH_PIPELINE_REPOSITORY)
    private readonly pipelineRepo: IRushPipelineRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: IEmailProvider,
    private readonly settings: RushSettingsService,
    private readonly inviteService: InviteService,
    private readonly config: ConfigService,
    private readonly welcome: BidWelcomeService,
    private readonly inviteCard: InviteCardService,
  ) {}

  /**
   * Extends a bid from `none` or `expired`, open for the chapter's bid days.
   * Doesn't move the stage (`rush.md` § Stages). Picks the bid's class
   * (`RushSettingsService.bidClass`), mints the bid link (only its hash is
   * kept, and each extend mints a new one), and emails the link to the
   * prospect's rush email when they have one (#6561). A failed email never
   * fails the extend.
   */
  async extend(
    candidateId: string,
    chapterId: string,
    actorId: string,
    now: Date = new Date(),
  ): Promise<RushCandidateRow> {
    const candidate = await this.requireRow(candidateId, chapterId);
    if (candidate.user_id === actorId) {
      throw new ForbiddenException("You can't extend a bid to yourself");
    }
    if (!canExtendRushBid(candidate.bid_state)) {
      throw new ConflictException(alreadyAnswered(candidate.bid_state));
    }
    this.checkEligibility(candidate);
    const [days, klass] = await Promise.all([
      this.settings.bidExpiryDays(chapterId),
      this.settings.bidClass(chapterId).catch((error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          `A bid's class couldn't be read; extended without one (candidate ${candidateId})`,
          error,
        );
        return null;
      }),
    ]);
    const token = randomBytes(32).toString('base64url');
    const at = now.toISOString();
    const row = await this.apply(candidateId, chapterId, {
      from: ['none', 'expired'],
      now: at,
      set: {
        bid_state: 'extended',
        bid_extended_at: at,
        bid_extended_by: actorId,
        bid_expires_at: new Date(
          now.getTime() + days * 24 * 60 * 60 * 1000,
        ).toISOString(),
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_answered_at: null,
        bid_answered_by: null,
        bid_answered_via: null,
        bid_rescind_reason: null,
        bid_invite_sent: null,
        bid_token_hash: sha256Hex(token),
        bid_invite_id: null,
        pledge_class_id: klass?.id ?? null,
        bid_decline_note: null,
        bid_disowned_at: null,
      },
    });
    await this.sendBidLink(candidate, row, chapterId, token, klass);
    await this.pushUp('extended', row);
    return row;
  }

  /** Records a decline the PNM gave on paper or in person. */
  async recordDecline(
    candidateId: string,
    chapterId: string,
    actorId: string,
    now: Date = new Date(),
  ): Promise<RushBidResult> {
    const candidate = await this.requireRow(candidateId, chapterId);
    this.refuseSelf(candidate, actorId);
    const at = now.toISOString();
    const row = await this.apply(candidateId, chapterId, {
      from: ['extended'],
      open: true,
      now: at,
      set: {
        bid_state: 'declined',
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_answered_at: at,
        bid_answered_by: actorId,
        bid_answered_via: 'member',
      },
    });
    await this.bidRepo.deleteConfirmation(candidateId, chapterId);
    await this.pushUp('declined', row);
    return this.view(row, false);
  }

  /**
   * The prospect says no from their bid link (#6561). `note` is theirs to
   * leave, up to {@link RUSH_BID_DECLINE_NOTE_MAX} characters, and only the
   * chair reads it. Answers 409, as any answer does, when the bid is no
   * longer open.
   */
  async declineByPnm(
    candidate: RushCandidateRow,
    chapterId: string,
    note: string | null | undefined,
    now: Date = new Date(),
  ): Promise<RushCandidateRow> {
    const clean = (note ?? '').trim();
    if (clean.length > RUSH_BID_DECLINE_NOTE_MAX) {
      throw new BadRequestException(
        `A note can be up to ${RUSH_BID_DECLINE_NOTE_MAX} characters`,
      );
    }
    const at = now.toISOString();
    const row = await this.apply(candidate.id, chapterId, {
      from: ['extended'],
      open: true,
      now: at,
      set: {
        bid_state: 'declined',
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_answered_at: at,
        bid_answered_by: null,
        bid_answered_via: 'pnm',
        bid_decline_note: clean || null,
      },
    });
    await this.bidRepo.deleteConfirmation(candidate.id, chapterId);
    await this.pushUp('declined', row);
    return row;
  }

  /**
   * The prospect says yes from their bid link (#6561): accepted by `pnm`
   * whether or not a member recorded an acceptance, and the seat saved for
   * `rushEmail`. The caller (`BidService`) redeems the seat and posts the
   * # Rush card once the class channel is there, so nothing is announced
   * here. Answers 409 when the bid is no longer open.
   */
  async acceptByPnm(
    candidate: RushCandidateRow,
    chapterId: string,
    rushEmail: string,
    now: Date = new Date(),
  ): Promise<RushBidAcceptance> {
    return this.accept(candidate, chapterId, null, 'pnm', now, {
      email: rushEmail,
      announce: false,
    });
  }

  /**
   * The seat for an accepted bid (#6561): the one already saved while it is
   * still live, or used (its redeem then says so), else a new one, claimed
   * on the bid only while no other try claimed one first, so two taps at
   * once end up holding the same seat. Null when none can be made (no
   * new-member role, or nobody who may invite into it). A live seat already
   * on the bid is always kept, whatever the role setting says now
   * ({@link makeSeat} answers it before reading the role); a null answer
   * with one on the bid means it is gone, revoked or expired, and only then
   * is it cleared.
   */
  async ensureSeat(
    row: RushCandidateRow,
    chapterId: string,
    email: string,
    actorId: string | null = null,
  ): Promise<Invite | null> {
    const previous = row.bid_invite_id ?? null;
    const seat = await this.makeSeat(row, chapterId, actorId, email);
    if (seat && seat.id === previous) return seat;
    if (!seat && previous === null) return null;
    const claimed = await this.bidRepo.setSeat(
      row.id,
      chapterId,
      seat?.id ?? null,
      previous,
    );
    if (claimed) return seat;
    // Another try claimed one first: take back ours and use theirs.
    if (seat) await this.inviteService.discardSeat(seat.id);
    const now = await this.requireRow(row.id, chapterId);
    if (!now.bid_invite_id) return null;
    return this.makeSeat(now, chapterId, actorId, email);
  }

  /**
   * Records an acceptance the PNM gave on paper or in person. It stays
   * `extended`, "Waiting to confirm", until the PNM or a `rush:manage`
   * holder confirms it. With an email (the one typed, else a linked
   * member's account), the PNM is sent the one-tap link at once; without
   * one, only a `rush:manage` holder can confirm it.
   */
  async recordAcceptance(
    candidateId: string,
    chapterId: string,
    actorId: string,
    typedEmail: string | null | undefined,
    now: Date = new Date(),
  ): Promise<RushBidResult> {
    const candidate = await this.requireRow(candidateId, chapterId);
    this.refuseSelf(candidate, actorId);
    const email = await this.emailFor(candidate, typedEmail, actorId);
    const at = now.toISOString();
    const row = await this.apply(candidateId, chapterId, {
      from: ['extended'],
      open: true,
      recorded: false,
      now: at,
      set: {
        bid_acceptance_recorded_at: at,
        bid_acceptance_recorded_by: actorId,
        // A new recording replaces the one the prospect disowned.
        bid_disowned_at: null,
      },
    });

    if (email === null) {
      await this.bidRepo.saveConfirmation({
        candidateId,
        chapterId,
        email: null,
        tokenHash: null,
      });
      return this.view(row, false);
    }
    const token = randomBytes(32).toString('base64url');
    await this.bidRepo.saveConfirmation({
      candidateId,
      chapterId,
      email,
      tokenHash: sha256Hex(token),
    });
    // A decline or rescind that landed between the recording and the save
    // deleted nothing; take the email back off rather than send a link for
    // an answered bid (the hourly sweep clears any that still slip by).
    const after = await this.requireRow(candidateId, chapterId);
    if (
      after.bid_state !== 'extended' ||
      after.bid_acceptance_recorded_by !== actorId ||
      after.bid_acceptance_recorded_at === null ||
      new Date(after.bid_acceptance_recorded_at).getTime() !== now.getTime()
    ) {
      await this.bidRepo.deleteConfirmation(candidateId, chapterId);
      throw new ConflictException(alreadyAnswered(after.bid_state));
    }
    const emailed = await this.sendConfirmEmail(
      row,
      chapterId,
      email,
      token,
      now,
    );
    if (emailed)
      await this.bidRepo.markConfirmationEmailed(candidateId, chapterId, at);
    return this.view(row, emailed);
  }

  /** A `rush:manage` holder confirms a recorded acceptance. */
  async confirm(
    candidateId: string,
    chapterId: string,
    actorId: string,
    now: Date = new Date(),
  ): Promise<RushBidResult> {
    const candidate = await this.requireRow(candidateId, chapterId);
    this.refuseSelf(candidate, actorId);
    const { row, seat } = await this.accept(
      candidate,
      chapterId,
      actorId,
      'member',
      now,
      { recorded: true },
    );
    return { ...(await this.view(row, false)), invite_sent: seat !== null };
  }

  /**
   * What the emailed link's page shows. Anything unknown is 404, alike.
   * Beyond the tap's answer, the page draws who marked it and when, the
   * bid's class and its count, and, while the confirm waits, the house with
   * no names (#6561). Those reads are cosmetic: one that fails leaves its
   * part out, never the page.
   */
  async previewByToken(
    token: string,
    now: Date = new Date(),
  ): Promise<RushBidConfirmationPreview> {
    const { preview, candidate, chapterId } = await this.readToken(token, now);
    // The house and the class's count only while the confirm waits: a
    // confirmed or closed link shows neither (#6561).
    const waiting = preview.status === 'waiting';
    const [tally, house] = await Promise.all([
      this.welcome
        .tally(chapterId, candidate.pledge_class_id ?? null, now)
        .catch((error: unknown) => this.cosmetic('class', chapterId, error)),
      waiting
        ? this.inviteCard
            .anonymousHouse(chapterId, now)
            .catch((error: unknown) => this.cosmetic('house', chapterId, error))
        : Promise.resolve(null),
    ]);
    return {
      ...preview,
      recorded_at: candidate.bid_acceptance_recorded_at,
      class: tally?.klass
        ? { id: tally.klass.id, name: tally.klass.name }
        : null,
      class_yes: waiting ? (tally?.counts.yes ?? 0) : 0,
      class_size: waiting ? (tally?.size ?? 0) : 0,
      house,
    };
  }

  /** A part of the confirm page left out: logged, and drawn without. */
  private cosmetic(what: string, chapterId: string, error: unknown): null {
    logThrowable(
      this.logger,
      'warn',
      `Paper bid confirm drawn without its ${what} (chapter ${chapterId})`,
      error,
    );
    return null;
  }

  /**
   * The PNM's one tap from the emailed link. The token is the credential:
   * only the PNM's inbox has it. A confirmed bid's row is gone, so a second
   * tap reads as `LINK_GONE`, and the page keeps its own first answer.
   */
  async confirmByToken(
    token: string,
    now: Date = new Date(),
  ): Promise<RushBidConfirmationPreview> {
    const { preview, candidate, chapterId } = await this.readToken(token, now);
    if (preview.status !== 'waiting') return preview;
    const { seat } = await this.accept(candidate, chapterId, null, 'pnm', now, {
      recorded: true,
    });
    return { ...preview, status: 'confirmed', invite_sent: seat !== null };
  }

  /**
   * "That wasn't me" (#6561): the PNM says the acceptance a member recorded
   * isn't theirs. The recording is cleared (the bid stays `extended`, open
   * as before), the emailed link stops working, and the bid carries
   * `bid_disowned_at` so the chair sees the flag. A link whose bid already
   * closed is cleared all the same; an unknown one is 404 like any.
   */
  async disownByToken(
    token: string,
    now: Date = new Date(),
  ): Promise<RushBidDisownResult> {
    const { preview, candidate, chapterId } = await this.readToken(token, now);
    if (preview.status === 'waiting') {
      await this.bidRepo.transition(candidate.id, chapterId, {
        from: ['extended'],
        recorded: true,
        now: now.toISOString(),
        set: {
          bid_acceptance_recorded_at: null,
          bid_acceptance_recorded_by: null,
          bid_disowned_at: now.toISOString(),
        },
      });
    }
    await this.bidRepo.deleteConfirmation(candidate.id, chapterId);
    return { status: 'disowned', chapter_name: preview.chapter_name };
  }

  /** The token's confirmation, its candidate and what the page shows. */
  private async readToken(
    token: string,
    now: Date,
  ): Promise<{
    preview: RushBidConfirmationPreview;
    candidate: RushCandidateRow;
    chapterId: string;
  }> {
    const confirmation = await this.bidRepo.findConfirmationByTokenHash(
      sha256Hex(token),
    );
    if (!confirmation) throw new NotFoundException(LINK_GONE);
    const candidate = await this.pipelineRepo.findCandidate(
      confirmation.candidate_id,
      confirmation.chapter_id,
    );
    if (!candidate) throw new NotFoundException(LINK_GONE);
    const [chapter, names] = await Promise.all([
      this.chapterRepo.findById(confirmation.chapter_id),
      this.names([candidate.bid_acceptance_recorded_by]),
    ]);
    const open =
      candidate.bid_state === 'extended' &&
      candidate.bid_acceptance_recorded_at !== null &&
      !expired(candidate, now);
    return {
      candidate,
      chapterId: confirmation.chapter_id,
      preview: {
        chapter_name: chapter?.name ?? 'The chapter',
        chapter_id: confirmation.chapter_id,
        masked_email: maskRushEmail(confirmation.email),
        recorded_by_name: pnmFacingName(
          names,
          candidate.bid_acceptance_recorded_by,
        ),
        expires_at: candidate.bid_expires_at,
        status: open ? 'waiting' : 'closed',
      },
    };
  }

  /** A `rush:manage` holder takes back an open bid, with a reason. */
  async rescind(
    candidateId: string,
    chapterId: string,
    actorId: string,
    reason: string,
    now: Date = new Date(),
  ): Promise<RushBidResult> {
    const clean = (reason ?? '').trim();
    if (clean.length === 0) {
      throw new BadRequestException('Say why the bid is rescinded');
    }
    if (clean.length > RUSH_BID_RESCIND_REASON_MAX) {
      throw new BadRequestException(
        `A reason can be up to ${RUSH_BID_RESCIND_REASON_MAX} characters`,
      );
    }
    const candidate = await this.requireRow(candidateId, chapterId);
    this.refuseSelf(candidate, actorId);
    const at = now.toISOString();
    const row = await this.apply(candidateId, chapterId, {
      from: ['extended'],
      open: true,
      now: at,
      set: {
        bid_state: 'rescinded',
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_answered_at: at,
        bid_answered_by: actorId,
        bid_answered_via: 'member',
        bid_rescind_reason: clean,
      },
    });
    await this.bidRepo.deleteConfirmation(candidateId, chapterId);
    await this.pushUp('rescinded', row);
    return this.view(row, false);
  }

  /**
   * Accepts the bid, then saves its seat (#6561): an invite carrying the
   * chapter's new-member role, bound to the PNM's address (`email`, else the
   * one kept with a recorded acceptance, else their rush email), that emails
   * no one. Then the email
   * kept for the confirmation is deleted, and, unless the caller announces it
   * itself, the # Rush card goes up. `actorId` is null for the PNM's own
   * tap; `recorded` limits it to a bid with (or without) a recorded
   * acceptance, and leaving it out takes either.
   */
  private async accept(
    candidate: RushCandidateRow,
    chapterId: string,
    actorId: string | null,
    via: RushBidAnsweredVia,
    now: Date,
    options: { recorded?: boolean; email?: string; announce?: boolean } = {},
  ): Promise<RushBidAcceptance> {
    const at = now.toISOString();
    const confirmation = await this.bidRepo.findConfirmation(
      candidate.id,
      chapterId,
    );
    const row = await this.apply(candidate.id, chapterId, {
      from: ['extended'],
      open: true,
      ...(options.recorded === undefined ? {} : { recorded: options.recorded }),
      now: at,
      set: {
        bid_state: 'accepted',
        bid_answered_at: at,
        bid_answered_by: actorId,
        bid_answered_via: via,
        // Accepted: any "That wasn't me" before it is settled.
        bid_disowned_at: null,
      },
    });
    let seat: Invite | null = null;
    try {
      // The prospect's own yes binds the seat to the rush email they signed
      // in with; a confirmed paper yes, to the address the recorder gave.
      const email =
        options.email ??
        confirmation?.email ??
        (await this.rushEmailOf(candidate));
      if (email) seat = await this.ensureSeat(row, chapterId, email, actorId);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Accepted prospect's seat failed (candidate ${row.id})`,
        error,
      );
    } finally {
      // The PNM's email goes once the bid is answered, whatever the seat did.
      await this.bidRepo.deleteConfirmation(candidate.id, chapterId);
    }
    // No seat: say so on the bid (the panel's "Invite them from Members"),
    // unless another try seated them meanwhile.
    if (!seat) await this.bidRepo.setSeat(candidate.id, chapterId, null, null);
    const saved =
      (await this.pipelineRepo.findCandidate(candidate.id, chapterId)) ?? row;
    if (options.announce !== false) await this.pushUp('accepted', saved);
    return { row: saved, seat };
  }

  /**
   * The seat for this bid, made as from someone who may invite into the
   * chapter's new-member role (the redeem checks its sender again): whoever
   * answered it, else whoever recorded or extended the bid. With none,
   * nobody is seated and the panel says to invite them from Members. An
   * earlier seat on the bid is answered again while still live, before the
   * role is looked at, so a role cleared since keeps the seat already saved.
   */
  private async makeSeat(
    row: RushCandidateRow,
    chapterId: string,
    actorId: string | null,
    email: string,
  ): Promise<Invite | null> {
    const roleId = await this.settings.newMemberRoleId(chapterId);
    return this.inviteService.createSeatForAcceptedProspect({
      chapterId,
      senders: [
        ...new Set(
          [
            actorId,
            row.bid_answered_by,
            row.bid_acceptance_recorded_by,
            row.bid_extended_by,
          ].filter((id): id is string => id !== null),
        ),
      ],
      roleId,
      email,
      reuse: row.bid_invite_id,
    });
  }

  /**
   * The prospect's rush email (#6561): their PNM record's school address once
   * verified, else the account a member linked them to. Null with neither:
   * the bid link then goes out by hand, and the bid page can't tell a
   * signed-in prospect from anyone else.
   */
  async rushEmailOf(
    candidate: Pick<RushCandidateRow, 'user_id'> &
      Partial<Pick<RushCandidateTableRow, 'pnm_id'>>,
    /** The candidate's PNM when the caller already read it (`pnmOf`). */
    known?: BidPnm | null,
  ): Promise<string | null> {
    const pnm = known === undefined ? await this.pnmOf(candidate) : known;
    if (pnm?.email_verified_at && pnm.school_email.trim()) {
      return pnm.school_email.trim().toLowerCase();
    }
    if (candidate.user_id) {
      const user = await this.userRepo.findById(candidate.user_id);
      return user?.email?.trim().toLowerCase() || null;
    }
    return null;
  }

  /** The candidate's PNM record, or null when it has none. */
  async pnmOf(
    candidate: Partial<Pick<RushCandidateTableRow, 'pnm_id'>>,
  ): Promise<BidPnm | null> {
    if (!candidate.pnm_id) return null;
    const [pnm] = await this.bidRepo.findPnms([candidate.pnm_id]);
    return pnm ?? null;
  }

  /**
   * The bid link to the prospect's rush email (#6561): "Open your bid",
   * `<origin>/bid#<token>`, the token in the fragment as the confirmation
   * link's is. Never to a prospect who withdrew from this chapter (their
   * interest's `withdrawn_at`, or a candidate the withdraw link closed).
   * Best-effort: nothing here fails the extend.
   */
  private async sendBidLink(
    candidate: RushCandidateTableRow,
    row: RushCandidateRow,
    chapterId: string,
    token: string,
    klass: PledgeClass | null,
  ): Promise<void> {
    try {
      if (await this.withdrew(candidate, chapterId)) return;
      const pnm = await this.pnmOf(candidate);
      const email = await this.rushEmailOf(candidate, pnm);
      if (!email) return;
      const origin = resolveAppOrigin(this.config);
      const url = assertHttpsJoinOrigin(new URL(BID_PATH, origin));
      url.hash = token;
      const now = new Date();
      const [chapter, extender, house] = await Promise.all([
        this.chapterRepo.findById(chapterId),
        row.bid_extended_by
          ? this.userRepo.findById(row.bid_extended_by)
          : Promise.resolve(null),
        this.bidEmailHouse(chapterId, klass, now),
      ]);
      const sent = await this.emailProvider.sendBidEmail({
        to: email,
        bidUrl: url.toString(),
        chapterName: chapter?.name ?? 'A chapter',
        firstName: prospectFirstName(pnm, candidate.display_name),
        className: klass?.name ?? null,
        expiresAt: row.bid_expires_at,
        extenderFirstName: extender ? nameParts(extender).first || null : null,
        house: house && chapter ? withChapterMark(house, chapter) : null,
      });
      if (!sent) {
        this.logger.warn(`Bid email was not sent (candidate ${row.id})`);
      }
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Bid email was not sent (candidate ${row.id})`,
        error,
      );
    }
  }

  /**
   * The house for the bid email's picture (#6566), read as the bid goes
   * out so it is the chapter as it stands: the bid page's house (the
   * invite card's, names taken off) with the class's floor, the yeses lit
   * and the bids still out dashed, this one the room waiting by the door.
   * Null when it can't be read; the email then goes without the picture.
   */
  private async bidEmailHouse(
    chapterId: string,
    klass: PledgeClass | null,
    now: Date,
  ): Promise<Omit<BidEmailHouse, 'marks' | 'accent'> | null> {
    try {
      const [house, tally] = await Promise.all([
        this.inviteCard.anonymousHouse(chapterId, now),
        this.welcome.tally(chapterId, klass?.id ?? null, now),
      ]);
      return {
        input: bidHouseInput({
          house,
          class: klass ? { id: klass.id, name: klass.name } : null,
          class_yes: tally.counts.yes,
          class_out: tally.counts.out,
        }),
      };
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Bid email drawn without its house (chapter ${chapterId})`,
        error,
      );
      return null;
    }
  }

  /**
   * Whether the prospect withdrew from this chapter: the withdraw link
   * closes the candidate with `withdrew` (or `deleted_info`) and stamps the
   * PNM's interest; a member may move the candidate back since, so the
   * interest is read too.
   */
  private async withdrew(
    candidate: RushCandidateTableRow,
    chapterId: string,
  ): Promise<boolean> {
    if (
      candidate.closed_reason === 'withdrew' ||
      candidate.closed_reason === 'deleted_info'
    ) {
      return true;
    }
    return candidate.pnm_id
      ? this.bidRepo.hasWithdrawnInterest(candidate.pnm_id, chapterId)
      : false;
  }

  /** Runs a transition, answering 409 in plain words when it lost. */
  private async apply(
    candidateId: string,
    chapterId: string,
    transition: RushBidTransition,
  ): Promise<RushCandidateRow> {
    const row = await this.bidRepo.transition(
      candidateId,
      chapterId,
      transition,
    );
    if (row) return row;
    const now = await this.requireRow(candidateId, chapterId);
    if (
      now.bid_state === 'extended' &&
      expired(now, new Date(transition.now))
    ) {
      throw new ConflictException('This bid has expired');
    }
    if (transition.recorded === false && now.bid_acceptance_recorded_at) {
      throw new ConflictException(
        'An acceptance is already recorded and waiting to be confirmed',
      );
    }
    if (transition.recorded === true && now.bid_state === 'extended') {
      throw new ConflictException('No acceptance is recorded on this bid');
    }
    throw new ConflictException(alreadyAnswered(now.bid_state));
  }

  /**
   * The typed email, else a linked member's account email, else none. The
   * recorder's own address is refused: the link it carries confirms the
   * acceptance, which the recorder alone may not do (#4218).
   */
  private async emailFor(
    candidate: RushCandidateRow,
    typed: string | null | undefined,
    recorderId: string,
  ): Promise<string | null> {
    const clean = typed?.trim().toLowerCase();
    if (clean) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 320) {
        throw new BadRequestException("That email doesn't look right");
      }
      const recorder = await this.userRepo.findById(recorderId);
      if (recorder?.email?.trim().toLowerCase() === clean) {
        throw new BadRequestException(
          "That's your own email. Type the prospect's, or leave it empty.",
        );
      }
      return clean;
    }
    if (candidate.user_id === null) return null;
    const user = await this.userRepo.findById(candidate.user_id);
    return user?.email?.trim().toLowerCase() || null;
  }

  private async sendConfirmEmail(
    row: RushCandidateRow,
    chapterId: string,
    email: string,
    token: string,
    now: Date,
  ): Promise<boolean> {
    try {
      const origin = resolveAppOrigin(this.config);
      const url = assertHttpsJoinOrigin(new URL(BID_CONFIRM_PATH, origin));
      url.hash = token;
      const [chapter, names] = await Promise.all([
        this.chapterRepo.findById(chapterId),
        this.names([row.bid_acceptance_recorded_by]),
      ]);
      return await this.emailProvider.sendBidConfirmEmail({
        to: email,
        confirmUrl: url.toString(),
        chapterName: chapter?.name ?? 'Your chapter',
        recorderName: pnmFacingName(names, row.bid_acceptance_recorded_by),
        expiresInDays: row.bid_expires_at
          ? Math.max(
              1,
              Math.ceil(
                (new Date(row.bid_expires_at).getTime() - now.getTime()) /
                  (24 * 60 * 60 * 1000),
              ),
            )
          : null,
      });
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Bid confirmation email was not sent (candidate ${row.id})`,
        error,
      );
      return false;
    }
  }

  /** A write's view. Never with the decline note, which is the pipeline's. */
  private async view(
    row: RushCandidateRow,
    emailed: boolean,
  ): Promise<RushBidResult> {
    return rushBidView(row, await this.names(rushBidPeople(row)), emailed);
  }

  /**
   * The eligibility check before a bid (`ifc-recruitment.md` § Bids): blocked
   * or warned for Not eligible, warned for Pending, as the council chooses.
   * A hook that allows every bid until the eligibility slice records
   * verdicts (§ Phasing, step 5).
   */
  private checkEligibility(candidate: RushCandidateRow): void {
    void candidate;
  }

  /**
   * The push-up to the council (`ifc-recruitment.md` § What the council
   * receives): bid extended, declined, rescinded or expired, and a confirmed
   * acceptance, which also closes the PNM's other open bids under the
   * one-acceptance rule. Sends nothing to the council until the master list
   * exists (§ Phasing, step 4). A confirmed acceptance also goes up to the
   * chapter's # Rush channel as a card (#6561, `BidWelcomeService`). Never
   * throws.
   */
  private async pushUp(
    event: 'extended' | 'declined' | 'accepted' | 'rescinded',
    candidate: RushCandidateRow,
  ): Promise<void> {
    if (event !== 'accepted') return;
    await this.welcome.postAcceptedCard(candidate, candidate.chapter_id);
  }

  private refuseSelf(candidate: RushCandidateRow, actorId: string): void {
    if (candidate.user_id === actorId) {
      throw new ForbiddenException("You can't answer a bid to yourself");
    }
  }

  private async requireRow(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateTableRow> {
    const row = await this.pipelineRepo.findCandidate(candidateId, chapterId);
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  private async names(
    ids: readonly (string | null)[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => id !== null))];
    if (unique.length === 0) return new Map();
    const users = await this.userRepo.findByIds(unique);
    return new Map(users.map((user) => [user.id, user.display_name]));
  }
}

/** A bid's fields as a member reads them, with names resolved by the caller. */
export function rushBidView(
  row: RushCandidateRow,
  names: ReadonlyMap<string, string>,
  emailed: boolean,
  /** The viewer holds `rush:manage`, so the decline note is theirs to read. */
  manager = false,
): RushBidView {
  return {
    id: row.id,
    bid_state: row.bid_state,
    bid_extended_at: row.bid_extended_at,
    bid_extended_by_name: nameOf(names, row.bid_extended_by),
    bid_expires_at: row.bid_expires_at,
    bid_acceptance_recorded_at: row.bid_acceptance_recorded_at,
    bid_acceptance_recorded_by_name: nameOf(
      names,
      row.bid_acceptance_recorded_by,
    ),
    bid_confirm_emailed: emailed,
    bid_answered_at: row.bid_answered_at,
    bid_answered_by_name: nameOf(names, row.bid_answered_by),
    bid_answered_via: row.bid_answered_via,
    bid_rescind_reason: row.bid_rescind_reason,
    bid_invite_sent: row.bid_invite_sent,
    bid_disowned_at: row.bid_disowned_at ?? null,
    ...(manager ? { bid_decline_note: row.bid_decline_note ?? null } : {}),
  };
}

/**
 * What a line that speaks to the prospect calls them: their PNM record's
 * preferred (else first) name, else the first word of the candidate's name.
 */
export function prospectFirstName(
  pnm: BidPnm | null,
  displayName: string,
): string | null {
  return pnm ? preferredFirstName(pnm) : firstNameOf(displayName);
}

/** The member ids a {@link rushBidView} names. */
export function rushBidPeople(row: RushCandidateRow): (string | null)[] {
  return [
    row.bid_extended_by,
    row.bid_acceptance_recorded_by,
    row.bid_answered_by,
  ];
}

/** An officer-facing name: the member's name, or `Member 2f4a1c` (#2765). */
function nameOf(
  names: ReadonlyMap<string, string>,
  id: string | null,
): string | null {
  return id === null ? null : memberLabel(names.get(id), id);
}

/**
 * The recorder's name on what a PNM sees (the confirm email and the public
 * token page): their real name, or null so the copy drops the clause. Never
 * `Member 2f4a1c`, which is an officer's cross-surface handle, means nothing
 * outside the chapter, and would put part of a member's id in an email.
 */
function pnmFacingName(
  names: ReadonlyMap<string, string>,
  id: string | null,
): string | null {
  return id === null ? null : displayNameOrNull(names.get(id));
}

function expired(row: RushCandidateRow, now: Date): boolean {
  return row.bid_expires_at !== null && new Date(row.bid_expires_at) <= now;
}

/** Why a bid can't be extended or answered, in its state's words. */
function alreadyAnswered(state: RushBidState): string {
  switch (state) {
    case 'extended':
      return 'A bid is already out to this prospect';
    case 'accepted':
      return 'This prospect already accepted';
    case 'declined':
      return 'This prospect declined the bid';
    case 'rescinded':
      return 'This bid was rescinded';
    case 'expired':
      return 'This bid has expired';
    default:
      return 'No bid is out to this prospect';
  }
}

/**
 * The bid email's house with the chapter's mark and colour (#6566). The
 * mark is the chapter's short name, else its initials: never its Greek
 * letters, which the onboarding emails leave out (#6566's picks). Either
 * may still be letters the picture's font can't draw (a short name typed
 * in Greek), so both go, best first, and the picture draws the first it can.
 */
function withChapterMark(
  house: Omit<BidEmailHouse, 'marks' | 'accent'>,
  chapter: Pick<Chapter, 'name' | 'branding' | 'theme_palette'>,
): BidEmailHouse {
  const accent = readChapterAccent(chapter.theme_palette);
  return {
    ...house,
    marks: [
      chapterTextMark({ short_name: chapter.branding?.short_name })?.text,
      chapterInitials(chapter.name),
    ].filter((mark): mark is string => !!mark),
    accent: accent
      ? { primary: accent.primary, onPrimary: accent.onPrimary }
      : null,
  };
}
