import {
  ConflictException,
  ForbiddenException,
  GoneException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { sha256Hex } from '#domain/utils/token-hash';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type { Invite } from '#domain/entities/invite.entity';
import type { Member } from '#domain/entities/member.entity';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import {
  CHAPTER,
  FakeBids,
  MEMBER,
  NOW,
  row,
} from '#test/helpers/fake-rush-bids';
import { BidService } from './bid.service';
import { RushBidService } from './rush-bid.service';
import type { RushSettingsService } from './rush-settings.service';
import type { InviteService } from './invite.service';
import type { InviteCardService } from './invite-card.service';
import type { BidWelcomeService } from './bid-welcome.service';

const TOKEN = 'a'.repeat(43);
const LEO = 'user-leo';
const RUSH_EMAIL = 'leo@state.edu';
const LATER = new Date('2026-11-26T15:00:00Z');
const AFTER_EXPIRY = new Date('2026-12-02T15:00:00Z');

/** Lets every other waiting promise run, as a network round trip would. */
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * The invites and memberships in memory, redeemed the way `InviteService`
 * does it: a membership check, the one-time claim (`markUsedAtomically`),
 * then the insert under the one-membership-per-chapter key, with a round
 * trip between each so two taps at once interleave.
 */
class FakeHouse {
  invites = new Map<string, Invite>();
  members = new Map<string, Member>();
  seats = 0;
  redeems = 0;
  termsAccepted = true;

  createSeatForAcceptedProspect(input: {
    chapterId: string;
    email: string;
    reuse?: string | null;
  }): Promise<Invite | null> {
    if (input.reuse) {
      const existing = this.invites.get(input.reuse);
      if (existing && !existing.revoked_at) return Promise.resolve(existing);
    }
    this.seats += 1;
    const id = `inv-${this.seats}`;
    const invite = {
      id,
      token: `tok-${id}`,
      chapter_id: input.chapterId,
      email: input.email,
      used_at: null,
      revoked_at: null,
      reusable: false,
      expires_at: '2026-12-31T00:00:00.000Z',
    } as Invite;
    this.invites.set(id, invite);
    return Promise.resolve(invite);
  }

  discardSeat(id: string): Promise<void> {
    const invite = this.invites.get(id);
    if (invite) invite.revoked_at = NOW.toISOString();
    return Promise.resolve();
  }

  async redeem(
    token: string,
    userId: string,
    acceptTerms = false,
  ): Promise<{ chapterId: string; memberId: string }> {
    this.redeems += 1;
    const invite = [...this.invites.values()].find((i) => i.token === token);
    if (!invite || invite.revoked_at) {
      throw new GoneException('Invite not found');
    }
    await tick();
    const key = `${userId}:${invite.chapter_id}`;
    if (this.members.has(key)) {
      throw new ConflictException('Already a member of this chapter');
    }
    if (!this.termsAccepted && !acceptTerms) {
      throw new ForbiddenException({ code: 'legal.acceptance_required' });
    }
    this.termsAccepted = true;
    await tick();
    if (invite.used_at) throw new GoneException('Invite already used');
    invite.used_at = NOW.toISOString();
    await tick();
    if (this.members.has(key)) throw new Error('duplicate key (user, chapter)');
    const member = {
      id: `mem-${this.members.size + 1}`,
      user_id: userId,
      chapter_id: invite.chapter_id,
    } as Member;
    this.members.set(key, member);
    return { chapterId: invite.chapter_id, memberId: member.id };
  }
}

describe('BidService (#6561)', () => {
  let bids: FakeBids;
  let house: FakeHouse;
  let settings: {
    bidExpiryDays: jest.Mock;
    newMemberRoleId: jest.Mock;
    bidClass: jest.Mock;
    bidNightScreen: jest.Mock;
  };
  let welcome: {
    tally: jest.Mock;
    ensureClassChannel: jest.Mock;
    classChannelId: jest.Mock;
    postAcceptedCard: jest.Mock;
  };
  let email: {
    sendBidEmail: jest.Mock;
    sendBidConfirmEmail: jest.Mock;
    sendInviteEmail: jest.Mock;
  };
  let rushBids: RushBidService;
  let service: BidService;
  let inviteCard: InviteCardService;

  beforeEach(async () => {
    bids = new FakeBids();
    bids.pnms = [
      {
        id: 'pnm-leo',
        first_name: 'Leonard',
        last_name: 'Park',
        preferred_name: 'Leo',
        school_email: RUSH_EMAIL,
        email_verified_at: '2026-11-01T00:00:00Z',
      },
    ];
    bids.candidate = row({ pnm_id: 'pnm-leo', display_name: 'Leo Park' });
    house = new FakeHouse();
    settings = {
      bidExpiryDays: jest.fn().mockResolvedValue(7),
      newMemberRoleId: jest.fn().mockResolvedValue('role-new-member'),
      bidClass: jest
        .fn()
        .mockResolvedValue({ id: 'class-spring', name: 'Spring 2027' }),
      bidNightScreen: jest.fn().mockResolvedValue(true),
    };
    welcome = {
      tally: jest.fn(
        async (chapterId: string, classId: string | null, now: Date) => {
          const counts = await bids.countClassBids(
            chapterId,
            classId,
            now.toISOString(),
          );
          return {
            klass: classId ? { id: classId, name: 'Spring 2027' } : null,
            counts,
            size: counts.yes + counts.out,
          };
        },
      ),
      ensureClassChannel: jest.fn().mockResolvedValue('chan-spring'),
      classChannelId: jest.fn().mockResolvedValue('chan-spring'),
      postAcceptedCard: jest.fn().mockResolvedValue(undefined),
    };
    email = {
      sendBidEmail: jest.fn().mockResolvedValue(true),
      sendBidConfirmEmail: jest.fn().mockResolvedValue(true),
      sendInviteEmail: jest.fn().mockResolvedValue(true),
    };
    const pipelineRepo = {
      findCandidate: jest.fn(() => Promise.resolve(bids.candidate)),
    } as unknown as IRushPipelineRepository;
    const users = {
      findById: jest.fn((id: string) =>
        Promise.resolve({
          id,
          email: `${id}@frapp.test`,
          display_name: 'Dev Shah',
        }),
      ),
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((id) => ({ id, display_name: 'Dev Shah' }))),
      ),
    } as unknown as IUserRepository;
    const chapters = {
      findById: jest.fn().mockResolvedValue({
        id: CHAPTER,
        name: 'Northfield',
        accent_color: '#c8102e',
      }),
    } as unknown as IChapterRepository;
    const config = {
      get: jest.fn(() => 'https://app.frapp.live'),
    } as unknown as ConfigService;
    const memberRepo = {
      findByUserAndChapter: jest.fn((userId: string, chapterId: string) =>
        Promise.resolve(house.members.get(`${userId}:${chapterId}`) ?? null),
      ),
    } as unknown as IMemberRepository;
    inviteCard = {
      anonymousHouse: jest.fn().mockResolvedValue({
        classes: [{ id: 'class-spring', name: 'Spring 2027' }],
        members: [
          {
            id: 'm1',
            initials: 'DS',
            avatar_url: null,
            pledge_class_id: null,
            joined_at: '2026-01-01T00:00:00Z',
          },
        ],
        invited_pending: 0,
      }),
      sharerOf: jest.fn().mockResolvedValue({
        first_name: 'Dev',
        last_initial: 'S',
        role_title: 'Recruitment Chair',
        avatar_url: null,
      }),
    } as unknown as InviteCardService;

    rushBids = new RushBidService(
      bids,
      pipelineRepo,
      users,
      chapters,
      email as unknown as IEmailProvider,
      settings as unknown as RushSettingsService,
      house as unknown as InviteService,
      config,
      welcome as unknown as BidWelcomeService,
      inviteCard,
    );
    service = new BidService(
      bids,
      pipelineRepo,
      chapters,
      memberRepo,
      users,
      rushBids,
      settings as unknown as RushSettingsService,
      house as unknown as InviteService,
      inviteCard,
      welcome as unknown as BidWelcomeService,
      config,
    );
    await rushBids.extend('cand-1', CHAPTER, MEMBER, NOW);
    // The emailed link's token, whose hash is all the bid keeps.
    const sent = email.sendBidEmail.mock.calls[0][0] as { bidUrl: string };
    bids.candidate = {
      ...bids.candidate,
      bid_token_hash: sha256Hex(TOKEN),
    };
    expect(new URL(sent.bidUrl).pathname).toBe('/bid');
  });

  describe('preview', () => {
    it('shows the bid with no names beyond first names, the class and the house', async () => {
      await expect(service.preview(TOKEN, LATER)).resolves.toEqual({
        status: 'open',
        chapter: { id: CHAPTER, name: 'Northfield', accent_color: '#c8102e' },
        first_name: 'Leo',
        class: { id: 'class-spring', name: 'Spring 2027' },
        class_yes: 0,
        class_out: 1,
        house: expect.objectContaining({ invited_pending: 0 }),
        extended_by: {
          first_name: 'Dev',
          last_initial: 'S',
          role_title: 'Recruitment Chair',
          avatar_url: null,
        },
        masked_email: 'l•••@state.edu',
        expires_at: bids.candidate.bid_expires_at,
      });
    });

    it('is the same 404 for any token that opens no bid', async () => {
      await expect(service.preview('b'.repeat(43))).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it('reads expired once the day has passed, with no house', async () => {
      await expect(service.preview(TOKEN, AFTER_EXPIRY)).resolves.toMatchObject(
        { status: 'expired', house: null, class_yes: 0, class_out: 0 },
      );
    });

    it('once accepted, answers no house, no faces and no counts', async () => {
      await service.accept({ token: TOKEN }, LEO, RUSH_EMAIL, false, LATER);
      const sharerOf = jest.mocked(inviteCard.sharerOf);
      sharerOf.mockClear();
      jest.mocked(inviteCard.anonymousHouse).mockClear();
      await expect(service.preview(TOKEN, LATER)).resolves.toMatchObject({
        status: 'accepted',
        class: { id: 'class-spring', name: 'Spring 2027' },
        class_yes: 0,
        class_out: 0,
        house: null,
      });
      expect(inviteCard.anonymousHouse).not.toHaveBeenCalled();
      // The extender is named without their face.
      expect(sharerOf).toHaveBeenCalledWith(CHAPTER, MEMBER, false);
    });
  });

  describe('accept', () => {
    const accept = (
      verifiedEmail: string | null = RUSH_EMAIL,
      userId = LEO,
      now = LATER,
    ) => service.accept({ token: TOKEN }, userId, verifiedEmail, false, now);

    it('walks the prospect into the house: accepted by them, seated, joined once', async () => {
      await expect(accept()).resolves.toEqual({
        status: 'joined',
        chapter_id: CHAPTER,
        member_id: 'mem-1',
        class: { id: 'class-spring', name: 'Spring 2027' },
        class_yes: 1,
        class_size: 1,
        class_channel_id: 'chan-spring',
        prefill: { first_name: 'Leo', last_name: 'Park' },
      });
      expect(welcome.classChannelId).toHaveBeenCalledWith(
        CHAPTER,
        'class-spring',
      );
      expect(bids.candidate).toMatchObject({
        bid_state: 'accepted',
        bid_answered_via: 'pnm',
        bid_invite_id: 'inv-1',
        bid_invite_sent: true,
      });
      expect(house.members.size).toBe(1);
      expect(email.sendInviteEmail).not.toHaveBeenCalled();
      // The class channel, then the # Rush card, once.
      expect(welcome.ensureClassChannel).toHaveBeenCalledWith(
        CHAPTER,
        'class-spring',
        [MEMBER, null],
      );
      expect(welcome.postAcceptedCard).toHaveBeenCalledTimes(1);
    });

    it('double tap: two yeses at once make one membership, and both answer joined', async () => {
      const [first, second] = await Promise.all([accept(), accept()]);
      expect(first).toMatchObject({ status: 'joined', member_id: 'mem-1' });
      expect(second).toMatchObject({ status: 'joined', member_id: 'mem-1' });
      expect(house.members.size).toBe(1);
      // One seat claimed on the bid; any spare a loser made was taken back.
      const live = [...house.invites.values()].filter((i) => !i.revoked_at);
      expect(live).toHaveLength(1);
      expect(bids.candidate.bid_invite_id).toBe(live[0]?.id);
      // The winning yes and the tap that made the membership may both ask
      // for the card; it carries one key per bid, so chat keeps one
      // (bid-welcome.service.spec.ts).
      expect(welcome.postAcceptedCard).toHaveBeenCalled();
      for (const [bid] of welcome.postAcceptedCard.mock.calls) {
        expect(bid).toMatchObject({ id: 'cand-1', bid_state: 'accepted' });
      }
    });

    it('a retry after a dropped answer answers joined again, joining nothing new', async () => {
      await accept();
      const redeems = house.redeems;
      await expect(accept()).resolves.toMatchObject({
        status: 'joined',
        member_id: 'mem-1',
      });
      expect(house.redeems).toBe(redeems);
      expect(house.members.size).toBe(1);
      expect(welcome.postAcceptedCard).toHaveBeenCalledTimes(1);
    });

    it('a yes a member confirmed on paper redeems its unused seat', async () => {
      await rushBids.recordAcceptance(
        'cand-1',
        CHAPTER,
        'officer-1',
        null,
        LATER,
      );
      await rushBids.confirm('cand-1', CHAPTER, 'officer-2', LATER);
      expect(bids.candidate.bid_invite_id).toBe('inv-1');
      await expect(accept()).resolves.toMatchObject({
        status: 'joined',
        member_id: 'mem-1',
      });
      expect(house.invites.get('inv-1')?.used_at).not.toBeNull();
      expect(house.seats).toBe(1);
    });

    it('lets legal.acceptance_required through, and the retry with Terms joins', async () => {
      house.termsAccepted = false;
      await expect(accept()).rejects.toBeInstanceOf(ForbiddenException);
      expect(bids.candidate.bid_state).toBe('accepted');
      // The yes won but walked nobody in: its card waits for the walk-in.
      expect(welcome.postAcceptedCard).not.toHaveBeenCalled();
      await expect(
        service.accept({ token: TOKEN }, LEO, RUSH_EMAIL, true, LATER),
      ).resolves.toMatchObject({ status: 'joined' });
      expect(house.members.size).toBe(1);
      // The retry that made the membership posts the card, once.
      expect(welcome.postAcceptedCard).toHaveBeenCalledTimes(1);
      expect(welcome.postAcceptedCard).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'cand-1', bid_state: 'accepted' }),
        CHAPTER,
        LATER,
      );
    });

    it('a role cleared after a paper yes keeps the seat it saved', async () => {
      await rushBids.recordAcceptance(
        'cand-1',
        CHAPTER,
        'officer-1',
        null,
        LATER,
      );
      await rushBids.confirm('cand-1', CHAPTER, 'officer-2', LATER);
      expect(bids.candidate.bid_invite_id).toBe('inv-1');
      settings.newMemberRoleId.mockResolvedValue(null);
      await expect(accept()).resolves.toMatchObject({
        status: 'joined',
        member_id: 'mem-1',
      });
      expect(bids.candidate).toMatchObject({
        bid_invite_id: 'inv-1',
        bid_invite_sent: true,
      });
      expect(house.invites.get('inv-1')?.used_at).not.toBeNull();
    });

    it('a new recording or the yes clears an earlier "That wasn\'t me"', async () => {
      bids.candidate = {
        ...bids.candidate,
        bid_disowned_at: LATER.toISOString(),
      };
      await rushBids.recordAcceptance(
        'cand-1',
        CHAPTER,
        'officer-1',
        null,
        LATER,
      );
      expect(bids.candidate.bid_disowned_at).toBeNull();
      bids.candidate = {
        ...bids.candidate,
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_disowned_at: LATER.toISOString(),
      };
      await accept();
      expect(bids.candidate).toMatchObject({
        bid_state: 'accepted',
        bid_disowned_at: null,
      });
    });

    it('answers wrong_account to another verified address, changing nothing', async () => {
      await expect(accept('someone@else.edu', 'user-other')).resolves.toEqual({
        status: 'wrong_account',
        masked_email: 'l•••@state.edu',
      });
      expect(bids.candidate.bid_state).toBe('extended');
      expect(house.members.size).toBe(0);
    });

    it('answers wrong_account with no verified address at all', async () => {
      await expect(accept(null)).resolves.toMatchObject({
        status: 'wrong_account',
      });
      expect(bids.candidate.bid_state).toBe('extended');
    });

    it('matches the rush email ignoring case', async () => {
      await expect(accept('LEO@State.EDU')).resolves.toMatchObject({
        status: 'joined',
      });
    });

    it('answers closed once the bid expired', async () => {
      await expect(accept(RUSH_EMAIL, LEO, AFTER_EXPIRY)).resolves.toEqual({
        status: 'closed',
        reason: 'expired',
      });
      expect(house.members.size).toBe(0);
    });

    it('answers closed once the bid was rescinded', async () => {
      await rushBids.rescind('cand-1', CHAPTER, 'officer-1', 'Grades', LATER);
      await expect(accept()).resolves.toEqual({
        status: 'closed',
        reason: 'rescinded',
      });
      expect(house.members.size).toBe(0);
    });

    it('finds the bid by id only among the caller’s own', async () => {
      await expect(
        service.accept({ bidId: 'cand-1' }, LEO, RUSH_EMAIL, false, LATER),
      ).resolves.toMatchObject({ status: 'joined' });
      bids.candidate = { ...bids.candidate, bid_state: 'extended' };
      await expect(
        service.accept(
          { bidId: 'cand-1' },
          'user-other',
          'someone@else.edu',
          false,
          LATER,
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('decline', () => {
    it('says no from the link with a note only the chair reads', async () => {
      await expect(
        service.decline({ token: TOKEN }, '  Going elsewhere  ', null, LATER),
      ).resolves.toEqual({ status: 'declined' });
      expect(bids.candidate).toMatchObject({
        bid_state: 'declined',
        bid_answered_via: 'pnm',
        bid_decline_note: 'Going elsewhere',
      });
    });

    it('refuses a note over 200 characters, changing nothing', async () => {
      await expect(
        service.decline({ token: TOKEN }, 'x'.repeat(201), null, LATER),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(bids.candidate.bid_state).toBe('extended');
    });

    it('answers closed once the bid expired, and declined again on a second no', async () => {
      await expect(
        service.decline({ token: TOKEN }, null, null, AFTER_EXPIRY),
      ).resolves.toEqual({ status: 'closed', reason: 'expired' });
      await service.decline({ token: TOKEN }, null, null, LATER);
      await expect(
        service.decline({ token: TOKEN }, null, null, LATER),
      ).resolves.toEqual({ status: 'declined' });
    });

    it('by id needs the rush email signed in', async () => {
      await expect(
        service.decline(
          { bidId: 'cand-1' },
          null,
          { userId: 'user-x', verifiedEmail: null },
          LATER,
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.decline(
          { bidId: 'cand-1' },
          null,
          { userId: LEO, verifiedEmail: RUSH_EMAIL },
          LATER,
        ),
      ).resolves.toEqual({ status: 'declined' });
    });

    it('by id answers wrong_account to a linked account signed in with another address', async () => {
      bids.candidate = { ...bids.candidate, user_id: LEO };
      await expect(
        service.decline(
          { bidId: 'cand-1' },
          null,
          { userId: LEO, verifiedEmail: 'leo@gmail.com' },
          LATER,
        ),
      ).resolves.toEqual({
        status: 'wrong_account',
        masked_email: 'l•••@state.edu',
      });
      expect(bids.candidate.bid_state).toBe('extended');
    });
  });

  describe('mine', () => {
    it("lists the open bids for the caller's verified address", async () => {
      const mine = await service.mine(LEO, RUSH_EMAIL, LATER);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ bid_id: 'cand-1', status: 'open' });
      await expect(service.mine(LEO, null, LATER)).resolves.toEqual([]);
      await expect(
        service.mine(LEO, RUSH_EMAIL, AFTER_EXPIRY),
      ).resolves.toEqual([]);
    });

    it('never lists a linked bid whose rush email is not the caller’s', async () => {
      bids.candidate = { ...bids.candidate, user_id: LEO };
      await expect(service.mine(LEO, 'leo@gmail.com', LATER)).resolves.toEqual(
        [],
      );
      await expect(service.mine(LEO, null, LATER)).resolves.toEqual([]);
    });
  });

  describe('extend', () => {
    it('never emails the bid link to a prospect who withdrew from the chapter', async () => {
      bids.candidate = row({ pnm_id: 'pnm-leo', display_name: 'Leo Park' });
      bids.withdrawn.add(`pnm-leo:${CHAPTER}`);
      email.sendBidEmail.mockClear();
      await rushBids.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(bids.candidate.bid_state).toBe('extended');
      expect(email.sendBidEmail).not.toHaveBeenCalled();
    });

    it('nor to one the withdraw link closed, even with the interest gone', async () => {
      bids.candidate = row({
        pnm_id: 'pnm-leo',
        display_name: 'Leo Park',
        closed_reason: 'withdrew',
      });
      email.sendBidEmail.mockClear();
      await rushBids.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(email.sendBidEmail).not.toHaveBeenCalled();
    });
  });

  describe('bid night', () => {
    it('answers counts and the link, never a name', async () => {
      const night = await service.bidNight(CHAPTER, LATER);
      expect(night).toEqual({
        class: { id: 'class-spring', name: 'Spring 2027' },
        yes: 0,
        out: 1,
        expired: 0,
        house: expect.any(Object),
        bid_url: 'https://app.frapp.live/bid',
      });
      expect(JSON.stringify(night)).not.toContain('Leo');
      expect(JSON.stringify(night)).not.toContain('Park');
      await service.accept({ token: TOKEN }, LEO, RUSH_EMAIL, false, LATER);
      await expect(service.bidNight(CHAPTER, LATER)).resolves.toMatchObject({
        yes: 1,
        out: 0,
      });
    });

    it('is refused while the chapter has the screen off', async () => {
      settings.bidNightScreen.mockResolvedValue(false);
      await expect(service.bidNight(CHAPTER)).rejects.toBeInstanceOf(
        NotAllowedError,
      );
    });
  });
});
