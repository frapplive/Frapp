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
      'Whether the caller sees the preview switch (always true since 2026-12-10: every account may preview), whether their switch is on, whether they see the new look (the default since #8023), and whether they have closed the first-time notice and the one-time "new look" notice. An account that never pressed it reads `{ allowed: true, on: false, notice_seen: false, new_look: true, announcement_seen: false }`.',
  })
  @ApiOkResponse({ type: NewFrappPreviewDto })
  get(@CurrentUser('id') userId: string): Promise<NewFrappPreviewDto> {
    return this.preview.state(userId);
  }

  @Put()
  @ApiOperation({
    summary: 'Turn the caller’s new Frapp preview on or off',
    description:
      'Any signed-in account can pick either look; the first press adds its row, and `on` sets both `on` and `new_look`. `notice_seen: true` and `announcement_seen: true` record that the caller closed the first-time notice or the "new look" notice, and never change the look. Idempotent: setting any of them to what it already is writes nothing. The web app mirrors `new_look` into its `frapp_new` cookie.',
  })
  @ApiOkResponse({ type: NewFrappPreviewDto })
  set(
    @CurrentUser('id') userId: string,
    @Body() dto: SetNewFrappPreviewDto,
  ): Promise<NewFrappPreviewDto> {
    return this.preview.set(userId, {
      on: dto.on,
      notice_seen: dto.notice_seen,
      announcement_seen: dto.announcement_seen,
    });
  }
}
