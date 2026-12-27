import type { Logger } from '@nestjs/common';
import type { PDFDocument, PDFImage } from 'pdf-lib';
import { logThrowable } from '../observability/log-throwable';

/**
 * Embed the chapter logo, tolerating anything that is not a usable PNG/JPEG:
 * a page without its logo beats no page. Sniffing magic bytes beats trusting
 * the stored content type: the logo is uploaded through a signed URL where the
 * client picks its own header.
 */
export async function embedLogo(
  pdf: PDFDocument,
  logo: { bytes: Uint8Array } | null | undefined,
  logger: Logger,
): Promise<PDFImage | null> {
  if (!logo || logo.bytes.length === 0) return null;
  const bytes = logo.bytes;
  const isPng =
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpg =
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  try {
    if (isPng) return await pdf.embedPng(bytes);
    if (isJpg) return await pdf.embedJpg(bytes);
    logger.warn('Chapter logo is neither PNG nor JPEG; rendering without it.');
    return null;
  } catch (error) {
    logThrowable(
      logger,
      'warn',
      `Chapter logo could not be embedded, rendering without it`,
      error,
    );
    return null;
  }
}
