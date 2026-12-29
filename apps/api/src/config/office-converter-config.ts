import { envSetting } from './ai-config';

type Env = Record<string, unknown>;

/**
 * Where the Office converter answers (`services/office-converter`, #3889).
 * The production deploy sets it (`scripts/ci/deploy-office-converter.mjs`),
 * because Google gives the address when it makes the service. Unset, Word,
 * Excel and PowerPoint files have no preview.
 */
export function officeConverterUrl(env: Env = process.env): string | null {
  return envSetting(env, 'OFFICE_CONVERTER_URL') ?? null;
}
