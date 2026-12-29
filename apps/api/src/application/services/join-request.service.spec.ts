import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  assertContentFreeProperties,
  JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
  JOIN_REQUEST_GONE_CODE,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ICouncilReviewRepository } from '#domain/repositories/council-review.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { AnalyticsService } from './analytics.service';
import type { InviteService } from './invite.service';
import { JoinRequestService } from './join-request.service';
import type { LegalAcceptanceService } from './legal-acceptance.service';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';

const SCHOOL = 'school-1';
const COUNCIL = 'council-1';
const ASKER = 'user-asker';
const STARTER = 'user-starter';
const VP = 'user-vp';
const REQUEST = 'request-1';

const open = {
  id: REQUEST,
  name: 'Sam Asker',
  school_email: 'sam@northfield.edu',
  account_email: 'sam-home@example.com',
  asked_at: '2026-12-22T18:40:00Z',
};

function setup() {
  const requests = {
    schoolCouncils: jest.fn().mockResolvedValue([
      {
        id: COUNCIL,
        name: 'Interfraternity Council',
        council_type: 'ifc',
        started_by_name: 'Jordan Reyes',
        standing: 'none',
      },
    ]),
    ask: jest.fn().mockResolvedValue(true),
    findOpen: jest.fn().mockResolvedValue([open]),
    decide: jest.fn().mockResolvedValue(ASKER),
    reopen: jest.fn().mockResolvedValue(undefined),
  };
  const schools = {
    findLiveMembership: jest.fn().mockResolvedValue({ status: 'member' }),
  };
  const users = {
    findById: jest.fn((id: string) =>
      Promise.resolve(
        id === ASKER
          ? { display_name: 'Sam Asker', email: 'sam-home@example.com' }
          : { display_name: 'Jordan Reyes', email: 'jordan@example.com' },
      ),
    ),
  };
  const chapters = {
    findById: jest.fn().mockResolvedValue({ name: 'Interfraternity Council' }),
  };
  const reviews = {
    find: jest.fn().mockResolvedValue({ started_by: STARTER }),
    findFacts: jest
      .fn()
      .mockResolvedValue({ started_by_email: 'jordan@northfield.edu' }),
  };
  const email = { sendJoinRequestEmail: jest.fn().mockResolvedValue(true) };
  const invites = { admit: jest.fn().mockResolvedValue(undefined) };
  const notifications = {
    notifyMembers: jest.fn().mockResolvedValue(undefined),
  };
  const rbac = {
    findUserIdsWithPermissions: jest.fn().mockResolvedValue([STARTER, VP]),
  };
  const analytics = {
    trackForChapter: jest.fn().mockResolvedValue(undefined),
  };
  const legal = { requireOrAccept: jest.fn().mockResolvedValue(undefined) };
  const service = new JoinRequestService(
    requests,
    schools as unknown as ISchoolRepository,
    users as unknown as IUserRepository,
    chapters as unknown as IChapterRepository,
    reviews as unknown as ICouncilReviewRepository,
    email as unknown as IEmailProvider,
    invites as unknown as InviteService,
    notifications as unknown as NotificationService,
    rbac as unknown as RbacService,
    analytics as unknown as AnalyticsService,
    legal as unknown as LegalAcceptanceService,
    { get: () => undefined } as unknown as ConfigService,
  );
  return {
    service,
    requests,
    schools,
    users,
    reviews,
    email,
    invites,
    notifications,
    rbac,
    analytics,
    legal,
  };
}

/** What follows an ask runs after it. */
const afterAnswer = () => new Promise((resolve) => setImmediate(resolve));

const codeFrom = (refused: Promise<unknown>) =>
  refused.then(
    () => 'nothing refused',
    (error: { getResponse(): { code?: string } }) => error.getResponse().code,
  );

