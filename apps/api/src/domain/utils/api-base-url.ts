/** An origin from configuration without its trailing slashes; null when unset. */
export function normaliseOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, '');
}

/**
 * `API_URL` as the base the versioned routes hang off: trailing slashes and a
 * trailing `/v1` removed.
 *
 * Every route here is versioned in its path (`/v1/...`), so a `/v1` left on
 * `API_URL` doubles it. The SDK already strips it (`normalizeApiBaseUrl` in
 * `packages/api-sdk/src/client.ts`, same rule). Staging carried exactly that
 * value on 2026-09-28, which built a `/v1/v1/...` redirect URI no Discord
 * portal row matched.
 *
 * Stripping only `/v1`, not the whole path, keeps an API genuinely mounted
 * under a prefix working, as the SDK does.
 */
export function apiBaseUrl(value: string | undefined): string | null {
  const trimmed = normaliseOrigin(value);
  if (trimmed === null) return null;
  const base = trimmed.endsWith('/v1')
    ? trimmed.slice(0, -'/v1'.length)
    : trimmed;
  return base.length > 0 ? base : null;
}
