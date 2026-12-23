import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RushBidVoteService } from '../../application/services/rush-bid-vote.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ThrottleListTap } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  CastRushBidVoteDto,
  ClosedRushBidVoteDto,
  EnterRushBidVoteResultsDto,
  RunningRushBidVoteDto,
  RushBidVoteAnswersDto,
  RushBidVoteBallotDto,
  RushBidVoteDto,
  StartRushBidVoteDto,
} from '../dtos/rush-bid-vote.dto';
import { SystemPermissions } from '#domain/constants/permissions';

type VoteEvent = FeatureEventInput<unknown, RushBidVoteDto>;

function namesWith(
  vote: RushBidVoteDto,
  status: RushBidVoteDto['names'][number]['status'],
): number {
  return vote.names.filter((name) => name.status === status).length;
}

const modeAndNames = ({ result }: VoteEvent) => ({
  mode: result.mode,
  name_count: result.names.length,
});

/** What this close did, so names it found closed already aren't counted again. */
const whatClosed = ({
  result,
}: FeatureEventInput<unknown, ClosedRushBidVoteDto>) => ({
  mode: result.mode,
  settled_count: result.settled_count,
  short_count: result.short_count,
});

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids). Same class gates as the other recruitment routes.
 *
 * | Route | Who |
 * | --- | --- |
 * | Read the running vote, or one vote | its voters and `rush:run_vote`; else null, or 404 |
 * | Answer on a name | its voters |
 * | Read who gave each answer | as the rule the name opened with allows (403) |
 * | Everything else | `rush:run_vote` |
 *
 * The first three ask no recruitment key, `rush:view` included: a chapter may
 * let roles vote that can't open Recruitment. The service decides them. An
 * answer travels in a request body only, never in an address or an event.
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@Controller('rush/bid-votes')
export class RushBidVoteController {
  constructor(private readonly votes: RushBidVoteService) {}

  @Get('running')
  @ApiOperation({
    summary: 'The vote running now, for its voters and whoever runs votes',
  })
  @ApiOkResponse({ type: RunningRushBidVoteDto })
  async running(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<RunningRushBidVoteDto> {
    return { vote: await this.votes.running(chapterId, userId) };
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'One vote, running or ended (404 for a caller who neither votes in it nor runs votes)',
  })
  @ApiOkResponse({ type: RushBidVoteDto })
  async get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidVoteDto> {
    return this.votes.get(chapterId, id, userId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'Put everyone who is Bid ready to a vote (409 when one is running or nobody is Bid ready)',
  })
  @ApiCreatedResponse({ type: RushBidVoteDto })
  @FeatureEvent('rush-bid-vote-started', modeAndNames)
  async start(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: StartRushBidVoteDto,
  ): Promise<RushBidVoteDto> {
    return this.votes.start(chapterId, userId, dto.mode, dto.closes_at ?? null);
  }

  @Post('results')
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'Enter the results of a vote held elsewhere (409 while a vote is running, or when someone isn’t Bid ready)',
  })
  @ApiCreatedResponse({ type: RushBidVoteDto })
  @FeatureEvent('rush-bid-vote-results-entered', modeAndNames)
  async enterResults(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: EnterRushBidVoteResultsDto,
  ): Promise<RushBidVoteDto> {
    return this.votes.recordResults(chapterId, userId, dto.results);
  }

  @Put('names/:nameId/ballot')
  @ThrottleListTap()
  @ApiOperation({
    summary:
      'Answer on an open name, or change the answer (409 once voting on it has closed)',
  })
  @ApiOkResponse({ type: RushBidVoteBallotDto })
  @FeatureEvent(
    'rush-bid-vote-ballot-cast',
    ({ result }: FeatureEventInput<unknown, RushBidVoteBallotDto>) => ({
      mode: result.mode,
    }),
  )
  async cast(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('nameId', ParseUUIDPipe) nameId: string,
    @Body() dto: CastRushBidVoteDto,
  ): Promise<RushBidVoteBallotDto> {
    return this.votes.cast(chapterId, nameId, userId, dto.answer);
  }

  @Get('names/:nameId/voters')
  @ApiOperation({
    summary:
      'Who gave each answer on a settled name (403 when the rule it opened with keeps that from the caller)',
  })
  @ApiOkResponse({ type: RushBidVoteAnswersDto })
  async voters(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('nameId', ParseUUIDPipe) nameId: string,
  ): Promise<RushBidVoteAnswersDto> {
    return this.votes.answers(chapterId, nameId, userId);
  }

  @Post('names/:nameId/open')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'In the room: open a waiting or skipped name, or vote on a closed one again with today’s voters and rules and no ballots',
  })
  @ApiOkResponse({ type: RushBidVoteDto })
  async openName(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('nameId', ParseUUIDPipe) nameId: string,
  ): Promise<RushBidVoteDto> {
    return this.votes.openName(chapterId, nameId, userId);
  }

  @Post('names/:nameId/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'In the room: close voting on a name and settle it (409 short of quorum; idempotent)',
  })
  @ApiOkResponse({ type: ClosedRushBidVoteDto })
  @FeatureEvent('rush-bid-vote-closed', whatClosed)
  async closeName(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('nameId', ParseUUIDPipe) nameId: string,
  ): Promise<ClosedRushBidVoteDto> {
    return this.votes.closeName(chapterId, nameId, userId);
  }

  @Post('names/:nameId/skip')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'In the room: leave the open name without a result and open the next waiting one',
  })
  @ApiOkResponse({ type: RushBidVoteDto })
  async skipName(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('nameId', ParseUUIDPipe) nameId: string,
  ): Promise<RushBidVoteDto> {
    return this.votes.skipName(chapterId, nameId, userId);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'Close a day vote before its time: names with quorum are settled, the rest are too few (idempotent)',
  })
  @ApiOkResponse({ type: ClosedRushBidVoteDto })
  @FeatureEvent('rush-bid-vote-closed', whatClosed)
  async close(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClosedRushBidVoteDto> {
    return this.votes.closeDay(chapterId, id, userId);
  }

  @Post(':id/extend')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'Keep a day vote’s names that were short of quorum open another day, with the same voters, rules and ballots',
  })
  @ApiOkResponse({ type: RushBidVoteDto })
  @FeatureEvent('rush-bid-vote-extended', ({ result }: VoteEvent) => ({
    mode: result.mode,
    name_count: namesWith(result, 'open'),
  }))
  async extend(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidVoteDto> {
    return this.votes.extend(chapterId, id, userId);
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_RUN_VOTE)
  @ApiOperation({
    summary:
      'End a vote: settled names stand, the rest end without a result (409 for a day vote still open; idempotent)',
  })
  @ApiOkResponse({ type: RushBidVoteDto })
  @FeatureEvent('rush-bid-vote-ended', ({ result }: VoteEvent) => ({
    mode: result.mode,
    name_count: result.names.length,
    settled_count: namesWith(result, 'closed'),
  }))
  async end(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidVoteDto> {
    return this.votes.end(chapterId, id, userId);
  }
}
