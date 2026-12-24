import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  assertContentFreeProperties,
  JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
  JOIN_REQUEST_GONE_CODE,
  JOIN_REQUEST_INVITE_NOT_SENT_CODE,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { ICouncilReviewRepository } from '#domain/repositories/council-review.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { AnalyticsService } from './analytics.service';
import type { InviteService } from './invite.service';
import { JoinRequestService } from './join-request.service';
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
    decide: jest.fn().mockResolvedValue(true),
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
  const reviews = {
    find: jest.fn().mockResolvedValue({ started_by: STARTER }),
    findFacts: jest
      .fn()
      .mockResolvedValue({ started_by_email: 'jordan@northfield.edu' }),
  };
  const email = { sendJoinRequestEmail: jest.fn().mockResolvedValue(true) };
  const invites = {
    createWithEmails: jest.fn().mockResolvedValue({ failed: [] }),
  };
  const notifications = {
    notifyMembers: jest.fn().mockResolvedValue(undefined),
  };
  const rbac = {
    findUserIdsWithPermissions: jest.fn().mockResolvedValue([STARTER, VP]),
  };
  const analytics = {
    trackForChapter: jest.fn().mockResolvedValue(undefined),
  };
  const service = new JoinRequestService(
    requests,
    schools as unknown as ISchoolRepository,
    users as unknown as IUserRepository,
    reviews as unknown as ICouncilReviewRepository,
    email as unknown as IEmailProvider,
    invites as unknown as InviteService,
    notifications as unknown as NotificationService,
    rbac as unknown as RbacService,
    analytics as unknown as AnalyticsService,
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
    it("tells everyone who can invite, and emails whoever started it, at the Invited list's address", async () => {
      const { service, email, notifications, analytics } = setup();

      await service.ask(SCHOOL, COUNCIL, ASKER);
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
            /\/members\?tab=invited&space=council-1$/,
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

    it('tells nobody about an ask that already stands', async () => {
      const { service, requests, email, notifications, analytics } = setup();
      requests.ask.mockResolvedValue(false);

      await service.ask(SCHOOL, COUNCIL, ASKER);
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

        await service.ask(SCHOOL, COUNCIL, ASKER);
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

      await made.service.ask(SCHOOL, COUNCIL, ASKER);
      await afterAnswer();

      expect(warned).toHaveBeenCalledTimes(1);
    });

    it("doesn't email a starter who can't invite any more", async () => {
      const { service, rbac, email, notifications } = setup();
      rbac.findUserIdsWithPermissions.mockResolvedValue([VP]);

      await service.ask(SCHOOL, COUNCIL, ASKER);
      await afterAnswer();

      expect(notifications.notifyMembers).toHaveBeenCalled();
      expect(email.sendJoinRequestEmail).not.toHaveBeenCalled();
    });

    it('keeps the ask when the notice fails', async () => {
      const { service, notifications } = setup();
      notifications.notifyMembers.mockRejectedValue(new Error('push is down'));

      await expect(
        service.ask(SCHOOL, COUNCIL, ASKER),
      ).resolves.toBeUndefined();
      await afterAnswer();
    });

    it("answers no councils, and takes no ask, from someone who isn't verified at the school", async () => {
      const { service, schools, requests } = setup();
      schools.findLiveMembership.mockResolvedValue(null);

      await expect(service.councilsAt(SCHOOL, ASKER)).resolves.toEqual([]);
      await expect(codeFrom(service.ask(SCHOOL, COUNCIL, ASKER))).resolves.toBe(
        JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
      );
      expect(requests.ask).not.toHaveBeenCalled();
    });

    it("refuses a council that isn't the school's the same way", async () => {
      const { service, requests } = setup();

      await expect(
        codeFrom(service.ask(SCHOOL, 'council-elsewhere', ASKER)),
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

    it("sends the normal invite to the school address, never the account's own", async () => {
      const { service, requests, invites } = setup();

      await service.accept(COUNCIL, REQUEST, VP);

      expect(requests.decide).toHaveBeenCalledWith(COUNCIL, REQUEST, {
        status: 'accepted',
        decidedBy: VP,
      });
      expect(invites.createWithEmails).toHaveBeenCalledWith(
        COUNCIL,
        VP,
        undefined,
        ['sam@northfield.edu'],
      );
    });

    it('sends one invite when two officers accept at once', async () => {
      const { service, requests, invites } = setup();
      requests.decide.mockResolvedValue(false);

      await expect(
        codeFrom(service.accept(COUNCIL, REQUEST, VP)),
      ).resolves.toBe(JOIN_REQUEST_GONE_CODE);
      expect(invites.createWithEmails).not.toHaveBeenCalled();
    });

    it('puts the ask back when the invite is refused, and says why', async () => {
      const { service, requests, invites, analytics } = setup();
      const refused = new Error('Too many invites today');
      invites.createWithEmails.mockRejectedValue(refused);

      await expect(service.accept(COUNCIL, REQUEST, VP)).rejects.toBe(refused);
      expect(requests.reopen).toHaveBeenCalledWith(COUNCIL, REQUEST);
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it("puts the ask back when the invite's email didn't send", async () => {
      const { service, requests, invites, analytics } = setup();
      invites.createWithEmails.mockResolvedValue({
        failed: ['sam@northfield.edu'],
      });

      await expect(
        codeFrom(service.accept(COUNCIL, REQUEST, VP)),
      ).resolves.toBe(JOIN_REQUEST_INVITE_NOT_SENT_CODE);
      expect(requests.reopen).toHaveBeenCalledWith(COUNCIL, REQUEST);
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it('dismisses without an invite or a word to who asked', async () => {
      const { service, invites, notifications, email } = setup();

      await service.dismiss(COUNCIL, REQUEST, VP);
      await afterAnswer();

      expect(invites.createWithEmails).not.toHaveBeenCalled();
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
      expect(email.sendJoinRequestEmail).not.toHaveBeenCalled();
    });

    it("refuses an ask that isn't open here", async () => {
      const { service, requests } = setup();
      requests.findOpen.mockResolvedValue([]);
      requests.decide.mockResolvedValue(false);

      for (const answer of [
        () => service.accept(COUNCIL, REQUEST, VP),
        () => service.dismiss(COUNCIL, REQUEST, VP),
      ]) {
        await expect(codeFrom(answer())).resolves.toBe(JOIN_REQUEST_GONE_CODE);
      }
    });
  });
});
