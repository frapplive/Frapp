/**
 * The script of the page the phone reads Backwork files in (`src/page.ts`),
 * in one piece. The app's Metro config puts it in the same HTML as the PDF
 * viewer's (`apps/mobile/scripts/build-pdf-viewer.cjs`), which holds pdf.js.
 */
const { join } = require("node:path");
const { buildSync } = require("esbuild");

function buildReaderScript() {
  const { outputFiles } = buildSync({
    entryPoints: [join(__dirname, "..", "src", "page.ts")],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    charset: "ascii",
    // The oldest WebViews a name is found in: its patterns look behind.
    target: ["safari16.4", "chrome110"],
  });
  return outputFiles[0].text;
}

module.exports = { buildReaderScript };
