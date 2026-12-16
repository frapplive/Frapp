import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { RushBidService, rushBidView } from './rush-bid.service';
import { sha256Hex } from '#domain/utils/token-hash';
import type { RushSettingsService } from './rush-settings.service';
import type { InviteService } from './invite.service';
import type { BidPnm } from '#domain/repositories/rush-bid.repository.interface';
import type { BidWelcomeService } from './bid-welcome.service';
import type { InviteCardService } from './invite-card.service';
import {
  CHAPTER,
  FakeBids,
  MEMBER,
  NOW,
  row,
  seat,
} from '#test/helpers/fake-rush-bids';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';

const OFFICER = 'officer-1';
const LATER = new Date('2026-11-26T15:00:00Z');
const AFTER_EXPIRY = new Date('2026-12-02T15:00:00Z');

/** A chapter's stored palette, the seven roles the accent engine writes. */
const PALETTE = {
  '--accent-primary': '#123456',
  '--accent-hover': '#234567',
  '--accent-ring': '#345678',
  '--accent-subtle-bg': '#456789',
  '--accent-border': '#56789a',
  '--accent-text': '#6789ab',
  '--accent-on-primary': '#ffffff',
};

/** The house with no names, as the confirm page reads it (#6561). */
const HOUSE = {
  classes: [{ id: 'class-spring', name: 'Spring 2027' }],
  members: [],
  invited_pending: 0,
};

