/**
 * The phone's two pages that carry pdf.js, its worker and its scan decoders,
 * each as one HTML string: the PDF viewer (`scripts/pdf-viewer/page.js`) and
 * the hidden reader Backwork's upload works in (`@repo/redact`'s `page.ts`).
 * The `.js` beside this is written by `scripts/build-pdf-viewer.cjs` on every
 * Metro start and is gitignored; this file is what `tsc` reads.
 */
/** Null when the page couldn't be built: PDFs then go to the share sheet. */
export declare const PDF_VIEWER_HTML: string | null;
/** Null when the page couldn't be built: the phone then can't add backwork. */
export declare const BACKWORK_READER_HTML: string | null;
