import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SuggestionService } from '../../application/services/suggestion.service';
import { SuggestionTeamService } from '../../application/services/suggestion-team.service';
import {
  CurrentChapterId,
  CurrentUser,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  ThrottleExpensiveWrite,
  ThrottleTeamMail,
} from '../decorators/throttle-profiles.decorator';
import {
  BlockSuggestionPersonDto,
  ListSuggestionsQueryDto,
  MergeSuggestionDto,
  ReportSuggestionDto,
  SetSuggestionStateDto,
  SuggestionBlockDto,
  SuggestionCardDto,
  SuggestionDto,
  SuggestionMatchesQueryDto,
  SuggestionPageDto,
  WriteSuggestionCommentDto,
  WriteSuggestionDto,
} from '../dtos/suggestion.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * The suggestions board (#8869, `spec/behavior/suggestions.md`): one board
 * every chapter reads, so membership of any chapter is the whole gate and
 * `x-chapter-id` says which chapter's names the caller sees. `@FreeTier()`: a
 * chapter that hasn't paid can still say what it needs.
 *
 * No `@VerifySessionLocally()`: Frapp's team is told by the address Auth
 * verified.
 */
@ApiTags('Suggestions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard)
@FreeTier()
@Controller('suggestions')
export class SuggestionController {
  constructor(private readonly board: SuggestionService) {}

  @Get()
  @ApiOperation({ summary: 'A page of the suggestions every chapter reads' })
  @ApiOkResponse({ type: SuggestionPageDto })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Query() query: ListSuggestionsQueryDto,
  ): Promise<SuggestionPageDto> {
    return this.board.list(this.board.viewer(chapterId, userId, email), {
      view: query.view ?? null,
      query: query.q?.trim() || null,
      offset: query.offset ?? 0,
    });
  }

  // Declared before `:id`, so neither word is read as an id.
  @Get('matches')
  @ApiOperation({
    summary: 'Up to three suggestions that already ask for what is typed',
  })
  @ApiOkResponse({ type: [SuggestionCardDto] })
  matches(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Query() query: SuggestionMatchesQueryDto,
  ): Promise<SuggestionCardDto[]> {
    return this.board.matches(
      this.board.viewer(chapterId, userId, email),
      query.text,
    );
  }

  @Get('blocks')
  @ApiOperation({
    summary: 'People at other chapters you blocked here, without who they are',
    description:
      'Someone in your own chapter is in `GET /v1/chat/blocks` instead.',
  })
  @ApiOkResponse({ type: [SuggestionBlockDto] })
  blocks(@CurrentUser('id') userId: string): Promise<SuggestionBlockDto[]> {
    return this.board.blocks(userId);
  }

  @Delete('blocks/:blockId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unblock someone at another chapter' })
  @ApiNoContentResponse()
  unblock(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('blockId', ParseUUIDPipe) blockId: string,
  ): Promise<void> {
    return this.board.unblock(
      this.board.viewer(chapterId, userId, null),
      blockId,
    );
  }

  @Post()
  @ThrottleTeamMail()
  @ApiOperation({
    summary: 'Post a suggestion, with your upvote on it',
    description: '429 `suggestion.daily_limit` past ten in a day.',
  })
  @ApiCreatedResponse({ type: SuggestionDto })
  post(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Body() dto: WriteSuggestionDto,
  ): Promise<SuggestionDto> {
    return this.board.post(this.board.viewer(chapterId, userId, email), {
      title: dto.title,
      details: dto.details ?? '',
    });
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One suggestion and its comments',
    description:
      'A merged one answers as the one it went into, under that id. 404 `suggestion.not_found`, also for one by someone you blocked.',
  })
  @ApiOkResponse({ type: SuggestionDto })
  read(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SuggestionDto> {
    return this.board.read(this.board.viewer(chapterId, userId, email), id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change your own suggestion' })
  @ApiOkResponse({ type: SuggestionDto })
  edit(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteSuggestionDto,
  ): Promise<SuggestionDto> {
    return this.board.edit(this.board.viewer(chapterId, userId, email), id, {
      title: dto.title,
      details: dto.details ?? '',
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete your own suggestion, with its upvotes and comments',
    description:
      "When someone else's was merged into it, theirs takes its place, with the other upvotes and comments.",
  })
  @ApiNoContentResponse()
  delete(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.board.delete(this.board.viewer(chapterId, userId, null), id);
  }

  @Put(':id/upvote')
  @ApiOperation({ summary: 'Upvote it' })
  @ApiOkResponse({ type: SuggestionDto })
  upvote(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SuggestionDto> {
    return this.board.upvote(this.board.viewer(chapterId, userId, email), id);
  }

  @Delete(':id/upvote')
  @ApiOperation({ summary: 'Take your upvote back' })
  @ApiOkResponse({ type: SuggestionDto })
  removeUpvote(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SuggestionDto> {
    return this.board.removeUpvote(
      this.board.viewer(chapterId, userId, email),
      id,
    );
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Comment, to every chapter' })
  @ApiCreatedResponse({ type: SuggestionDto })
  comment(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteSuggestionCommentDto,
  ): Promise<SuggestionDto> {
    return this.board.comment(
      this.board.viewer(chapterId, userId, email),
      id,
      dto.body,
    );
  }

  @Delete(':id/comments/:commentId')
  @ApiOperation({
    summary: "Delete your own comment, or anyone's as Frapp's team",
  })
  @ApiOkResponse({ type: SuggestionDto })
  deleteComment(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<SuggestionDto> {
    return this.board.deleteComment(
      this.board.viewer(chapterId, userId, email),
      id,
      commentId,
    );
  }

  @Post(':id/reports')
  @HttpCode(204)
  @ThrottleTeamMail()
  @ApiOperation({
    summary: "Report a suggestion or a comment to Frapp's team",
    description:
      "Emailed to the team; the chapter's officers never see it. The same words reported again by the same person change nothing.",
  })
  @ApiNoContentResponse()
  report(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportSuggestionDto,
  ): Promise<void> {
    return this.board.report(this.board.viewer(chapterId, userId, null), id, {
      comment_id: dto.comment_id ?? null,
      reason: dto.reason,
      details: dto.details ?? null,
    });
  }

  @Post(':id/block')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Block whoever wrote a suggestion or a comment',
    description:
      'Someone in your own chapter is blocked in chat too. Someone at another chapter is blocked here, and the answer never says who.',
  })
  @ApiNoContentResponse()
  block(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BlockSuggestionPersonDto,
  ): Promise<void> {
    return this.board.block(
      this.board.viewer(chapterId, userId, null),
      id,
      dto.comment_id ?? null,
    );
  }
}

/**
 * Frapp's team on the board (#8869). Being on it is not a chapter permission:
 * `SuggestionTeamService` refuses any address that isn't in
 * `FRAPP_TEAM_EMAILS` with 403 `suggestion.team_only`.
 */
@ApiTags('Suggestions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard)
@FreeTier()
@Controller('suggestions/:id/team')
export class SuggestionTeamController {
  constructor(
    private readonly board: SuggestionService,
    private readonly team: SuggestionTeamService,
  ) {}

  @Post('answers')
  @ThrottleExpensiveWrite()
  @ApiOperation({
    summary: 'Answer as Frapp',
    description: 'Its writer is told. The answer never says who wrote it.',
  })
  @ApiCreatedResponse({ type: SuggestionDto })
  answer(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteSuggestionCommentDto,
  ): Promise<SuggestionDto> {
    return this.team.answer(
      this.board.viewer(chapterId, userId, email),
      id,
      dto.body,
    );
  }

  @Patch('state')
  @ApiOperation({
    summary: 'Say where it stands',
    description: '`built` tells its writer and everyone who upvoted it.',
  })
  @ApiOkResponse({ type: SuggestionDto })
  setState(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetSuggestionStateDto,
  ): Promise<SuggestionDto> {
    return this.team.setState(
      this.board.viewer(chapterId, userId, email),
      id,
      dto.state,
    );
  }

  @Post('merge')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Merge it into another that asks for the same thing',
    description:
      "Its upvotes and comments move, and its words become its writer's comment there. It can't be undone. 409 `suggestion.merge_refused` when either is gone. Answers the one that stays.",
  })
  @ApiOkResponse({ type: SuggestionDto })
  merge(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeSuggestionDto,
  ): Promise<SuggestionDto> {
    return this.team.merge(
      this.board.viewer(chapterId, userId, email),
      id,
      dto.into_id,
    );
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Take it off the board for every chapter' })
  @ApiNoContentResponse()
  remove(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.team.remove(this.board.viewer(chapterId, userId, email), id);
  }
}
