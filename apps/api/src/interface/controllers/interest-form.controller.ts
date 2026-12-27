import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { InterestFormService } from '../../application/services/interest-form.service';
import { SignUpPageService } from '../../application/services/sign-up-page.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { clientAddress } from '../guards/custom-throttler.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AddInterestFormLabelDto,
  CandidateFormDto,
  CouncilFormSettingsDto,
  ConfirmInterestFormCodeDto,
  LinkedCandidateDto,
  MakeSignUpPageDto,
  SignUpPageDto,
  InterestFormCodeSentDto,
  InterestFormSettingsDto,
  InterestFormSubmittedDto,
  InterestFormVerifiedDto,
  InterestFormWithdrawalPreviewDto,
  InterestFormWithdrawDto,
  InterestFormWithdrawTokenDto,
  PublicInterestFormDto,
  StartInterestFormCodeDto,
  SubmitInterestFormDto,
  UpdateCouncilFormDto,
  UpdateInterestFormDto,
} from '../dtos/interest-form.dto';
import {
  ThrottleExpensiveWrite,
  ThrottlePublicTokenRead,
} from '../decorators/throttle-profiles.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import type { RequestContext } from '../types/request-context.types';

/**
 * The chapter's interest form, on the Recruitment module page (#5977,
 * `ifc-recruitment.md` § Where the chapter's settings live). Reading it
 * takes `rush:view`; every change `rush:manage` (§ Permission map). The
 * rush class gates hold: the module on, and `members:view`.
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@Controller('rush')
export class InterestFormController {
  constructor(
    private readonly forms: InterestFormService,
    private readonly pages: SignUpPageService,
  ) {}

  @Get('interest-form')
  @RequirePermissions(SystemPermissions.RUSH_VIEW)
  @ApiOperation({
    summary: "The chapter's interest form, its QR codes and who it tells",
    description:
      'Written closed on the first read, as the form exists once Rush is on. `offered: false` for an NPHC chapter, which never gets one.',
  })
  @ApiOkResponse({ type: InterestFormSettingsDto })
  get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<InterestFormSettingsDto> {
    return this.forms.getSettings(chapterId, userId);
  }

  @Patch('interest-form')
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({
    summary:
      'Open or close the form, or change its blurb, questions or contacts',
  })
  @ApiOkResponse({ type: InterestFormSettingsDto })
  update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: UpdateInterestFormDto,
  ): Promise<InterestFormSettingsDto> {
    return this.forms.updateSettings(chapterId, userId, body);
  }

  @Post('interest-form/labels')
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({ summary: 'Add a QR source label' })
  @ApiOkResponse({ type: InterestFormSettingsDto })
  @HttpCode(HttpStatus.OK)
  addLabel(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: AddInterestFormLabelDto,
  ): Promise<InterestFormSettingsDto> {
    return this.forms.addLabel(chapterId, userId, body.label);
  }

  @Delete('interest-form/labels/:labelId')
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({ summary: 'Remove a QR source label' })
  @ApiOkResponse({ type: InterestFormSettingsDto })
  removeLabel(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('labelId', ParseUUIDPipe) labelId: string,
  ): Promise<InterestFormSettingsDto> {
    return this.forms.removeLabel(chapterId, userId, labelId);
  }

  @Post('interest-form/replace')
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Replace the form: a new link, the old link and QR codes stop working',
  })
  @ApiOkResponse({ type: InterestFormSettingsDto })
  replace(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<InterestFormSettingsDto> {
    return this.forms.replace(chapterId, userId);
  }

  /** Reads the chapter and draws it: a POST that changes nothing. */
  @Post('interest-form/page')
  @FreeTier()
  @RequirePermissions(SystemPermissions.RUSH_VIEW)
  @ThrottleExpensiveWrite()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "A page to print: one code, the chapter's photo in its middle",
    description:
      '404 for a code that was removed; 409 `interest_form.not_offered` for a chapter with no form.',
  })
  @ApiOkResponse({ type: SignUpPageDto })
  makePage(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: MakeSignUpPageDto,
  ): Promise<SignUpPageDto> {
    return this.pages.make(chapterId, userId, body.label_id ?? null);
  }

  @Get('candidates/:id/form')
  @RequirePermissions(SystemPermissions.RUSH_VIEW)
  @ApiOperation({
    summary:
      "A candidate's newest interest-form submission: contact details and answers",
  })
  @ApiOkResponse({ type: CandidateFormDto })
  async candidateForm(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) candidateId: string,
  ): Promise<CandidateFormDto> {
    return {
      submission: await this.forms.candidateForm(chapterId, candidateId),
    };
  }

  @Post('candidates/:id/form/namesake')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary:
      'Same person: fold this form prospect into the hand-added one of the same name',
    description:
      'The hand-added prospect gains the PNM, the submissions, tags, notes, ratings, votes and contacts; this one is deleted. 409 `interest_form.namesake.gone` when no link is offered any more, `interest_form.namesake.has_bid` while this prospect is marked as given a bid or joined, `interest_form.namesake.in_vote` while the chapter is voting on either of them.',
  })
  @ApiOkResponse({ type: LinkedCandidateDto })
  linkNamesake(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) candidateId: string,
  ): Promise<LinkedCandidateDto> {
    return this.forms.linkNamesake(chapterId, candidateId, userId);
  }

  @Delete('candidates/:id/form/namesake')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary: 'Not the same person: stop offering the hand-added namesake',
    description:
      '409 `interest_form.namesake.gone` when no link is offered any more.',
  })
  @ApiNoContentResponse()
  dismissNamesake(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) candidateId: string,
  ): Promise<void> {
    return this.forms.dismissNamesake(chapterId, candidateId, userId);
  }

  @Post('candidates/:id/form/referrer')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary: 'Confirm the member the "Who referred you?" answer names',
    description:
      '409 `interest_form.referrer.gone` when the newest submission names no member.',
  })
  @ApiNoContentResponse()
  confirmReferrer(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) candidateId: string,
  ): Promise<void> {
    return this.forms.decideReferrer(chapterId, candidateId, userId, 'confirm');
  }

  @Delete('candidates/:id/form/referrer')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.RUSH_ADD)
  @ApiOperation({
    summary: 'Not that member: drop the referrer match and keep the text',
    description:
      '409 `interest_form.referrer.gone` when the newest submission names no member.',
  })
  @ApiNoContentResponse()
  dismissReferrer(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) candidateId: string,
  ): Promise<void> {
    return this.forms.decideReferrer(chapterId, candidateId, userId, 'dismiss');
  }
}

