import { isProductionSupabaseUrl } from '@repo/validation';
import { runsOnCloudRun } from './runtime-platform';

type Env = Record<string, unknown>;

/**
 * Which adapters serve the catalog's tasks.
 *
 * - `live` (the default): each provider's own adapter, where its credential
 *   is set. A task whose provider has none is not available.
 * - `scripted`: every task is answered by the scripted adapter, with canned
 *   replies and no network. For local development, tests and evals.
 */
export type AiProviderMode = 'live' | 'scripted';

export function aiProviderMode(env: Env = process.env): AiProviderMode {
  return env.AI_PROVIDER === 'scripted' ? 'scripted' : 'live';
}

/**
 * Where the Google adapter sends its calls, or `null` when Google is not
 * configured here. All three are names on Google Cloud's paid platform
 * (Vertex AI): there is no API-key path, because AI Studio keys and the
 * free tier fall under terms that allow training on what they receive
 * (ADR-28 decision 3).
 *
 * - `GOOGLE_VERTEX_PROJECT`: the Google Cloud project the calls bill to.
 * - `GOOGLE_VERTEX_CREDENTIALS_JSON`: a service account key file for that
 *   project, as JSON. On Cloud Run (#5228) it is left unset and the API
 *   signs in as the service's own identity, which has no key to leak.
 *   Anywhere else it is needed together with the project, and boot refuses
 *   one without the other.
 * - `GOOGLE_VERTEX_LOCATION`: optional, `global` when unset. Embeddings go
 *   to a region instead of `global` (`embeddingLocation` in the adapter).
 */
export interface GoogleVertexEnvSettings {
  project: string;
  location: string;
  /**
   * A service account's key file, parsed, or `null` to sign in as the
   * runtime's own identity (Application Default Credentials). Never an API
   * key.
   */
  credentials: Record<string, unknown> | null;
}

const GOOGLE_VERTEX_DEFAULT_LOCATION = 'global';

/** A variable's trimmed value, or null when it is unset or blank. */
export function envSetting(env: Env, name: string): string | null {
  const value = env[name];
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

export function parseServiceAccount(
  json: string,
): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { type?: unknown }).type === 'service_account' &&
      typeof (parsed as { client_email?: unknown }).client_email === 'string' &&
      typeof (parsed as { private_key?: unknown }).private_key === 'string'
    ) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Reported by validateAiEnv; never echoed, since it is a secret.
  }
  return null;
}

export function googleVertexSettings(
  env: Env = process.env,
): GoogleVertexEnvSettings | null {
  const project = envSetting(env, 'GOOGLE_VERTEX_PROJECT');
  if (!project) return null;
  const json = envSetting(env, 'GOOGLE_VERTEX_CREDENTIALS_JSON');
  let credentials: Record<string, unknown> | null = null;
  if (json) {
    credentials = parseServiceAccount(json);
    if (!credentials) return null;
  } else if (!runsOnCloudRun(env)) {
    return null;
  }
  return {
    project,
    location:
      envSetting(env, 'GOOGLE_VERTEX_LOCATION') ??
      GOOGLE_VERTEX_DEFAULT_LOCATION,
    credentials,
  };
}

/**
 * Boot-time checks, called from `validateEnv`. A typo in a switch must not
 * read as "off" (or, worse, as "live") without anyone noticing.
 */
export function validateAiEnv(env: Env): string[] {
  const problems: string[] = [];
  const provider = env.AI_PROVIDER;
  if (
    provider !== undefined &&
    provider !== '' &&
    provider !== 'live' &&
    provider !== 'scripted'
  ) {
    problems.push('AI_PROVIDER must be "live" or "scripted" when set.');
  }
  const vertexProject = envSetting(env, 'GOOGLE_VERTEX_PROJECT');
  const vertexJson = envSetting(env, 'GOOGLE_VERTEX_CREDENTIALS_JSON');
  if (vertexJson && !vertexProject) {
    problems.push(
      'GOOGLE_VERTEX_CREDENTIALS_JSON is set without GOOGLE_VERTEX_PROJECT.',
    );
  } else if (vertexProject && !vertexJson && !runsOnCloudRun(env)) {
    problems.push(
      'GOOGLE_VERTEX_PROJECT is set without GOOGLE_VERTEX_CREDENTIALS_JSON. Only Cloud Run signs in without a key file.',
    );
  } else if (vertexJson && !parseServiceAccount(vertexJson)) {
    problems.push(
      'GOOGLE_VERTEX_CREDENTIALS_JSON must be a service account key file (JSON with type "service_account").',
    );
  }
  // Canned replies must never reach a real chapter as if a model wrote them.
  if (
    provider === 'scripted' &&
    typeof env.SUPABASE_URL === 'string' &&
    isProductionSupabaseUrl(env.SUPABASE_URL)
  ) {
    problems.push(
      'AI_PROVIDER=scripted is refused against the production database: the scripted adapter returns canned text.',
    );
  }
  return problems;
}

/**
 * Whether this server has AI at all (ADR-28): a language model it can call.
 * That is the scripted adapter (`AI_PROVIDER=scripted`), or a provider's
 * credential: `ANTHROPIC_API_KEY`, or Google's settings as
 * `googleVertexSettings` reads them. A laptop or CI run with none of these
 * has no AI, and every AI route answers 404 `ai.not_available`, the gateway
 * makes no call and the run worker never queries its table.
 *
 * These are the credentials `buildLanguageModelRegistry` reads (config
 * can't import infrastructure, so a new provider is added in both).
 * `ASSEMBLYAI_API_KEY` alone does not count: it only transcribes, and every
 * AI feature needs a language model.
 *
 * It is the outermost of the gates, not the only one. A call still needs
 * the credential of the provider its task is routed to, the chapter's
 * switch and the member's yes (`spec/behavior/ai.md` § Consent), and room
 * under the caps.
 *
 * Read on each call, not cached, so a test (or a restart with a new value)
 * changes it without rebuilding anything.
 */
export function isAiEnabled(env: Env = process.env): boolean {
  return (
    aiProviderMode(env) === 'scripted' ||
    envSetting(env, 'ANTHROPIC_API_KEY') !== null ||
    googleVertexSettings(env) !== null
  );
}
