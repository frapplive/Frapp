import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * The query `GET /v1/invoices` took and the body `POST /v1/invoices/{id}/status`
 * took. Kept so the retired routes still match the contract the shipped mobile
 * builds were made against; the routes now answer an empty list and a 404
 * whatever is passed.
 */
export class ListInvoicesQueryDto {
  @ApiPropertyOptional({
    description:
      'Restrict the list to one member. Billing officers may pass any member; everyone else may only pass themselves.',
    format: 'uuid',
  })
  @IsOptional()
  // Still checked, so a malformed one answers 400 as it always did.
  @IsUUID()
  user_id?: string;
}

export class TransitionInvoiceStatusDto {
  @ApiProperty({
    description: 'New invoice status',
    enum: ['OPEN', 'PAID', 'VOID'],
  })
  @IsIn(['OPEN', 'PAID', 'VOID'])
  status: 'OPEN' | 'PAID' | 'VOID';
}
