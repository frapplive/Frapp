import type { OfficeFileType } from '@repo/validation';
import type { IOfficeConverter } from '#domain/adapters/office-converter.interface';
import { runsOnCloudRun } from '../../config/runtime-platform';

const METADATA_IDENTITY =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';
const IDENTITY_TIMEOUT_MS = 10_000;
/** Over the converter's own 45 seconds, and its start from asleep. */
const CONVERT_TIMEOUT_MS = 75_000;

/**
 * The Office converter on its own private Cloud Run service (#3889). Google
 * checks each caller before the converter sees the request, so on Cloud Run
 * the API sends a token naming itself, made for this address alone. On a
 * laptop the converter runs in Docker and asks for none.
 */
export class OfficeConverterClient implements IOfficeConverter {
  constructor(private readonly url: string) {}

  async convert(
    file: Uint8Array,
    type: OfficeFileType,
  ): Promise<Uint8Array | null> {
    const response = await fetch(`${this.url}/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Type': type,
        ...(runsOnCloudRun()
          ? { Authorization: `Bearer ${await this.identityToken()}` }
          : {}),
      },
      body: new Uint8Array(file),
      signal: AbortSignal.timeout(CONVERT_TIMEOUT_MS),
    });
    if (response.ok) return new Uint8Array(await response.arrayBuffer());
    if (response.status === 422) return null;
    throw new Error(`The Office converter answered HTTP ${response.status}.`);
  }

  private async identityToken(): Promise<string> {
    const response = await fetch(
      `${METADATA_IDENTITY}?audience=${encodeURIComponent(this.url)}`,
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(IDENTITY_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      throw new Error(
        `Google gave no identity token for the Office converter (HTTP ${response.status}).`,
      );
    }
    return (await response.text()).trim();
  }
}
