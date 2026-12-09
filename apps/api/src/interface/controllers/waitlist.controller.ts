import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { WaitlistService } from '../../application/services/waitlist.service';
import {
  JoinWaitlistDto,
  SaveWaitlistDetailsDto,
  WaitlistJoinedDto,
} from '../dtos/waitlist.dto';
import {
  ThrottleExpensiveWrite,
  ThrottlePublicSignUp,
} from '../decorators/throttle-profiles.decorator';

/**
 * The marketing site's chapter waitlist (#7520): frapp.live posts here from
 * the browser, with no account and no guard. The site's origins are on the
 * CORS allowlist for this reason (`cors.options.ts`).
 */
@ApiTags('Waitlist')
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ThrottlePublicSignUp()
  @ApiOperation({
    summary: "Put a chapter's address on the waitlist",
    description:
      'Answers the same way whether or not the address was already on the list. Only a new address is sent the confirmation mail.',
  })
  @ApiOkResponse({ type: WaitlistJoinedDto })
  join(@Body() body: JoinWaitlistDto): Promise<WaitlistJoinedDto> {
    return this.waitlist.join(body);
  }

  @Post('details')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ThrottleExpensiveWrite()
  @ApiOperation({
    summary: 'Add the school and organization to a sign-up',
    description:
      'The token the join answered is the credential. 400 `waitlist.details.invalid` for a token no sign-up holds.',
  })
  @ApiNoContentResponse()
  async saveDetails(@Body() body: SaveWaitlistDetailsDto): Promise<void> {
    await this.waitlist.saveDetails(body);
  }
}
