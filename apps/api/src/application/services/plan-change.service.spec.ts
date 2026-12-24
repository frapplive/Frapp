import type { SubscriptionWebhookObject } from '#domain/adapters/billing.interface';
import { InvalidInputError } from '#domain/errors/domain-error';
import { chapterFixture } from '#test/helpers/entity-fixtures';
import { PlanChangeService } from './plan-change.service';

const seconds = (iso: string) => Date.parse(iso) / 1000;
const JUNE_1 = '2028-06-01T10:00:00.000Z';
const AUGUST_1 = '2028-08-01T10:00:00.000Z';

/** A chapter that pays $39 on the first of each month, as Stripe has it. */
const subscription = (
  overrides: Partial<SubscriptionWebhookObject> = {},
  periodEnd = JUNE_1,
): SubscriptionWebhookObject => ({
  id: 'sub_1',
  status: 'active',
  customer: { id: 'cus_1', invoice_settings: { default_payment_method: 'pm' } },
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

const onSummer = subscription(
  {
    status: 'trialing',
    start_date: 1,
    trial_start: 2,
    metadata: { summer_off_from: String(seconds(JUNE_1)) },
  },
  AUGUST_1,
);

describe('PlanChangeService', () => {
  const chapter = chapterFixture({ id: 'ch-1', subscription_id: 'sub_1' });
  const after = subscription({ metadata: { changed: 'yes' } });
  const provider = {
    getSubscription: jest.fn(),
    takeHalfOff: jest.fn(),
    setSummerOff: jest.fn(),
    cancelSubscription: jest.fn(),
    keepSubscription: jest.fn(),
  };
  const chapters = { findById: jest.fn() };
  const cancellations = {
    record: jest.fn(),
    findUnsent: jest.fn(),
    claimEmail: jest.fn(),
    releaseEmail: jest.fn(),
  };
  const email = { sendPlanCanceledEmail: jest.fn() };
  const billing = {
    getChapterBillingStatus: jest.fn(),
    storeSubscription: jest.fn(),
    statusOf: jest.fn(({ status }: SubscriptionWebhookObject) =>
      status === 'trialing' ? 'active' : status,
    ),
    stripeUnavailable: jest.fn(() => new Error('Stripe is unavailable')),
  };
  let service: PlanChangeService;

  const on = (day: string, live: SubscriptionWebhookObject | null) => {
    jest.setSystemTime(new Date(`${day}T16:00:00.000Z`));
    provider.getSubscription.mockResolvedValue(live);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    chapters.findById.mockResolvedValue(chapter);
    for (const change of [
      provider.takeHalfOff,
      provider.setSummerOff,
      provider.cancelSubscription,
      provider.keepSubscription,
    ]) {
      change.mockResolvedValue(after);
    }
    billing.getChapterBillingStatus.mockResolvedValue('the plan now');
    cancellations.record.mockImplementation((said) =>
      Promise.resolve({ id: 'c-1', ...said }),
    );
    cancellations.claimEmail.mockResolvedValue(true);
    email.sendPlanCanceledEmail.mockResolvedValue(true);
    service = new PlanChangeService(
      provider as never,
      chapters as never,
      cancellations,
      email as never,
      billing as never,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('cancel', () => {
    it.each([
      [
        'at the end of what is paid',
        '2028-05-10',
        subscription(),
        'period_end',
      ],
      [
        'when May runs out, for one that took the summer off',
        '2028-05-10',
        onSummer,
        { paidThrough: new Date(JUNE_1) },
      ],
      ['at once during the summer off', '2028-07-10', onSummer, 'now'],
      [
        'at once for one that owes',
        '2028-05-10',
        subscription({ status: 'past_due' }),
        'now',
      ],
    ])('ends the plan %s', async (_name, day, live, at) => {
      on(day, live);

      expect(await service.cancel('ch-1', { reason: 'not_using' })).toBe(
        'the plan now',
      );
      expect(provider.cancelSubscription).toHaveBeenCalledWith(live, {
        at,
        reason: 'not_using',
      });
      expect(billing.storeSubscription).toHaveBeenCalledWith(
        chapter,
        after,
        expect.any(String),
      );
      expect(cancellations.record).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        reason: 'not_using',
        comment: null,
        offer_taken: null,
      });
      expect(email.sendPlanCanceledEmail).not.toHaveBeenCalled();
    });

    it('leaves one already canceled as it is', async () => {
      on('2028-05-10', subscription({ cancel_at_period_end: true }));

      await service.cancel('ch-1');
      expect(provider.cancelSubscription).not.toHaveBeenCalled();
      expect(cancellations.record).not.toHaveBeenCalled();
    });

    it('emails the team what is missing', async () => {
      on('2028-05-10', subscription());

      await service.cancel('ch-1', {
        reason: 'missing_something',
        comment: ' A budget ',
      });
      expect(email.sendPlanCanceledEmail).toHaveBeenCalledWith({
        chapterName: chapter.name,
        comment: 'A budget',
        stayed: false,
      });
    });

    it('keeps the reason when the canceled plan could not be stored', async () => {
      on('2028-05-10', subscription());
      billing.storeSubscription.mockRejectedValueOnce(new Error('database'));

      await expect(
        service.cancel('ch-1', { reason: 'missing_something' }),
      ).rejects.toThrow();
      expect(cancellations.record).toHaveBeenCalled();
      expect(email.sendPlanCanceledEmail).toHaveBeenCalled();
    });

    it('is still canceled when the reason or the email fails', async () => {
      on('2028-05-10', subscription());
      email.sendPlanCanceledEmail.mockResolvedValueOnce(false);
      const said = { reason: 'missing_something' as const };

      expect(await service.cancel('ch-1', said)).toBe('the plan now');
      expect(cancellations.releaseEmail).toHaveBeenCalledWith('c-1');
      cancellations.record.mockRejectedValueOnce(new Error('database down'));
      expect(await service.cancel('ch-1', said)).toBe('the plan now');
    });
  });

  it('keeps a plan that was canceled, and only that', async () => {
    const canceled = subscription({ cancel_at_period_end: true });
    on('2028-05-10', canceled);
    await service.keep('ch-1');
    expect(provider.keepSubscription).toHaveBeenCalledWith(canceled);

    provider.keepSubscription.mockClear();
    on('2028-05-10', subscription());
    await service.keep('ch-1');
    expect(provider.keepSubscription).not.toHaveBeenCalled();
  });

  describe('half off', () => {
    const october = subscription({}, '2027-11-01T10:00:00.000Z');

    it('is taken once', async () => {
      on('2027-10-10', october);
      await service.takeOffer('ch-1', 'half_off');
      expect(provider.takeHalfOff).toHaveBeenCalledTimes(1);

      // A second press finds it taken.
      on('2027-10-10', {
        ...october,
        discounts: ['di_1'],
        metadata: { half_off_at: String(seconds('2027-10-10T16:00:00.000Z')) },
      });
      await service.takeOffer('ch-1', 'half_off');
      expect(provider.takeHalfOff).toHaveBeenCalledTimes(1);
      expect(cancellations.record).not.toHaveBeenCalled();
    });

    it('tells the team what was missing when it was taken in place of canceling', async () => {
      on('2027-10-10', october);
      await service.takeOffer('ch-1', 'half_off', {
        reason: 'missing_something',
        comment: 'A budget',
      });
      expect(cancellations.record).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        reason: 'missing_something',
        comment: 'A budget',
        offer_taken: 'half_off',
      });
      expect(email.sendPlanCanceledEmail).toHaveBeenCalledWith(
        expect.objectContaining({ stayed: true }),
      );
    });

    it('can be taken a year later, whatever discount is there then', async () => {
      on('2028-10-20', {
        ...subscription({}, '2028-11-01T10:00:00.000Z'),
        discounts: ['di_2'],
        metadata: { half_off_at: String(seconds('2027-10-10T16:00:00.000Z')) },
      });
      await service.takeOffer('ch-1', 'half_off');
      expect(provider.takeHalfOff).toHaveBeenCalledTimes(1);
    });

    it('is refused to one that had it this year, on an earlier plan too', async () => {
      chapters.findById.mockResolvedValue({
        ...chapter,
        half_off_at: '2027-03-01T12:00:00.000Z',
      });
      on('2027-10-10', october);
      await expect(service.takeOffer('ch-1', 'half_off')).rejects.toThrow(
        InvalidInputError,
      );
      expect(provider.takeHalfOff).not.toHaveBeenCalled();
    });
  });

  describe('summer off', () => {
    it('moves the next charge to August 1', async () => {
      const live = subscription();
      on('2028-05-10', live);
      await service.takeOffer('ch-1', 'summer_off');
      expect(provider.setSummerOff).toHaveBeenCalledWith(live, {
        from: new Date(JUNE_1),
        until: new Date(AUGUST_1),
      });
    });

    it('is refused in October', async () => {
      on('2027-10-10', subscription({}, '2027-11-01T10:00:00.000Z'));
      await expect(service.takeOffer('ch-1', 'summer_off')).rejects.toThrow(
        InvalidInputError,
      );
    });

    it('goes back to June 1 when given up before it begins', async () => {
      on('2028-05-10', onSummer);
      await service.endSummerOff('ch-1', false);
      expect(provider.setSummerOff).toHaveBeenCalledWith(onSummer, {
        giveUp: new Date(JUNE_1),
      });
    });

    it('keeps free months given during it when given up before it begins', async () => {
      const given = {
        ...onSummer,
        items: subscription({}, '2028-10-01T10:00:00.000Z').items,
      };
      on('2028-05-10', given);
      await service.endSummerOff('ch-1', false);
      expect(provider.setSummerOff).toHaveBeenCalledWith(given, {
        giveUp: new Date('2028-08-01T10:00:00.000Z'),
      });
    });

    it('keeps free months given during it when canceled', async () => {
      on('2028-06-10', {
        ...onSummer,
        items: subscription({}, '2028-10-01T10:00:00.000Z').items,
      });
      await service.cancel('ch-1');
      const [, { at }] = provider.cancelSubscription.mock.calls[0];
      expect((at as { paidThrough: Date }).paidThrough.toISOString()).toMatch(
        /^2028-08-10/,
      );
    });

    it('is over for a chapter that went yearly during it', async () => {
      const [item] = onSummer.items!.data;
      on('2028-06-10', {
        ...onSummer,
        items: {
          data: [{ ...item, price: { recurring: { interval: 'year' } } }],
        },
      });
      await service.cancel('ch-1');
      expect(provider.cancelSubscription).toHaveBeenCalledWith(
        expect.anything(),
        { at: 'period_end', reason: undefined },
      );
    });

    it('uses free months first on coming back, and charges nothing', async () => {
      const given = {
        ...onSummer,
        items: subscription({}, '2028-10-01T10:00:00.000Z').items,
      };
      on('2028-06-10', given);
      await service.endSummerOff('ch-1', false);
      const [, { giveUp }] = provider.setSummerOff.mock.calls[0];
      expect((giveUp as Date).toISOString()).toMatch(/^2028-08-10/);
    });

    it('charges a card today only when told to', async () => {
      on('2028-06-10', onSummer);
      await expect(service.endSummerOff('ch-1', false)).rejects.toThrow(
        InvalidInputError,
      );
      expect(provider.setSummerOff).not.toHaveBeenCalled();
      await service.endSummerOff('ch-1', true);
      expect(provider.setSummerOff).toHaveBeenCalledWith(onSummer, {
        giveUp: 'now',
      });
    });
  });

  it('stores a plan Stripe already ended, and changes nothing', async () => {
    const ended = subscription({ status: 'canceled' });
    on('2028-05-10', ended);
    await service.takeOffer('ch-1', 'summer_off');
    expect(billing.storeSubscription).toHaveBeenCalledWith(
      chapter,
      ended,
      expect.any(String),
    );
    expect(provider.setSummerOff).not.toHaveBeenCalled();
  });

  it('answers a Stripe failure as Stripe being unavailable', async () => {
    on('2028-05-10', subscription());
    provider.cancelSubscription.mockRejectedValue(new Error('timeout'));
    await expect(service.cancel('ch-1')).rejects.toThrow(
      'Stripe is unavailable',
    );
    expect(cancellations.record).not.toHaveBeenCalled();
  });

  it('emails later what could not be emailed then', async () => {
    cancellations.findUnsent.mockResolvedValue([
      {
        id: 'c-1',
        chapter_id: 'ch-1',
        reason: null,
        comment: null,
        offer_taken: null,
      },
      {
        id: 'c-2',
        chapter_id: 'ch-1',
        reason: null,
        comment: null,
        offer_taken: null,
      },
    ]);
    // Another replica took the second.
    cancellations.claimEmail
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    expect(await service.emailUnsent()).toBe(1);
    expect(email.sendPlanCanceledEmail).toHaveBeenCalledTimes(1);
  });
});
