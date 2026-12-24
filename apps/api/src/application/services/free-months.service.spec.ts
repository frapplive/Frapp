import type { ConfigService } from '@nestjs/config';
import type { SubscriptionWebhookObject } from '#domain/adapters/billing.interface';
import type { PlanCredit } from '#domain/repositories/plan-credit.repository.interface';
import { chapterFixture } from '#test/helpers/entity-fixtures';
import { FreeMonthsService } from './free-months.service';

const seconds = (iso: string) => Date.parse(iso) / 1000;
const NOW = new Date('2027-11-10T16:00:00.000Z');

const credit = (overrides: Partial<PlanCredit> = {}): PlanCredit => ({
  id: 'credit-1',
  chapter_id: 'ch-1',
  months: 2,
  reason: 'brought',
  other_chapter_id: 'ch-2',
  created_at: '2027-11-10T15:00:00.000Z',
  applied_at: null,
  active_through: null,
  ...overrides,
});

const subscription = (
  overrides: Partial<SubscriptionWebhookObject> = {},
  periodEnd = '2027-12-01T11:00:00.000Z',
): SubscriptionWebhookObject => ({
  id: 'sub_1',
  status: 'active',
  customer: { id: 'cus_1' },
  metadata: {},
  items: {
    data: [
      {
        current_period_end: seconds(periodEnd),
        price: { recurring: { interval: 'month' } },
      },
    ],
  },
  ...overrides,
});

