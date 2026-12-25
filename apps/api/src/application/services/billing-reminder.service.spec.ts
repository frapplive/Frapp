import type { ConfigService } from '@nestjs/config';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IBillingReminderRepository } from '#domain/repositories/billing-reminder.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  chapterFixture,
  memberFixture,
  roleFixture,
} from '#test/helpers/entity-fixtures';
import type { AnalyticsService } from './analytics.service';
import { BillingReminderService } from './billing-reminder.service';
import type { NotificationService } from './notification.service';

const TWO_WEEKS_BEFORE = new Date('2027-08-18T15:00:00.000Z');
const ONE_WEEK_BEFORE = new Date('2027-08-25T15:00:00.000Z');

const chapter = chapterFixture({
  name: 'Northfield',
  subscription_status: 'active',
  subscription_id: 'sub_1',
  billing_start: 'founding',
  first_charge_pending: true,
  card_on_file: false,
  current_period_end: '2027-09-01T10:00:00.000Z',
});

const role = (id: string, system_key: string | null, tier_id: string | null) =>
  roleFixture({ id, name: id, system_key, tier_id });
const holder = (user_id: string, ...role_ids: string[]) =>
  memberFixture({ id: `m-${user_id}`, user_id, role_ids });

function setup() {
  const claimed = new Set<string>();
  const key = (id: string, r: { kind: string; due_on: string }) =>
    `${id} ${r.kind} ${r.due_on}`;
  const claim = jest.fn((id: string, r: { kind: string; due_on: string }) => {
    if (claimed.has(key(id, r))) return Promise.resolve(false);
    claimed.add(key(id, r));
    return Promise.resolve(true);
  });
  const release = jest.fn((id: string, r: { kind: string; due_on: string }) => {
    claimed.delete(key(id, r));
    return Promise.resolve();
  });
  const findBilled = jest.fn().mockResolvedValue([chapter]);
  const findByChapter = jest
    .fn()
    .mockResolvedValue([
      holder('dana', 'president'),
      holder('lee', 'treasurer'),
      holder('sam', 'social-chair'),
      holder('kit', 'member'),
    ]);
  const sendBillingReminderEmail = jest.fn().mockResolvedValue(true);
  const notifyMembers = jest.fn().mockResolvedValue(undefined);
  const trackForChapter = jest.fn().mockResolvedValue(undefined);
  const findRoles = jest
    .fn()
    .mockResolvedValue([
      role('president', 'PRESIDENT', 'exec'),
      role('treasurer', 'TREASURER', 'exec'),
      role('social-chair', null, 'exec'),
      role('member', 'MEMBER', null),
    ]);
  const service = new BillingReminderService(
    { findBilled } as unknown as IChapterRepository,
    { claim, release },
    { findByChapter: findRoles } as unknown as IRoleRepository,
    { findByChapter } as unknown as IMemberRepository,
    {
      findContactsByIds: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((id) => ({ id, email: `${id}@example.com` }))),
      ),
      findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((id) => ({ id, display_name: id }))),
      ),
    } as unknown as IUserRepository,
    { sendBillingReminderEmail } as unknown as IEmailProvider,
    { notifyMembers } as unknown as NotificationService,
    { trackForChapter } as unknown as AnalyticsService,
    { get: () => 'https://app.example.com' } as unknown as ConfigService,
  );
  return {
    service,
    findBilled,
    findByChapter,
    findRoles,
    release,
    sendBillingReminderEmail,
    notifyMembers,
    trackForChapter,
    emailed: () =>
      sendBillingReminderEmail.mock.calls.map(([sent]) => sent.to as string),
  };
}

describe('BillingReminderService', () => {
  it('tells the president and the treasurer, once', async () => {
    const built = setup();
    expect(await built.service.sendDue(TWO_WEEKS_BEFORE)).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(built.emailed()).toEqual(['dana@example.com', 'lee@example.com']);
    expect(built.sendBillingReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        billingUrl: expect.stringMatching(
          new RegExp(`^https://app\\.example\\.com/.+[?&]space=${chapter.id}`),
        ) as string,
      }),
    );
    expect(built.notifyMembers).toHaveBeenCalledWith(
      chapter.id,
      ['dana', 'lee'],
      expect.objectContaining({ category: 'billing', priority: 'NORMAL' }),
    );
    expect(built.trackForChapter).toHaveBeenCalledWith(
      'billing-reminder-sent',
      chapter.id,
      { of: 'free_ending', sent: true, officers: 2, emailed: 2 },
    );

    // The next hour, and another replica.
    expect(await built.service.sendDue(TWO_WEEKS_BEFORE)).toEqual({
      sent: 0,
      failed: 0,
    });
    expect(built.emailed()).toHaveLength(2);
  });

  it("adds everyone in the president's tier with a week left", async () => {
    const built = setup();
    await built.service.sendFor(chapter, ONE_WEEK_BEFORE);
    expect(built.emailed()).toEqual([
      'dana@example.com',
      'lee@example.com',
      'sam@example.com',
    ]);
  });

  it('tries again when no email went, and pushes nothing meanwhile', async () => {
    const built = setup();
    built.sendBillingReminderEmail.mockResolvedValue(false);
    expect(await built.service.sendFor(chapter, TWO_WEEKS_BEFORE)).toBe(
      'failed',
    );
    expect(built.notifyMembers).not.toHaveBeenCalled();

    built.sendBillingReminderEmail.mockResolvedValue(true);
    expect(await built.service.sendFor(chapter, TWO_WEEKS_BEFORE)).toBe('sent');
  });

  it('counts as sent when only the push failed', async () => {
    const built = setup();
    built.notifyMembers.mockRejectedValue(new Error('push down'));
    expect(await built.service.sendFor(chapter, TWO_WEEKS_BEFORE)).toBe('sent');
    expect(built.release).not.toHaveBeenCalled();
  });

  it('goes on to the next chapter after one with nobody to tell', async () => {
    const built = setup();
    built.findBilled.mockResolvedValue([chapter, { ...chapter, id: 'ch-2' }]);
    built.findByChapter.mockResolvedValueOnce([]);
    expect(await built.service.sendDue(TWO_WEEKS_BEFORE)).toEqual({
      sent: 1,
      failed: 1,
    });
  });

  it('names the treasurer as the contact, or the president without one', async () => {
    const built = setup();
    expect(await built.service.contactOf('ch-1')).toEqual({
      user_id: 'lee',
      name: 'lee',
      role: 'treasurer',
    });
    built.findByChapter.mockResolvedValue([holder('dana', 'president')]);
    expect((await built.service.contactOf('ch-1'))?.user_id).toBe('dana');
    built.findByChapter.mockResolvedValue([]);
    expect(await built.service.contactOf('ch-1')).toBeNull();
  });

  // A council's treasurer is a role with no key of its own.
  it("finds a council's treasurer by the permission they hold", async () => {
    const built = setup();
    built.findRoles.mockResolvedValue([
      role('admin', 'PRESIDENT', null),
      { ...role('finance', null, null), permissions: ['billing:manage'] },
      role('delegate', null, null),
    ]);
    built.findByChapter.mockResolvedValue([
      holder('dana', 'admin'),
      holder('lee', 'finance'),
      holder('kit', 'delegate'),
    ]);
    expect((await built.service.contactOf('ch-1'))?.user_id).toBe('lee');
    await built.service.sendFor(chapter, TWO_WEEKS_BEFORE);
    expect(built.emailed()).toEqual(['dana@example.com', 'lee@example.com']);
  });
});
