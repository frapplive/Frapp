import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BillingService } from '../../application/services/billing.service';
import { FreeMonthsService } from '../../application/services/free-months.service';
import { PlanChangeService } from '../../application/services/plan-change.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { CurrentChapterId } from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  CancelPlanDto,
  ChapterBillingStatusDto,
  CreateCheckoutDto,
  CreatePortalDto,
  EndSummerOffDto,
  FreeMonthsDto,
  SetBillingIntervalDto,
  TakePlanOfferDto,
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
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly plan: PlanChangeService,
    private readonly freeMonths: FreeMonthsService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Get chapter billing status' })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  async getStatus(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChapterBillingStatusDto> {
    return this.billingService.getChapterBillingStatus(chapterId);
  }

  @Get('free-months')
  @TenantKinds('chapter')
  @ApiOperation({
    summary: 'The link that brings a chapter in, and the free months it earned',
  })
  @ApiOkResponse({ type: FreeMonthsDto })
  async getFreeMonths(
    @CurrentChapterId() chapterId: string,
  ): Promise<FreeMonthsDto> {
    return this.freeMonths.list(chapterId);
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

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({ summary: "Cancel the chapter's plan" })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  @FeatureEvent(
    'plan-canceled',
    ({
      body,
      result,
    }: FeatureEventInput<CancelPlanDto, ChapterBillingStatusDto>) => ({
      reason: body.reason ?? 'none',
      at_once: result.subscription_status === 'canceled',
    }),
  )
  async cancel(
    @CurrentChapterId() chapterId: string,
    @Body() dto: CancelPlanDto,
  ): Promise<ChapterBillingStatusDto> {
    return this.plan.cancel(chapterId, dto);
  }

  @Post('keep')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({ summary: 'Take back a cancel before the plan ends' })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  @FeatureEvent('plan-kept')
  async keep(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChapterBillingStatusDto> {
    return this.plan.keep(chapterId);
  }

  @Post('offer')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({
    summary: 'Take half off one month, or the summer off',
  })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  @FeatureEvent(
    'plan-offer-taken',
    ({ body }: FeatureEventInput<TakePlanOfferDto>) => ({
      offer: body.offer,
      while_canceling: body.while_canceling === true,
      reason: body.reason ?? 'none',
    }),
  )
  async takeOffer(
    @CurrentChapterId() chapterId: string,
    @Body() dto: TakePlanOfferDto,
  ): Promise<ChapterBillingStatusDto> {
    return this.plan.takeOffer(
      chapterId,
      dto.offer,
      dto.while_canceling ? dto : undefined,
    );
  }

  @Post('summer-off/end')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({
    summary: 'Give the summer off up, before it begins or during it',
  })
  @ApiOkResponse({ type: ChapterBillingStatusDto })
  @FeatureEvent(
    'summer-off-ended',
    ({ body }: FeatureEventInput<EndSummerOffDto>) => ({
      paid: body.pay_today === true,
    }),
  )
  async endSummerOff(
    @CurrentChapterId() chapterId: string,
    @Body() dto: EndSummerOffDto,
  ): Promise<ChapterBillingStatusDto> {
    return this.plan.endSummerOff(chapterId, dto.pay_today === true);
  }
}
