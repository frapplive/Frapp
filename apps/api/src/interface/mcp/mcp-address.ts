import type { ConfigService } from '@nestjs/config';
import { apiBaseUrl } from '#domain/utils/api-base-url';
import { UnavailableError } from '#domain/errors/domain-error';

/**
 * Where an app connects, exactly as a member pastes it: an app refuses a
 * server whose metadata names any other address.
 */
export function mcpAddress(config: ConfigService): string {
  const base = apiBaseUrl(config.get<string>('API_URL'));
  if (!base) {
    throw new UnavailableError("This server's address isn't set (API_URL).");
  }
  return `${base}/mcp`;
}

/** Where that server says who signs members in (RFC 9728). */
export function mcpMetadataAddress(config: ConfigService): string {
  const url = new URL(mcpAddress(config));
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname}`;
}

/**
 * What an app asks sign-in for. Supabase needs one it knows, and this one adds
 * nothing: the token hook takes the email off an app's token.
 */
export const MCP_SCOPE = 'email';
