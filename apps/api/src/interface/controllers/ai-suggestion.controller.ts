import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  AiSuggestionService,
  type AiSuggestionEdits,
} from '../../application/services/ai-suggestion.service';
import { MinutesNextAgendaService } from '../../application/services/minutes-next-agenda.service';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AcceptAiSuggestionDto,
  AiSuggestionDecideResponseDto,
  AiSuggestionDecideOutcomeDto,
  AiSuggestionDecisionDto,
  AiSuggestionDto,
  AiSuggestionListDto,
  DecideAiSuggestionsDto,
  DismissAiSuggestionDto,
  ListAiSuggestionsQueryDto,
  AskCardStatesDto,
  AskCardStatesQueryDto,
  SendToNextAgendaResponseDto,
  type AgendaItemsSuggestionAcceptDto,
  type EventChangeSuggestionAcceptDto,
  type EventSuggestionAcceptDto,
  type NewEventSuggestionAcceptDto,
  type PointsSuggestionEditsDto,
  type TaskSuggestionEditsDto,
} from '../dtos/ai-suggestion.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { InvalidInputError } from '#domain/errors/domain-error';

/**
 * A request names changes for one kind; a suggested event's come first. The
 * service refuses changes for a kind other than the suggestion's.
 */
function editsOf(dto: {
  task?: TaskSuggestionEditsDto;
  points?: PointsSuggestionEditsDto;
  event?: EventSuggestionAcceptDto;
  new_event?: NewEventSuggestionAcceptDto;
  agenda_items?: AgendaItemsSuggestionAcceptDto;
  event_change?: EventChangeSuggestionAcceptDto;
}): AiSuggestionEdits | undefined {
  if (dto.agenda_items) {
    return { kind: 'agenda_items', fields: { ...dto.agenda_items } };
  }
  if (dto.event_change) {
    return { kind: 'event_change', fields: { ...dto.event_change } };
  }
  if (dto.new_event) return { kind: 'new_event', fields: { ...dto.new_event } };
  if (dto.event) return { kind: 'event', fields: { ...dto.event } };
  if (dto.points) return { kind: 'points', fields: { ...dto.points } };
  return dto.task ? { kind: 'task', fields: { ...dto.task } } : undefined;
}

/**
 * AI suggestions (#4309, spec/behavior/ai.md § Suggestions): the officer's
 * Suggested list, and accept, edit-then-accept and dismiss.
 *
 * Every member reaches the routes; what each one sees and may decide is
 * narrowed in the service to the suggestions they could accept now (the
 * kind's permission, its module on, its source open to them). Off, with 404
 * `ai.not_available`, unless the server has AI (`isAiEnabled`).
 */
@ApiTags('AI suggestions')
@ApiBearerAuth()
@UseGuards(AiEnabledGuard, SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('ai/suggestions')
export class AiSuggestionController {
  constructor(
    private readonly suggestions: AiSuggestionService,
    private readonly nextAgenda: MinutesNextAgendaService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'The Suggested list: waiting suggestions the caller could accept, newest first',
  })
  @ApiOkResponse({ type: AiSuggestionListDto })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: ListAiSuggestionsQueryDto,
  ): Promise<AiSuggestionListDto> {
    if (!query.source_type !== !query.source_id) {
      throw new InvalidInputError(
        'Send source_type and source_id together, or neither.',
      );
    }
    const { items, has_more } = await this.suggestions.listForUser(
      chapterId,
      userId,
      {
        source:
          query.source_type && query.source_id
            ? { type: query.source_type, id: query.source_id }
            : undefined,
        enabledModules,
      },
    );
    return { items: items.map((row) => AiSuggestionDto.from(row)), has_more };
  }

  @Get('states')
  @ApiOperation({
    summary: "Where each of the caller's own Ask cards stands now",
    description:
      'For a card an Ask answer named that the waiting list lacks (#7740): whether it is still waiting, was decided, ran out, or can no longer be acted on. Only cards the caller asked for are answered; any other id is left out.',
  })
  @ApiOkResponse({ type: AskCardStatesDto })
  async askCardStates(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: AskCardStatesQueryDto,
  ): Promise<AskCardStatesDto> {
    const items = await this.suggestions.askCardStates(
      chapterId,
      userId,
      query.ids,
      enabledModules,
    );
    return {
      items: items.map((item) => ({
        id: item.id,
        state: item.state,
        suggestion: item.suggestion
          ? AiSuggestionDto.from(item.suggestion)
          : null,
      })),
    };
  }

  @Post(':id/accept')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Accept a suggestion, with changes when given. Re-checks the caller now, then makes the change as them.',
  })
  @ApiOkResponse({ type: AiSuggestionDecisionDto })
  async accept(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptAiSuggestionDto,
  ): Promise<AiSuggestionDecisionDto> {
    return AiSuggestionDecisionDto.from(
      await this.suggestions.accept(chapterId, userId, id, {
        edits: editsOf(dto),
        guess: dto.guessed,
        enabledModules,
      }),
    );
  }

  @Post(':id/dismiss')
  @HttpCode(200)
  @ApiOperation({ summary: 'Dismiss a suggestion' })
  @ApiOkResponse({ type: AiSuggestionDecisionDto })
  async dismiss(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DismissAiSuggestionDto,
  ): Promise<AiSuggestionDecisionDto> {
    return AiSuggestionDecisionDto.from(
      await this.suggestions.dismiss(chapterId, userId, id, dto?.reason),
    );
  }

  @Post(':id/next-agenda')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Add a suggested task from minutes to the next meeting’s agenda instead of making it a task (#5790). It goes onto the next upcoming meeting with the minutes’ audience and type when the caller may edit it; otherwise that meeting offers it under Suggested; with no such meeting yet, it waits for one to be created (30 days at most).',
  })
  @ApiOkResponse({ type: SendToNextAgendaResponseDto })
  async sendToNextAgenda(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SendToNextAgendaResponseDto> {
    return SendToNextAgendaResponseDto.from(
      await this.nextAgenda.send(chapterId, userId, id, enabledModules),
    );
  }

  @Post(':id/next-agenda/undo')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Undo Add to next meeting’s agenda: takes the item back off and puts the suggestion back as it was (#5790).',
  })
  @ApiNoContentResponse()
  async undoSendToNextAgenda(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.nextAgenda.undo(chapterId, userId, id);
  }

  @Post('decide')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Accept or dismiss several suggestions at once (a review screen’s Confirm). Each one is decided on its own and has its own outcome.',
  })
  @ApiOkResponse({ type: AiSuggestionDecideResponseDto })
  async decide(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Body() dto: DecideAiSuggestionsDto,
  ): Promise<AiSuggestionDecideResponseDto> {
    const outcomes = await this.suggestions.decideMany(
      chapterId,
      userId,
      dto.items.map((item) =>
        item.action === 'accept'
          ? {
              id: item.id,
              action: 'accept',
              edits: editsOf(item),
              guess: item.guessed,
            }
          : { id: item.id, action: 'dismiss', reason: item.reason },
      ),
      enabledModules,
    );
    return {
      outcomes: outcomes.map((outcome) =>
        AiSuggestionDecideOutcomeDto.from(outcome),
      ),
    };
  }
}