/**
 * The council's own form (#8802, `ifc-recruitment.md` § The council's form),
 * on its Recruitment page: its link, a code per place, and whether it takes
 * sign-ups. `council:recruitment_view` reads it, as it reads the list they
 * land on; every change takes `council:recruitment_manage`.
 */
@ApiTags('Council recruitment')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@Controller('council/recruitment/form')
export class CouncilFormController {
  constructor(private readonly forms: InterestFormService) {}

  @Get()
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_VIEW)
  @ApiOperation({
    summary: "The council's sign-up form and its QR codes",
    description:
      'Written open on the first read; the season decides when it takes sign-ups. 403 `council.recruitment_off` for a council whose recruitment model is `none`.',
  })
  @ApiOkResponse({ type: CouncilFormSettingsDto })
  get(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CouncilFormSettingsDto> {
    return this.forms.getCouncilSettings(councilId, userId);
  }

  @Patch()
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({ summary: 'Stop sign-ups, or take them again' })
  @ApiOkResponse({ type: CouncilFormSettingsDto })
  async update(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() body: UpdateCouncilFormDto,
  ): Promise<CouncilFormSettingsDto> {
    await this.forms.updateSettings(councilId, userId, body);
    return this.forms.getCouncilSettings(councilId, userId);
  }

  @Post('labels')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({ summary: 'Add a QR code for a place' })
  @ApiOkResponse({ type: CouncilFormSettingsDto })
  async addLabel(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() body: AddInterestFormLabelDto,
  ): Promise<CouncilFormSettingsDto> {
    await this.forms.addLabel(councilId, userId, body.label);
    return this.forms.getCouncilSettings(councilId, userId);
  }

  @Delete('labels/:labelId')
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({ summary: "Remove a place's QR code" })
  @ApiOkResponse({ type: CouncilFormSettingsDto })
  async removeLabel(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Param('labelId', ParseUUIDPipe) labelId: string,
  ): Promise<CouncilFormSettingsDto> {
    await this.forms.removeLabel(councilId, userId, labelId);
    return this.forms.getCouncilSettings(councilId, userId);
  }

  @Post('replace')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({
    summary:
      'Replace the form: a new link, the old link and QR codes stop working',
  })
  @ApiOkResponse({ type: CouncilFormSettingsDto })
  async replace(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CouncilFormSettingsDto> {
    await this.forms.replace(councilId, userId);
    return this.forms.getCouncilSettings(councilId, userId);
  }
}

/**
 * The public page's routes (`/f/<form-slug>`): no account, no
 * `ChapterGuard`. The slug is the only key; a replaced form's slug, an
 * unknown one and a tenant that has no form all answer 404
 * `interest_form.not_found`. Codes and submissions are held to ceilings per
 * address and per IP by the database (`start_interest_form_code`), on top of
 * the global per-address write limit.
 */
@ApiTags('Interest form')
@Controller('interest-forms')
export class PublicInterestFormController {
  constructor(private readonly forms: InterestFormService) {}

  // Static paths before `:slug`, so `withdrawal` is never read as a slug.
  @Post('withdrawal/preview')
  @HttpCode(HttpStatus.OK)
  @ThrottlePublicTokenRead()
  @ApiOperation({
    summary:
      'What the "Withdraw or delete my info" link is for: the chapter, with no account needed',
    description:
      'The token rides the body, never a URL a log keeps. 400 `interest_form.withdraw.invalid` for an unknown, spent or expired token.',
  })
  @ApiOkResponse({ type: InterestFormWithdrawalPreviewDto })
  previewWithdrawal(
    @Body() body: InterestFormWithdrawTokenDto,
  ): Promise<InterestFormWithdrawalPreviewDto> {
    return this.forms.previewWithdrawal(body.token);
  }

  @Post('withdrawal')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ThrottleExpensiveWrite()
  @ApiOperation({
    summary:
      'Withdraw from the chapter, or delete the recruitment information everywhere',
    description:
      'Spends the token. 400 `interest_form.withdraw.invalid` for an unknown, spent or expired token.',
  })
  @ApiNoContentResponse()
  async withdraw(@Body() body: InterestFormWithdrawDto): Promise<void> {
    await this.forms.withdraw(body.token, body.scope);
  }

  @Get(':slug')
  @ApiOperation({
    summary: "An interest form's public fields, with no account needed",
  })
  @ApiQuery({
    name: 'src',
    required: false,
    description: "The QR code's source label.",
  })
  @ApiOkResponse({ type: PublicInterestFormDto })
  get(
    @Param('slug') slug: string,
    @Query('src') src?: string,
  ): Promise<PublicInterestFormDto> {
    return this.forms.getPublic(
      slug,
      typeof src === 'string' ? src.slice(0, 60) : null,
    );
  }

  @Post(':slug/code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a one-time code to the address, before the form shows',
    description:
      "409 `interest_form.closed`; 400 `interest_form.email.invalid` or `interest_form.email.wrong_domain` (an address off the chapter's school domains); 409 `interest_form.verification_unavailable`; 429 `interest_form.code.cooldown` or `interest_form.code.rate_limited`; 503 `interest_form.code.send_failed`.",
  })
  @ApiOkResponse({ type: InterestFormCodeSentDto })
  startCode(
    @Param('slug') slug: string,
    @Body() body: StartInterestFormCodeDto,
    @Req() request: RequestContext,
  ): Promise<InterestFormCodeSentDto> {
    return this.forms.startCode(slug, body.email, clientAddress(request));
  }

  @Post(':slug/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check the code; answers the proof the submission spends',
    description:
      '400 `interest_form.code.missing`, `interest_form.code.expired` or `interest_form.code.wrong`; 429 `interest_form.code.too_many_attempts`.',
  })
  @ApiOkResponse({ type: InterestFormVerifiedDto })
  verify(
    @Param('slug') slug: string,
    @Body() body: ConfirmInterestFormCodeDto,
  ): Promise<InterestFormVerifiedDto> {
    return this.forms.confirmCode(slug, body.email, body.code);
  }

  @Post(':slug/submissions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Submit the form: a chapter's puts the PNM in its pipeline, and on the council's master list once the link is accepted; a council's puts them on its list and in the pipeline of each chapter ticked",
    description:
      '400 `interest_form.proof.invalid` (expired or spent: verify again), `interest_form.consent.required` or `interest_form.answers.invalid`; 409 `interest_form.closed`, or `interest_form.chapters.changed` when a ticked chapter is no longer listed (the proof stays good).',
  })
  @ApiOkResponse({ type: InterestFormSubmittedDto })
  submit(
    @Param('slug') slug: string,
    @Body() body: SubmitInterestFormDto,
  ): Promise<InterestFormSubmittedDto> {
    return this.forms.submit(slug, body);
  }
}
