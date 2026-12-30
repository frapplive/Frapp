import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { OtherChaptersService } from '../../application/services/other-chapters.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  ThrottleExpensiveRead,
  ThrottleSearch,
} from '../decorators/throttle-profiles.decorator';
import {
  OtherChapterDto,
  OtherChaptersDto,
  OutsidePeopleDto,
  OutsidePersonCardDto,
  SearchOutsidePeopleQueryDto,
} from '../dtos/other-chapters.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

const NOT_FOUND =
  'There is nobody there the caller can write to or ask. The same answer whatever the reason.';

/**
 * The officers at other chapters the caller can write to or ask
 * (`spec/behavior/chat/between-chapters.md`). Starting a conversation with one
 * is `POST /v1/shared-conversations`.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('other-chapters')
export class OtherChaptersController {
  constructor(private readonly chapters: OtherChaptersService) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'The chapters and councils that have someone to write to',
  })
  @ApiOkResponse({ type: OtherChaptersDto })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<OtherChaptersDto> {
    return this.chapters.list(chapterId, userId);
  }

  // Above `:chapterId`, which would take `people` for an id.
  @Get('people')
  @VerifySessionLocally()
  @ThrottleSearch()
  @FeatureEvent(
    'outside-people-searched',
    ({ result }: FeatureEventInput<unknown, OutsidePeopleDto>) => ({
      results: result.people.length,
    }),
  )
  @ApiOperation({ summary: 'Find someone at another chapter to write to' })
  @ApiOkResponse({ type: OutsidePeopleDto })
  search(
    @Query() query: SearchOutsidePeopleQueryDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<OutsidePeopleDto> {
    return this.chapters.search(chapterId, userId, query.q);
  }

  @Get(':chapterId')
  @VerifySessionLocally()
  @ThrottleExpensiveRead()
  @ApiOperation({ summary: 'The officers of one other chapter or council' })
  @ApiOkResponse({ type: OtherChapterDto })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  chapter(
    @Param('chapterId', ParseUUIDPipe) targetChapterId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<OtherChapterDto> {
    return this.chapters.chapter(chapterId, userId, targetChapterId);
  }

  @Get(':chapterId/people/:userId')
  @VerifySessionLocally()
  @ThrottleExpensiveRead()
  @ApiOperation({
    summary: 'One person at another chapter',
    description:
      'Answers for someone the caller can write to or ask, and for the other person in a conversation they have.',
  })
  @ApiOkResponse({ type: OutsidePersonCardDto })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  person(
    @Param('chapterId', ParseUUIDPipe) targetChapterId: string,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<OutsidePersonCardDto> {
    return this.chapters.person(chapterId, userId, {
      user_id: targetUserId,
      chapter_id: targetChapterId,
    });
  }
}
