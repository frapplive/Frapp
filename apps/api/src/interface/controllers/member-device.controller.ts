import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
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
import { MemberDeviceService } from '../../application/services/member-device.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import {
  AuthSyncInterceptor,
  requestSessionId,
} from '../interceptors/auth-sync.interceptor';
import { FreeTier } from '../decorators/subscription.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import type { RequestContext } from '../types/request-context.types';
import {
  MemberDevicesDto,
  SignedOutDevicesDto,
} from '../dtos/member-device.dto';

/**
 * Signed-in devices (#6564; `spec/behavior/onboarding.md` § Signed-in devices):
 * the devices the caller is signed in on, and signing one out from another.
 *
 * Per account, not per chapter, like `/v1/users/me`. Free tier: signing a
 * lost phone out is never paid functionality. Every route checks the session
 * with Auth (`getUser`), never on the token alone, so a device that was just
 * signed out can't sign others out.
 */
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@FreeTier()
@Controller('users/me/devices')
export class MemberDeviceController {
  constructor(private readonly devices: MemberDeviceService) {}

  @Get()
  @ApiOperation({
    summary: 'List the devices the caller is signed in on',
    description:
      'One row per live Auth session: the device asking first (`current: true`), then the most recently used. Each says which app, what to call it and when it was last used. No location and no IP address.',
  })
  @ApiOkResponse({ type: MemberDevicesDto })
  async list(
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<MemberDevicesDto> {
    return {
      devices: await this.devices.list(userId, requestSessionId(request)),
    };
  }

  @Post('sign-out-others')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign out every device but this one',
    description:
      'Ends every other Auth session of the caller: their refresh tokens stop working at once and the API refuses their next request. The device asking stays signed in.',
  })
  @ApiOkResponse({ type: SignedOutDevicesDto })
  async signOutOthers(
    @CurrentUser('id') userId: string,
    @Req() request: RequestContext,
  ): Promise<SignedOutDevicesDto> {
    return {
      signed_out: await this.devices.signOutOthers(
        userId,
        requestSessionId(request),
      ),
    };
  }

  @Delete(':sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sign out one of the caller’s other devices',
    description:
      'Ends that Auth session: its refresh token stops working at once and the API refuses its next request. 404 when it is not one of the caller’s live sessions; 400 for the device asking, which signs out from its own menu.',
  })
  @ApiNoContentResponse()
  async signOut(
    @CurrentUser('id') userId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Req() request: RequestContext,
  ): Promise<void> {
    await this.devices.signOut(userId, sessionId, requestSessionId(request));
  }
}
