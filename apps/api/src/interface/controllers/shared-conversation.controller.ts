import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { SharedConversationService } from '../../application/services/shared-conversation.service';
import { SharedRequestService } from '../../application/services/shared-request.service';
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
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  DeclineSharedRequestDto,
  SendSharedRequestDto,
  SentSharedRequestDto,
  SharedConversationListDto,
  SharedConversationPeopleDto,
  SharedDirectDto,
  StartedSharedDirectDto,
  StartedSharedGroupDto,
  StartSharedDirectDto,
  StartSharedGroupDto,
} from '../dtos/shared-conversation.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * A council's job channels and its announcements, for its own officers and its
 * chapters', conversations between two people at different chapters, the
 * requests that become one, and groups with people of several
 * (`spec/behavior/chat/between-chapters.md`). Kept off `GET /v1/channels`: an
 * installed app draws every row that answers as one of its chapter's own
 * channels.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('shared-conversations')
export class SharedConversationController {
  constructor(
    private readonly conversations: SharedConversationService,
    private readonly requests: SharedRequestService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'The caller’s conversations with other chapters',
    description:
      'With one person each in `direct`, with several in `groups`, the requests to and from the caller in `requests`, and by council in `councils`. A job’s channel appears once two chapters have someone in it, or something was said there the caller may read. A conversation nobody has written in yet appears only to who started it.',
  })
  @ApiOkResponse({ type: SharedConversationListDto })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedConversationListDto> {
    return this.conversations.list(chapterId, userId);
  }

  @Post()
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Start a conversation with one person at another chapter',
    description:
      'Answers the one the two already have when there is one, so sending it again is safe. The first message is then an ordinary `POST /v1/channels/{id}/messages`.',
  })
  @ApiCreatedResponse({ type: StartedSharedDirectDto })
  @ApiForbiddenResponse({
    description:
      '`chat.shared_stopped`, `chat.shared_unchecked` or `chat.shared_too_new`, each about the caller. `chat.shared_ask_first` when they can only be asked, or have been: use `POST /v1/shared-conversations/requests`.',
  })
  @ApiNotFoundResponse({
    description:
      'The caller can’t write to them. The same answer whatever the reason.',
  })
  @ApiTooManyRequestsResponse({ description: '`chat.shared_daily_limit`.' })
  start(
    @Body() dto: StartSharedDirectDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<StartedSharedDirectDto> {
    return this.conversations.start(chapterId, userId, {
      user_id: dto.user_id,
      chapter_id: dto.chapter_id,
    });
  }

  @Post('groups')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Start a group with people of other chapters',
    description:
      'All of them or none. Everyone has to be someone the caller can put in one: `can_group` on a person at another chapter, and `GET /v1/other-chapters/group-people` for the caller’s own. Asked again for the same people it answers the same group until somebody of another chapter has written in it. The first message is then an ordinary `POST /v1/channels/{id}/messages`.',
  })
  @ApiCreatedResponse({ type: StartedSharedGroupDto })
  @ApiForbiddenResponse({
    description:
      '`chat.shared_stopped`, `chat.shared_unchecked` or `chat.shared_too_new`, each about the caller. `chat.shared_wait` when they sent these people 3 messages in groups they left, and nobody of another chapter wrote back.',
  })
  @ApiNotFoundResponse({
    description:
      'Somebody can’t be in it. The same answer whoever it is and whatever the reason.',
  })
  @ApiTooManyRequestsResponse({
    description: '`chat.shared_group_daily_limit`.',
  })
  startGroup(
    @Body() dto: StartSharedGroupDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<StartedSharedGroupDto> {
    return this.conversations.startGroup(
      chapterId,
      userId,
      dto.people.map(({ user_id, chapter_id }) => ({ user_id, chapter_id })),
      dto.from_all === true,
    );
  }

  @Post('requests')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Ask to write to someone at another chapter',
    description:
      'The first message to someone the caller can’t write to straight in, which waits until they accept it. Answers a conversation instead when they can, or when that person had asked the caller. The answer never says that a request was declined or that the caller is blocked.',
  })
  @ApiCreatedResponse({ type: SentSharedRequestDto })
  @ApiForbiddenResponse({
    description:
      '`chat.shared_stopped`, `chat.shared_unchecked` or `chat.shared_too_new`, each about the caller.',
  })
  @ApiNotFoundResponse({
    description:
      'The caller can’t ask them. The same answer whatever the reason.',
  })
  @ApiConflictResponse({
    description:
      '`chat.shared_already_asked`: one request for each pair of people.',
  })
  @ApiTooManyRequestsResponse({
    description:
      '`chat.shared_request_daily_limit`, `chat.shared_request_weekly_limit` or `chat.shared_request_chapter_limit`. `chat.shared_daily_limit` when it would have started a conversation.',
  })
  sendRequest(
    @Body() dto: SendSharedRequestDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SentSharedRequestDto> {
    return this.requests.send(
      chapterId,
      userId,
      { user_id: dto.user_id, chapter_id: dto.chapter_id },
      { words: dto.content, clientMessageId: dto.client_message_id },
    );
  }

  @Post('requests/:id/open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Mark a request the caller was sent as looked at',
    description: 'Clears its notification too. The sender is never told.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'It isn’t in the caller’s list.' })
  openRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    return this.requests.open(chapterId, userId, id);
  }

  @Post('requests/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept a request, which makes it a conversation',
    description: 'Accepting it again answers the same conversation.',
  })
  @ApiOkResponse({ type: SharedDirectDto })
  @ApiForbiddenResponse({
    description: '`chat.shared_stopped`, about the caller.',
  })
  @ApiNotFoundResponse({ description: 'It isn’t in the caller’s list.' })
  acceptRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedDirectDto> {
    return this.requests.accept(chapterId, userId, id);
  }

  @Post('requests/:id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Decline a request, and block who sent it with `block`',
    description:
      'The sender is never told of either. The caller can still write first, which accepts it.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'It isn’t in the caller’s list.' })
  @FeatureEvent(
    'shared-request-declined',
    ({ body }: FeatureEventInput<DeclineSharedRequestDto | undefined>) => ({
      block: body?.block === true,
    }),
  )
  declineRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineSharedRequestDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    return this.requests.decline(chapterId, userId, id, dto?.block === true);
  }

  @Get(':id/people')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Who is in a conversation between chapters' })
  @ApiOkResponse({ type: SharedConversationPeopleDto })
  people(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedConversationPeopleDto> {
    return this.conversations.people(channelId, chapterId, userId);
  }
}
