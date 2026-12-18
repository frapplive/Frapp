/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged; they read none of them. */
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotFoundError } from '#domain/errors/domain-error';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { SubscriptionExempt } from '../decorators/subscription.decorator';
import {
  ListInvoicesQueryDto,
  TransitionInvoiceStatusDto,
} from '../dtos/financial-invoice.dto';

const NO_INVOICE = 'Invoice not found';

/**
 * Kept only for the mobile builds already in the stores. Member dues and
 * invoices were taken out (Paul, 2026-12-18: "what we have is so old it will
 * just confuse us when time comes to integrate"), so these answer as if the
 * member had none: an empty list, and no invoice to read or pay. Every build
 * up to 0.18.0 has the Dues screen (`useInvoices`, `useAwaitInvoicePaid`,
 * `usePayInvoice`), and 0.18.0's billing settings read the overdue list and
 * move an invoice's status (`useOverdueInvoices`,
 * `useTransitionInvoiceStatus`); a 404 on any of them would fail the
 * shipped-contract check. Delete them once production's minimum mobile
 * version is above 0.18.0. The
 * tables and their rows stay; a payment begun before still settles through
 * `BillingService` (`FinancialInvoiceService`).
 */
@ApiTags('Financial Invoices')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('invoices')
export class FinancialInvoiceController {
  @Get()
  @ApiOperation({
    summary: 'Deprecated: always empty (member dues were taken out)',
    deprecated: true,
  })
  list(@Query() _query: ListInvoicesQueryDto): never[] {
    return [];
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path and answer 400.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('overdue')
  @RequirePermissions(SystemPermissions.BILLING_VIEW)
  @ApiOperation({
    summary: 'Deprecated: always empty (member dues were taken out)',
    deprecated: true,
  })
  listOverdue(): never[] {
    return [];
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Deprecated: always 404 (member dues were taken out)',
    deprecated: true,
  })
  getOne(@Param('id', ParseUUIDPipe) _id: string): never {
    throw new NotFoundError(NO_INVOICE);
  }

  @Post(':id/status')
  @RequirePermissions(SystemPermissions.BILLING_MANAGE)
  @ApiOperation({
    summary: 'Deprecated: always 404 (member dues were taken out)',
    deprecated: true,
  })
  transitionStatus(
    @Param('id', ParseUUIDPipe) _id: string,
    @Body() _dto: TransitionInvoiceStatusDto,
  ): never {
    throw new NotFoundError(NO_INVOICE);
  }

  @Post(':id/payment-intent')
  // Answers the same 404 whatever the chapter's subscription, as the route it
  // replaces was reachable from a locked chapter.
  @SubscriptionExempt()
  @ApiOperation({
    summary: 'Deprecated: always 404 (member dues were taken out)',
    deprecated: true,
  })
  createPaymentIntent(@Param('id', ParseUUIDPipe) _id: string): never {
    throw new NotFoundError(NO_INVOICE);
  }
}
