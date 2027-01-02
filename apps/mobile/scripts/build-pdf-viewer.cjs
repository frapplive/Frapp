/**
 * Builds the phone's PDF viewer page (3C8, #7300) into
 * `lib/pdf-viewer/viewer-html.generated.js`: one HTML string carrying
 * pdf.js, its worker, the JPEG 2000 and JBIG2 decoders and our page script
 * (`scripts/pdf-viewer/page.js`), which the WebView loads as `source.html`.
 * Beside it goes the page that reads Backwork files before they are uploaded
 * (`@repo/redact/build-page`): the same sources under another script, so the
 * app's bundle carries pdf.js once.
 *
 * pdf.js is web's pinned `pdfjs-dist` (`apps/web/package.json`), resolved
 * from there, so a fix or a bump lands on both apps at once; the phone's
 * `package.json` is frozen (`spec/ui/mobile/navigation.md` § Hotspot
 * freeze), and this needs it only at build time. The legacy build, as web
 * uses, for older WebViews.
 *
 * The output is gitignored, so it is written on every Metro start: by
 * `metro.config.js`, which `expo start`, `expo export`, an EAS build and an
 * EAS update all load. `tsc` reads the committed
 * `viewer-html.generated.d.ts` beside it. Run by hand with
 * `node scripts/build-pdf-viewer.cjs`.
 */
const {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, join } = require("node:path");
const { buildReaderScript } = require("@repo/redact/build-page");
const { workerForPieces } = require("../../../scripts/lib/pdfjs-worker.cjs");

const MOBILE = join(__dirname, "..");
const OUT = join(MOBILE, "lib", "pdf-viewer", "viewer-html.generated.js");

/** The decoders a scan needs. ICC colour, fonts and CMaps aren't carried. */
const WASM = ["openjpeg.wasm", "jbig2.wasm"];

/**
 * The page's policy: nothing is fetched, ever. Scripts run inline and from
 * the Blob URLs the page makes from its own strings; WebAssembly compiles
 * the decoders; canvases and fonts come from memory.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'",
  "worker-src blob:",
  "style-src 'unsafe-inline'",
  "img-src blob: data:",
  "font-src blob: data:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/**
 * A string literal safe inside an inline `<script>`, in ASCII alone: pdf.js
 * carries a few non-ASCII characters, and one is enough for Hermes to store
 * the whole page as UTF-16 in the app's bundle, twice its size.
 */
function scriptString(text) {
  return JSON.stringify(text)
    .replace(
      /[\u0080-\uffff]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
    .replace(/<\//g, "<\\/")
    .replace(/<!--/g, "<\\!--");
}

function pdfjsDir() {
  const webRequire = createRequire(join(MOBILE, "..", "web", "package.json"));
  return dirname(webRequire.resolve("pdfjs-dist/package.json"));
}

/** The pages' shared start: the policy, the styles and pdf.js itself. */
function buildSources() {
  const pkg = pdfjsDir();
  const read = (path) => readFileSync(join(pkg, path), "utf8");
  const { version } = JSON.parse(read("package.json"));
  const wasm = {};
  for (const name of WASM) {
    wasm[name] = readFileSync(join(pkg, "wasm", name)).toString("base64");
  }
  const sources = {
    pdf: read("legacy/build/pdf.min.mjs"),
    worker: workerForPieces(read("legacy/build/pdf.worker.min.mjs")),
    wasm,
  };
  return [
    "<!doctype html>",
    `<html><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=4, user-scalable=yes">`,
    `<meta name="pdfjs-version" content="${version}">`,
    "<style>",
    // The app swaps this line for its own colours (`lib/pdf-viewer/viewer-html.ts`).
    ":root{--page-bg:#f2f2f2;--pad-bottom:96px;} /*FRAPP_THEME*/",
    // The page keeps its own place when a page above takes its real size.
    "html{overflow-anchor:none;}",
    "html,body{margin:0;padding:0;background:var(--page-bg);-webkit-text-size-adjust:100%;}",
    "#pages{display:flex;flex-direction:column;gap:12px;padding:12px 12px var(--pad-bottom);}",
    ".page{position:relative;width:100%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);}",
    ".page canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;}",
    // The app's own loading shape (`FileSkeleton`), once a page has kept the reader waiting.
    ".page.waiting canvas{visibility:hidden;}",
    '.page.waiting::before{content:"";position:absolute;inset:16px;animation:waiting .15s .3s both;background:linear-gradient(#0001 0 0) 0 0/60% 10px,linear-gradient(#0001 0 0) 0 22px/100% 10px,linear-gradient(#0001 0 0) 0 44px/40% 10px;background-repeat:no-repeat;}',
    "@keyframes waiting{from{opacity:0;}}",
    "</style></head><body>",
    '<main id="pages"></main>',
    `<script>window.__FRAPP_PDF_SOURCES__={pdf:${scriptString(sources.pdf)},worker:${scriptString(sources.worker)},wasm:${scriptString(JSON.stringify(sources.wasm))}};`,
    "window.__FRAPP_PDF_SOURCES__.wasm=JSON.parse(window.__FRAPP_PDF_SOURCES__.wasm);</script>",
    "",
  ].join("\n");
}

/** The script a page runs over the sources, and its end. */
const pageEnd = (script) =>
  `<script>${script.replace(/<\//g, "<\\/")}</script>\n</body></html>`;
const viewerEnd = () =>
  pageEnd(readFileSync(join(__dirname, "pdf-viewer", "page.js"), "utf8"));

/** Each page, as one string. */
const buildPdfViewerHtml = () => buildSources() + viewerEnd();
const buildBackworkReaderHtml = () =>
  buildSources() + pageEnd(buildReaderScript());

/**
 * Writes the module when its text changed; returns its path. Pages that
 * can't be built (web dropped or moved `pdfjs-dist`) are written as `null`
 * with a warning, so the bundle still builds and a PDF goes to the share
 * sheet, rather than every `expo start` failing at config load.
 */
function writePdfViewer() {
  let pages = ["null", "null"];
  let sources = "";
  try {
    sources = buildSources();
    pages = [viewerEnd(), pageEnd(buildReaderScript())].map(
      (end) => `sources + ${JSON.stringify(end)}`,
    );
  } catch (error) {
    console.warn(
      `PDF viewer page not built; PDFs open in the share sheet. ${error && error.message}`,
    );
  }
  const text = [
    "// Generated by scripts/build-pdf-viewer.cjs. Do not edit; gitignored.",
    `const sources = ${JSON.stringify(sources)};`,
    `export const PDF_VIEWER_HTML = ${pages[0]};`,
    `export const BACKWORK_READER_HTML = ${pages[1]};`,
    "",
  ].join("\n");
  mkdirSync(dirname(OUT), { recursive: true });
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    writeFileSync(OUT, text);
  }
  return OUT;
}

module.exports = {
  buildPdfViewerHtml,
  buildBackworkReaderHtml,
  writePdfViewer,
  CSP,
};

if (require.main === module) {
  const out = writePdfViewer();
  console.log(`wrote ${out}`);
}
