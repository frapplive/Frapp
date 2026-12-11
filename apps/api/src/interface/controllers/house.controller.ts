import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { HouseService } from '../../application/services/house.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { HouseDto } from '../dtos/house.dto';

/**
 * The house of rooms (onboarding, #6559). `members:view`, like the Directory
 * and the classes it draws from; `@FreeTier()` because the Directory is a free
 * module (`PledgeClassController` carries the same).
 */
@ApiTags('House')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@Controller('house')
export class HouseController {
  constructor(private readonly houseService: HouseService) {}

  @Get()
  @ApiOperation({
    summary:
      "The chapter's house: its classes oldest first, its active members, and how many invites wait",
  })
  @ApiOkResponse({ type: HouseDto })
  async read(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<HouseDto> {
    return this.houseService.read(chapterId, userId);
  }
}
