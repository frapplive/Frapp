import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AiConnectionService,
  type ConnectingMember,
} from '../../application/services/connected-app/ai-connection.service';
import {
  CurrentUser,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import {
  AiConnectAnswerDto,
  AiConnectRequestDto,
  ApproveAiConnectDto,
} from '../dtos/ai-connection.dto';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  getHeaderValue,
  type RequestContext,
} from '../types/request-context.types';

/**
 * The connect page (#8039; `spec/behavior/ai.md` § Connected AI apps): an AI
 * app sends the member here to say yes or no. The member picks the chapter in
 * the body, whatever is open in Frapp, so there is no `ChapterGuard`; the
 * service checks they are in it.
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
    @CurrentVerifiedEmail() email: string | null,
    @Req() request: RequestContext,
  ): Promise<AiConnectRequestDto> {
    return this.connections.open(requestId, member(request, userId, email));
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
    @CurrentVerifiedEmail() email: string | null,
    @Req() request: RequestContext,
  ): Promise<AiConnectAnswerDto> {
    return {
      redirect_url: await this.connections.approve(
        requestId,
        dto.chapter_id,
        member(request, userId, email),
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
    @CurrentVerifiedEmail() email: string | null,
    @Req() request: RequestContext,
  ): Promise<AiConnectAnswerDto> {
    return {
      redirect_url: await this.connections.decline(
        requestId,
        member(request, userId, email),
      ),
    };
  }
}

/** The caller, with the token the auth guard has already accepted. */
function member(
  request: RequestContext,
  userId: string,
  email: string | null,
): ConnectingMember {
  const header = getHeaderValue(request.headers, 'authorization') ?? '';
  return { userId, email, token: header.replace(/^Bearer /, '') };
}