describe('FreeMonthsService', () => {
  const chapter = chapterFixture({
    id: 'ch-1',
    name: 'Alpha',
    subscription_id: 'sub_1',
    stripe_customer_id: 'cus_1',
    billing_start: 'founding',
  });
  const other = chapterFixture({
    id: 'ch-2',
    name: 'Beta',
    subscription_id: 'sub_9',
    stripe_customer_id: 'cus_9',
  });
  const provider = {
    getSubscription: jest.fn(),
    addFreeMonths: jest.fn(),
    findRestarted: jest.fn(),
    restartSubscription: jest.fn(),
    retireSubscription: jest.fn(),
  };
  const chapters = {
    findById: jest.fn(),
    findByIds: jest.fn(),
    replaceSubscriptionId: jest.fn(),
  };
  const credits = {
    settleReferrals: jest.fn(),
    findUnapplied: jest.fn(),
    findUntold: jest.fn(),
    claim: jest.fn(),
    release: jest.fn(),
    markApplied: jest.fn(),
    claimTelling: jest.fn(),
    releaseTelling: jest.fn(),
    findByChapter: jest.fn(),
    findReferralsFrom: jest.fn(),
  };
  const slugs = { findCurrentByChapterIds: jest.fn() };
  const billing = {
    startSubscription: jest.fn(),
    storeSubscription: jest.fn(),
  };
  const reminders = { pushOfficers: jest.fn() };
  const analytics = { trackForChapter: jest.fn() };
  let service: FreeMonthsService;

  beforeEach(() => {
    jest.resetAllMocks();
    // Made up; the real ones are private.
    process.env.FREE_MONTHS_RULE = '3,4,6';
    chapters.findById.mockImplementation((id: string) =>
      Promise.resolve(id === 'ch-1' ? chapter : other),
    );
    chapters.replaceSubscriptionId.mockResolvedValue(chapter);
    billing.startSubscription.mockImplementation((from) =>
      Promise.resolve(from),
    );
    provider.getSubscription.mockResolvedValue(subscription());
    provider.addFreeMonths.mockImplementation((live, { until }) =>
      Promise.resolve(
        subscription({ ...live, items: undefined }, until.toISOString()),
      ).then((after) => ({
        ...after,
        items: subscription({}, until.toISOString()).items,
      })),
    );
    credits.findUnapplied.mockResolvedValue([credit()]);
    credits.findUntold.mockResolvedValue([]);
    credits.claim.mockResolvedValue(true);
    credits.claimTelling.mockResolvedValue(true);
    service = new FreeMonthsService(
      provider as never,
      chapters as never,
      credits as never,
      slugs as never,
      billing as never,
      reminders as never,
      analytics as never,
      {
        get: (key: string) =>
          key === 'APP_URL' ? 'https://app.example.com' : undefined,
      } as unknown as ConfigService,
    );
  });
  afterEach(() => delete process.env.FREE_MONTHS_RULE);

  it('moves the date of a chapter that pays two months on', async () => {
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 1, failed: 0 });
    expect(credits.settleReferrals).toHaveBeenCalledWith(
      { members: 3, weeks: 4, yearly: 6 },
      2,
    );
    expect(provider.addFreeMonths).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub_1' }),
      { creditId: 'credit-1', until: new Date('2028-02-01T11:00:00.000Z') },
    );
    expect(billing.storeSubscription).toHaveBeenCalledTimes(1);
    expect(credits.markApplied).toHaveBeenCalledWith('credit-1', '2028-01-31');
    expect(provider.restartSubscription).not.toHaveBeenCalled();
  });

  it('gives nobody anything new while the rule is unset', async () => {
    delete process.env.FREE_MONTHS_RULE;
    credits.findUnapplied.mockResolvedValue([]);
    await service.sweep(NOW);
    expect(credits.settleReferrals).not.toHaveBeenCalled();
  });

  it.each([
    ['paused', false],
    ['past_due', false],
    ['canceled', true],
  ])(
    'opens a new subscription for one that is %s, then retires the old one',
    async (status, endsThen) => {
      provider.getSubscription.mockResolvedValue(subscription({ status }));
      const fresh = subscription(
        {
          id: 'sub_2',
          status: 'trialing',
          metadata: { last_credit: 'credit-1', replaces: 'sub_1' },
        },
        '2028-01-10T16:00:00.000Z',
      );
      provider.restartSubscription.mockResolvedValue(fresh);

      await expect(service.sweep(NOW)).resolves.toEqual({
        given: 1,
        failed: 0,
      });
      expect(provider.restartSubscription).toHaveBeenCalledWith(
        expect.objectContaining({
          until: new Date('2028-01-10T16:00:00.000Z'),
          interval: 'month',
          endsThen,
          replaces: 'sub_1',
        }),
      );
      expect(chapters.replaceSubscriptionId).toHaveBeenCalledWith(
        'ch-1',
        'sub_2',
        'sub_1',
      );
      // The old one goes last, so its end is never taken for the chapter's.
      expect(
        chapters.replaceSubscriptionId.mock.invocationCallOrder[0],
      ).toBeLessThan(provider.retireSubscription.mock.invocationCallOrder[0]);
      expect(provider.retireSubscription).toHaveBeenCalledWith('sub_1');
      expect(credits.markApplied).toHaveBeenCalledWith(
        'credit-1',
        '2028-01-09',
      );
    },
  );

  it('ends the new one a stopped try opened, once the old one is paid again', async () => {
    provider.findRestarted.mockResolvedValue('sub_2');
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 1, failed: 0 });
    expect(provider.findRestarted).toHaveBeenCalledWith('cus_1', 'credit-1');
    expect(provider.retireSubscription.mock.calls).toEqual([['sub_2']]);
    expect(provider.addFreeMonths).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub_1' }),
      expect.anything(),
    );
  });

  it('keeps a cancel that was waiting behind a declined card', async () => {
    provider.getSubscription.mockResolvedValue(
      subscription({ status: 'past_due', cancel_at_period_end: true }),
    );
    provider.restartSubscription.mockResolvedValue(
      subscription({ id: 'sub_2', status: 'trialing' }),
    );
    await service.sweep(NOW);
    expect(provider.restartSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ endsThen: true }),
    );
  });

  it('finishes a try that stopped halfway without adding the months again', async () => {
    provider.getSubscription.mockResolvedValue(
      subscription(
        {
          id: 'sub_2',
          status: 'trialing',
          metadata: { last_credit: 'credit-1', replaces: 'sub_1' },
        },
        '2028-01-10T16:00:00.000Z',
      ),
    );
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 1, failed: 0 });
    expect(provider.addFreeMonths).not.toHaveBeenCalled();
    expect(provider.restartSubscription).not.toHaveBeenCalled();
    expect(provider.retireSubscription).toHaveBeenCalledWith('sub_1');
    expect(credits.markApplied).toHaveBeenCalledWith('credit-1', '2028-01-09');
  });

  it("waits when the date is further out than Stripe takes, and doesn't fail", async () => {
    provider.getSubscription.mockResolvedValue(
      subscription({}, '2029-10-20T11:00:00.000Z'),
    );
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 0, failed: 0 });
    expect(provider.addFreeMonths).not.toHaveBeenCalled();
    expect(credits.release).toHaveBeenCalledWith('credit-1');
    expect(credits.markApplied).not.toHaveBeenCalled();
  });

  it('gives a chapter one at a time, and carries on past one that fails', async () => {
    credits.findUnapplied.mockResolvedValue([
      credit(),
      credit({ id: 'credit-2' }),
      credit({ id: 'credit-3', chapter_id: 'ch-3' }),
    ]);
    provider.addFreeMonths.mockRejectedValueOnce(new Error('Stripe is down'));
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 1, failed: 1 });
    expect(credits.claim.mock.calls).toEqual([['credit-1'], ['credit-3']]);
    expect(credits.release.mock.calls).toEqual([['credit-1']]);
  });

  it('leaves one another replica holds', async () => {
    credits.claim.mockResolvedValue(false);
    await expect(service.sweep(NOW)).resolves.toEqual({ given: 0, failed: 0 });
    expect(provider.getSubscription).not.toHaveBeenCalled();
    expect(credits.release).not.toHaveBeenCalled();
  });

  it('tells each side in its own words, and again only if that failed', async () => {
    credits.findUnapplied.mockResolvedValue([]);
    credits.findUntold.mockResolvedValue([
      credit(),
      credit({ id: 'credit-2', reason: 'was_brought' }),
    ]);
    reminders.pushOfficers.mockRejectedValueOnce(new Error('push is down'));
    await service.sweep(NOW);
    expect(reminders.pushOfficers.mock.calls).toEqual([
      [
        'ch-1',
        { title: 'You got 2 free months', body: 'Beta is up and running.' },
      ],
      [
        'ch-1',
        { title: 'You got 2 free months', body: 'Beta brought you in.' },
      ],
    ]);
    expect(credits.releaseTelling.mock.calls).toEqual([['credit-1']]);
  });

  it('lists who the chapter brought in and what it got, and no rule', async () => {
    slugs.findCurrentByChapterIds.mockResolvedValue([
      { chapter_id: 'ch-1', slug: 'alpha' },
    ]);
    credits.findReferralsFrom.mockResolvedValue([
      { new_chapter_id: 'ch-3', created_at: '', earned_at: null },
      { new_chapter_id: 'ch-2', created_at: '', earned_at: '2027-11-10' },
    ]);
    credits.findByChapter.mockResolvedValue([
      credit({ applied_at: '2027-11-10', active_through: '2028-01-31' }),
    ]);
    chapters.findByIds.mockResolvedValue([
      other,
      chapterFixture({ id: 'ch-3', name: 'Gamma' }),
    ]);
    await expect(service.list('ch-1')).resolves.toEqual({
      link: 'https://app.example.com/from/alpha',
      brought: [
        {
          chapter_id: 'ch-3',
          name: 'Gamma',
          up_and_running: false,
        },
        { chapter_id: 'ch-2', name: 'Beta', up_and_running: true },
      ],
      credits: [
        {
          id: 'credit-1',
          reason: 'brought',
          other_chapter_id: 'ch-2',
          chapter: 'Beta',
          months: 2,
        },
      ],
    });

    chapters.findById.mockResolvedValue({ ...chapter, billing_start: 'on_us' });
    expect((await service.list('ch-1')).link).toBeNull();
  });
});
