import type { GithubAppSecrets } from "./github-app.js";
import type { SentrySecrets } from "./sentry.js";

/**
 * The two values the console cannot run without (the GitHub App's three,
 * further down, it can). On the machine they come
 * from the console project's Secret Manager, which Infisical's sync fills
 * (the console has an Infisical project of its own), read with the machine's
 * own identity. Nothing is written to disk. A developer or a test passes
 * both in the environment instead.
 */
export interface Secrets {
  /** Postgres connection string for the console's Supabase database (session pooler). */
  databaseUrl: string;
  /** The Supabase project's publishable key, which its sign-in endpoints ask for. */
  supabasePublishableKey: string;
}

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

/** A short-lived token for the machine's own identity, from Google's metadata server. */
export async function metadataToken(fetchImpl: typeof fetch): Promise<string> {
  const response = await fetchImpl(METADATA_TOKEN_URL, {
    headers: { "Metadata-Flavor": "Google" },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`The metadata server answered HTTP ${response.status} for a token.`);
  const body = (await response.json()) as { access_token?: unknown };
  if (typeof body.access_token !== "string" || !body.access_token) {
    throw new Error("The metadata server returned no access token.");
  }
  return body.access_token;
}

/** Thrown for a secret Secret Manager does not have (yet). */
class SecretMissing extends Error {}

async function accessSecret(projectId: string, name: string, token: string, fetchImpl: typeof fetch): Promise<string> {
  const url =
    `https://secretmanager.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/secrets/${encodeURIComponent(name)}/versions/latest:access`;
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) throw new SecretMissing(`Secret Manager answered HTTP 404 for ${name} in ${projectId}.`);
  if (!response.ok) {
    // Google's error names the secret and the refusal, never a value.
    throw new Error(`Secret Manager answered HTTP ${response.status} for ${name} in ${projectId}.`);
  }
  const body = (await response.json()) as { payload?: { data?: unknown } };
  const data = body.payload?.data;
  if (typeof data !== "string" || !data) throw new Error(`Secret ${name} in ${projectId} is empty.`);
  const value = Buffer.from(data, "base64").toString("utf8").trim();
  if (!value) throw new Error(`Secret ${name} in ${projectId} is empty.`);
  return value;
}

