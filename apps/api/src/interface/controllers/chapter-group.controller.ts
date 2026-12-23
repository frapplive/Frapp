/* eslint-disable @typescript-eslint/no-unused-vars -- The Gone stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged (#6293); they read none of them. */
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ChapterGroupService,
  GROUP_NOT_FOUND,
  GROUPS_GONE,
} from '../../application/services/chapter-group.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ChapterGroupDto,
  CreateChapterGroupDto,
  SetChapterGroupMembersDto,
  UpdateChapterGroupDto,
} from '../dtos/chapter-group.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { GoneError } from '#domain/errors/domain-error';

export { GROUPS_GONE };

/**
 * The groups Frapp keeps from member details (#4076, #5778): one per pledge
 * class, class year and major, for `@`-mentions and channel lists. Reads
 * need `members:view`, like the Directory. `@FreeTier()` because the
 * Directory is a free module (`MemberController` carries the same).
 *
 * Manual groups are gone (Paul, 2026-11-30, #6290): a role with no
 * permissions does the same job. Their two membership routes stay in the
 * contract because a phone build already in stores calls them
 * (`npm run check:api-breaking:shipped`), and each answers 410 Gone with
 * words a member can act on, until that build ages out (#6294). `PATCH`
 * alone does more (#6317): it switches a pledge class's, class year's or
 * major's ping, or its color, for an officer who manages roles.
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

  // Re-opened for a pledge class, class year or major (#6317): whether anyone
  // can `@` it, and its color. `roles:manage`, the gate on every pledge class
  // write, and one of the two the migration that made groups gave
  // `groups:manage` from. A name change stays Gone; an id this chapter has no
  // such group for (a class deleted meanwhile, a manual group) is Not Found.
  @Patch(':id')
  @ApiOperation({
    summary:
      'Switch whether anyone can @mention a pledge class, class year or major, or recolor it. A name change is Gone (#6290).',
  })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiNotFoundResponse({ description: GROUP_NOT_FOUND })
  @ApiGoneResponse({ description: GROUPS_GONE })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChapterGroupDto,
  ) {
    return this.groups.update(id, chapterId, userId, dto);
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
    throw new GoneError(GROUPS_GONE);
  }

  @Delete(':id/members/:userId')
  @ApiOperation({ summary: 'Gone (#6290): groups are made as roles now' })
  @ApiOkResponse({ type: ChapterGroupDto })
  @ApiGoneResponse({ description: GROUPS_GONE })
  removeMember(
    @Param('id', ParseUUIDPipe) _id: string,
    @Param('userId', ParseUUIDPipe) _userId: string,
  ): never {
    throw new GoneError(GROUPS_GONE);
  }
}
