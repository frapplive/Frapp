import { Module } from '@nestjs/common';
import { BillingService } from '../../application/services/billing.service';
import { BillingReminderService } from '../../application/services/billing-reminder.service';
import { PlanChangeService } from '../../application/services/plan-change.service';
import { BillingSweepService } from '../../application/workers/billing-sweep.service';
import { BillingController } from '../../interface/controllers/billing.controller';
import { WebhookController } from '../../interface/controllers/webhook.controller';
import { StripeBillingService } from '../../infrastructure/billing/stripe.service';
import { SupabaseBillingReminderRepository } from '../../infrastructure/supabase/repositories/supabase-billing-reminder.repository';
import { SupabasePlanCancellationRepository } from '../../infrastructure/supabase/repositories/supabase-plan-cancellation.repository';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
import { SupabaseStripeWebhookEventRepository } from '../../infrastructure/supabase/repositories/supabase-stripe-webhook-event.repository';
import { BILLING_PROVIDER } from '#domain/adapters/billing.interface';
import { BILLING_REMINDER_REPOSITORY } from '#domain/repositories/billing-reminder.repository.interface';
import { PLAN_CANCELLATION_REPOSITORY } from '#domain/repositories/plan-cancellation.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { STRIPE_WEBHOOK_EVENT_REPOSITORY } from '#domain/repositories/stripe-webhook-event.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { EmailModule } from '../email/email.module';
import { NotificationModule } from '../notification/notification.module';
import { FinancialInvoiceModule } from '../financial-invoice/financial-invoice.module';
import { ActivationModule } from '../activation/activation.module';

@Module({
  imports: [
    AnalyticsModule,
    EmailModule,
    NotificationModule,
    FinancialInvoiceModule,
    ActivationModule,
  ],
  controllers: [BillingController, WebhookController],
  providers: [
    BillingService,
    BillingReminderService,
    BillingSweepService,
    PlanChangeService,
    { provide: BILLING_PROVIDER, useClass: StripeBillingService },
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    {
      provide: BILLING_REMINDER_REPOSITORY,
      useClass: SupabaseBillingReminderRepository,
    },
    {
      provide: PLAN_CANCELLATION_REPOSITORY,
      useClass: SupabasePlanCancellationRepository,
    },
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
    {
      provide: STRIPE_WEBHOOK_EVENT_REPOSITORY,
      useClass: SupabaseStripeWebhookEventRepository,
    },
  ],
})
export class BillingModule {}
