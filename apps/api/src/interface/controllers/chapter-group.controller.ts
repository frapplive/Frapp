/* eslint-disable @typescript-eslint/no-unused-vars -- The Gone stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged (#6293); they read none of them. */
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  GoneException,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ChapterGroupService } from '../../application/services/chapter-group.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { CurrentChapterId } from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ChapterGroupDto,
  CreateChapterGroupDto,
  SetChapterGroupMembersDto,
  UpdateChapterGroupDto,
} from '../dtos/chapter-group.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';

/** What an older app hears when it tries to make or change a group. */
export const GROUPS_GONE =
  'Groups are gone. Make a role with no permissions instead, in Chapter settings → Roles, and update the app.';

/**
 * The groups Frapp keeps from member details (#4076, #5778): one per pledge
 * class, class year and major, for `@`-mentions and channel lists. Reads
 * need `members:view`, like the Directory. `@FreeTier()` because the
 * Directory is a free module (`MemberController` carries the same).
 *
 * Manual groups are gone (Paul, 2026-11-30, #6290): a role with no
 * permissions does the same job. Their write routes stay in the contract
 * because phone builds already in stores call them
 * (`npm run check:api-breaking:shipped`), and each answers 410 Gone with
 * words a member can act on, until those builds age out (#6294).
 */
@ApiTags('Groups')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('groups')
export class ChapterGroupController {
  constructor(private readonly groups: ChapterGroupService) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      "List the chapter's pledge classes, class years and majors that have members, with their members",
  })
  @ApiOkResponse({ type: ChapterGroupDto, isArray: true })
  async list(@CurrentChapterId() chapterId: string) {
    return this.groups.list(chapterId);
  }

  @Post()
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiCreatedResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  create(@Body() _dto: CreateChapterGroupDto): never {
    throw new GoneException(GROUPS_GONE);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  update(
    @Param('id', ParseUUIDPipe) _id: string,
    @Body() _dto: UpdateChapterGroupDto,
  ): never {
    throw new GoneException(GROUPS_GONE);
  }

  @Put(':id/members')
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  setMembers(
    @Param('id', ParseUUIDPipe) _id: string,
    @Body() _dto: SetChapterGroupMembersDto,
  ): never {
    throw new GoneException(GROUPS_GONE);
  }

  @Post(':id/members/:userId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  addMember(
    @Param('id', ParseUUIDPipe) _id: string,
    @Param('userId', ParseUUIDPipe) _userId: string,
  ): never {
    throw new GoneException(GROUPS_GONE);
  }

  @Delete(':id/members/:userId')
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  removeMember(
    @Param('id', ParseUUIDPipe) _id: string,
    @Param('userId', ParseUUIDPipe) _userId: string,
  ): never {
    throw new GoneException(GROUPS_GONE);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  // Kept so the contract builds in stores were made against still lists it.
  @ApiOkResponse({ description: 'Never sent since #6293.' })
  @ApiGoneResponse({ description: GROUPS_GONE })
  remove(@Param('id', ParseUUIDPipe) _id: string): never {
    throw new GoneException(GROUPS_GONE);
  }
}
