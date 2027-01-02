import type { OfficeFileType } from '@repo/validation';

/** The Office converter, or null where none is set up. */
export const OFFICE_CONVERTER = 'OFFICE_CONVERTER';

/** The largest file it takes: `MAX_BYTES` in `services/office-converter/server.py`. */
export const OFFICE_CONVERTER_MAX_BYTES = 25 * 1024 * 1024;

/** Turns a Word, Excel or PowerPoint file into a PDF (#3889). */
export interface IOfficeConverter {
  /**
   * The PDF, or `null` for a file that never will be one: broken, behind a
   * password, too long or too big. Throws when the converter itself failed,
   * so asking again may work.
   */
  convert(file: Uint8Array, type: OfficeFileType): Promise<Uint8Array | null>;
}
