import {
  Body,
  Controller,
  Get,
  Put,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { NewFrappPreviewService } from '../../application/services/new-frapp-preview.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { FreeTier } from '../decorators/subscription.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import {
  NewFrappPreviewDto,
  SetNewFrappPreviewDto,
} from '../dtos/new-frapp-preview.dto';

/**
 * The new Frapp preview switch (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 *
 * Per account, not per chapter, so these routes need a signed-in user and
 * nothing more; `AuthSyncInterceptor` resolves the caller's Frapp user id, as
 * on `/v1/users/me`. Free tier: previewing is never paid functionality.
 * Removed at the cutover sweep (#6440).
 */
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@FreeTier()
@Controller('users/me/new-frapp')
export class NewFrappPreviewController {
  constructor(private readonly preview: NewFrappPreviewService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the caller’s new Frapp preview switch',
    description:
      'Whether the caller is on the preview allowlist, and whether their switch is on. An account not on the allowlist reads `{ allowed: false, on: false }` and is shown no switch.',
  })
  @ApiOkResponse({ type: NewFrappPreviewDto })
  get(@CurrentUser('id') userId: string): Promise<NewFrappPreviewDto> {
    return this.preview.state(userId);
  }

  @Put()
  @ApiOperation({
    summary: 'Turn the caller’s new Frapp preview on or off',
    description:
      'Only an account on the preview allowlist can turn it on. Turning it off is accepted from any account: one not on the allowlist is answered `{ allowed: false, on: false }` and nothing is written, so an account taken off the allowlist can still leave the new app. Idempotent. The web app mirrors the answer into its `frapp_new` cookie.',
  })
  @ApiOkResponse({ type: NewFrappPreviewDto })
  @ApiForbiddenResponse({
    description:
      'The caller asked to turn the preview on and is not on the preview allowlist (`new_frapp.not_allowed`). Nothing is written.',
  })
  set(
    @CurrentUser('id') userId: string,
    @Body() dto: SetNewFrappPreviewDto,
  ): Promise<NewFrappPreviewDto> {
    return this.preview.set(userId, dto.on);
  }
}
