import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { TeamReportService } from '../../application/services/team-report.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import {
  ListTeamReportsQueryDto,
  SetTeamReportStopDto,
  TeamReportDto,
  TeamReportFileDto,
  TeamReportPageDto,
} from '../dtos/team-report.dto';
import { FrappTeamGuard } from '../guards/frapp-team.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';

/**
 * Messages reported in the conversations between chapters, for Frapp's team
 * (`spec/behavior/chat/between-chapters.md`). No `ChapterGuard`: none of them
 * belongs to a chapter. Never `@VerifySessionLocally()`: `FrappTeamGuard`
 * reads the address off the Auth user.
 */
@ApiTags('Team')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, FrappTeamGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('team/reports')
export class TeamReportController {
  constructor(private readonly reports: TeamReportService) {}

  @Get()
  @ApiOperation({
    summary: 'Messages reported between chapters, newest first',
    description:
      '403 `frapp.team_only` for anyone who isn’t on Frapp’s team, here and on every route below. A report about the caller, or on a message they reported, is left out, and answers 404 below.',
  })
  @ApiOkResponse({ type: TeamReportPageDto })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListTeamReportsQueryDto,
  ): Promise<TeamReportPageDto> {
    return this.reports.list(userId, {
      view: query.view ?? 'open',
      before: query.before ?? null,
    });
  }

  @Get(':id/attachments')
  @ApiOperation({
    summary: 'The files an open report holds',
    description: '409 once it is closed, when its files are released.',
  })
  @ApiOkResponse({ type: [TeamReportFileDto] })
  attachments(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamReportFileDto[]> {
    return this.reports.attachments(userId, id);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Close a report and leave its message',
    description: '409 when it is already closed.',
  })
  @ApiOkResponse({ type: TeamReportDto })
  close(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamReportDto> {
    return this.reports.close(userId, id);
  }

  @Post(':id/remove-message')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove the reported message',
    description:
      'Closes every open report on it. A message already gone still closes them. 409 when the report is already closed.',
  })
  @ApiOkResponse({ type: TeamReportDto })
  removeMessage(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamReportDto> {
    return this.reports.removeMessage(userId, id);
  }

  @Put(':id/stop')
  @ApiOperation({
    summary: 'Stop who wrote it from writing to other chapters',
    description:
      'Works on an open or a closed report, and doesn’t close it. Again, it replaces how long. 409 when there is no account left to stop.',
  })
  @ApiOkResponse({ type: TeamReportDto })
  stop(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetTeamReportStopDto,
  ): Promise<TeamReportDto> {
    return this.reports.stop(userId, id, dto.for);
  }

  @Delete(':id/stop')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Let them write to other chapters again' })
  @ApiNoContentResponse()
  liftStop(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.reports.liftStop(userId, id);
  }
}