export async function loadSecrets({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<Secrets> {
  if (env.DATABASE_URL && env.SUPABASE_PUBLISHABLE_KEY) {
    return { databaseUrl: env.DATABASE_URL, supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY };
  }
  const token = await metadataToken(fetchImpl);
  const [databaseUrl, supabasePublishableKey] = await Promise.all([
    accessSecret(projectId, "DATABASE_URL", token, fetchImpl),
    accessSecret(projectId, "SUPABASE_PUBLISHABLE_KEY", token, fetchImpl),
  ]);
  return { databaseUrl, supabasePublishableKey };
}

/**
 * Optional values from Secret Manager: all of them, or null when any one is
 * not stored, so half a setup never half works. Any other failure (Secret
 * Manager down, access refused) throws. Shared by the GitHub App's three,
 * the manager's key, the Vercel token and staging's read string.
 */
async function loadOptional<const N extends readonly string[]>(
  projectId: string,
  names: N,
  fetchImpl: typeof fetch,
): Promise<Record<N[number], string> | null> {
  const token = await metadataToken(fetchImpl);
  try {
    const values = await Promise.all(names.map((name) => accessSecret(projectId, name, token, fetchImpl)));
    return Object.fromEntries(names.map((name, index) => [name, values[index]])) as Record<N[number], string>;
  } catch (error) {
    if (error instanceof SecretMissing) return null;
    throw error;
  }
}

/** A developer or a test passes everything in the environment, and is never sent to Google. */
const fromEnvironment = (env: NodeJS.ProcessEnv) => Boolean(env.DATABASE_URL && env.SUPABASE_PUBLISHABLE_KEY);

/**
 * The GitHub App's three values, or null while they are not stored: the
 * console runs without them and says its copy of GitHub is not connected.
 * All three or none; one missing reads as none.
 */
export async function loadGithubSecrets({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<GithubAppSecrets | null> {
  if (fromEnvironment(env)) {
    const { GITHUB_APP_CLIENT_ID: clientId, GITHUB_APP_PRIVATE_KEY: privateKey, GITHUB_WEBHOOK_SECRET: webhookSecret } = env;
    return clientId && privateKey && webhookSecret ? { clientId, privateKey, webhookSecret } : null;
  }
  const found = await loadOptional(projectId, ["GITHUB_APP_CLIENT_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_WEBHOOK_SECRET"] as const, fetchImpl);
  return found ? { clientId: found.GITHUB_APP_CLIENT_ID, privateKey: found.GITHUB_APP_PRIVATE_KEY, webhookSecret: found.GITHUB_WEBHOOK_SECRET } : null;
}

/**
 * The manager's Anthropic key (#6877), or null while none is stored: the
 * manager is then off and Health says so, and nothing else changes. A key
 * made for this use only, with the month's limit set on Anthropic's side
 * too. Named apart from the member API's `ANTHROPIC_API_KEY` on purpose.
 */
export async function loadManagerKey({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (fromEnvironment(env)) return env.MANAGER_ANTHROPIC_API_KEY || null;
  return (await loadOptional(projectId, ["MANAGER_ANTHROPIC_API_KEY"] as const, fetchImpl))?.MANAGER_ANTHROPIC_API_KEY ?? null;
}

/**
 * What reads Sentry (sentry.ts), or null while its token is not stored: the
 * console runs without it, and Health says Sentry is not connected.
 * `SENTRY_API_TOKEN` reads; `SENTRY_CLIENT_SECRET` is stored only where
 * Sentry sends a webhook, and checks its deliveries. Neither is the API's own
 * `SENTRY_AUTH_TOKEN`, which uploads releases from another Infisical project.
 * Any other failure (Secret Manager down, access refused) throws.
 */
export async function loadSentrySecrets({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<SentrySecrets | null> {
  if (env.DATABASE_URL && env.SUPABASE_PUBLISHABLE_KEY) {
    return env.SENTRY_API_TOKEN ? { apiToken: env.SENTRY_API_TOKEN, clientSecret: env.SENTRY_CLIENT_SECRET || null } : null;
  }
  const token = await metadataToken(fetchImpl);
  const optional = (name: string) =>
    accessSecret(projectId, name, token, fetchImpl).catch((error: unknown) => {
      if (error instanceof SecretMissing) return null;
      throw error;
    });
  const [apiToken, clientSecret] = await Promise.all([optional("SENTRY_API_TOKEN"), optional("SENTRY_CLIENT_SECRET")]);
  return apiToken ? { apiToken, clientSecret } : null;
}

/**
 * The Vercel token speed data reads with (#7111, speed.ts), or null while
 * none is stored: the web's speed is then not read, and Health names the
 * missing secret. Made for this use only; Vercel can't limit a token to
 * reading, so it can do in the team what its maker can, and the console
 * sends it only to `POST /v2/observability/query`.
 */
export async function loadVercelToken({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (fromEnvironment(env)) return env.VERCEL_READ_TOKEN || null;
  return (await loadOptional(projectId, ["VERCEL_READ_TOKEN"] as const, fetchImpl))?.VERCEL_READ_TOKEN ?? null;
}

/**
 * The connection string `staging_query` reads staging with (#7764,
 * staging-read.ts), or null while none is stored: the tool then answers that
 * it is not set up. It logs in as `console_reader`, the role that reads only
 * ids, times, numbers and codes; the owner gives that role its password on
 * staging and stores this string by hand (developer-console.md § Secrets).
 */
export async function loadStagingReadUrl({
  projectId,
  env = process.env,
  fetchImpl = fetch,
}: {
  projectId: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (fromEnvironment(env)) return env.STAGING_READ_DATABASE_URL || null;
  return (await loadOptional(projectId, ["STAGING_READ_DATABASE_URL"] as const, fetchImpl))?.STAGING_READ_DATABASE_URL ?? null;
}
