import { Controller, Get, Query, Redirect, Version } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { DiscordOAuthService } from '../../application/services/discord-oauth.service';

/**
 * Discord's redirect target when a member links their account (#2878).
 *
 * Its own controller because it cannot take `DiscordAuthorLinkController`'s
 * guards: Discord sends the member's browser here as a top-level navigation,
 * with no bearer token and no `x-chapter-id`. Its authorization is the
 * single-use `state` row, which names the chapter and the member, and it binds
 * nothing: it parks the account for that member to confirm.
 */
@Controller('discord')
export class DiscordCallbackController {
  constructor(private readonly oauthService: DiscordOAuthService) {}

  /**
   * `@Version('1')` is spelled out even though URI versioning already defaults
   * to it, because this path is ALSO registered by hand in the Discord
   * Developer Portal: the registered URI has to keep working when a `/v2`
   * appears.
   *
   * Excluded from the OpenAPI contract: it is a browser redirect target, not
   * something any SDK consumer calls.
   */
  @Get('connect/callback')
  @Version('1')
  @Redirect()
  @ApiExcludeEndpoint()
  async callback(
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
    @Query('error_description') errorDescription?: string,
  ) {
    const outcome = await this.oauthService.handleCallback({
      code,
      state,
      error,
      error_description: errorDescription,
    });
    // An explicit 302, never a permanent redirect: a cached OAuth callback
    // would replay the last outcome forever.
    return { url: outcome.returnUrl, statusCode: 302 };
  }
}
