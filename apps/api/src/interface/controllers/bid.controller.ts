import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BidService } from '../../application/services/bid.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  CurrentUser,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import {
  ThrottleFanOutWrite,
  ThrottlePublicTokenRead,
} from '../decorators/throttle-profiles.decorator';
import {
  AcceptBidDto,
  BidAcceptResultDto,
  BidDeclineResultDto,
  BidPreviewDto,
  BidTokenDto,
  DeclineBidDto,
  DeclineMyBidDto,
  MyBidDto,
} from '../dtos/bid.dto';

/**
 * A prospect's own bid (#6561, Cutover 4.3; `spec/behavior/ifc-recruitment.md`
 * § Bids): the page the bid link opens, a yes, a no, and the open bids
 * waiting for the caller's verified address.
 *
 * | Route | Who |
 * | --- | --- |
 * | `POST preview`, `POST decline` | Anyone with the link: its 256-bit token, in the body, is the inbox credential |
 * | `POST accept`, `GET mine`, `POST mine/decline` | Signed in; the service answers only the bid's own rush email |
 *
 * No route is chapter-scoped: the prospect belongs to no chapter until the
 * yes, and the bid names its chapter. Tokens ride in POST bodies, never in a
 * URL a log keeps; the link puts the token in its fragment, which no server
 * sees. Unguarded routes and signed-in ones share this controller, so each
 * route carries its own guard.
 */
@ApiTags('Bids')
@Controller('bids')
export class BidController {
  constructor(private readonly bidService: BidService) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ThrottlePublicTokenRead()
  @ApiOperation({
    summary:
      "A bid as its link opens it, with no account: the chapter, the prospect's first name, the class, the house without names and who extended it",
  })
  @ApiOkResponse({ type: BidPreviewDto })
  @ApiNotFoundResponse({ description: 'No bid for that link' })
  async preview(@Body() dto: BidTokenDto): Promise<BidPreviewDto> {
    return this.bidService.preview(dto.token);
  }

  @Post('decline')
  @HttpCode(HttpStatus.OK)
  @ThrottlePublicTokenRead()
  @ApiOperation({
    summary:
      'Say no to a bid from its link, with an optional note only the chair reads',
  })
  @ApiOkResponse({ type: BidDeclineResultDto })
  @ApiNotFoundResponse({ description: 'No bid for that link' })
  async decline(@Body() dto: DeclineBidDto): Promise<BidDeclineResultDto> {
    return this.bidService.decline({ token: dto.token }, dto.note, null);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SupabaseAuthGuard)
  @UseInterceptors(AuthSyncInterceptor)
  @ApiBearerAuth()
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      "Say yes to a bid and walk into the house. Signed in as the bid's rush email; anyone else hears `wrong_account`. A retry answers `joined` again",
  })
  @ApiOkResponse({ type: BidAcceptResultDto })
  @ApiNotFoundResponse({ description: 'No bid for that link or id' })
  async accept(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() verifiedEmail: string | null,
    @Body() dto: AcceptBidDto,
  ): Promise<BidAcceptResultDto> {
    return this.bidService.accept(
      { token: dto.token ?? null, bidId: dto.bid_id ?? null },
      userId,
      verifiedEmail,
      dto.accept_terms === true,
    );
  }

  @Get('mine')
  @UseGuards(SupabaseAuthGuard)
  @UseInterceptors(AuthSyncInterceptor)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Open bids waiting for the caller's verified address: the link with no token",
  })
  @ApiOkResponse({ type: MyBidDto, isArray: true })
  async mine(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() verifiedEmail: string | null,
  ): Promise<MyBidDto[]> {
    return this.bidService.mine(userId, verifiedEmail);
  }

  @Post('mine/decline')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SupabaseAuthGuard)
  @UseInterceptors(AuthSyncInterceptor)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Say no to one of the caller's own bids by its id, with an optional note",
  })
  @ApiOkResponse({ type: BidDeclineResultDto })
  @ApiNotFoundResponse({ description: 'Not one of the caller’s bids' })
  async declineMine(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() verifiedEmail: string | null,
    @Body() dto: DeclineMyBidDto,
  ): Promise<BidDeclineResultDto> {
    return this.bidService.decline({ bidId: dto.bid_id }, dto.note, {
      userId,
      verifiedEmail,
    });
  }
}
