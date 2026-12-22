import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  InternalServerErrorException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { GifService } from '../../application/services/gif.service';
import { ChatService } from '../../application/services/chat.service';
import {
  ChatMentionService,
  toMentionRoleEntry,
} from '../../application/services/chat-mention.service';
import { ChatAttachmentService } from '../../application/services/chat-attachment.service';
import { ChatLinkPreviewService } from '../../application/services/chat-link-preview.service';
import { ChatNotificationPreferenceService } from '../../application/services/chat-notification-preference.service';
import { ChatCategoryService } from '../../application/services/chat-category.service';
import { ChannelAccessListService } from '../../application/services/channel-access-list.service';
import { ChatReactionService } from '../../application/services/chat-reaction.service';
import { ChatFindTimeService } from '../../application/services/chat-find-time.service';
import { RbacService } from '../../application/services/rbac.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  FreeTier,
  SubscriptionExempt,
} from '../decorators/subscription.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  CARD_VOTE_ACTION_TYPE,
  cardPollChoiceMode,
  cardPollOptionIds,
  cardVoteSelection,
  type CardPollPayload,
} from '#domain/utils/poll-vote-rules';
import { isReactionActionType } from '#domain/utils/message-action-types';
import {
  CreateChannelDto,
  DeletedMessagesResponseDto,
  FindDeletedMessagesDto,
  SetChannelDisplayLockDto,
  UpdateChannelDto,
  CreateDmDto,
  CreateGroupDmDto,
  NameGroupConversationDto,
  AddChannelMemberDto,
  ChannelMemberDto,
  CategoryFollowersDto,
  CreateCategoryDto,
  UpdateCategoryDto,
  SendMessageDto,
  EditMessageDto,
  SetMessageFlagDto,
  ReactionDto,
  ChatMessageActionDto,
  RequestChatUploadUrlDto,
  ChatUploadUrlResponseDto,
  RequestChatUploadUrlsDto,
  ChatUploadTicketsDto,
  ChannelUnreadCountDto,
  ChannelReadStampDto,
  MarkChannelReadQueryDto,
  ChannelLatestMessageDto,
  MentionRoleDto,
  MentionRolesQueryDto,
  ChannelAccessNameDto,
  ChannelAccessOptionDto,
  SetChannelNotificationLevelDto,
  ChannelMuteDto,
  ClearedChannelNotificationPreferenceDto,
  MuteChannelDto,
  SetChapterChatLevelDto,
  ChapterChatLevelDto,
  ChannelNotificationPreferenceDto,
  SetKindNotificationLevelDto,
  KindNotificationPreferenceDto,
  ClearedKindNotificationPreferenceDto,
  ResolveAuthorAvatarsDto,
  ListLinkPreviewImagesQueryDto,
  ListMessagesAttachmentsQueryDto,
  GetChannelMessagesQueryDto,
  ChannelOpenDto,
  ChatMessageDto,
  ForwardMessageDto,
  ForwardResultDto,
  ScheduleFindTimeDto,
} from '../dtos/chat.dto';
import type {
  ChannelType,
  ChatChannel,
  ChatMessage,
} from '#domain/entities/chat.entity';
import {
  ChatChannelOpenService,
  type ChannelOpenView,
} from '../../application/services/chat-channel-open.service';
import { KeepsGuardReads } from '../decorators/keeps-guard-reads.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { parseBooleanQueryParam } from '../utils/query-boolean';

/** What `POST :id/messages` answers with. */
type SentMessage = Awaited<ReturnType<ChatService['sendMessage']>>;

/** What `POST messages/:messageId/actions` answers with. */
type RecordedMessageAction = Awaited<
  ReturnType<ChatReactionService['recordMessageAction']>
>;

