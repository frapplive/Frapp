import type { ConfigService } from '@nestjs/config';
import { SystemPermissions } from '#domain/constants/permissions';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { CouncilChapterRow } from '#domain/entities/council-chapter.entity';
import type {
  IAffiliationRepository,
  TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { AnalyticsService } from '../analytics.service';
import type { NotificationService } from '../notification.service';
import type { RbacService } from '../rbac.service';
import type { CouncilAskService } from './council-ask.service';
import { CouncilLinkNoticeService } from './council-link-notice.service';

const NOW = new Date('2026-12-26T18:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const claimed = (over: Partial<CouncilChapterRow> = {}): CouncilChapterRow => ({
  id: 'link',
  council_id: 'ifc',
  chapter_id: 'beta',
  status: 'proposed',
  proposed_by_side: 'council',
  proposed_by: 'jordan',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-20T18:00:00Z',
  sent_at: '2026-12-23T18:00:00Z',
  notice_due_at: null,
  notice_sent: 0,
  notice_attempts: 1,
  notice_in_app: false,
  chat_since: null,
  ...over,
});

const listings = new Map(
  [
    {
      id: 'ifc',
      name: 'Interfraternity Council',
      recruitment_model: 'open_bidding',
    },
    { id: 'beta', name: 'Beta Theta Omega', org_archetype: 'ifc' },
  ].map((row) => [row.id, row as unknown as TenantListing]),
);

function setup(row: CouncilChapterRow) {
  const repo = {
    claimNotices: jest.fn().mockResolvedValue([row]),
    markNoticeInApp: jest.fn().mockResolvedValue(undefined),
    settleNotice: jest.fn().mockResolvedValue(undefined),
  };
  const users = {
    findContactsByIds: jest.fn().mockResolvedValue([
      { id: 'morgan', email: 'morgan@example.com' },
      { id: 'casey', email: 'casey@example.com' },
    ]),
    findDisplayIdentitiesByIds: jest
      .fn()
      .mockResolvedValue([{ id: 'morgan', display_name: 'Morgan Ellis' }]),
  };
  const email = { sendCouncilAskEmail: jest.fn().mockResolvedValue(true) };
  const asks = {
    listingsOf: jest.fn().mockResolvedValue(listings),
    askersOf: jest.fn().mockResolvedValue(
      new Map([
        [
          'link',
          row.proposed_by_side === 'council'
            ? { name: 'Jordan Reyes', title: null, school_email: null }
            : {
                name: 'Morgan Ellis',
                title: 'President',
                school_email: 'morgan@northfield.edu',
              },
        ],
      ]),
    ),
  };
  const rbac = {
    findUserIdsWithPermissions: jest
      .fn()
      .mockResolvedValue(['morgan', 'casey', 'jordan']),
  };
  const notifications = {
    notifyMembers: jest
      .fn()
      .mockResolvedValue({ failedUserIds: [], insertedUserIds: ['morgan'] }),
  };
  const service = new CouncilLinkNoticeService(
    repo as unknown as IAffiliationRepository,
    users as unknown as IUserRepository,
    email as unknown as IEmailProvider,
    asks as unknown as CouncilAskService,
    rbac as unknown as RbacService,
    notifications as unknown as NotificationService,
    {
      trackForChapter: jest.fn().mockResolvedValue(undefined),
    } as unknown as AnalyticsService,
    { get: () => 'https://app.example.com' } as unknown as ConfigService,
  );
  return { service, repo, users, email, rbac, notifications };
}

