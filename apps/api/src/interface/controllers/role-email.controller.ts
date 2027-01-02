import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RoleEmailService } from '../../application/services/role-email.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { clientAddress } from '../guards/custom-throttler.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import type { RequestContext } from '../types/request-context.types';
import {
  ConfirmContactEmailDto,
  SendContactEmailCodeDto,
  SentContactEmailCodeDto,
} from '../dtos/user.dto';
import { RoleEmailDto, RoleEmailsDto } from '../dtos/role-email.dto';

/**
 * The email a role keeps when its officer changes (#6598;
 * `spec/behavior/rbac.md` § A role's email). Free like the rest of a role's
 * settings. An emailed code proves each address, as for a member's own.
 */
@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.ROLES_MANAGE)
@FreeTier()
@Controller('roles')
export class RoleEmailController {
  constructor(private readonly roleEmails: RoleEmailService) {}

  @Get('emails')
  @ApiOperation({
    summary: 'The email each role has for the chapter’s Google Drive',
  })
  @ApiOkResponse({ type: RoleEmailsDto })
  list(@CurrentChapterId() chapterId: string): Promise<RoleEmailsDto> {
    return this.roleEmails.list(chapterId);
  }

  @Post(':id/email')
  // 200, not 201: nothing is stored until the code is confirmed.
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send a code to an email for a role',
    description:
      'For whoever may edit the role; the President’s is only the President’s to set. Refused as `POST /v1/users/me/contact-emails` is, under the same limits.',
  })
  @ApiOkResponse({ type: SentContactEmailCodeDto })
  sendCode(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendContactEmailCodeDto,
    @Req() request: RequestContext,
  ): Promise<SentContactEmailCodeDto> {
    return this.roleEmails.sendCode(
      chapterId,
      id,
      userId,
      dto.email,
      clientAddress(request),
    );
  }

  @Post(':id/email/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Set a role’s email with its code',
    description:
      'Keeps the address the caller’s newest code for this role went to, in place of any before it. Refused as `POST /v1/users/me/contact-emails/confirm` is.',
  })
  @ApiOkResponse({ type: RoleEmailDto })
  confirm(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmContactEmailDto,
  ): Promise<RoleEmailDto> {
    return this.roleEmails.confirm(chapterId, id, userId, dto.code);
  }

  @Delete(':id/email')
  @HttpCode(204)
  @ApiOperation({ summary: 'Take a role’s email off it' })
  @ApiNoContentResponse()
  async remove(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.roleEmails.remove(chapterId, id, userId);
  }
}
