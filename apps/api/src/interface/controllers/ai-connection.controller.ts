import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AI_APP_KEYS, type AiApp } from '@repo/validation';
import {
  AiConnectionService,
  type ConnectingMember,
} from '../../application/services/connected-app/ai-connection.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  AiConnectAnswerDto,
  AiConnectRequestDto,
  ApproveAiConnectDto,
  ConnectedAiAppsDto,
} from '../dtos/ai-connection.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { mcpAddress } from '../mcp/mcp-address';
import {
  getHeaderValue,
  type RequestContext,
} from '../types/request-context.types';

const APP = new ParseEnumPipe(
  Object.fromEntries(AI_APP_KEYS.map((app) => [app, app])),
);

/**
 * The AI apps a member has connected to the open chapter, for Settings
 * (#9371). Membership is enough for both: someone whose role can no longer
 * connect one can still end the one they made. `@FreeTier()` as their other
 * linked accounts are.
 */
@ApiTags('AI connections')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard)
@FreeTier()
@Controller('ai-connections')
export class ConnectedAiAppsController {
  constructor(
    private readonly connections: AiConnectionService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The AI apps the caller connected to the chapter.' })
  @ApiOkResponse({ type: ConnectedAiAppsDto })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ConnectedAiAppsDto> {
    return {
      address: mcpAddress(this.config),
      apps: await this.connections.connected(chapterId, userId),
    };
  }

  @Delete(':app')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disconnect one, at once. Safe to repeat.' })
  @ApiParam({ name: 'app', enum: AI_APP_KEYS })
  @ApiNoContentResponse()
  disconnect(
    @Param('app', APP) app: AiApp,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<void> {
    return this.connections.disconnect(chapterId, app, member(request, userId));
  }
}

/**
 * The connect page (#8039; `spec/behavior/ai.md` § Connected AI apps): an AI
 * app sends the member here to say yes or no. The member picks the chapter in
 * the body, whatever is open in Frapp, so there is no `ChapterGuard`; the
 * service checks they are in it and may.
 */
@ApiTags('AI connections')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('ai-connections/requests')
export class AiConnectionController {
  constructor(private readonly connections: AiConnectionService) {}

  @Get(':requestId')
  @ApiOperation({ summary: 'An AI app asking to connect: which, and may it.' })
  @ApiOkResponse({ type: AiConnectRequestDto })
  @ApiGoneResponse({ description: 'It expired or was answered.' })
  open(
    @Param('requestId') requestId: string,
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<AiConnectRequestDto> {
    return this.connections.open(requestId, member(request, userId));
  }

  @Post(':requestId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Connect the app to one of the caller’s chapters.' })
  @ApiOkResponse({ type: AiConnectAnswerDto })
  @ApiGoneResponse({ description: 'It expired.' })
  async approve(
    @Param('requestId') requestId: string,
    @Body() dto: ApproveAiConnectDto,
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<AiConnectAnswerDto> {
    return {
      redirect_url: await this.connections.approve(
        requestId,
        dto.chapter_id,
        dto.accept_terms_privacy === true,
        member(request, userId),
      ),
    };
  }

  @Post(':requestId/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'Not now: the app is told no.' })
  @ApiOkResponse({ type: AiConnectAnswerDto })
  @ApiGoneResponse({ description: 'It expired.' })
  async decline(
    @Param('requestId') requestId: string,
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<AiConnectAnswerDto> {
    return {
      redirect_url: await this.connections.decline(
        requestId,
        member(request, userId),
      ),
    };
  }

  @Post(':requestId/release')
  @HttpCode(204)
  @ApiOperation({ summary: 'Let another account answer it. Safe to repeat.' })
  @ApiNoContentResponse()
  @ApiGoneResponse({ description: 'It expired or was answered.' })
  release(
    @Param('requestId') requestId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    return this.connections.release(requestId, userId);
  }
}

/** The caller, with the token the auth guard has already accepted. */
function member(request: RequestContext, userId: string): ConnectingMember {
  const header = getHeaderValue(request.headers, 'authorization') ?? '';
  return { userId, token: header.replace(/^Bearer /, '') };
}
