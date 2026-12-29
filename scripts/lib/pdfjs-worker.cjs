/**
 * pdf.js's worker, but for two steps it takes on its way to a file's first
 * page: going through every page's entry to see that the last one is there,
 * and fetching the entry of every page at the top of the list. In a scan those
 * entries lie between the pictures, so a file that comes in pieces (#9236)
 * would have to arrive almost whole before its first page showed. A file
 * opened from all of its bytes still takes both, and the first is how pdf.js
 * mends a broken list of pages. pdf.js has no setting for either.
 *
 * Web's viewer runs it from `apps/web/frapp/ui/pdf-worker.generated.mjs`
 * (`apps/web/scripts/copy-pdfjs-assets.mjs`), and the phone's page carries it
 * (`apps/mobile/scripts/build-pdf-viewer.cjs`).
 */
function workerForPieces(worker) {
  const steps = [
    [
      'await this.ensureDoc("checkLastPage",',
      (step) => `if(!this.streamManager)${step}`,
    ],
    [
      "===this.toplevelPagesDict&&",
      (step) => `${step}!this.pdfManager.streamManager&&`,
    ],
  ];
  return steps.reduce((source, [step, held]) => {
    if (source.split(step).length !== 2) {
      throw new Error(
        `pdf.js's worker changed: find where it now has \`${step}\`, and update workerForPieces in scripts/lib/pdfjs-worker.cjs.`,
      );
    }
    return source.replace(step, () => held(step));
  }, worker);
}

module.exports = { workerForPieces };