describe('CouncilLinkNoticeService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  it('tells every officer who can answer an invite, in the app and by email', async () => {
    const { service, repo, rbac, email, notifications } = setup(claimed());
    await service.tell('link');
    expect(repo.claimNotices).toHaveBeenCalledWith(1, 'link');
    expect(rbac.findUserIdsWithPermissions).toHaveBeenCalledWith('beta', [
      SystemPermissions.CHAPTER_CONFIG_MANAGE,
    ]);
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      'beta',
      ['morgan', 'casey', 'jordan'],
      expect.objectContaining({
        title: 'Interfraternity Council invited Beta Theta Omega',
        body: 'Invited by Jordan Reyes',
        data: { target: { screen: 'council_link' } },
      }),
    );
    expect(
      email.sendCouncilAskEmail.mock.calls.map(
        ([params]: [{ to: string }]) => params.to,
      ),
    ).toEqual(['morgan@example.com', 'casey@example.com']);
    expect(email.sendCouncilAskEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        answerUrl: 'https://app.example.com/?space=beta',
      }),
    );
    expect(repo.settleNotice).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'link' }),
      new Date(NOW.getTime() + 3 * DAY),
    );
  });

  it("tells the council's officers about a request, with who asked", async () => {
    const { service, rbac, email, notifications } = setup(
      claimed({ proposed_by_side: 'chapter', proposed_by: 'morgan' }),
    );
    await service.tell('link');
    expect(rbac.findUserIdsWithPermissions).toHaveBeenCalledWith('ifc', [
      SystemPermissions.COUNCIL_CHAPTERS_MANAGE,
    ]);
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      'ifc',
      expect.any(Array),
      expect.objectContaining({
        title: 'Beta Theta Omega asks to join Interfraternity Council',
        body: 'Morgan Ellis, President',
        data: { target: { screen: 'council_chapters' } },
      }),
    );
    expect(email.sendCouncilAskEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        answerUrl: 'https://app.example.com/?space=ifc',
      }),
    );
  });

  it.each([
    [1, new Date(NOW.getTime() + 7 * DAY)],
    [2, null],
  ])(
    'reminds after %i telling, and stops after the third',
    async (notice_sent, next) => {
      const { service, repo, notifications, email } = setup(
        claimed({ notice_sent }),
      );
      expect(await service.sendDue()).toEqual({ sent: 1, failed: 0 });
      expect(notifications.notifyMembers).toHaveBeenCalledWith(
        'beta',
        expect.any(Array),
        expect.objectContaining({
          title: 'Interfraternity Council is waiting on Beta Theta Omega',
          body: 'Invited December 23',
        }),
      );
      expect(email.sendCouncilAskEmail).toHaveBeenCalledWith(
        expect.objectContaining({ reminder: true, day: 'December 23' }),
      );
      expect(repo.settleNotice).toHaveBeenCalledWith(expect.anything(), next);
    },
  );

  it('leaves it owed when no email went, and a retry sends the emails alone', async () => {
    const first = setup(claimed());
    first.email.sendCouncilAskEmail.mockResolvedValue(false);
    expect(await first.service.sendDue()).toEqual({ sent: 0, failed: 1 });
    expect(first.repo.settleNotice).not.toHaveBeenCalled();
    expect(first.repo.markNoticeInApp).toHaveBeenCalled();

    const retry = setup(claimed({ notice_attempts: 2, notice_in_app: true }));
    await retry.service.sendDue();
    expect(retry.notifications.notifyMembers).not.toHaveBeenCalled();
    expect(retry.email.sendCouncilAskEmail).toHaveBeenCalledTimes(2);
  });

  it('starts over when the notification reached nobody', async () => {
    const { service, repo, notifications, email } = setup(claimed());
    notifications.notifyMembers.mockResolvedValue({
      failedUserIds: ['morgan', 'casey', 'jordan'],
      insertedUserIds: [],
    });
    expect(await service.sendDue()).toEqual({ sent: 0, failed: 1 });
    expect(repo.markNoticeInApp).not.toHaveBeenCalled();
    expect(email.sendCouncilAskEmail).not.toHaveBeenCalled();
    expect(repo.settleNotice).not.toHaveBeenCalled();
  });

  it('tries an officer whose email failed once more, and nobody else', async () => {
    const { service, repo, email } = setup(claimed());
    email.sendCouncilAskEmail
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    expect(await service.sendDue()).toEqual({ sent: 1, failed: 0 });
    expect(
      email.sendCouncilAskEmail.mock.calls.map(
        ([params]: [{ to: string }]) => params.to,
      ),
    ).toEqual(['morgan@example.com', 'casey@example.com', 'casey@example.com']);
    expect(repo.settleNotice).toHaveBeenCalledTimes(1);
  });

  it('writes to no address that only looks like one', async () => {
    const { service, users, email, repo } = setup(claimed());
    users.findContactsByIds.mockResolvedValue([
      { id: 'morgan', email: 'abc@privaterelay.appleid.com' },
      { id: 'casey', email: '' },
    ]);
    await service.tell('link');
    expect(email.sendCouncilAskEmail).not.toHaveBeenCalled();
    expect(repo.settleNotice).toHaveBeenCalled();
  });

  it('tells whoever asked the answer, in the app alone', async () => {
    const { service, repo, notifications, email } = setup(
      claimed({ status: 'accepted', decided_by: 'morgan' }),
    );
    await service.tell('link');
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      'ifc',
      ['jordan'],
      expect.objectContaining({
        title: 'Beta Theta Omega joined Interfraternity Council',
        body: 'Accepted by Morgan Ellis',
      }),
    );
    expect(email.sendCouncilAskEmail).not.toHaveBeenCalled();
    expect(repo.settleNotice).toHaveBeenCalledWith(expect.anything(), null);
  });

  it("doesn't tell an asker who can no longer act for their side", async () => {
    const { service, rbac, repo, notifications } = setup(
      claimed({ status: 'declined', decided_by: 'morgan' }),
    );
    rbac.findUserIdsWithPermissions.mockResolvedValue(['someone-else']);
    await service.tell('link');
    expect(notifications.notifyMembers).not.toHaveBeenCalled();
    expect(repo.settleNotice).toHaveBeenCalledWith(expect.anything(), null);
  });

  it('never fails the step it follows', async () => {
    const { service, repo } = setup(claimed());
    repo.claimNotices.mockRejectedValue(new Error('down'));
    await expect(service.tell('link')).resolves.toBeUndefined();
  });
});
