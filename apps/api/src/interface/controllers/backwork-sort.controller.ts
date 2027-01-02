import {
  Body,
  Controller,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { SystemPermissions } from '#domain/constants/permissions';
import { BackworkSortService } from '../../application/services/backwork-sort/backwork-sort.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  FindBackworkNamesDto,
  FindBackworkNamesResponseDto,
  SortBackworkFilesDto,
  SortBackworkFilesResponseDto,
} from '../dtos/backwork.dto';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

const FORBIDDEN =
  'The caller has not said yes on the AI sheet (`ai.consent.required`), or the president has turned off questions and requests (`ai.chapter_off`).';
const NOT_FOUND = 'AI is off on this server (`ai.not_available`).';

/**
 * What the upload asks AI for (#9546, `spec/behavior/backwork.md` § Sorting
 * an upload). `AiEnabledGuard` first, so a server with no AI answers 404 and
 * the apps carry on without it; then the member, their chapter and
 * `backwork:upload`. Neither route touches a draft.
 */
@ApiTags('Backwork')
@ApiBearerAuth()
@UseGuards(AiEnabledGuard, SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
@RequireModule('backwork')
@Controller('backwork')
export class BackworkSortController {
  constructor(private readonly sortService: BackworkSortService) {}

  @Post('sort')
  @HttpCode(200)
  // 50 files a call, so a minute's allowance sorts 500.
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      "Propose every file's details from a folder's names and opening words",
    description:
      'Reads only what is sent: the file and folder names, and opening words the device has already taken names out of. Saves nothing. A detail the answer guessed at is named in `unsure`.',
  })
  @ApiOkResponse({ type: SortBackworkFilesResponseDto })
  @FeatureEvent(
    'backwork-files-sorted',
    ({
      body,
      result,
    }: FeatureEventInput<
      SortBackworkFilesDto,
      SortBackworkFilesResponseDto
    >) => ({
      status: result?.status ?? null,
      count: body?.files?.length ?? 0,
      sorted_count: result?.files?.length ?? 0,
      unsure_count: (result?.files ?? []).filter((file) => file.unsure.length)
        .length,
    }),
  )
  @ApiForbiddenResponse({ description: FORBIDDEN })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  async sort(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SortBackworkFilesDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SortBackworkFilesResponseDto> {
    return this.sortService.sort({
      chapterId,
      userId,
      files: dto.files,
      course: dto.course,
      signal: leftSignal(response),
    });
  }

  @Post('find-names')
  @HttpCode(200)
  // 4 pages a call. A folder of scans asks for more than a fan-out's 10 a
  // minute, so this keeps the ordinary write limit; the AI spend caps bound
  // what it can cost.
  @ApiOperation({
    summary: 'Find the names on scanned pages, so the device can cover them',
    description:
      'For pages with no text of their own. The pictures are read once and never stored. Boxes are shares of the page.',
  })
  @ApiOkResponse({ type: FindBackworkNamesResponseDto })
  @FeatureEvent(
    'backwork-names-looked-for',
    ({
      body,
      result,
    }: FeatureEventInput<
      FindBackworkNamesDto,
      FindBackworkNamesResponseDto
    >) => ({
      status: result?.status ?? null,
      page_count: body?.pages?.length ?? 0,
      name_count: (result?.pages ?? []).reduce(
        (count, page) => count + page.boxes.length,
        0,
      ),
      unsure_count: (result?.pages ?? []).filter((page) => !page.sure).length,
    }),
  )
  @ApiForbiddenResponse({ description: FORBIDDEN })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  async findNames(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: FindBackworkNamesDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<FindBackworkNamesResponseDto> {
    return this.sortService.findNames({
      chapterId,
      userId,
      pages: dto.pages.map((page) => ({
        ref: page.ref,
        width: page.width,
        height: page.height,
        image: { mediaType: 'image/jpeg', data: page.image },
      })),
      signal: leftSignal(response),
    });
  }
}

/** Aborted when the member leaves, which stops the model call and its spend. */
function leftSignal(response: Response): AbortSignal {
  const abort = new AbortController();
  response.on('close', () => abort.abort());
  if (response.destroyed) abort.abort();
  return abort.signal;
}
