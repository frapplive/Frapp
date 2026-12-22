import { Controller, Get, UseGuards, UseInterceptors } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ReleaseRingService } from '../../application/services/release-ring.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { FreeTier } from '../decorators/subscription.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ReleaseRingDto } from '../dtos/release-ring.dto';

/**
 * The caller's release ring (#7336, `spec/behavior/release-rings.md`). Per
 * person, not per chapter, so it needs a signed-in user and nothing more, as
 * `/v1/users/me` does. Free tier: which build someone runs is never paid for.
 */
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@FreeTier()
@Controller('users/me/release-ring')
export class ReleaseRingController {
  constructor(private readonly rings: ReleaseRingService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the caller’s release ring',
    description:
      "The caller's own ring when an officer set one, else beta for an active member of a beta chapter, else stable. The apps read it with their first screen, as `GET /v1/bootstrap`'s `release_ring`.",
  })
  @ApiOkResponse({ type: ReleaseRingDto })
  get(@CurrentUser('id') userId: string): Promise<ReleaseRingDto> {
    return this.rings.ringOf(userId);
  }
}