describe('JoinRequestService (#8757)', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('asking', () => {
    it('tells everyone who can invite, and emails whoever started it, at the address it is answered at', async () => {
      const { service, email, notifications, analytics } = setup();

      await service.ask(SCHOOL, COUNCIL, ASKER, true);
      await afterAnswer();

      expect(notifications.notifyMembers).toHaveBeenCalledWith(
        COUNCIL,
        [STARTER, VP],
        expect.objectContaining({
          title: expect.stringContaining('Sam Asker') as string,
          data: { target: { screen: 'members', view: 'invited' } },
        }),
      );
      expect(email.sendJoinRequestEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'jordan@northfield.edu',
          councilUrl: expect.stringMatching(
            /\/members\?tab=invited&asks=actives&space=council-1$/,
          ) as string,
        }),
      );
      const [name, council, properties] = analytics.trackForChapter.mock
        .calls[0] as [string, string, Record<string, string>];
      expect([name, council]).toEqual(['council-join-asked', COUNCIL]);
      expect(() =>
        assertContentFreeProperties({ name, properties }),
      ).not.toThrow();
    });

    it('keeps that they agreed to the Terms before there is an ask', async () => {
      const { service, legal, requests, notifications } = setup();
      const refused = new Error('The acceptance was not saved');
      legal.requireOrAccept.mockRejectedValue(refused);

      await expect(service.ask(SCHOOL, COUNCIL, ASKER, true)).rejects.toBe(
        refused,
      );
      expect(legal.requireOrAccept).toHaveBeenCalledWith(ASKER, true);
      expect(requests.ask).not.toHaveBeenCalled();
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
    });

    it('takes an ask from an app that says nothing of the Terms, and keeps no agreement', async () => {
      const { service, legal, requests } = setup();

      await service.ask(SCHOOL, COUNCIL, ASKER, false);

      expect(requests.ask).toHaveBeenCalledWith(COUNCIL, ASKER);
      expect(legal.requireOrAccept).not.toHaveBeenCalled();
    });

    it('tells nobody about an ask that already stands', async () => {
      const { service, requests, email, notifications, analytics } = setup();
      requests.ask.mockResolvedValue(false);

      await service.ask(SCHOOL, COUNCIL, ASKER, true);
      await afterAnswer();

      expect(notifications.notifyMembers).not.toHaveBeenCalled();
      expect(email.sendJoinRequestEmail).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it.each([
      ['jordan@example.com', 'jordan@example.com'],
      ['x1@privaterelay.appleid.com', null],
    ])(
      "writes to %s, a starter's own address, only where mail reaches it",
      async (own, to) => {
        const { service, reviews, users, email } = setup();
        reviews.findFacts.mockResolvedValue({ started_by_email: null });
        users.findById.mockResolvedValue({ display_name: 'Jo', email: own });

        await service.ask(SCHOOL, COUNCIL, ASKER, true);
        await afterAnswer();

        expect(
          email.sendJoinRequestEmail.mock.calls.map(([sent]) => sent.to),
        ).toEqual(to ? [to] : []);
      },
    );

    it.each([
      [
        'nobody is left to answer',
        ({ rbac }: ReturnType<typeof setup>) =>
          rbac.findUserIdsWithPermissions.mockResolvedValue([]),
      ],
      [
        'the email is refused',
        ({ email }: ReturnType<typeof setup>) =>
          email.sendJoinRequestEmail.mockResolvedValue(false),
      ],
    ])('reports an ask when %s', async (_why, breaks) => {
      const warned = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const made = setup();
      breaks(made);

      await made.service.ask(SCHOOL, COUNCIL, ASKER, true);
      await afterAnswer();

      expect(warned).toHaveBeenCalledTimes(1);
    });

    it("doesn't email a starter who can't invite any more", async () => {
      const { service, rbac, email, notifications } = setup();
      rbac.findUserIdsWithPermissions.mockResolvedValue([VP]);

      await service.ask(SCHOOL, COUNCIL, ASKER, true);
      await afterAnswer();

      expect(notifications.notifyMembers).toHaveBeenCalled();
      expect(email.sendJoinRequestEmail).not.toHaveBeenCalled();
    });

    it('keeps the ask when the notice fails', async () => {
      const { service, notifications } = setup();
      notifications.notifyMembers.mockRejectedValue(new Error('push is down'));

      await expect(
        service.ask(SCHOOL, COUNCIL, ASKER, true),
      ).resolves.toBeUndefined();
      await afterAnswer();
    });

    it("answers no councils, and takes no ask, from someone who isn't verified at the school", async () => {
      const { service, schools, requests } = setup();
      schools.findLiveMembership.mockResolvedValue(null);

      await expect(service.councilsAt(SCHOOL, ASKER)).resolves.toEqual([]);
      await expect(
        codeFrom(service.ask(SCHOOL, COUNCIL, ASKER, true)),
      ).resolves.toBe(JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE);
      expect(requests.ask).not.toHaveBeenCalled();
    });

    it("refuses a council that isn't the school's the same way", async () => {
      const { service, requests } = setup();

      await expect(
        codeFrom(service.ask(SCHOOL, 'council-elsewhere', ASKER, true)),
      ).resolves.toBe(JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE);
      expect(requests.ask).not.toHaveBeenCalled();
    });
  });

  describe('answering', () => {
    it("lists who asked without their account's address", async () => {
      const { service } = setup();

      const [row] = await service.list(COUNCIL);

      expect(row).toEqual({
        id: REQUEST,
        name: 'Sam Asker',
        school_email: 'sam@northfield.edu',
        asked_at: open.asked_at,
      });
    });

    it('makes them a member, and tells them where they sign in', async () => {
      const { service, requests, invites, notifications, email, analytics } =
        setup();

      await service.accept(COUNCIL, REQUEST, VP);
      await afterAnswer();

      expect(requests.decide).toHaveBeenCalledWith(COUNCIL, REQUEST, {
        status: 'accepted',
        decidedBy: VP,
      });
      expect(invites.admit).toHaveBeenCalledWith(COUNCIL, VP, {
        userId: ASKER,
        emails: ['sam@northfield.edu', 'sam-home@example.com'],
      });
      expect(notifications.notifyMembers).toHaveBeenCalledWith(
        COUNCIL,
        [ASKER],
        expect.objectContaining({ title: "You're in Interfraternity Council" }),
      );
      expect(email.sendJoinRequestEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'sam-home@example.com',
          title: "You're in Interfraternity Council",
          councilUrl: expect.stringMatching(/\/\?space=council-1$/) as string,
        }),
      );
      const [name, , properties] = analytics.trackForChapter.mock.calls[0] as [
        string,
        string,
        Record<string, string>,
      ];
      expect(properties).toEqual({ answer: 'accepted' });
      expect(() =>
        assertContentFreeProperties({ name, properties }),
      ).not.toThrow();
    });

    it("writes to the school address when nobody can be written to at the account's", async () => {
      const { service, requests, email } = setup();
      requests.findOpen.mockResolvedValue([
        { ...open, account_email: 'x1@privaterelay.appleid.com' },
      ]);

      await service.accept(COUNCIL, REQUEST, VP);
      await afterAnswer();

      expect(email.sendJoinRequestEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'sam@northfield.edu' }),
      );
    });

    it('keeps them in, and reports it, when telling them fails', async () => {
      const warned = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const { service, requests, email } = setup();
      email.sendJoinRequestEmail.mockResolvedValue(false);

      await expect(
        service.accept(COUNCIL, REQUEST, VP),
      ).resolves.toBeUndefined();
      await afterAnswer();

      expect(requests.reopen).not.toHaveBeenCalled();
      expect(warned).toHaveBeenCalledTimes(1);
    });

    it('lets them in once when two officers accept at once', async () => {
      const { service, requests, invites } = setup();
      requests.decide.mockResolvedValue(null);

      await expect(
        codeFrom(service.accept(COUNCIL, REQUEST, VP)),
      ).resolves.toBe(JOIN_REQUEST_GONE_CODE);
      expect(invites.admit).not.toHaveBeenCalled();
    });

    it("puts the ask back, and tells nobody, when they couldn't be let in", async () => {
      const { service, requests, invites, notifications, analytics } = setup();
      const refused = new Error('The roles could not be read');
      invites.admit.mockRejectedValue(refused);

      await expect(service.accept(COUNCIL, REQUEST, VP)).rejects.toBe(refused);
      await afterAnswer();

      expect(requests.reopen).toHaveBeenCalledWith(COUNCIL, REQUEST);
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it('declines without letting them in or a word to who asked', async () => {
      const { service, invites, notifications, email } = setup();

      await service.dismiss(COUNCIL, REQUEST, VP);
      await afterAnswer();

      expect(invites.admit).not.toHaveBeenCalled();
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
      expect(email.sendJoinRequestEmail).not.toHaveBeenCalled();
    });

    it("refuses an ask that isn't open here", async () => {
      const { service, requests } = setup();
      requests.findOpen.mockResolvedValue([]);
      requests.decide.mockResolvedValue(null);

      for (const answer of [
        () => service.accept(COUNCIL, REQUEST, VP),
        () => service.dismiss(COUNCIL, REQUEST, VP),
      ]) {
        await expect(codeFrom(answer())).resolves.toBe(JOIN_REQUEST_GONE_CODE);
      }
    });
  });
});
