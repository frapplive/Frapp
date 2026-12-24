import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CouncilService } from '../../application/services/council.service';
import { CouncilReviewService } from '../../application/services/council-review.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AnswerCouncilReviewDto,
  CouncilProfileDto,
  CouncilReviewDto,
  CreateCouncilDto,
  CreatedCouncilDto,
  DecideCouncilReviewDto,
  OpenCouncilReviewDto,
} from '../dtos/council.dto';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * Starting a council (#5933, `school-layer.md` § 5.3). About the person,
 * not a tenant they're in yet, so there is no `ChapterGuard`: the founder
 * must hold a verified school email at the council's school.
 */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('councils')
export class CouncilsController {
  constructor(private readonly councils: CouncilService) {}

  @Post()
  @ApiOperation({
    summary: 'Start a council',
    description:
      "Creates a council of the chosen type at a school where the caller holds a verified school email, seeded with its type's role pack. The caller holds Council admin and the title they picked. The Frapp team is emailed to check it, and it stays pending until they approve it. 403 `council.school_unverified` without a verified school email there; 409 `council.type_taken` when the school already has a council of that type (`other` aside); 429 `chapter.start_daily_limit` past the daily ceiling chapters share.",
  })
  @ApiCreatedResponse({ type: CreatedCouncilDto })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCouncilDto,
  ): Promise<CreatedCouncilDto> {
    const council = await this.councils.create(userId, dto);
    return { id: council.id, name: council.name, kind: 'council' };
  }
}

/**
 * The council tenant's own routes (#5933). Every one declares
 * `@TenantKinds('council')` (`school-layer.md` § 4.2 rule 1), so a chapter
 * named here is refused as a non-member is, `403 chapter.context.invalid`.
 * `@FreeTier`: whoever checks a council can be answered whatever it pays.
 */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@FreeTier()
@Controller('council')
export class CouncilController {
  constructor(
    private readonly councils: CouncilService,
    private readonly reviews: CouncilReviewService,
  ) {}

  @Get()
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: 'The active council',
    description:
      'Its type, recruitment model, where the Frapp team’s check of it stands, and its school. Serves the council tenant kind only.',
  })
  @ApiOkResponse({ type: CouncilProfileDto })
  get(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CouncilProfileDto> {
    return this.councils.getProfile(councilId, userId);
  }

  @Post('review')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Send the Frapp team more to check the council by',
    description:
      'After the team asked for more. Puts the council back in front of the team, who are emailed. 409 `council_review.decided` when it was not asked.',
  })
  @ApiNoContentResponse()
  answerReview(
    @CurrentChapterId() councilId: string,
    @Body() dto: AnswerCouncilReviewDto,
  ): Promise<void> {
    return this.reviews.answer(councilId, dto.proof.trim());
  }
}

/**
 * The Frapp team's check of a council (#8756), behind the link its email
 * carries. The token, in the body, is the team inbox's credential; the
 * sign-in says who answered. No `ChapterGuard`: the person belongs to no
 * council here, and someone who does is refused
 * (`403 council_review.own_council`).
 */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('council-reviews')
export class CouncilReviewsController {
  constructor(private readonly reviews: CouncilReviewService) {}

  @Post('open')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'What there is to check a council by',
    description:
      '404 `council_review.link_gone` once a newer email replaced the link, or after 30 days. 403 `council_review.own_council` for someone in the council.',
  })
  @ApiOkResponse({ type: CouncilReviewDto })
  open(
    @CurrentUser('id') userId: string,
    @Body() dto: OpenCouncilReviewDto,
  ): Promise<CouncilReviewDto> {
    return this.reviews.open(dto.token, userId);
  }

  @Post('decide')
  @HttpCode(HttpStatus.OK)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Approve a council, or ask it for more',
    description:
      'Emails the person who started it. Approving releases its chapter invites and adds its accepted chapters’ form candidates to its list. 403 `council_review.own_council` for someone in the council; 409 `council_review.decided` when it is already approved or already asked, or `council_review.no_school_email` when its school has no email domain and there is none to add.',
  })
  @ApiOkResponse({ type: CouncilReviewDto })
  decide(
    @CurrentUser('id') userId: string,
    @Body() dto: DecideCouncilReviewDto,
  ): Promise<CouncilReviewDto> {
    return this.reviews.decide(dto.token, userId, dto.decision);
  }
}
