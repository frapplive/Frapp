import { Module } from '@nestjs/common';
import { DiscordAuthorLinkService } from '../../application/services/discord-author-link.service';
import { DiscordOAuthService } from '../../application/services/discord-oauth.service';
import { DiscordOAuthStateSweepService } from '../../application/workers/discord-oauth-state-sweep.service';
import { DiscordOAuthClientService } from '../../infrastructure/discord/discord-oauth-client.service';
import { SupabaseDiscordAuthorLinkRepository } from '../../infrastructure/supabase/repositories/supabase-discord-author-link.repository';
import { SupabaseDiscordOAuthStateRepository } from '../../infrastructure/supabase/repositories/supabase-discord-oauth-state.repository';
import { DiscordAuthorLinkController } from '../../interface/controllers/discord-author-link.controller';
import { DiscordCallbackController } from '../../interface/controllers/discord-callback.controller';
import { DISCORD_OAUTH_CLIENT } from '#domain/adapters/discord.interface';
import { DISCORD_AUTHOR_LINK_REPOSITORY } from '#domain/repositories/discord-author-link.repository.interface';
import { DISCORD_OAUTH_STATE_REPOSITORY } from '#domain/repositories/discord-oauth-state.repository.interface';

/**
 * Members linking their own Discord account to the history their chapter
 * imported (#2878). The import itself was removed on 2026-12-22 (#8711); the
 * messages it brought over stay in the chat tables as `kind = 'imported'`.
 */
@Module({
  controllers: [DiscordAuthorLinkController, DiscordCallbackController],
  providers: [
    DiscordAuthorLinkService,
    DiscordOAuthService,
    DiscordOAuthStateSweepService,
    { provide: DISCORD_OAUTH_CLIENT, useClass: DiscordOAuthClientService },
    {
      provide: DISCORD_OAUTH_STATE_REPOSITORY,
      useClass: SupabaseDiscordOAuthStateRepository,
    },
    {
      provide: DISCORD_AUTHOR_LINK_REPOSITORY,
      useClass: SupabaseDiscordAuthorLinkRepository,
    },
  ],
})
export class DiscordLinkModule {}