@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('channels')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly attachments: ChatAttachmentService,
    private readonly notificationPreferences: ChatNotificationPreferenceService,
    private readonly categories: ChatCategoryService,
    private readonly reactions: ChatReactionService,
    private readonly rbacService: RbacService,
    private readonly mentions: ChatMentionService,
    private readonly accessLists: ChannelAccessListService,
    private readonly gifs: GifService,
    private readonly linkPreviews: ChatLinkPreviewService,
    private readonly findTimes: ChatFindTimeService,
    private readonly channelOpen: ChatChannelOpenService,
  ) {}

  // ── Channels ─────────────────────────────────────────────────────────

  @Get()
  @VerifySessionLocally()
  @ApiOperation({ summary: 'List chapter channels' })
  async listChannels(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.getChannelList(chapterId, userId);
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path, resolving it as
  // `getChannel('unread')` and answering 404 for a route that exists.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('unread')
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Unread and mention counts for every channel the caller can read',
  })
  @ApiOkResponse({ type: ChannelUnreadCountDto, isArray: true })
  async getUnreadCounts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelUnreadCountDto[]> {
    return this.chatService.getUnreadCounts(chapterId, userId);
  }

  // MUST stay above `@Get(':id')`, for the same reason as `unread` above.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('latest')
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'The latest message in every channel the caller can read, for the channel list previews',
  })
  @ApiOkResponse({ type: ChannelLatestMessageDto, isArray: true })
  async getLatestMessages(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelLatestMessageDto[]> {
    return this.chatService.getLatestMessages(chapterId, userId);
  }

  // MUST stay above `@Get(':id')`, for the same reason as `unread`: `:id`
  // would resolve this as `getChannel('access-options')`.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('access-options')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary:
      'What a channel or category’s who-can-see and who-can-post lists can name: tiers, then roles, with who holds each',
  })
  @ApiOkResponse({ type: ChannelAccessOptionDto, isArray: true })
  async getChannelAccessOptions(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChannelAccessOptionDto[]> {
    return this.accessLists.listOptions(chapterId);
  }

  // MUST stay above `@Get(':id')`, for the same reason as `unread` directly
  // above: `:id` would resolve this as `getChannel('mention-roles')`.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('mention-roles')
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'The chapter roles, tiers and groups the caller’s @-mention picker offers, with whether the caller may ping each',
  })
  @ApiOkResponse({ type: MentionRoleDto, isArray: true })
  async getMentionRoles(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: MentionRolesQueryDto,
  ): Promise<MentionRoleDto[]> {
    const roles = await this.mentions.listMentionRolesScoped(
      chapterId,
      userId,
      query.channel_id,
    );
    return roles.map(toMentionRoleEntry);
  }

  // MUST stay above `@Get(':id')`, for the same reason as `unread` directly
  // above — `:id` is a single segment and would resolve this as
  // `getChannel('notification-preferences')`.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('notification-preferences')
  @VerifySessionLocally()
  @ApiOperation({
    summary: "The caller's own per-channel notification levels",
  })
  @ApiOkResponse({ type: ChannelNotificationPreferenceDto, isArray: true })
  async getChannelNotificationPreferences(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelNotificationPreferenceDto[]> {
    return this.notificationPreferences.getChannelNotificationPreferences(
      chapterId,
      userId,
    );
  }

  // Two segments, so `@Get(':id')` (a single segment) cannot swallow this the
  // way it would swallow a bare literal. Kept beside the channel-scoped read
  // above because they answer the same question for the scope arms (the chapter-wide one is
  // below), and a
  // reader looking for one should find the other.
  @Get('notification-preferences/kinds')
  @ApiOperation({
    summary:
      "The caller's own per-message-kind notification overrides; level is null where none is set. For the level actually applied to a channel, read GET /v1/channels/notification-preferences.",
  })
  @ApiOkResponse({ type: KindNotificationPreferenceDto, isArray: true })
  async getKindNotificationPreferences(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<KindNotificationPreferenceDto[]> {
    return this.notificationPreferences.getKindNotificationPreferences(
      chapterId,
      userId,
    );
  }

  @Put('notification-preferences/kinds/:kind')
  @ApiOperation({
    summary: "Set the caller's notification level for one message kind",
  })
  @ApiOkResponse({ type: KindNotificationPreferenceDto })
  async setKindNotificationLevel(
    @Param('kind') kind: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SetKindNotificationLevelDto,
  ): Promise<KindNotificationPreferenceDto> {
    return this.notificationPreferences.setKindNotificationLevel(
      chapterId,
      userId,
      kind,
      dto.level,
    );
  }

  @Delete('notification-preferences/kinds/:kind')
  @ApiOperation({
    summary:
      "Clear the caller's override for one message kind, returning it to the default",
  })
  @ApiOkResponse({ type: ClearedKindNotificationPreferenceDto })
  async clearKindNotificationLevel(
    @Param('kind') kind: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ClearedKindNotificationPreferenceDto> {
    return this.notificationPreferences.clearKindNotificationLevel(
      chapterId,
      userId,
      kind,
    );
  }

  // Two segments like the kind routes, so `@Get(':id')` cannot swallow it.
  @Get('notification-preferences/chapter')
  @ApiOperation({
    summary:
      "The caller's chapter-wide chat level: every (Every message), all (each channel at its default) or mentions (Mentions and DMs only)",
  })
  @ApiOkResponse({ type: ChapterChatLevelDto })
  async getChapterChatLevel(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChapterChatLevelDto> {
    return this.notificationPreferences.getChapterChatLevel(chapterId, userId);
  }

  @Put('notification-preferences/chapter')
  @ApiOperation({
    summary: "Set the caller's chapter-wide chat level",
  })
  @ApiOkResponse({ type: ChapterChatLevelDto })
  async setChapterChatLevel(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SetChapterChatLevelDto,
  ): Promise<ChapterChatLevelDto> {
    return this.notificationPreferences.setChapterChatLevel(
      chapterId,
      userId,
      dto.level,
    );
  }

  @Get(':id')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Get channel by ID' })
  async getChannel(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.getChannel(id, chapterId, userId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.CHANNELS_CREATE)
  @ApiOperation({
    summary: 'Create a channel',
    description:
      "Sending `who_can_see` or `who_can_post` also needs channels:manage (403 without it), the permission that sets those lists on `PATCH` (#7905). Left out, the new channel copies its category's lists.",
  })
  @FeatureEvent(
    'channel-created',
    ({ result }: FeatureEventInput<CreateChannelDto, ChatChannel>) => ({
      type: result.type,
      is_read_only: result.is_read_only,
      has_category: result.category_id != null,
    }),
  )
  async createChannel(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateChannelDto,
  ) {
    // Who can see and post are set by `channels:manage` everywhere else
    // (`PATCH /v1/channels/:id`, `access-options`), so a caller holding only
    // `channels:create` may make a channel but not pick its lists: left out,
    // the channel copies its category's (#7905). `null` is a list too (it
    // means everyone), so only `undefined` counts as left out.
    if (
      (dto.who_can_see !== undefined || dto.who_can_post !== undefined) &&
      !(await this.rbacService.memberHasAnyPermission(chapterId, userId, [
        SystemPermissions.CHANNELS_MANAGE,
      ]))
    ) {
      throw new ForbiddenException(
        "Setting a channel's who can see or who can post needs channels:manage",
      );
    }
    return this.chatService.createChannel(
      {
        chapter_id: chapterId,
        name: dto.name,
        description: dto.description,
        type: dto.type as ChannelType,
        who_can_see: dto.who_can_see,
        who_can_post: dto.who_can_post,
        category_id: dto.category_id,
        display_locked: dto.display_locked,
        required_permissions: dto.required_permissions,
        is_read_only: dto.is_read_only,
      },
      userId,
    );
  }

  @Patch(':id')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary: 'Update a channel',
    description:
      'Refused (400) on a DM or group DM, whatever the body: a direct conversation belongs to its members, not the chapter (#3633).',
  })
  async updateChannel(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChannelDto,
  ) {
    return this.chatService.updateChannel(id, chapterId, dto);
  }

  @Put(':id/display-lock')
  @ApiOperation({
    summary:
      "Set or clear Always formal on a channel (the channel's creator, or channels:manage)",
  })
  async setChannelDisplayLock(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SetChannelDisplayLockDto,
  ) {
    // Resolved here rather than by `@RequirePermissions`, as `deleteMessage`
    // does: the channel's creator may set it without `channels:manage`
    // (Winston's decision on #3787), so the route stays open to members and
    // the service decides.
    const hasManagePermission = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.CHANNELS_MANAGE],
    );
    return this.chatService.setDisplayLock(
      id,
      chapterId,
      userId,
      hasManagePermission,
      dto.display_locked,
    );
  }

  @Delete(':id')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary: 'Delete a channel',
    description:
      'Refused (400) on a DM, a group DM (#3633) and the audit log channel (#3909); nothing is deleted.',
  })
  async deleteChannel(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.chatService.deleteChannel(id, chapterId);
    return { success: true };
  }

  @Post('dm')
  @ApiOperation({
    summary: 'Get or create a 1-on-1 DM channel',
    description:
      'A new DM is only with a member of your chapter (404 otherwise, whether or not the id is anyone), and never with yourself (400). Reopening a DM you already have always works. On the default write limit: opening a DM is how a member reopens one, so a lower ceiling would get in the way of an officer messaging new members one after another.',
  })
  // Get-or-create, and the result does not say which: reopening an existing
  // DM counts the same as starting one.
  @FeatureEvent('dm-opened')
  async getOrCreateDm(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateDmDto,
  ) {
    return this.chatService.getOrCreateDm(
      { chapter_id: chapterId, member_ids: [userId, dto.member_id] },
      userId,
    );
  }

  @Post('group-dm')
  @ApiOperation({
    summary: 'Create a group DM channel',
    description:
      "Everyone in `member_ids` must be a member of your chapter (404 otherwise, naming no one). Each call makes a new conversation in every listed member's list, so it is held to 10 a minute.",
  })
  // Not idempotent: every call adds a conversation to each member's list.
  @ThrottleFanOutWrite()
  async createGroupDm(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateGroupDmDto,
  ) {
    // The service counts each person once, however their id is spelled.
    return this.chatService.createGroupDm(
      chapterId,
      [userId, ...dto.member_ids],
      dto.name,
    );
  }

  /**
   * No extra `@RequirePermissions`: same reasoning as `markRead` below — a
   * member is leaving a channel they can already read, and the authorization
   * that matters (DM membership) is `assertChannelAccess` in the service, not
   * a chapter-wide permission.
   *
   * The handler keeps its `leaveGroupDm` name because the generated contract's
   * `operationId` derives from it, and renaming an operation breaks every
   * client generated against the old one. What it does now depends on the
   * channel type: see `ChatService.leaveChannel`.
   */
  @Post(':id/leave')
  @ApiOperation({
    summary: 'Leave a Group DM, or hide a 1-on-1 DM from your own list',
  })
  async leaveGroupDm(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.chatService.leaveChannel(channelId, chapterId, userId);
    return { success: true };
  }

  /**
   * No extra `@RequirePermissions`, as for `leave` above: a group
   * conversation belongs to its members, and the authorization that matters
   * (being one of them) is `assertChannelAccess` in the service. An officer
   * who is not in the group gets the same 403 as anyone.
   */
  @Put(':id/name')
  @ApiOperation({
    summary: 'Name a group DM, or clear its name',
    description:
      'Any current member of the group may. `name: null` goes back to a conversation named for its people. 400 on a 1-on-1 DM or a chapter channel (an officer renames a channel with `PATCH /v1/channels/{id}`), 403 for a member who is not in the group, 404 for a channel outside your chapter.',
  })
  async nameGroupConversation(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: NameGroupConversationDto,
  ) {
    return this.chatService.nameGroupConversation(
      channelId,
      chapterId,
      userId,
      dto.name,
    );
  }

  /**
   * Everyone who can read the channel, for the member list beside it (#3536).
   * Any reader of the channel may ask; a non-reader gets 403, and a channel in
   * another chapter 404, from the same check every channel read goes through.
   */
  @Get(':id/members')
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Everyone who can read a channel, with their top role rank',
  })
  @ApiOkResponse({ type: ChannelMemberDto, isArray: true })
  async listChannelMembers(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) channelId: string,
  ): Promise<ChannelMemberDto[]> {
    return this.chatService.listChannelMembers(channelId, chapterId, userId);
  }

  /**
   * The names and colours of a channel's who-can-see and who-can-post
   * entries (#7833), for its details' role pills. Any reader of the channel
   * may ask, through the same check as every channel read; who holds each
   * stays `access-options`', for `channels:manage`.
   */
  @Get(':id/access-names')
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      "The names and colors of what a channel's who-can-see and who-can-post lists name",
  })
  @ApiOkResponse({ type: ChannelAccessNameDto, isArray: true })
  async getChannelAccessNames(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) channelId: string,
  ): Promise<ChannelAccessNameDto[]> {
    const channel = await this.chatService.getChannel(
      channelId,
      chapterId,
      userId,
    );
    return this.accessLists.namesFor(chapterId, [
      ...(channel.who_can_see ?? []),
      ...(channel.who_can_post ?? []),
    ]);
  }

  /**
   * PRIVATE channel membership (#1302). `channels:manage`, like `PATCH` and
   * `DELETE` on a channel, and deliberately not per-user ACL'd: an officer
   * can manage a private channel they cannot read. Rules:
   * `ChatService.addPrivateChannelMember` / `removePrivateChannelMember`.
   */
  @Post(':id/members')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Add a chapter member to a private channel' })
  async addChannelMember(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) channelId: string,
    @Body() dto: AddChannelMemberDto,
  ) {
    return this.chatService.addPrivateChannelMember(
      channelId,
      chapterId,
      dto.user_id,
    );
  }

  @Delete(':id/members/:userId')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary:
      'Remove someone from a private channel (409 if it would leave no chapter member who can read it)',
  })
  async removeChannelMember(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) channelId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.chatService.removePrivateChannelMember(
      channelId,
      chapterId,
      userId,
    );
  }

  // ── Categories ───────────────────────────────────────────────────────

  @Get('categories/list')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'List channel categories' })
  async listCategories(@CurrentChapterId() chapterId: string) {
    return this.categories.getCategories(chapterId);
  }

  @Post('categories')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Create a channel category' })
  async createCategory(
    @CurrentChapterId() chapterId: string,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categories.createCategory({
      chapter_id: chapterId,
      name: dto.name,
      display_order: dto.display_order,
      who_can_see: dto.who_can_see,
      who_can_post: dto.who_can_post,
    });
  }

  @Patch('categories/:id')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Update a channel category' })
  async updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categories.updateCategory(id, chapterId, dto);
  }

  /**
   * Every channel that follows the category (#7906), including ones the
   * caller can't read, which come back as a count: the who-can-see-and-post
   * editor names what a save will move, and `GET /v1/channels` lists only
   * what the caller reads.
   */
  @Get('categories/:id/followers')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary:
      'List the channels that follow a category and move with it when its lists change',
  })
  @ApiOkResponse({ type: CategoryFollowersDto })
  async getCategoryFollowers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CategoryFollowersDto> {
    return this.categories.getFollowers(id, chapterId, userId);
  }

  @Delete('categories/:id')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Delete a channel category' })
  async deleteCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
  ) {
    await this.categories.deleteCategory(id, chapterId);
    return { success: true };
  }

  // ── Messages ─────────────────────────────────────────────────────────

  /**
   * Declared response schema, not decoration. Without it `openapi.json` carries
   * no 200 body for this route and `openapi-typescript` types the response
   * `never` (#1049) — which is how `sender_blocked` came to be emitted by the
   * API and invisible to every typed client, leaving the machine-readable half
   * of `spec/behavior/chat/README.md` § The masking contract unreachable.
   */
  @Get(':id/messages')
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Get channel message history (supports since= reconnect replay)',
  })
  @ApiOkResponse({ type: ChatMessageDto, isArray: true })
  async getMessages(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: GetChannelMessagesQueryDto,
  ) {
    return this.chatService.getMessages(channelId, chapterId, userId, {
      limit: query.limit,
      before: query.before,
      since: query.since,
    });
  }

  /**
   * Everything the channel screen reads when it opens, in one request
   * (#7465): the channel, its newest page with reactions, files and link
   * images, the member list, the mention picker and the background. Each
   * part is what its own route answers and is decided by the same service
   * method, so the old routes stay for shipped builds and for every later
   * read. No `@VerifySessionLocally`: it returns signed URLs to files.
   */
  @Get(':id/open')
  @ApiOperation({
    summary:
      'What a channel screen reads when it opens: the channel, its newest messages with their reactions, files and link images, members, mention roles and background',
  })
  @ApiOkResponse({ type: ChannelOpenDto })
  async openChannel(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelOpenView> {
    return this.channelOpen.open(channelId, chapterId, userId);
  }

  @Post(':id/messages')
  @KeepsGuardReads()
  @ApiOperation({
    summary: 'Send a message (hot path; idempotent on client_message_id)',
  })
  // A retry on the same `client_message_id` answers `deduplicated: true`, and
  // records nothing: the message was counted when it was first written.
  @FeatureEvent(
    'message-sent',
    ({ body, result }: FeatureEventInput<SendMessageDto, SentMessage>) =>
      result.deduplicated
        ? null
        : {
            kind: result.message.kind ?? 'text',
            is_reply: !!result.message.reply_to_id,
            // From the request, not `metadata.attachment_count`: with no
            // attachments the row's metadata is the client's own, verbatim.
            attachment_count: Array.isArray(body.attachments)
              ? body.attachments.length
              : 0,
          },
  )
  // Web's `/poll` and New poll dialog, and mobile's New poll sheet, post a `kind: 'poll'` message
  // through this route (`buildPollMessage` in `@repo/chat-core/polls`).
  @FeatureEvent(
    'poll-created',
    ({ body, result }: FeatureEventInput<SendMessageDto, SentMessage>) => {
      if (result.deduplicated || result.message.kind !== 'poll') return null;
      // Read as the card vote rules read it (`poll-vote-rules.ts`).
      const poll = (body.payload ?? {}) as CardPollPayload;
      return {
        choice_mode: cardPollChoiceMode(poll),
        option_count: cardPollOptionIds(poll)?.length ?? 0,
        has_expiry: typeof poll.closes_at === 'string' && poll.closes_at !== '',
      };
    },
  )
  // `/announce` posts a `kind: 'announcement'` message through this route.
  @FeatureEvent(
    'announcement-posted',
    ({ result }: FeatureEventInput<SendMessageDto, SentMessage>) =>
      result.deduplicated || result.message.kind !== 'announcement' ? null : {},
  )
  async sendMessage(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Body() dto: SendMessageDto,
  ) {
    // Checked before the send, so a GIF this server's search didn't hand out
    // is a 400 and nothing is written (#4631).
    const gif = dto.gif ? this.gifs.messageGif(dto.gif) : null;
    const sent = await this.chatService.sendMessage({
      chapter_id: chapterId,
      channel_id: channelId,
      sender_id: userId,
      content: dto.content,
      client_message_id: dto.client_message_id,
      kind: dto.kind,
      payload: dto.payload,
      reply_to_id: dto.reply_to_id,
      thread_root_id: dto.thread_root_id,
      metadata: dto.metadata,
      attachments: dto.attachments,
      gif,
      mention_picks: dto.mention_picks,
      enabled_modules: enabledModules,
      // A role picker (#4958) is an officer's post listing marked roles;
      // the service calls this after its replay check.
      assertRolePicker: (roleIds) =>
        this.rbacService.assertMayPostRolePicker(chapterId, userId, roleIds),
    });
    // Tells the provider what got sent, which tunes its results; never fails
    // the send.
    if (gif && !sent.deduplicated) this.gifs.recordShare(gif.id);
    return sent;
  }

  /**
   * Attachments on up to 50 messages of this channel at once, keyed by message
   * id (#5667): what a message list renders, in one request instead of one per
   * message. Same rules as `listMessageAttachments`, applied per message. A
   * GET so it stays a read everywhere a read is treated differently: the
   * `read` rate limit (100 a minute, not `write`'s 30) and a chapter whose
   * subscription lapsed, which keeps reading its chat. Three segments, so it
   * cannot meet `:id/messages/:messageId/attachments`.
   */
  @Get(':id/messages/attachments')
  @ApiOperation({
    summary:
      'Attachments on several messages, with signed download URLs, keyed by message id',
  })
  async listMessagesAttachments(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Query() query: ListMessagesAttachmentsQueryDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.attachments.listAttachmentsForMessages(
      channelId,
      chapterId,
      userId,
      query.message_ids,
    );
  }

  /**
   * Signed URLs for the link preview images of up to 50 messages in this
   * channel, keyed by message id (#4806). A route of its own for the reason
   * attachments have one: the URLs expire, and a Realtime echo carries no
   * join. `link_preview.has_image` on the row says it is worth calling. Three
   * segments, so it cannot meet `:id/messages/:messageId/attachments`.
   */
  @Get(':id/messages/link-preview-images')
  @ApiOperation({
    summary:
      'Signed URLs for link preview images on several messages, keyed by message id',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: { type: 'string', nullable: true },
    },
  })
  async listLinkPreviewImages(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Query() query: ListLinkPreviewImagesQueryDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<Record<string, string | null>> {
    return this.linkPreviews.imageUrls(
      channelId,
      chapterId,
      userId,
      query.message_ids,
    );
  }

  /**
   * Attachments on one message, each with a signed download URL.
   *
   * A route of its own rather than a field on the message read: the URLs expire,
   * so they have to be minted when they are about to be used, and the clients'
   * message caches are fed partly by Realtime rows, which cannot carry a join at
   * all. `metadata.attachment_count` on the message row is what tells a client
   * this is worth calling.
   */
  @Get(':id/messages/:messageId/attachments')
  @ApiOperation({
    summary: 'Attachments on a message, with signed download URLs',
  })
  async listMessageAttachments(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.attachments.listMessageAttachments(
      channelId,
      chapterId,
      userId,
      messageId,
    );
  }

  /**
   * Signed URLs for imported-author avatars (#1231).
   *
   * A route of its own for the same reason `listMessageAttachments` is: the
   * URLs expire, so they mint on request rather than riding a cacheable
   * message field. Nested under `:id` like `listMessageAttachments` — the
   * avatar path set is derived server-side from the given message ids
   * (`ChatAttachmentService.resolveAuthorAvatars` → `findAuthorAvatarPaths`), never
   * from a caller-supplied storage path, so the ordinary channel-access
   * check applies exactly as it does for attachments.
   */
  @Post(':id/messages/avatars')
  @ApiOperation({
    summary: "Signed download URLs for a set of messages' author avatars",
  })
  async resolveAuthorAvatars(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Body() dto: ResolveAuthorAvatarsDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.attachments.resolveAuthorAvatars(
      channelId,
      chapterId,
      userId,
      dto.message_ids,
    );
  }

  /**
   * Which tray pushes quote a deleted message (#5154). The phone sends the
   * `messageId`s of the single-message chat pushes still in its tray when it
   * comes to the foreground, and takes the answered ones out, so a message
   * deleted while the app was closed doesn't sit in Notification Center.
   * A POST because the id list can be long; it changes nothing, so it is
   * `@SubscriptionExempt()`: a locked chapter is read-only, and a POST would
   * otherwise count as a write there and leave a removed message's text in
   * every member's tray until the chapter pays.
   */
  @Post('messages/deleted')
  @SubscriptionExempt()
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Which of these messages were deleted, among those the caller can read',
  })
  @ApiOkResponse({ type: DeletedMessagesResponseDto })
  async findDeletedMessages(
    @Body() dto: FindDeletedMessagesDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<DeletedMessagesResponseDto> {
    return {
      deleted_ids: await this.chatService.findDeletedMessageIds(
        chapterId,
        userId,
        dto.message_ids,
      ),
    };
  }

  @Patch('messages/:messageId')
  @ApiOperation({ summary: 'Edit a message (own only)' })
  async editMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: EditMessageDto,
  ) {
    return this.chatService.editMessage(
      messageId,
      chapterId,
      userId,
      dto.content,
      dto.mention_picks,
    );
  }

  @Delete('messages/:messageId')
  @ApiOperation({
    summary:
      'Delete a message (soft delete; own message, or any in an accessible channel with channels:manage)',
  })
  async deleteMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    // spec/behavior/chat/README.md lets a `channels:manage` holder moderate
    // other members' messages. This route previously hardcoded `false`, so that
    // path could never fire. Resolving the permission here (rather than via
    // @RequirePermissions) keeps the endpoint open to authors deleting their
    // own messages; the service still re-checks channel access in the active
    // chapter before honouring either path.
    const hasManagePermission = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.CHANNELS_MANAGE],
    );

    return this.chatService.deleteMessage(
      messageId,
      chapterId,
      userId,
      hasManagePermission,
    );
  }

  /**
   * Forward a message to one channel or DM (#4864): a new text message there,
   * sent by the caller, with their optional comment and a copy of the
   * original the server builds (`forwarded_from`). The original must be
   * readable and the destination postable; a card or a deleted message is a
   * 400. A retry with the same `client_message_id` answers the forward
   * already made.
   */
  @Post('messages/:messageId/forward')
  @ApiOperation({
    summary:
      'Forward a message to a channel or DM, with an optional comment (idempotent on client_message_id)',
  })
  @ApiCreatedResponse({ type: ForwardResultDto })
  // The caller's own new row, so its `content` is their comment, unmasked. A
  // retry on the same `client_message_id` answers `deduplicated: true` and
  // records nothing: the forward was counted when it was first made.
  @FeatureEvent(
    'message-forwarded',
    ({
      result,
    }: FeatureEventInput<
      ForwardMessageDto,
      ChatMessage & { deduplicated: boolean }
    >) =>
      result.deduplicated
        ? null
        : {
            has_comment:
              typeof result.content === 'string' &&
              result.content.trim() !== '',
          },
  )
  async forwardMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ForwardMessageDto,
  ) {
    return this.chatService.forwardMessage({
      message_id: messageId,
      chapter_id: chapterId,
      sender_id: userId,
      channel_id: dto.channel_id,
      content: dto.content,
      client_message_id: dto.client_message_id,
      mention_picks: dto.mention_picks,
    });
  }

  // ── Sign-up and form cards (#3926) ───────────────────────────────────

  @Post('messages/:messageId/close')
  @ApiOperation({
    summary:
      'Close a sign-up, form or Find a time card early (its creator, or channels:manage); answers already made stay',
  })
  // The closed row, so a client can draw the close before its Realtime echo.
  @ApiCreatedResponse({ type: ChatMessageDto })
  async closeCard(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    // A Find a time card is the Events module's (#6335).
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ) {
    // Resolved here rather than by `@RequirePermissions`, as `deleteMessage`
    // does: the card's creator needs no permission. Lazy: asked only when the
    // caller isn't the creator.
    return this.chatService.closeCard(
      messageId,
      chapterId,
      userId,
      () =>
        this.rbacService.memberHasAnyPermission(chapterId, userId, [
          SystemPermissions.CHANNELS_MANAGE,
        ]),
      enabledModules,
    );
  }

  // ── Find a time (#6335) ──────────────────────────────────────────────

  @Post('messages/:messageId/schedule')
  @ApiOperation({
    summary:
      'Link the event the organizer made from a Find a time card (its creator, or channels:manage); closes the card',
  })
  // The scheduled row, so a client can draw it before its Realtime echo.
  @ApiCreatedResponse({ type: ChatMessageDto })
  async scheduleFindTime(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ScheduleFindTimeDto,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ) {
    // Who may schedule is Close's rule, resolved the same way.
    return this.findTimes.schedule(
      messageId,
      chapterId,
      userId,
      { option_id: dto.option_id, event_id: dto.event_id },
      () =>
        this.rbacService.memberHasAnyPermission(chapterId, userId, [
          SystemPermissions.CHANNELS_MANAGE,
        ]),
      enabledModules,
    );
  }

  // ── Pins ─────────────────────────────────────────────────────────────

  @Get(':id/pins')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Get pinned messages in a channel' })
  // Masked exactly like `GET :id/messages`, so it owes the same declared
  // schema — a pin is channel content that stays in front of the blocker
  // indefinitely, and a client cannot honour `sender_blocked` it cannot see.
  @ApiOkResponse({ type: ChatMessageDto, isArray: true })
  async getPinnedMessages(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.getPinnedMessages(channelId, chapterId, userId);
  }

  @Post('messages/:messageId/pin')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Pin a message' })
  async pinMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.pinMessage(messageId, chapterId, userId);
  }

  @Delete('messages/:messageId/pin')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({ summary: 'Unpin a message' })
  async unpinMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.unpinMessage(messageId, chapterId, userId);
  }

  // ── Flags (#3921) ────────────────────────────────────────────────────

  /**
   * Open to every member who can read the channel: the service decides
   * whether the caller may replace an existing flag, so `channels:manage` is
   * resolved here rather than required, as `deleteMessage` does.
   */
  @Put('messages/:messageId/flag')
  @ApiOperation({
    summary:
      'Flag a message (anyone on an unflagged message; sender, flagger or channels:manage to replace)',
  })
  @ApiOkResponse({ type: ChatMessageDto })
  @FeatureEvent(
    'message-flagged',
    ({ body }: FeatureEventInput<SetMessageFlagDto, unknown>) => ({
      flag: body.flag,
    }),
  )
  async setMessageFlag(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SetMessageFlagDto,
  ) {
    const hasManagePermission = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.CHANNELS_MANAGE],
    );
    return this.chatService.setMessageFlag(
      messageId,
      chapterId,
      userId,
      hasManagePermission,
      dto.flag,
    );
  }

  @Delete('messages/:messageId/flag')
  @ApiOperation({
    summary:
      "Remove a message's flag (its sender, whoever added it, or channels:manage)",
  })
  @ApiOkResponse({ type: ChatMessageDto })
  async clearMessageFlag(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    const hasManagePermission = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.CHANNELS_MANAGE],
    );
    return this.chatService.clearMessageFlag(
      messageId,
      chapterId,
      userId,
      hasManagePermission,
    );
  }

  // ── Link previews (#4806) ────────────────────────────────────────────

  /**
   * The sender's "Remove preview": the card goes for everyone and the link
   * stays plain. Only the sender; the service checks it.
   */
  @Delete('messages/:messageId/link-preview')
  @ApiOperation({
    summary: "Remove a message's link preview card (its sender only)",
  })
  @ApiOkResponse({ type: ChatMessageDto })
  async removeLinkPreview(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.linkPreviews.remove(messageId, chapterId, userId);
  }

  // ── Actions (chat_message_actions hot-path: reactions / votes / RSVPs) ──

  @Post('messages/:messageId/actions')
  @ApiOperation({
    summary:
      'Record a reaction / vote / sign-up claim / card action (hot path; atomic dedup; vote and sign-up claim UPSERT; 409 on a full sign-up slot)',
  })
  // Neither event carries the `action_type`: a reaction's holds the emoji, and
  // any other is free-form. A repeated reaction answers `deduplicated: true`
  // and records nothing. Removing one goes to `chat_message_actions` directly
  // (`unreact` in `@repo/chat-core/chat-client`), so no event sees it.
  @FeatureEvent(
    'message-reacted',
    ({
      body,
      result,
    }: FeatureEventInput<ChatMessageActionDto, RecordedMessageAction>) =>
      typeof body.action_type === 'string' &&
      isReactionActionType(body.action_type) &&
      !result.deduplicated
        ? {}
        : null,
  )
  // The chat poll card's vote. A vote is never `deduplicated`: a second one
  // replaces the first (ADR-07) and answers `updated: true`, even when it
  // picks the same option again, so `is_revote` means "replaced an earlier
  // vote", not "changed the answer". A multi-choice vote with nothing selected
  // clears the vote, which is not a vote cast.
  @FeatureEvent(
    'poll-voted',
    ({
      body,
      result,
    }: FeatureEventInput<ChatMessageActionDto, RecordedMessageAction>) => {
      if (body.action_type !== CARD_VOTE_ACTION_TYPE || result.deduplicated) {
        return null;
      }
      const selectedCount = cardVoteSelection(body.payload).length;
      if (selectedCount === 0) return null;
      return {
        surface: 'card',
        selected_count: selectedCount,
        is_revote: result.updated === true,
      };
    },
  )
  async recordMessageAction(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Body() dto: ChatMessageActionDto,
  ) {
    return this.reactions.recordMessageAction(
      messageId,
      chapterId,
      userId,
      { action_type: dto.action_type, payload: dto.payload },
      enabledModules,
    );
  }

  // ── Reactions ────────────────────────────────────────────────────────

  @Post('messages/:messageId/reactions')
  @KeepsGuardReads()
  @ApiOperation({ summary: 'Toggle reaction (add/remove)' })
  async toggleReaction(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ReactionDto,
  ) {
    return this.reactions.toggleReaction(
      messageId,
      chapterId,
      userId,
      dto.emoji,
    );
  }

  @Get('messages/:messageId/reactions')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Get reactions for a message' })
  async getReactions(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.reactions.getReactions(messageId, chapterId, userId);
  }

  // ── File Upload ────────────────────────────────────────────────────

  @Post(':id/upload-url')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Generate a signed upload URL for one chat file attachment. Kept for app builds already in the stores; current clients use upload-urls',
  })
  @ApiCreatedResponse({ type: ChatUploadUrlResponseDto })
  async requestUploadUrl(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestChatUploadUrlDto,
  ): Promise<ChatUploadUrlResponseDto> {
    const ticket = await this.attachments.requestChatUploadUrl(
      channelId,
      chapterId,
      userId,
      dto.filename,
      dto.content_type,
      dto.size_bytes,
      dto.with_preview ?? false,
      dto.for_thread ?? false,
      dto.duration_seconds,
    );
    return chatUploadTicketDto(ticket);
  }

  @Post(':id/upload-urls')
  @HttpCode(200)
  // Still ten requests a minute, as every upload link route is
  // (`spec/behavior/README.md` § Per-route rate limits); one request now
  // covers a whole pick (Paul, 2026-12-21, #8530).
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Signed upload URLs for every file of one pick, at most as many as a message carries, in the order asked',
  })
  @ApiOkResponse({ type: ChatUploadTicketsDto })
  async requestUploadUrls(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestChatUploadUrlsDto,
  ): Promise<ChatUploadTicketsDto> {
    const tickets = await this.attachments.requestChatUploadUrls(
      channelId,
      chapterId,
      userId,
      dto.files.map((file) => ({
        filename: file.filename,
        contentType: file.content_type,
        sizeBytes: file.size_bytes,
        withPreview: file.with_preview ?? false,
        durationSeconds: file.duration_seconds,
      })),
      dto.for_thread ?? false,
    );
    return { tickets: tickets.map(chatUploadTicketDto) };
  }

  // ── Read Receipts ────────────────────────────────────────────────────

  @Post(':id/read')
  @KeepsGuardReads()
  @ApiOperation({ summary: 'Mark channel as read' })
  @ApiCreatedResponse({ type: ChannelReadStampDto })
  async markRead(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: MarkChannelReadQueryDto,
  ): Promise<ChannelReadStampDto> {
    return this.chatService.markChannelRead(channelId, chapterId, userId, {
      previous: parseBooleanQueryParam(query.previous) === true,
    });
  }

  /**
   * Mark unread (#3723): the caller's own read cursor, so it needs only read
   * access to the message's channel, like Mark as read.
   */
  @Post('messages/:messageId/unread')
  @ApiOperation({
    summary:
      'Mark a message unread: move the caller’s read cursor to just before it',
  })
  async markMessageUnread(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.chatService.markMessageUnread(messageId, chapterId, userId);
  }

  // ── Per-channel notification level (mute) ────────────────────────────

  /**
   * Two segments, so unlike the GET above this one cannot be swallowed by
   * `@Patch(':id')` — but it is kept beside the read-receipt route, which is
   * its closest sibling: both are per-user writes scoped to one channel.
   *
   * No extra `@RequirePermissions`: the class-level `MEMBERS_VIEW` is the right
   * gate, because a member is changing *their own* notification settings for a
   * channel they can already read. The authorization that matters is
   * `assertChannelAccess` in the service, not a chapter-wide permission.
   */
  @Put(':id/notification-preference')
  @ApiOperation({
    summary: "Set the caller's notification level for a channel",
  })
  @ApiOkResponse({ type: ChannelNotificationPreferenceDto })
  async setChannelNotificationLevel(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SetChannelNotificationLevelDto,
  ): Promise<ChannelNotificationPreferenceDto> {
    return this.notificationPreferences.setChannelNotificationLevel(
      channelId,
      chapterId,
      userId,
      dto.level,
    );
  }

  /** "Follow my setting": the channel follows the caller's chapter-wide level again. */
  @Delete(':id/notification-preference')
  @ApiOperation({
    summary:
      "Clear the caller's own level for a channel, so it follows their chapter-wide chat level again",
  })
  @ApiOkResponse({ type: ClearedChannelNotificationPreferenceDto })
  async clearChannelNotificationLevel(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ClearedChannelNotificationPreferenceDto> {
    return this.notificationPreferences.clearChannelNotificationLevel(
      channelId,
      chapterId,
      userId,
    );
  }

  /**
   * Mute a channel for a while (#7833). Same gate as the level above: a
   * member's own setting for a channel they can read, checked in the service.
   */
  @Put(':id/mute')
  @ApiOperation({
    summary:
      'Mute a channel for the caller for a number of minutes; it goes back by itself when they pass',
  })
  @ApiOkResponse({ type: ChannelMuteDto })
  async muteChannel(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MuteChannelDto,
  ): Promise<ChannelMuteDto> {
    return this.notificationPreferences.muteChannel(
      channelId,
      chapterId,
      userId,
      dto.minutes,
    );
  }

  /** End the caller's running mute on a channel now. */
  @Delete(':id/mute')
  @ApiOperation({ summary: "End the caller's mute on a channel now" })
  @ApiOkResponse({ type: ChannelMuteDto })
  async unmuteChannel(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelMuteDto> {
    return this.notificationPreferences.unmuteChannel(
      channelId,
      chapterId,
      userId,
    );
  }
}

/**
 * A minted chat upload as the wire has it. Same mapping as
 * BackworkController.requestUploadUrl (#2129): the service ticket is
 * camelCase, the wire contract is snake_case.
 */
function chatUploadTicketDto(
  ticket: Awaited<ReturnType<ChatAttachmentService['requestChatUploadUrl']>>,
): ChatUploadUrlResponseDto {
  if (!ticket.signedUrl || !ticket.storagePath) {
    throw new InternalServerErrorException(
      'Storage did not return a signed upload URL or storage path.',
    );
  }
  return {
    upload_url: ticket.signedUrl,
    storage_path: ticket.storagePath,
    message_id: ticket.messageId,
    ...('previewSignedUrl' in ticket
      ? {
          preview_upload_url: ticket.previewSignedUrl,
          preview_storage_path: ticket.previewStoragePath,
        }
      : {}),
    ...(ticket.resumable ? { resumable: ticket.resumable } : {}),
  };
}
