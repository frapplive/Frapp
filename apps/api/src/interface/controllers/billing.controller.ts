import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BillingService } from '../../application/services/billing.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { SubscriptionExempt } from '../decorators/subscription.decorator';
import { CurrentChapterId } from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ChapterBillingStatusDto,
  CreateCheckoutDto,
  CreatePortalDto,
  SetBillingIntervalDto,
} from '../dtos/billing.dto';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { assertDashboardReturnUrl } from '../http/dashboard-return-url';

@ApiTags('Billing')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.BILLING_VIEW)
@SubscriptionExempt()
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('status')
  @ApiOperation({ summary: 'Get chapter billing status' })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  async getStatus(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChapterBillingStatusDto> {
    return this.billingService.getChapterBillingStatus(chapterId);
  }

  @Post('checkout')
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({ summary: 'Create Stripe Checkout session' })
  @FeatureEvent(
    'checkout-started',
    ({ body }: FeatureEventInput<CreateCheckoutDto>) => ({
      interval: body.interval ?? 'month',
    }),
  )
  async createCheckout(
    @CurrentChapterId() chapterId: string,
    @Body() dto: CreateCheckoutDto,
  ) {
    const url = await this.billingService.createCheckoutSession({
      chapterId,
      customerEmail: dto.customer_email,
      interval: dto.interval ?? 'month',
      successUrl: assertDashboardReturnUrl(dto.success_url, 'success_url'),
      cancelUrl: assertDashboardReturnUrl(dto.cancel_url, 'cancel_url'),
    });
    return { url };
  }

  @Post('portal')
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({ summary: 'Create Stripe Customer Portal session' })
  @FeatureEvent(
    'billing-portal-opened',
    ({ body }: FeatureEventInput<CreatePortalDto>) => ({
      flow: body.flow ?? 'home',
    }),
  )
  async createPortal(
    @CurrentChapterId() chapterId: string,
    @Body() dto: CreatePortalDto,
  ) {
    const url = await this.billingService.createPortalSession({
      chapterId,
      returnUrl: assertDashboardReturnUrl(dto.return_url, 'return_url'),
      flow: dto.flow,
      customerEmail: dto.customer_email,
    });
    return { url };
  }

  @Patch('interval')
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({
    summary: 'Pay monthly or yearly, before the first charge',
  })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  @FeatureEvent(
    'billing-interval-set',
    ({ body }: FeatureEventInput<SetBillingIntervalDto>) => ({
      interval: body.interval,
    }),
  )
  async setInterval(
    @CurrentChapterId() chapterId: string,
    @Body() dto: SetBillingIntervalDto,
  ): Promise<ChapterBillingStatusDto> {
    return this.billingService.setInterval(chapterId, dto.interval);
  }
}