describe('RushBidService (#5973)', () => {
  let bids: FakeBids;
  let email: {
    sendBidConfirmEmail: jest.Mock;
    sendBidEmail: jest.Mock;
    sendInviteEmail: jest.Mock;
  };
  let invites: {
    createSeatForAcceptedProspect: jest.Mock;
    discardSeat: jest.Mock;
  };
  let settings: {
    bidExpiryDays: jest.Mock;
    newMemberRoleId: jest.Mock;
    bidClass: jest.Mock;
  };
  let welcome: { postAcceptedCard: jest.Mock; tally: jest.Mock };
  let inviteCard: { anonymousHouse: jest.Mock };
  let chapters: { findById: jest.Mock };
  let service: RushBidService;
  /** The recording officer's display name; '' is the real unset case. */
  let memberName: string;

  beforeEach(() => {
    memberName = 'Chris';
    bids = new FakeBids();
    email = {
      sendBidConfirmEmail: jest.fn().mockResolvedValue(true),
      sendBidEmail: jest.fn().mockResolvedValue(true),
      sendInviteEmail: jest.fn().mockResolvedValue(true),
    };
    invites = {
      createSeatForAcceptedProspect: jest
        .fn()
        .mockImplementation(() => Promise.resolve(seat())),
      discardSeat: jest.fn().mockResolvedValue(undefined),
    };
    settings = {
      bidExpiryDays: jest.fn().mockResolvedValue(7),
      newMemberRoleId: jest.fn().mockResolvedValue('role-new-member'),
      bidClass: jest.fn().mockResolvedValue(null),
    };
    welcome = {
      postAcceptedCard: jest.fn().mockResolvedValue(undefined),
      tally: jest.fn().mockResolvedValue({
        klass: { id: 'class-spring', name: 'Spring 2027' },
        counts: { yes: 3, out: 2 },
        size: 5,
      }),
    };
    inviteCard = { anonymousHouse: jest.fn().mockResolvedValue(HOUSE) };
    const pipelineRepo = {
      findCandidate: jest.fn(() => Promise.resolve(bids.candidate)),
    };
    const users = {
      findById: jest.fn((id: string) =>
        Promise.resolve({
          id,
          email: id === MEMBER ? 'chris@rpi.edu' : 'Linked@RPI.edu',
          display_name: id,
        }),
      ),
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({
            id,
            display_name: id === MEMBER ? memberName : 'Dana',
          })),
        ),
      ),
    };
    chapters = {
      findById: jest.fn().mockResolvedValue({ id: CHAPTER, name: 'FIJI' }),
    };
    const config = {
      get: jest.fn(() => 'https://app.frapp.live'),
    };
    service = new RushBidService(
      bids,
      pipelineRepo as unknown as IRushPipelineRepository,
      users as unknown as IUserRepository,
      chapters as unknown as IChapterRepository,
      email as unknown as IEmailProvider,
      settings as unknown as RushSettingsService,
      invites as unknown as InviteService,
      config as unknown as ConfigService,
      welcome as unknown as BidWelcomeService,
      inviteCard as unknown as InviteCardService,
    );
  });

  async function extended() {
    await service.extend('cand-1', CHAPTER, MEMBER, NOW);
  }

  describe('extend', () => {
    it("opens a bid for the chapter's bid days, keeping bid_status in step", async () => {
      settings.bidExpiryDays.mockResolvedValue(3);
      const after = await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(after).toMatchObject({
        bid_state: 'extended',
        bid_status: 'extended',
        bid_extended_by: MEMBER,
        bid_extended_at: NOW.toISOString(),
        bid_expires_at: '2026-11-27T15:00:00.000Z',
        stage: 'bid_ready',
      });
    });

    it('extends again after an expiry', async () => {
      bids.candidate = row({ bid_state: 'expired' });
      await expect(
        service.extend('cand-1', CHAPTER, MEMBER, NOW),
      ).resolves.toMatchObject({ bid_state: 'extended' });
    });

    it.each([
      ['extended', 'A bid is already out to this prospect'],
      ['accepted', 'This prospect already accepted'],
      ['declined', 'This prospect declined the bid'],
      ['rescinded', 'This bid was rescinded'],
    ] as const)(
      'refuses from %s with 409, so an old card can not undo an answer',
      async (state, message) => {
        bids.candidate = row({
          bid_state: state,
          bid_status:
            state === 'extended' || state === 'accepted' ? 'extended' : 'none',
        });
        await expect(
          service.extend('cand-1', CHAPTER, MEMBER, NOW),
        ).rejects.toThrow(new ConflictException(message));
        expect(bids.candidate.bid_state).toBe(state);
      },
    );

    it('refuses a bid to yourself', async () => {
      bids.candidate = row({ user_id: MEMBER });
      await expect(
        service.extend('cand-1', CHAPTER, MEMBER, NOW),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('record a decline', () => {
    it('answers the bid, recorded by the member', async () => {
      await extended();
      const view = await service.recordDecline(
        'cand-1',
        CHAPTER,
        MEMBER,
        LATER,
      );
      expect(view).toMatchObject({
        bid_state: 'declined',
        bid_answered_by_name: 'Chris',
        bid_answered_via: 'member',
      });
      expect(bids.candidate.bid_status).toBe('none');
    });

    it('is 409 with no open bid, and once the bid has expired', async () => {
      await expect(
        service.recordDecline('cand-1', CHAPTER, MEMBER, LATER),
      ).rejects.toThrow(
        new ConflictException('No bid is out to this prospect'),
      );
      await extended();
      await expect(
        service.recordDecline('cand-1', CHAPTER, MEMBER, AFTER_EXPIRY),
      ).rejects.toThrow(new ConflictException('This bid has expired'));
    });
  });

  describe('record an acceptance', () => {
    it('stays extended, waiting, and emails the PNM a one-tap link at once', async () => {
      await extended();
      const view = await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        ' Jake@RPI.edu ',
        LATER,
      );
      expect(view).toMatchObject({
        bid_state: 'extended',
        bid_acceptance_recorded_at: LATER.toISOString(),
        bid_acceptance_recorded_by_name: 'Chris',
        bid_confirm_emailed: true,
      });
      // The shipped card still reads a bid out; nothing reaches anyone else.
      expect(bids.candidate.bid_status).toBe('extended');
      expect(bids.confirmation?.email).toBe('jake@rpi.edu');
      const sent = email.sendBidConfirmEmail.mock.calls[0][0] as {
        to: string;
        confirmUrl: string;
        chapterName: string;
        recorderName: string;
        expiresInDays: number;
      };
      // Days, not a date: the PNM's time zone isn't known (finding: a UTC
      // date read a day late in the Americas).
      expect(sent).toMatchObject({
        to: 'jake@rpi.edu',
        chapterName: 'FIJI',
        recorderName: 'Chris',
        expiresInDays: 5,
      });
      // The token rides in the fragment, and only its hash is stored.
      const url = new URL(sent.confirmUrl);
      expect(url.pathname).toBe('/recruitment/confirm');
      expect(url.search).toBe('');
      expect(bids.confirmation?.token_hash).toBe(sha256Hex(url.hash.slice(1)));
      expect(bids.confirmation?.emailed_at).toBe(LATER.toISOString());
      expect(invites.createSeatForAcceptedProspect).not.toHaveBeenCalled();
    });

    it('says not emailed, and keeps no sent mark, when the send fails', async () => {
      email.sendBidConfirmEmail.mockResolvedValue(false);
      await extended();
      const view = await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      expect(view.bid_confirm_emailed).toBe(false);
      expect(bids.confirmation?.emailed_at).toBeNull();
      await expect(bids.candidatesWithConfirmationEmail()).resolves.toEqual(
        new Set(),
      );
    });

    it("refuses the recorder's own address, whose link would let them confirm alone", async () => {
      await extended();
      await expect(
        service.recordAcceptance(
          'cand-1',
          CHAPTER,
          MEMBER,
          'Chris@RPI.edu',
          LATER,
        ),
      ).rejects.toThrow("That's your own email");
      expect(bids.candidate.bid_acceptance_recorded_at).toBeNull();
    });

    it('takes the email back off, and sends nothing, when the bid was answered meanwhile', async () => {
      await extended();
      const save = bids.saveConfirmation.bind(bids);
      jest.spyOn(bids, 'saveConfirmation').mockImplementation(async (r) => {
        // A decline lands between the recording and the save.
        bids.candidate = { ...bids.candidate, bid_state: 'declined' };
        await save(r);
      });
      await expect(
        service.recordAcceptance(
          'cand-1',
          CHAPTER,
          MEMBER,
          'jake@rpi.edu',
          LATER,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(bids.confirmation).toBeNull();
      expect(email.sendBidConfirmEmail).not.toHaveBeenCalled();
    });

    it("uses a linked member's account email when none is typed", async () => {
      bids.candidate = row({ user_id: 'linked-user' });
      await extended();
      await service.recordAcceptance('cand-1', CHAPTER, MEMBER, null, LATER);
      expect(bids.confirmation?.email).toBe('linked@rpi.edu');
    });

    it('with no email sends nothing, and leaves it to rush:manage', async () => {
      await extended();
      const view = await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        undefined,
        LATER,
      );
      expect(view.bid_confirm_emailed).toBe(false);
      expect(email.sendBidConfirmEmail).not.toHaveBeenCalled();
      expect(bids.confirmation).toMatchObject({
        email: null,
        token_hash: null,
      });
    });

    it('refuses a bad email, a second recording and no open bid', async () => {
      await expect(
        service.recordAcceptance('cand-1', CHAPTER, MEMBER, null, LATER),
      ).rejects.toBeInstanceOf(ConflictException);
      await extended();
      await expect(
        service.recordAcceptance('cand-1', CHAPTER, MEMBER, 'nope', LATER),
      ).rejects.toBeInstanceOf(BadRequestException);
      await service.recordAcceptance('cand-1', CHAPTER, MEMBER, null, LATER);
      await expect(
        service.recordAcceptance('cand-1', CHAPTER, OFFICER, null, LATER),
      ).rejects.toThrow(
        new ConflictException(
          'An acceptance is already recorded and waiting to be confirmed',
        ),
      );
    });
  });

  describe('confirm', () => {
    it('by rush:manage: accepted, and the PNM seated with the new-member role, emailing no invite (#6561)', async () => {
      await extended();
      await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      const view = await service.confirm('cand-1', CHAPTER, OFFICER, LATER);
      expect(view).toMatchObject({
        bid_state: 'accepted',
        bid_answered_by_name: 'Dana',
        bid_answered_via: 'member',
        invite_sent: true,
      });
      // Made as from the confirmer first, then the recorder and extender:
      // the first the invite rules let invite into the role.
      expect(invites.createSeatForAcceptedProspect).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        senders: [OFFICER, MEMBER],
        roleId: 'role-new-member',
        email: 'jake@rpi.edu',
        reuse: null,
      });
      // The seat is the only thing made: no second email (#6561).
      expect(email.sendInviteEmail).not.toHaveBeenCalled();
      // The email is gone once the bid is answered, and the seat noted.
      expect(bids.confirmation).toBeNull();
      expect(bids.candidate).toMatchObject({
        bid_status: 'extended',
        bid_invite_sent: true,
        bid_invite_id: 'inv-seat',
      });
      // The # Rush card goes up with the accepted bid.
      expect(welcome.postAcceptedCard).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'cand-1', bid_state: 'accepted' }),
        CHAPTER,
      );
    });

    it('accepts and deletes the email even when the invite step throws', async () => {
      await extended();
      await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      settings.newMemberRoleId.mockRejectedValue(new Error('read failed'));
      await expect(
        service.confirm('cand-1', CHAPTER, OFFICER, LATER),
      ).resolves.toMatchObject({ bid_state: 'accepted', invite_sent: false });
      expect(bids.confirmation).toBeNull();
      expect(bids.candidate.bid_invite_sent).toBe(false);
    });

    it('with no email accepts, sending no invite', async () => {
      await extended();
      await service.recordAcceptance('cand-1', CHAPTER, MEMBER, null, LATER);
      const view = await service.confirm('cand-1', CHAPTER, OFFICER, LATER);
      expect(view).toMatchObject({ bid_state: 'accepted', invite_sent: false });
      expect(invites.createSeatForAcceptedProspect).not.toHaveBeenCalled();
    });

    it('is 409 with nothing recorded, and after the bid expired', async () => {
      await extended();
      await expect(
        service.confirm('cand-1', CHAPTER, OFFICER, LATER),
      ).rejects.toThrow(
        new ConflictException('No acceptance is recorded on this bid'),
      );
      await service.recordAcceptance('cand-1', CHAPTER, MEMBER, null, LATER);
      await expect(
        service.confirm('cand-1', CHAPTER, OFFICER, AFTER_EXPIRY),
      ).rejects.toThrow(new ConflictException('This bid has expired'));
    });
  });

  describe("the PNM's one tap", () => {
    async function recorded(): Promise<string> {
      await extended();
      await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      const sent = email.sendBidConfirmEmail.mock.calls[0][0] as {
        confirmUrl: string;
      };
      return new URL(sent.confirmUrl).hash.slice(1);
    }

    it('drops an unnamed recorder from what the PNM reads, but names them to officers (#2765)', async () => {
      // `Member 2f4a1c` is an officer's cross-surface handle; to a PNM it
      // means nothing and would put part of a member's id in an email.
      memberName = '';
      await extended();
      const view = await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      expect(view.bid_acceptance_recorded_by_name).toBe(
        `Member ${MEMBER.slice(0, 6)}`,
      );
      const sent = email.sendBidConfirmEmail.mock.calls[0][0] as {
        confirmUrl: string;
        recorderName: string | null;
      };
      expect(sent.recorderName).toBeNull();
      const token = new URL(sent.confirmUrl).hash.slice(1);
      await expect(service.previewByToken(token, LATER)).resolves.toMatchObject(
        { recorded_by_name: null },
      );
    });

    it('previews without confirming, then confirms on the tap', async () => {
      const token = await recorded();
      await expect(service.previewByToken(token, LATER)).resolves.toEqual({
        chapter_name: 'FIJI',
        // For the Wrong account check after sign-in (#6561).
        chapter_id: CHAPTER,
        masked_email: 'j•••@rpi.edu',
        recorded_by_name: 'Chris',
        expires_at: '2026-12-01T15:00:00.000Z',
        status: 'waiting',
        // What the page draws (#6561): when it was marked, the class's
        // count and the house with no names, while it waits.
        recorded_at: bids.candidate.bid_acceptance_recorded_at,
        class: { id: 'class-spring', name: 'Spring 2027' },
        class_yes: 3,
        class_size: 5,
        house: HOUSE,
      });
      expect(bids.candidate.bid_acceptance_recorded_at).toEqual(
        expect.any(String),
      );
      expect(bids.candidate.bid_state).toBe('extended');

      await expect(service.confirmByToken(token, LATER)).resolves.toMatchObject(
        { status: 'confirmed', invite_sent: true },
      );
      expect(bids.candidate).toMatchObject({
        bid_state: 'accepted',
        bid_answered_by: null,
        bid_answered_via: 'pnm',
      });
      // No confirmer on the PNM's tap: the recorder, then the extender.
      expect(invites.createSeatForAcceptedProspect).toHaveBeenCalledWith(
        expect.objectContaining({
          senders: [MEMBER],
          email: 'jake@rpi.edu',
        }),
      );
      // A paper yes goes straight to the seat: no invite email (#6561).
      expect(email.sendInviteEmail).not.toHaveBeenCalled();
      // A second tap finds nothing.
      await expect(service.confirmByToken(token, LATER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('confirms nothing once the bid was declined or rescinded', async () => {
      const token = await recorded();
      await service.rescind(
        'cand-1',
        CHAPTER,
        OFFICER,
        'Changed our mind',
        LATER,
      );
      await expect(service.confirmByToken(token, LATER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(bids.candidate.bid_state).toBe('rescinded');
    });

    it('previews a closed confirm with no house, and drops a part that fails to read', async () => {
      const token = await recorded();
      welcome.tally.mockRejectedValueOnce(new Error('down'));
      await expect(
        service.previewByToken(token, AFTER_EXPIRY),
      ).resolves.toMatchObject({
        status: 'closed',
        house: null,
        class: null,
        class_yes: 0,
        class_size: 0,
      });
      expect(inviteCard.anonymousHouse).not.toHaveBeenCalled();
    });

    it('previews a closed confirm with its class but no count', async () => {
      const token = await recorded();
      await expect(
        service.previewByToken(token, AFTER_EXPIRY),
      ).resolves.toMatchObject({
        status: 'closed',
        class: { id: 'class-spring', name: 'Spring 2027' },
        class_yes: 0,
        class_size: 0,
        house: null,
      });
    });

    it('says closed, and changes nothing, once the day has passed', async () => {
      const token = await recorded();
      await expect(
        service.confirmByToken(token, AFTER_EXPIRY),
      ).resolves.toMatchObject({ status: 'closed' });
      expect(bids.candidate.bid_state).toBe('extended');
    });

    it('is the same 404 for a token nobody was sent', async () => {
      await recorded();
      await expect(
        service.previewByToken('x'.repeat(43)),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('rescind', () => {
    it('takes back an open bid with its reason, and drops a waiting email', async () => {
      await extended();
      await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      const view = await service.rescind(
        'cand-1',
        CHAPTER,
        OFFICER,
        '  Grades came back  ',
        LATER,
      );
      expect(view).toMatchObject({
        bid_state: 'rescinded',
        bid_rescind_reason: 'Grades came back',
        bid_acceptance_recorded_at: null,
      });
      expect(bids.confirmation).toBeNull();
    });

    it('refuses a bid whose day has passed, as every action does', async () => {
      await extended();
      await expect(
        service.rescind('cand-1', CHAPTER, OFFICER, 'Too late', AFTER_EXPIRY),
      ).rejects.toThrow(new ConflictException('This bid has expired'));
    });

    it('needs a reason', async () => {
      await extended();
      await expect(
        service.rescind('cand-1', CHAPTER, OFFICER, '   ', LATER),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // #6561 (Cutover 4.3): the bid link, the prospect's own answers, and the
  // paper bid's "That wasn't me".
  describe('the bid link at extend (#6561)', () => {
    const PNM: BidPnm = {
      id: 'pnm-1',
      first_name: 'Leo',
      last_name: 'Park',
      preferred_name: null,
      school_email: 'leo@state.edu',
      email_verified_at: '2026-11-01T00:00:00Z',
    };

    it('emails the bid link to a verified rush email, keeping only its hash', async () => {
      bids.candidate = row({ pnm_id: PNM.id, display_name: 'Leo Park' });
      bids.pnms = [PNM];
      settings.bidClass.mockResolvedValue({
        id: 'class-spring',
        name: 'Spring 2027',
        position: 3,
      });
      const after = await service.extend('cand-1', CHAPTER, MEMBER, NOW);

      expect(email.sendBidEmail).toHaveBeenCalledTimes(1);
      const sent = email.sendBidEmail.mock.calls[0][0] as {
        to: string;
        bidUrl: string;
        firstName: string | null;
        className: string | null;
        chapterName: string;
        expiresAt: string | null;
      };
      expect(sent).toMatchObject({
        to: 'leo@state.edu',
        firstName: 'Leo',
        className: 'Spring 2027',
        chapterName: 'FIJI',
        expiresAt: after.bid_expires_at,
      });
      const url = new URL(sent.bidUrl);
      expect(url.origin + url.pathname).toBe('https://app.frapp.live/bid');
      expect(url.search).toBe('');
      const token = url.hash.slice(1);
      expect(token.length).toBeGreaterThanOrEqual(43);
      // Only the hash is kept, and the bid knows its class.
      expect(bids.candidate.bid_token_hash).toBe(sha256Hex(token));
      expect(JSON.stringify(bids.candidate)).not.toContain(token);
      expect(bids.candidate.pledge_class_id).toBe('class-spring');
    });

    it("sends the house as it stands, the bid's room waiting by the door (#6566)", async () => {
      bids.candidate = row({ pnm_id: PNM.id });
      bids.pnms = [PNM];
      settings.bidClass.mockResolvedValue({
        id: 'class-spring',
        name: 'Spring 2027',
        position: 3,
      });
      await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(inviteCard.anonymousHouse).toHaveBeenCalledWith(
        CHAPTER,
        expect.any(Date),
      );
      expect(welcome.tally).toHaveBeenCalledWith(
        CHAPTER,
        'class-spring',
        expect.any(Date),
      );
      const { house } = email.sendBidEmail.mock.calls[0][0];
      // No short name, so its initials; no palette, so Frapp's own colour.
      expect(house).toMatchObject({ marks: ['FI'], accent: null });
      expect(house.input.viewer).toEqual({ seatClassId: 'class-spring' });
      const residents = house.input.residents as { waiting?: boolean }[];
      // Three yeses lit; of the two out, this one is your room, one dashed.
      expect(residents).toHaveLength(4);
      expect(residents.filter((each) => each.waiting)).toHaveLength(1);
    });

    it("draws the chapter's own short name and colour (#6566)", async () => {
      bids.candidate = row({ pnm_id: PNM.id });
      bids.pnms = [PNM];
      chapters.findById.mockResolvedValue({
        id: CHAPTER,
        name: 'Phi Gamma Delta',
        branding: { short_name: 'FIJI', greek_letters: 'ΦΓΔ' },
        theme_palette: PALETTE,
      });
      await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      const { house } = email.sendBidEmail.mock.calls[0][0];
      expect(house.marks).toEqual(['FIJI', 'PG']);
      expect(house.accent).toEqual({
        primary: '#123456',
        onPrimary: '#ffffff',
      });
    });

    it('sends the bid without its picture when the house cannot be read (#6566)', async () => {
      bids.candidate = row({ pnm_id: PNM.id });
      bids.pnms = [PNM];
      inviteCard.anonymousHouse.mockRejectedValue(new Error('down'));
      await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(email.sendBidEmail).toHaveBeenCalledWith(
        expect.objectContaining({ house: null }),
      );
    });

    it('mints a new link on each extend', async () => {
      await extended();
      const first = bids.candidate.bid_token_hash;
      bids.candidate = { ...bids.candidate, bid_state: 'expired' };
      await service.extend('cand-1', CHAPTER, MEMBER, LATER);
      expect(bids.candidate.bid_token_hash).not.toBe(first);
      expect(bids.candidate.bid_token_hash).not.toBeNull();
    });

    it("emails no one when the prospect's address isn't verified", async () => {
      bids.candidate = row({ pnm_id: PNM.id });
      bids.pnms = [{ ...PNM, email_verified_at: null }];
      await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(email.sendBidEmail).not.toHaveBeenCalled();
      expect(bids.candidate.bid_state).toBe('extended');
    });

    it("emails a linked account's address when there is no PNM", async () => {
      bids.candidate = row({ user_id: 'linked-user' });
      await service.extend('cand-1', CHAPTER, MEMBER, NOW);
      expect(email.sendBidEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'linked@rpi.edu' }),
      );
    });

    it('extends anyway when the email or the class read fails', async () => {
      bids.candidate = row({ pnm_id: PNM.id });
      bids.pnms = [PNM];
      settings.bidClass.mockRejectedValue(new Error('down'));
      email.sendBidEmail.mockRejectedValue(new Error('smtp down'));
      await expect(
        service.extend('cand-1', CHAPTER, MEMBER, NOW),
      ).resolves.toMatchObject({
        bid_state: 'extended',
        pledge_class_id: null,
      });
    });
  });

  describe("the prospect's own no (#6561)", () => {
    it('declines with a trimmed note, answered by the PNM', async () => {
      await extended();
      await service.declineByPnm(
        bids.candidate,
        CHAPTER,
        '  Going with another house  ',
        LATER,
      );
      expect(bids.candidate).toMatchObject({
        bid_state: 'declined',
        bid_answered_via: 'pnm',
        bid_answered_by: null,
        bid_decline_note: 'Going with another house',
      });
    });

    it('refuses a note over 200 characters, changing nothing', async () => {
      await extended();
      await expect(
        service.declineByPnm(bids.candidate, CHAPTER, 'x'.repeat(201), LATER),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(bids.candidate.bid_state).toBe('extended');
    });

    it('is 409 once the bid expired or was rescinded', async () => {
      await extended();
      await expect(
        service.declineByPnm(bids.candidate, CHAPTER, null, AFTER_EXPIRY),
      ).rejects.toThrow(new ConflictException('This bid has expired'));
      await service.rescind('cand-1', CHAPTER, OFFICER, 'No', LATER);
      await expect(
        service.declineByPnm(bids.candidate, CHAPTER, null, LATER),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('shows the note in a view built for rush:manage only', async () => {
      await extended();
      await service.declineByPnm(bids.candidate, CHAPTER, 'Thanks', LATER);
      const names = new Map<string, string>();
      expect(rushBidView(bids.candidate, names, false, true)).toMatchObject({
        bid_decline_note: 'Thanks',
      });
      expect(rushBidView(bids.candidate, names, false)).not.toHaveProperty(
        'bid_decline_note',
      );
    });
  });

  describe("the prospect's own yes (#6561)", () => {
    it('accepts with or without a recorded acceptance and seats them, announcing nothing', async () => {
      await extended();
      const { row: after, seat: saved } = await service.acceptByPnm(
        bids.candidate,
        CHAPTER,
        'jake@rpi.edu',
        LATER,
      );
      expect(after).toMatchObject({
        bid_state: 'accepted',
        bid_answered_via: 'pnm',
        bid_invite_id: 'inv-seat',
        bid_invite_sent: true,
      });
      expect(saved?.id).toBe('inv-seat');
      expect(email.sendInviteEmail).not.toHaveBeenCalled();
      // BidService posts the card once the class channel is there.
      expect(welcome.postAcceptedCard).not.toHaveBeenCalled();
    });

    it("reuses the bid's own seat on a retry rather than minting another", async () => {
      await extended();
      await service.acceptByPnm(bids.candidate, CHAPTER, 'jake@rpi.edu', LATER);
      invites.createSeatForAcceptedProspect.mockClear();
      await service.ensureSeat(bids.candidate, CHAPTER, 'jake@rpi.edu');
      expect(invites.createSeatForAcceptedProspect).toHaveBeenCalledWith(
        expect.objectContaining({ reuse: 'inv-seat' }),
      );
      expect(invites.discardSeat).not.toHaveBeenCalled();
    });

    it('takes back its own seat when another try claimed one first', async () => {
      await extended();
      await service.acceptByPnm(bids.candidate, CHAPTER, 'jake@rpi.edu', LATER);
      // A stale read that saw no seat yet mints a second one, loses the
      // claim, discards it and answers the first.
      const stale = { ...bids.candidate, bid_invite_id: null };
      invites.createSeatForAcceptedProspect.mockImplementation(
        (input: { reuse: string | null }) =>
          Promise.resolve(seat(input.reuse ?? 'inv-second')),
      );
      const answered = await service.ensureSeat(stale, CHAPTER, 'jake@rpi.edu');
      expect(invites.discardSeat).toHaveBeenCalledWith('inv-second');
      expect(answered?.id).toBe('inv-seat');
      expect(bids.candidate.bid_invite_id).toBe('inv-seat');
    });
  });

  describe('"That wasn\'t me" (#6561)', () => {
    async function recordedToken(): Promise<string> {
      await extended();
      await service.recordAcceptance(
        'cand-1',
        CHAPTER,
        MEMBER,
        'jake@rpi.edu',
        LATER,
      );
      const sent = email.sendBidConfirmEmail.mock.calls[0][0] as {
        confirmUrl: string;
      };
      return new URL(sent.confirmUrl).hash.slice(1);
    }

    it('clears the recorded acceptance, keeps the bid open and flags it', async () => {
      const token = await recordedToken();
      await expect(service.disownByToken(token, LATER)).resolves.toEqual({
        status: 'disowned',
        chapter_name: 'FIJI',
      });
      expect(bids.candidate).toMatchObject({
        bid_state: 'extended',
        bid_acceptance_recorded_at: null,
        bid_acceptance_recorded_by: null,
        bid_disowned_at: LATER.toISOString(),
      });
      expect(bids.confirmation).toBeNull();
      expect(invites.createSeatForAcceptedProspect).not.toHaveBeenCalled();
      // The flag reaches every view; the link stops working.
      expect(rushBidView(bids.candidate, new Map(), false)).toMatchObject({
        bid_disowned_at: LATER.toISOString(),
      });
      await expect(service.confirmByToken(token, LATER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('is the same 404 for a token nobody was sent', async () => {
      await recordedToken();
      await expect(
        service.disownByToken('y'.repeat(43), LATER),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
