import type { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { REPORTS_BUCKET, reportsFolderPrefix } from '#domain/constants/storage';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** spec/behavior/reports.md: "API returns a signed download URL (valid for 1 hour)". */
export const REPORT_URL_TTL_SECONDS = 3600;

const BRANDING_BUCKET = 'branding';

/**
 * A chapter's logo for a page made here. It is decorative: if it is missing,
 * unreadable, or storage is having a bad day, the page still ships without it
 * rather than failing the officer who asked.
 */
export async function loadChapterLogo(
  storage: IStorageProvider,
  logger: Logger,
  logoPath: string | null,
): Promise<{ bytes: Uint8Array } | null> {
  if (!logoPath) return null;
  try {
    const bytes = await storage.downloadFile(BRANDING_BUCKET, logoPath);
    if (!bytes) {
      // The chapter believes it has a logo but the object is gone. Silence
      // here would leave "our logo stopped appearing" with nothing to
      // correlate against.
      logger.warn(
        `Chapter logo "${logoPath}" is recorded but missing from storage; rendering without it.`,
      );
      return null;
    }
    return { bytes };
  } catch (error) {
    logThrowable(
      logger,
      'warn',
      `Could not load chapter logo "${logoPath}"`,
      error,
    );
    return null;
  }
}

/**
 * Stores a PDF in the private reports bucket and signs a one-hour link to it.
 * `downloadAs` makes the link a download with that name; without it a browser
 * shows the page.
 *
 * The object is written under a chapter-scoped prefix with a random suffix:
 * the bucket has no RLS policies and is reached only through API-issued signed
 * URLs, so an unguessable key keeps one chapter's file from being reachable by
 * another even if a path were ever leaked into a log. The retention sweep
 * clears it a day later.
 */
export async function storeChapterPdf(
  storage: IStorageProvider,
  chapterId: string,
  file: { kind: string; bytes: Uint8Array; downloadAs?: string },
  now: Date,
): Promise<{ url: string; expires_at: string; storage_path: string }> {
  const day = now.toISOString().slice(0, 10);
  const path = `${reportsFolderPrefix(chapterId)}/${file.kind}-${day}-${randomUUID()}.pdf`;
  await storage.uploadFile(REPORTS_BUCKET, path, file.bytes, 'application/pdf');
  const url = await storage.getSignedDownloadUrl(
    REPORTS_BUCKET,
    path,
    REPORT_URL_TTL_SECONDS,
    file.downloadAs,
  );
  return {
    url,
    expires_at: new Date(
      now.getTime() + REPORT_URL_TTL_SECONDS * 1000,
    ).toISOString(),
    storage_path: path,
  };
}
