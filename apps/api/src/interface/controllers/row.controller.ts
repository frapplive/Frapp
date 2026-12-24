import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConflictError } from '#domain/errors/domain-error';
import { ClientRowsService } from '../../application/services/client-rows.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { SendRowsDto } from '../dtos/row.dto';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { requestAppSeen } from '../http/request-app';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  authUserIdOf,
  type RequestContext,
} from '../types/request-context.types';

/** No `ChapterGuard`: a batch can span chapters, or come before the first. */
@ApiTags('Rows')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('rows')
export class RowController {
  constructor(private readonly rows: ClientRowsService) {}

  @Post()
  @HttpCode(204)
  @ApiOperation({ summary: 'Send what the app recorded about its own use' })
  @ApiNoContentResponse({ description: 'Written, or not for keeping.' })
  @ApiConflictResponse({
    description: 'Another account recorded these. The device keeps them.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Not written yet. The device sends them again.',
  })
  async send(
    @CurrentUser('id') userId: string,
    @Body() dto: SendRowsDto,
    @Req() request: RequestContext,
  ): Promise<void> {
    // The app can be signed in as someone else by the time a batch leaves.
    if (dto.account.toLowerCase() !== authUserIdOf(request)) {
      throw new ConflictError('Another account recorded these.');
    }
    const seen = requestAppSeen(request);
    await this.rows.take(userId, dto.rows, dto.sent_at, {
      app: seen?.app,
      platform: seen?.platform ?? undefined,
    });
  }
}
