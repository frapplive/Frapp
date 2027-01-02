import {
  CONTACT_EMAIL_REFUSAL,
  SCHOOL_CODE_MAX_ATTEMPTS,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { RoleEmail } from '#domain/entities/role-email.entity';
import {
  ConflictError,
  DomainError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type { IChapterDriveAccessRepository } from '#domain/repositories/chapter-drive-access.repository.interface';
import type { IChapterDriveRepository } from '#domain/repositories/chapter-drive.repository.interface';
import type { IContactEmailRepository } from '#domain/repositories/contact-email.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import {
  createAuditLogServiceMock,
  type AuditLogServiceMock,
} from '#test/helpers/audit-log.mock';
import { roleFixture } from '#test/helpers/entity-fixtures';
import {
  CHAPTER_ID,
  ROLE,
  USER,
  tieredChapterRoles,
  tieredRankContext,
} from '#test/helpers/tiered-chapter.fixture';
import { hashSchoolCode } from './affiliation/school.service';
import type { ChapterAuditLogService } from './chapter-audit-log.service';
import { EmailCodeService } from './email-code.service';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';
import { RoleEmailService } from './role-email.service';

const EVERYONE = roleFixture({
  id: 'role-everyone',
  chapter_id: CHAPTER_ID,
  name: 'Everyone',
  system_key: 'EVERYONE',
});
const CODE = '123456';

describe('RoleEmailService', () => {
  /** Each role's email, as the database keeps it: one a role. */
  let kept: Map<string, RoleEmail>;
  let refused: { email: string; refused_at: string | null }[];
  let connected: boolean;
  let codes: jest.Mocked<
    Pick<
      IContactEmailRepository,
      'startCode' | 'findLatestCode' | 'discardCode'
    >
  >;
  let confirmCode: jest.Mock;
  let notify: jest.Mock;
  let findEmails: jest.Mock;
  let audit: AuditLogServiceMock;
  let service: RoleEmailService;

  const keep = (roleId: string, email: string) =>
    kept.set(roleId, {
      role_id: roleId,
      chapter_id: CHAPTER_ID,
      email,
      set_by: USER.president,
      verified_at: '2026-09-01T00:00:00.000Z',
    });

  beforeEach(() => {
    kept = new Map();
    refused = [];
    connected = true;
    codes = {
      startCode: jest.fn().mockResolvedValue({
        ok: true,
        id: 'code-1',
        expires_at: '2027-01-02T12:10:00.000Z',
      }),
      findLatestCode: jest.fn().mockResolvedValue({
        id: 'code-1',
        code_salt: 'salt',
        email: 'money@school.test',
      }),
      discardCode: jest.fn(),
    };
    confirmCode = jest.fn(
      async ({
        roleId,
        codeHash,
        mailbox,
      }: {
        roleId: string;
        codeHash: string;
        mailbox: string;
      }) => {
        if (codeHash !== hashSchoolCode('salt', CODE)) {
          return { ok: false, reason: 'wrong_code' };
        }
        refused = refused.filter((each) => each.email !== mailbox);
        keep(roleId, 'money@school.test');
        return { ok: true, email: 'money@school.test' };
      },
    );
    findEmails = jest.fn(async () => [...kept.values()]);
    notify = jest.fn().mockResolvedValue('notice-1');
    audit = createAuditLogServiceMock();
    service = new RoleEmailService(
      {
        findByChapter: findEmails,
        find: async (_chapter: string, roleId: string) =>
          kept.get(roleId) ?? null,
        confirmCode,
        remove: async (_chapter: string, roleId: string) => {
          const email = kept.get(roleId) ?? null;
          kept.delete(roleId);
          return email;
        },
      },
      {
        findByChapter: async () => tieredChapterRoles(),
      } as unknown as IRoleRepository,
      {
        findLive: async () => (connected ? { id: 'conn-1' } : null),
      } as unknown as IChapterDriveRepository,
      {
        findAccounts: async () => refused,
      } as unknown as IChapterDriveAccessRepository,
      new EmailCodeService(
        codes as unknown as IContactEmailRepository,
        {
          sendContactEmailCode: jest.fn().mockResolvedValue(true),
        } as unknown as IEmailProvider,
      ),
      {
        getRankContext: async (_chapter: string, userId: string) => {
          const rank = tieredRankContext(userId);
          return { ...rank, roles: [...rank.roles, EVERYONE] };
        },
      } as unknown as RbacService,
      audit as unknown as ChapterAuditLogService,
      { notifyUser: notify } as unknown as NotificationService,
    );
  });

  const send = (roleId: string, userId: string = USER.president) =>
    service.sendCode(
      CHAPTER_ID,
      roleId,
      userId,
      ' Money@School.test ',
      undefined,
    );
  const confirm = (
    roleId: string,
    userId: string = USER.president,
    code = CODE,
  ) => service.confirm(CHAPTER_ID, roleId, userId, code);

  describe('who may change one', () => {
    it.each([
      ['Everyone', EVERYONE.id, USER.president, InvalidInputError],
      ['a role that is gone', 'role-gone', USER.president, NotFoundError],
      [
        'the President’s, to anyone but the President',
        ROLE.president,
        USER.vicePresident,
        NotAllowedError,
      ],
      [
        'a role at their own rank',
        ROLE.socialChair,
        USER.riskChair,
        NotAllowedError,
      ],
      ['a role above them', ROLE.treasurer, USER.riskChair, NotAllowedError],
      [
        'anything, to someone who left',
        ROLE.brother,
        'user-left',
        NotAllowedError,
      ],
    ])(
      'refuses %s, for a code and for a save',
      async (_, role, user, error) => {
        keep(role, 'old@school.test');
        await expect(send(role, user)).rejects.toThrow(error);
        await expect(confirm(role, user)).rejects.toThrow(error);
        await expect(service.remove(CHAPTER_ID, role, user)).rejects.toThrow(
          error,
        );
        expect(codes.startCode).not.toHaveBeenCalled();
        expect(kept.get(role)?.email).toBe('old@school.test');
        expect(audit.record).not.toHaveBeenCalled();
      },
    );

    it('refuses an address on a lower role that carries what they don’t hold, and lets them take one off', async () => {
      const role = ROLE.treasuryAssistant;
      keep(role, 'old@school.test');

      await expect(send(role, USER.riskChair)).rejects.toThrow(
        'You can only add an email to a role whose permissions you hold: billing:view.',
      );
      await expect(confirm(role, USER.riskChair)).rejects.toThrow(
        NotAllowedError,
      );
      expect(kept.get(role)?.email).toBe('old@school.test');

      await service.remove(CHAPTER_ID, role, USER.riskChair);
      expect(kept.size).toBe(0);
    });

    it('lets the President set their own role’s, and an officer one below theirs', async () => {
      await expect(send(ROLE.president)).resolves.toMatchObject({
        email: 'money@school.test',
      });
      await expect(send(ROLE.brother, USER.riskChair)).resolves.toBeDefined();
    });
  });

  describe('sendCode', () => {
    it('sends a code good for that role alone, and changes nothing yet', async () => {
      await send(ROLE.treasurer);

      expect(codes.startCode).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER.president,
          roleId: ROLE.treasurer,
          email: 'money@school.test',
        }),
      );
      expect(kept.size).toBe(0);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('asks for the chapter’s Drive first', async () => {
      connected = false;
      await expect(send(ROLE.treasurer)).rejects.toThrow(ConflictError);
      expect(codes.startCode).not.toHaveBeenCalled();
    });
  });

  describe('confirm', () => {
    it('keeps the address in place of the one before, and writes both down', async () => {
      keep(ROLE.treasurer, 'old@school.test');

      await expect(confirm(ROLE.treasurer)).resolves.toEqual({
        role_id: ROLE.treasurer,
        email: 'money@school.test',
        refused: false,
      });

      expect(codes.findLatestCode).toHaveBeenCalledWith(
        USER.president,
        ROLE.treasurer,
      );
      expect(kept.get(ROLE.treasurer)?.email).toBe('money@school.test');
      expect(audit.record).toHaveBeenCalledWith({
        chapterId: CHAPTER_ID,
        actorUserId: USER.president,
        action: 'role_email_set',
        targetType: 'role',
        targetId: ROLE.treasurer,
        diff: {
          role_name: 'Treasurer',
          email: { from: 'old@school.test', to: 'money@school.test' },
        },
      });
    });

    it('asks Google about the address again, whatever it said before', async () => {
      keep(ROLE.treasurer, 'money@school.test');
      refused = [
        { email: 'money@school.test', refused_at: '2027-01-01T00:00:00.000Z' },
      ];
      await expect(service.list(CHAPTER_ID)).resolves.toMatchObject({
        emails: [{ refused: true }],
      });

      await confirm(ROLE.treasurer);

      await expect(service.list(CHAPTER_ID)).resolves.toMatchObject({
        emails: [{ refused: false }],
      });
    });

    it('counts a wrong code, and keeps the address there was', async () => {
      keep(ROLE.treasurer, 'old@school.test');

      const error = await confirm(
        ROLE.treasurer,
        USER.president,
        '000000',
      ).catch((e: unknown) => e);

      expect((error as DomainError).getResponse()).toMatchObject({
        code: CONTACT_EMAIL_REFUSAL.wrongCode,
      });
      // The database counts the try against the code's limit.
      expect(confirmCode).toHaveBeenCalledWith({
        userId: USER.president,
        roleId: ROLE.treasurer,
        codeId: 'code-1',
        codeHash: hashSchoolCode('salt', '000000'),
        maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
        mailbox: 'money@school.test',
      });
      expect(kept.get(ROLE.treasurer)?.email).toBe('old@school.test');
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('refuses without a code for this role', async () => {
      codes.findLatestCode.mockResolvedValue(null);
      const error = await confirm(ROLE.treasurer).catch((e: unknown) => e);
      expect((error as DomainError).getResponse()).toMatchObject({
        code: CONTACT_EMAIL_REFUSAL.noCode,
      });
      expect(confirmCode).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('takes the address off and writes it down, once', async () => {
      keep(ROLE.treasurer, 'old@school.test');

      await service.remove(CHAPTER_ID, ROLE.treasurer, USER.president);
      await service.remove(CHAPTER_ID, ROLE.treasurer, USER.president);

      expect(kept.size).toBe(0);
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'role_email_removed',
          diff: {
            role_name: 'Treasurer',
            email: { from: 'old@school.test', to: null },
          },
        }),
      );
    });

    it('works after the Drive is gone', async () => {
      keep(ROLE.treasurer, 'old@school.test');
      connected = false;
      await service.remove(CHAPTER_ID, ROLE.treasurer, USER.president);
      expect(kept.size).toBe(0);
    });
  });

  describe('list', () => {
    it('offers emails once a Drive is connected, and keeps showing those there are', async () => {
      keep(ROLE.treasurer, 'money@school.test');
      const emails = [
        {
          role_id: ROLE.treasurer,
          email: 'money@school.test',
          refused: false,
        },
      ];
      await expect(service.list(CHAPTER_ID)).resolves.toEqual({
        offered: true,
        emails,
      });
      connected = false;
      await expect(service.list(CHAPTER_ID)).resolves.toEqual({
        offered: false,
        emails,
      });
    });

    it('matches what Google refused by mailbox, however it is written', async () => {
      keep(ROLE.treasurer, 'the.money@gmail.com');
      refused = [
        { email: 'themoney@gmail.com', refused_at: '2027-01-01T00:00:00.000Z' },
      ];
      await expect(service.list(CHAPTER_ID)).resolves.toMatchObject({
        emails: [{ refused: true }],
      });
    });
  });

  describe('tellNewHolder', () => {
    const tell = (before: string[], after: string[]) =>
      service.tellNewHolder(CHAPTER_ID, 'user-new', before, after);

    beforeEach(() => {
      keep(ROLE.president, 'president@school.test');
      keep(ROLE.treasurer, 'money@school.test');
    });

    it('tells someone to change the password on each email they now hold', async () => {
      await tell(
        [ROLE.brother],
        [ROLE.brother, ROLE.president, ROLE.socialChair],
      );

      expect(notify.mock.calls).toEqual([
        [
          'user-new',
          CHAPTER_ID,
          {
            title: 'You’re now President',
            body: 'Change president@school.test’s password',
            category: 'admin',
            data: { target: { screen: 'roles', roleId: ROLE.president } },
          },
        ],
      ]);
    });

    it('names no page for someone who can’t open the role’s', async () => {
      keep(ROLE.socialChair, 'social@school.test');

      await tell([ROLE.brother], [ROLE.brother, ROLE.socialChair]);

      expect(notify).toHaveBeenCalledWith(
        'user-new',
        CHAPTER_ID,
        expect.objectContaining({
          title: 'You’re now Social chair',
          data: { target: { screen: 'roles' } },
        }),
      );
    });

    it.each([
      [
        'for a role they held already',
        [ROLE.treasurer],
        [ROLE.treasurer, ROLE.brother],
      ],
      ['for a role they lost', [ROLE.treasurer], []],
      ['for a role with no email', [], [ROLE.socialChair]],
    ])('says nothing %s', async (_, before, after) => {
      await tell(before, after);
      expect(notify).not.toHaveBeenCalled();
    });

    it.each([
      ['the emails can’t be read', () => findEmails],
      ['the notice doesn’t go out', () => notify],
    ])('never fails the save when %s', async (_, broken) => {
      const error = jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => undefined);
      broken().mockRejectedValue(new Error('database away'));

      await expect(tell([], [ROLE.president])).resolves.toBeUndefined();

      expect(error).toHaveBeenCalled();
      expect(JSON.stringify(error.mock.calls)).not.toContain('@school.test');
    });
  });
});
