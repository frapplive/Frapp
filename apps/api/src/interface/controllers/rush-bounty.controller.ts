import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RushBountyService } from '../../application/services/rush-bounty.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import {
  RequireAnyOfPermissions,
  RequirePermissions,
} from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  ChangeRushBountyDto,
  PostRushBountyDto,
  RushBountyBoardDto,
  RushBountyClaimDto,
  RushBountyDto,
  SendBackRushBountyClaimDto,
  TurnInRushBountyDto,
} from '../dtos/rush-bounty.dto';
import { SystemPermissions } from '#domain/constants/permissions';

/** How a posted bounty is shaped, never what it says. */
const postedShape = ({
  result,
}: FeatureEventInput<unknown, RushBountyDto>) => ({
  points: result.points,
  has_seats: result.seats !== null,
  has_limit: result.per_member !== null,
  needs_prospect: result.needs_prospect,
  has_end: result.ends_on !== null,
});

const claimPoints = ({
  result,
}: FeatureEventInput<unknown, RushBountyClaimDto>) => ({
  points: result.points_paid ?? 0,
});

const turnedInWith = ({
  result,
}: FeatureEventInput<unknown, RushBountyClaimDto>) => ({
  names_prospect: result.candidate_id !== null,
});

/**
 * The recruitment bounty board (#9507, `spec/behavior/rush.md` § Bounties).
 * Same class gates as the other recruitment routes.
 *
 * | Route | Who |
 * | --- | --- |
 * Every route also needs `rush:view`.
 *
 * | Read the board | `rush:add` or `rush:bounties` |
 * | Post, change, take down a bounty | `rush:bounties` |
 * | Take, turn in, give back | `rush:add` (a claim is the caller's own) |
 * | Confirm, send back | `rush:bounties`, never on one's own claim |
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
// `rush:view` for every route, as the clients open the board only behind it
// (`spec/behavior/rush.md` § Bounties): claims name prospects.
@RequirePermissions(SystemPermissions.MEMBERS_VIEW, SystemPermissions.RUSH_VIEW)
@RequireModule('rush')
@Controller('rush/bounties')
export class RushBountyController {
  constructor(private readonly bounties: RushBountyService) {}

  @Get()
  @RequireAnyOfPermissions(
    SystemPermissions.RUSH_ADD,
    SystemPermissions.RUSH_BOUNTIES,
  )
  @ApiOperation({
    summary:
      'The bounty board: this season’s bounties, the caller’s claims and points, what waits for a check, and the standings',
  })
  @ApiOkResponse({ type: RushBountyBoardDto })
  async board(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<RushBountyBoardDto> {
    return this.bounties.board(chapterId, userId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.RUSH_BOUNTIES)
  @ApiOperation({ summary: 'Post a bounty, opening the season when none is' })
  @ApiCreatedResponse({ type: RushBountyDto })
  @FeatureEvent('rush-bounty-posted', postedShape)
  async post(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: PostRushBountyDto,
  ): Promise<RushBountyDto> {
    return this.bounties.post(chapterId, userId, {
      title: dto.title,
      details: dto.details ?? null,
      points: dto.points,
      per_member: dto.per_member ?? null,
      seats: dto.seats ?? null,
      needs_prospect: dto.needs_prospect ?? false,
      ends_on: dto.ends_on ?? null,
    });
  }

  @Patch(':id')
  @RequirePermissions(SystemPermissions.RUSH_BOUNTIES)
  @ApiOperation({ summary: 'Change a bounty (409 once it is taken down)' })
  @ApiOkResponse({ type: RushBountyDto })
  @ApiConflictResponse({ description: '`code: rush_bounty.ended`' })
  @FeatureEvent('rush-bounty-changed')
  async change(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRushBountyDto,
  ): Promise<RushBountyDto> {
    return this.bounties.change(chapterId, id, dto);
  }

  @Post(':id/end')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.RUSH_BOUNTIES)
  @ApiOperation({
    summary:
      'Take a bounty down: nobody starts it again, and what was turned in can still be checked',
  })
  @ApiOkResponse({ type: RushBountyDto })
  @ApiConflictResponse({ description: '`code: rush_bounty.ended`' })
  @FeatureEvent('rush-bounty-ended')
  async end(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBountyDto> {
    return this.bounties.end(chapterId, id);
  }

  @Post(':id/take')
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({ summary: 'Take a place on a bounty that has places' })
  @ApiCreatedResponse({ type: RushBountyClaimDto })
  @ApiConflictResponse({
    description:
      '`code: rush_bounty.full`, `rush_bounty.limit_reached` or `rush_bounty.ended`',
  })
  @FeatureEvent('rush-bounty-taken')
  async take(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBountyClaimDto> {
    return this.bounties.take(chapterId, userId, id);
  }

  @Post(':id/turn-in')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary:
      'Turn in proof: on the caller’s place or sent-back claim, else a new claim on a bounty without places',
  })
  @ApiOkResponse({ type: RushBountyClaimDto })
  @ApiConflictResponse({
    description:
      '`code: rush_bounty.limit_reached`, `rush_bounty.ended` or `rush_bounty.claim_moved`',
  })
  @FeatureEvent('rush-bounty-turned-in', turnedInWith)
  async turnIn(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TurnInRushBountyDto,
  ): Promise<RushBountyClaimDto> {
    return this.bounties.turnIn(chapterId, userId, id, {
      proof_note: dto.proof_note,
      candidate_id: dto.candidate_id ?? null,
    });
  }

  @Post('claims/:claimId/give-back')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary: 'Give back the caller’s own claim before it is paid',
  })
  @ApiOkResponse({ type: RushBountyClaimDto })
  @ApiConflictResponse({ description: '`code: rush_bounty.claim_moved`' })
  @FeatureEvent('rush-bounty-given-back')
  async giveBack(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ): Promise<RushBountyClaimDto> {
    return this.bounties.giveBack(chapterId, userId, claimId);
  }

  @Post('claims/:claimId/confirm')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.RUSH_BOUNTIES)
  @ApiOperation({
    summary:
      'Confirm a turned-in claim and pay its rush points (403 on your own claim)',
  })
  @ApiOkResponse({ type: RushBountyClaimDto })
  @ApiConflictResponse({ description: '`code: rush_bounty.claim_moved`' })
  @FeatureEvent('rush-bounty-confirmed', claimPoints)
  async confirm(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ): Promise<RushBountyClaimDto> {
    return this.bounties.confirm(chapterId, userId, claimId);
  }

  @Post('claims/:claimId/send-back')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.RUSH_BOUNTIES)
  @ApiOperation({
    summary:
      'Send a turned-in claim back with a reason (403 on your own claim)',
  })
  @ApiOkResponse({ type: RushBountyClaimDto })
  @ApiConflictResponse({ description: '`code: rush_bounty.claim_moved`' })
  @FeatureEvent('rush-bounty-sent-back')
  async sendBack(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() dto: SendBackRushBountyClaimDto,
  ): Promise<RushBountyClaimDto> {
    return this.bounties.sendBack(chapterId, userId, claimId, dto.reason);
  }
}
