/**
 * The phone's PDF viewer page as one HTML string: pdf.js, its worker, its
 * scan decoders and `scripts/pdf-viewer/page.js`. The `.js` beside this is
 * written by `scripts/build-pdf-viewer.cjs` on every Metro start and is
 * gitignored; this file is what `tsc` reads.
 */
/** Null when the page couldn't be built: PDFs then go to the share sheet. */
export declare const PDF_VIEWER_HTML: string | null;
