import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { BillingController } from './billing.controller';
import { BillingService } from '../../application/services/billing.service';
import { FreeMonthsService } from '../../application/services/free-months.service';
import { PlanChangeService } from '../../application/services/plan-change.service';
import { CreateCheckoutDto, CreatePortalDto } from '../dtos/billing.dto';

describe('BillingController', () => {
  let controller: BillingController;
  let billingService: jest.Mocked<BillingService>;
  const plan = {
    cancel: jest.fn(),
    keep: jest.fn(),
    takeOffer: jest.fn(),
    endSummerOff: jest.fn(),
  };

  beforeEach(async () => {
    billingService = {
      getChapterBillingStatus: jest.fn(),
      createCheckoutSession: jest.fn(),
      createPortalSession: jest.fn(),
      setInterval: jest.fn(),
    } as any;

    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [BillingController],
      providers: [
        { provide: BillingService, useValue: billingService },
        { provide: PlanChangeService, useValue: plan },
        { provide: FreeMonthsService, useValue: {} },
      ],
    }).compile();

    controller = module.get<BillingController>(BillingController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getStatus', () => {
    it('should return billing status for a chapter', async () => {
      const chapterId = 'chapter-123';
      const mockStatus = {
        subscription_status: 'active',
        stripe_customer_id: 'cus_123',
        subscription_id: 'sub_123',
      } as any;
      billingService.getChapterBillingStatus.mockResolvedValue(mockStatus);

      const result = await controller.getStatus(chapterId);

      expect(billingService.getChapterBillingStatus).toHaveBeenCalledWith(
        chapterId,
      );
      expect(result).toBe(mockStatus);
    });

    it('should throw when billing service fails', async () => {
      const chapterId = 'chapter-123';
      billingService.getChapterBillingStatus.mockRejectedValue(
        new Error('Failed'),
      );

      await expect(controller.getStatus(chapterId)).rejects.toThrow('Failed');
    });
  });

  describe('createCheckout', () => {
    it('should create a checkout session and return the URL', async () => {
      const chapterId = 'chapter-123';
      const dto: CreateCheckoutDto = {
        customer_email: 'test@example.com',
        success_url: 'http://localhost:3000/settings?checkout=success',
        cancel_url: 'http://localhost:3000/settings?checkout=cancelled',
      };
      const mockUrl = 'https://stripe.com/checkout/123';
      billingService.createCheckoutSession.mockResolvedValue(mockUrl);

      const result = await controller.createCheckout(chapterId, dto);

      expect(billingService.createCheckoutSession).toHaveBeenCalledWith({
        chapterId,
        customerEmail: dto.customer_email,
        interval: 'month',
        successUrl: dto.success_url,
        cancelUrl: dto.cancel_url,
      });
      expect(result).toEqual({ url: mockUrl });
    });

    it('passes the yearly choice through', async () => {
      billingService.createCheckoutSession.mockResolvedValue('https://x');

      await controller.createCheckout('chapter-123', {
        customer_email: 'test@example.com',
        success_url: 'http://localhost:3000/settings?checkout=success',
        cancel_url: 'http://localhost:3000/settings?checkout=cancelled',
        interval: 'year',
      });

      expect(billingService.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({ interval: 'year' }),
      );
    });

    it('should throw when billing service fails', async () => {
      const chapterId = 'chapter-123';
      const dto: CreateCheckoutDto = {
        customer_email: 'test@example.com',
        success_url: 'http://localhost:3000/settings?checkout=success',
        cancel_url: 'http://localhost:3000/settings?checkout=cancelled',
      };
      billingService.createCheckoutSession.mockRejectedValue(
        new Error('Failed'),
      );

      await expect(controller.createCheckout(chapterId, dto)).rejects.toThrow(
        'Failed',
      );
    });
  });

  describe('createPortal', () => {
    it('should create a portal session and return the URL', async () => {
      const chapterId = 'chapter-123';
      const dto: CreatePortalDto = {
        return_url: 'http://localhost:3000/settings?checkout=returned',
      };
      const mockUrl = 'https://stripe.com/portal/123';
      billingService.createPortalSession.mockResolvedValue(mockUrl);

      const result = await controller.createPortal(chapterId, dto);

      expect(billingService.createPortalSession).toHaveBeenCalledWith({
        chapterId,
        returnUrl: dto.return_url,
      });
      expect(result).toEqual({ url: mockUrl });
    });

    it('should throw when billing service fails', async () => {
      const chapterId = 'chapter-123';
      const dto: CreatePortalDto = {
        return_url: 'http://localhost:3000/settings?checkout=returned',
      };
      billingService.createPortalSession.mockRejectedValue(new Error('Failed'));

      await expect(controller.createPortal(chapterId, dto)).rejects.toThrow(
        'Failed',
      );
    });
  });

  it('passes the portal page and the treasurer email through', async () => {
    billingService.createPortalSession.mockResolvedValue('https://x');

    await controller.createPortal('chapter-123', {
      return_url: 'http://localhost:3000/settings?checkout=returned',
      flow: 'update_card',
      customer_email: 'treasurer@example.com',
    });

    expect(billingService.createPortalSession).toHaveBeenCalledWith(
      expect.objectContaining({
        flow: 'update_card',
        customerEmail: 'treasurer@example.com',
      }),
    );
  });

  it('sets how the chapter pays and answers with its new status', async () => {
    const status = { billing_interval: 'year' } as any;
    billingService.setInterval.mockResolvedValue(status);

    await expect(
      controller.setInterval('chapter-123', { interval: 'year' }),
    ).resolves.toBe(status);
    expect(billingService.setInterval).toHaveBeenCalledWith(
      'chapter-123',
      'year',
    );
  });

  // Stripe sends the treasurer to these addresses after paying or leaving
  // the portal, so they must be the dashboard's own.
  it('refuses return addresses outside the dashboard', async () => {
    await expect(
      controller.createCheckout('chapter-123', {
        customer_email: 'treasurer@school.edu',
        success_url: 'https://example.com/success',
        cancel_url: 'http://localhost:3000/settings',
      }),
    ).rejects.toThrow('success_url must be a Frapp dashboard address.');
    await expect(
      controller.createPortal('chapter-123', {
        return_url: 'https://localhost:3000.example.com/settings',
      }),
    ).rejects.toThrow('return_url must be a Frapp dashboard address.');
    expect(billingService.createCheckoutSession).not.toHaveBeenCalled();
    expect(billingService.createPortalSession).not.toHaveBeenCalled();
  });

  it('refuses an off-dashboard cancel_url even when success_url is valid', async () => {
    await expect(
      controller.createCheckout('chapter-123', {
        customer_email: 'treasurer@school.edu',
        success_url: 'http://localhost:3000/settings?checkout=success',
        cancel_url: 'https://example.com/cancelled',
      }),
    ).rejects.toThrow('cancel_url must be a Frapp dashboard address.');
    expect(billingService.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('passes on what was said only when the offer replaced a cancel', async () => {
    const canceling = {
      offer: 'half_off' as const,
      while_canceling: true,
      comment: 'A budget',
    };
    await controller.takeOffer('ch-1', canceling);
    await controller.takeOffer('ch-1', { offer: 'summer_off' });
    expect(plan.takeOffer.mock.calls).toEqual([
      ['ch-1', 'half_off', canceling],
      ['ch-1', 'summer_off', undefined],
    ]);
  });

  it('pays today only when the officer said so', async () => {
    await controller.endSummerOff('ch-1', {});
    await controller.endSummerOff('ch-1', { pay_today: true });
    expect(plan.endSummerOff.mock.calls).toEqual([
      ['ch-1', false],
      ['ch-1', true],
    ]);
  });
});
