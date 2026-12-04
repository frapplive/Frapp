/**
 * The two values the console cannot run without. On the machine they come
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

async function accessSecret(projectId: string, name: string, token: string, fetchImpl: typeof fetch): Promise<string> {
  const url =
    `https://secretmanager.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/secrets/${encodeURIComponent(name)}/versions/latest:access`;
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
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
