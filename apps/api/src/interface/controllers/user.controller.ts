import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { UserService } from '../../application/services/user.service';
import { AlumniEmailService } from '../../application/services/alumni-email.service';
import { AccountDeletionService } from '../../application/services/account-deletion.service';
import { RbacService } from '../../application/services/rbac.service';
import { LegalAcceptanceService } from '../../application/services/legal-acceptance.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { clientAddress } from '../guards/custom-throttler.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { FreeTier } from '../decorators/subscription.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import { FeatureEvent } from '../decorators/feature-event.decorator';
import {
  CurrentUser,
  CurrentChapterId,
} from '../decorators/current-user.decorator';
import {
  UpdateUserDto,
  RequestAvatarUploadUrlDto,
  AvatarUploadUrlResponseDto,
  ConfirmAvatarDto,
  MyPermissionsDto,
  LegalAcceptanceDto,
  AcceptLegalTermsDto,
  WhatsNewSeenDto,
  RecordWhatsNewSeenDto,
  AlumniEmailDto,
  ConfirmAlumniEmailDto,
  SendAlumniEmailCodeDto,
  SentAlumniEmailCodeDto,
} from '../dtos/user.dto';
import type { RequestContext } from '../types/request-context.types';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { InternalFaultError } from '#domain/errors/domain-error';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@FreeTier()
@Controller('users')
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly accountDeletionService: AccountDeletionService,
    private readonly rbacService: RbacService,
    private readonly legalAcceptance: LegalAcceptanceService,
    private readonly alumniEmail: AlumniEmailService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getMe(@CurrentUser('id') userId: string) {
    return this.userService.findProfile(userId);
  }

  @Get('me/permissions')
  @VerifySessionLocally()
  @UseGuards(ChapterGuard)
  @TenantKinds('chapter', 'council')
  @ApiOperation({
    summary: 'Get effective permissions for the active chapter',
    description:
      "Returns the caller's flattened permission set for the chapter identified by the `x-chapter-id` header. Clients use this to render permission-aware UI without duplicating RBAC rules or issuing one request per role.",
  })
  @ApiOkResponse({ type: MyPermissionsDto })
  async getMyPermissions(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<MyPermissionsDto> {
    const permissions = await this.rbacService.getEffectivePermissions(
      chapterId,
      userId,
    );
    return { permissions };
  }

  @Get('me/legal-acceptance')
  @ApiOperation({
    summary: "The caller's Terms of Service and Privacy Policy acceptance",
    description:
      'Whether the caller has accepted the version this server enforces (#2302). Needs no chapter: a user is asked before they join one, and a member is asked again when the version changes.',
  })
  @ApiOkResponse({ type: LegalAcceptanceDto })
  async getMyLegalAcceptance(
    @CurrentUser('id') userId: string,
  ): Promise<LegalAcceptanceDto> {
    return this.legalAcceptance.status(userId);
  }

  @Post('me/legal-acceptance')
  // 200, not 201: it answers with the caller's status, and a repeat creates
  // nothing.
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept the current Terms of Service and Privacy Policy',
    description:
      "Records the caller's acceptance of the version this server enforces, from the session and the server clock. Idempotent: accepting a version already accepted keeps the first timestamp.",
  })
  @ApiOkResponse({ type: LegalAcceptanceDto })
  async acceptLegalTerms(
    @CurrentUser('id') userId: string,
    @Body() dto: AcceptLegalTermsDto,
  ): Promise<LegalAcceptanceDto> {
    // `@Equals(true)` has already refused anything else. The record is stamped
    // from the session and the server clock, never from the payload.
    return this.legalAcceptance.requireOrAccept(
      userId,
      dto.accept_terms_privacy,
    );
  }

  @Get('me/whats-new')
  @ApiOperation({
    summary: "The newest What's new entry the caller has seen on any device",
    description:
      "So What's new opens by itself on the first device a member opens after an update, and only marks its entry on the others (#4043). Needs no chapter.",
  })
  @ApiOkResponse({ type: WhatsNewSeenDto })
  async getMyWhatsNewSeen(
    @CurrentUser('id') userId: string,
  ): Promise<WhatsNewSeenDto> {
    return { seen_version: await this.userService.whatsNewSeen(userId) };
  }

  @Put('me/whats-new')
  @ApiOperation({
    summary: "Record that a device showed the caller What's new",
    description:
      "Moves the account's seen version forward to `seen_version`, never back, and answers with the version it holds afterwards. Idempotent.",
  })
  @ApiOkResponse({ type: WhatsNewSeenDto })
  async recordMyWhatsNewSeen(
    @CurrentUser('id') userId: string,
    @Body() dto: RecordWhatsNewSeenDto,
  ): Promise<WhatsNewSeenDto> {
    return {
      seen_version: await this.userService.recordWhatsNewSeen(
        userId,
        dto.seen_version,
      ),
    };
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update current user profile' })
  async updateMe(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.userService.ownProfile(
      await this.userService.update(userId, dto),
    );
  }

  @Post('me/alumni-email')
  // 200, not 201: nothing is stored until the code is confirmed.
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a code to an email for after graduation',
    description:
      "Emails a six-digit code to the address (#8922). 400 `alumni_email.invalid` for one Frapp can't write to, or `alumni_email.same_as_sign_in`; 429 `alumni_email.code.cooldown` within a minute of the last code, or `alumni_email.code.rate_limited` past the hourly ceilings per address, IP or account; 503 `alumni_email.code.send_failed`.",
  })
  @ApiOkResponse({ type: SentAlumniEmailCodeDto })
  sendAlumniEmailCode(
    @CurrentUser('id') userId: string,
    @Body() dto: SendAlumniEmailCodeDto,
    @Req() request: RequestContext,
  ): Promise<SentAlumniEmailCodeDto> {
    return this.alumniEmail.sendCode(userId, dto.email, clientAddress(request));
  }

  @Post('me/alumni-email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm an email for after graduation with its code',
    description:
      "Stores the address the newest code went to. The caller's chapters see it instead of the sign-in email once they are an alumnus; it never signs anyone in. 400 `alumni_email.code.wrong`, `alumni_email.code.expired` or `alumni_email.code.missing`; 429 `alumni_email.code.too_many_attempts` after five wrong tries.",
  })
  @ApiOkResponse({ type: AlumniEmailDto })
  confirmAlumniEmail(
    @CurrentUser('id') userId: string,
    @Body() dto: ConfirmAlumniEmailDto,
  ): Promise<AlumniEmailDto> {
    return this.alumniEmail.confirmCode(userId, dto.code);
  }

  @Delete('me/alumni-email')
  @ApiOperation({ summary: 'Remove the email for after graduation' })
  @ApiOkResponse({ type: AlumniEmailDto })
  async removeAlumniEmail(
    @CurrentUser('id') userId: string,
  ): Promise<AlumniEmailDto> {
    await this.alumniEmail.remove(userId);
    return { alumni_email: null };
  }

  @Delete('me')
  @ApiOperation({
    summary: 'Delete current account (irreversible)',
    description:
      'Individual account deletion per spec/behavior/data-retention.md: profile media is purged first, PII is scrubbed to a "Deleted User" tombstone, historical records stay preserved anonymized, the analytics forget is confirmed, and the Supabase Auth account is deleted last. A 502 means the flow did not finish — depending on the failing step the account may already be anonymized (sign-in still works until the final step succeeds) — and every step is idempotent, so simply retry until it returns success.',
  })
  async deleteMe(@CurrentUser('id') userId: string) {
    await this.accountDeletionService.deleteAccount(userId);
    return { success: true };
  }

  @Post('me/avatar-url')
  @ThrottleFanOutWrite()
  @UseGuards(ChapterGuard)
  @TenantKinds('chapter', 'council')
  @ApiOperation({ summary: 'Get signed upload URL for profile photo' })
  @ApiCreatedResponse({ type: AvatarUploadUrlResponseDto })
  async requestAvatarUploadUrl(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Body() dto: RequestAvatarUploadUrlDto,
  ): Promise<AvatarUploadUrlResponseDto> {
    // Snake_case on the wire like every sibling ticket (#2129), because
    // `readSignedUpload` is how every client reads one. This route returned
    // the service's camelCase until its first client arrived (#732).
    const ticket = await this.userService.requestAvatarUploadUrl(
      chapterId,
      userId,
      dto.filename,
      dto.content_type,
      dto.size_bytes,
    );
    if (!ticket.signedUrl || !ticket.storagePath) {
      throw new InternalFaultError(
        'Storage did not return a signed upload URL or storage path.',
      );
    }
    return {
      upload_url: ticket.signedUrl,
      storage_path: ticket.storagePath,
    };
  }

  @Post('me/avatar')
  // 200, not 201: it updates the caller's profile and returns it.
  @HttpCode(HttpStatus.OK)
  @UseGuards(ChapterGuard)
  @TenantKinds('chapter', 'council')
  @FeatureEvent('profile-photo-updated')
  @ApiOperation({
    summary: 'Confirm a profile photo upload and make it the current photo',
    description:
      'The path must be one `POST /v1/users/me/avatar-url` minted for the caller in the active chapter, and the object must already be uploaded. The previous photo is deleted.',
  })
  async confirmAvatarUpload(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Body() dto: ConfirmAvatarDto,
  ) {
    return this.userService.confirmAvatarUpload(
      chapterId,
      userId,
      dto.storage_path,
    );
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove the current profile photo' })
  async removeAvatar(@CurrentUser('id') userId: string) {
    return this.userService.removeAvatar(userId);
  }
}
