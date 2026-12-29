/**
 * Builds the phone's PDF viewer page (3C8, #7300) into
 * `lib/pdf-viewer/viewer-html.generated.js`: one HTML string carrying
 * pdf.js, its worker, the JPEG 2000 and JBIG2 decoders and our page script
 * (`scripts/pdf-viewer/page.js`), which the WebView loads as `source.html`.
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
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, join } = require("node:path");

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
    .replace(/[\u0080-\uffff]/g, (char) =>
      `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
    .replace(/<\//g, "<\\/")
    .replace(/<!--/g, "<\\!--");
}

/**
 * pdf.js's worker, but for two steps it takes on its way to a file's first
 * page: going through every page's entry to see that the last one is there,
 * and fetching the entry of every page at the top of the list. In a scan those
 * entries lie between the pictures, so a file that comes in pieces (#9236)
 * would have to arrive almost whole before its first page showed. A file
 * opened from all of its bytes still takes both, and the first is how pdf.js
 * mends a broken list of pages. pdf.js has no setting for either.
 */
function workerForPieces(worker) {
  const steps = [
    ['await this.ensureDoc("checkLastPage",', (step) => `if(!this.streamManager)${step}`],
    ["===this.toplevelPagesDict&&", (step) => `${step}!this.pdfManager.streamManager&&`],
  ];
  return steps.reduce((source, [step, held]) => {
    if (source.split(step).length !== 2) {
      throw new Error(
        `pdf.js's worker changed: find where it now has \`${step}\`, and update workerForPieces in build-pdf-viewer.cjs.`,
      );
    }
    return source.replace(step, () => held(step));
  }, worker);
}

function pdfjsDir() {
  const webRequire = createRequire(join(MOBILE, "..", "web", "package.json"));
  return dirname(webRequire.resolve("pdfjs-dist/package.json"));
}

/** The page, as one string. */
function buildPdfViewerHtml() {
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
  const page = readFileSync(join(__dirname, "pdf-viewer", "page.js"), "utf8");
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
    ".page.waiting::before{content:\"\";position:absolute;inset:16px;animation:waiting .15s .3s both;background:linear-gradient(#0001 0 0) 0 0/60% 10px,linear-gradient(#0001 0 0) 0 22px/100% 10px,linear-gradient(#0001 0 0) 0 44px/40% 10px;background-repeat:no-repeat;}",
    "@keyframes waiting{from{opacity:0;}}",
    "</style></head><body>",
    '<main id="pages"></main>',
    `<script>window.__FRAPP_PDF_SOURCES__={pdf:${scriptString(sources.pdf)},worker:${scriptString(sources.worker)},wasm:${scriptString(JSON.stringify(sources.wasm))}};`,
    "window.__FRAPP_PDF_SOURCES__.wasm=JSON.parse(window.__FRAPP_PDF_SOURCES__.wasm);</script>",
    `<script>${page.replace(/<\//g, "<\\/")}</script>`,
    "</body></html>",
  ].join("\n");
}

/**
 * Writes the module when its text changed; returns its path. A page that
 * can't be built (web dropped or moved `pdfjs-dist`) is written as `null`
 * with a warning, so the bundle still builds and a PDF goes to the share
 * sheet, rather than every `expo start` failing at config load.
 */
function writePdfViewer() {
  let html = null;
  try {
    html = buildPdfViewerHtml();
  } catch (error) {
    console.warn(
      `PDF viewer page not built; PDFs open in the share sheet. ${error && error.message}`,
    );
  }
  const text = [
    "// Generated by scripts/build-pdf-viewer.cjs. Do not edit; gitignored.",
    `export const PDF_VIEWER_HTML = ${JSON.stringify(html)};`,
    "",
  ].join("\n");
  mkdirSync(dirname(OUT), { recursive: true });
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    writeFileSync(OUT, text);
  }
  return OUT;
}

module.exports = { buildPdfViewerHtml, workerForPieces, writePdfViewer, CSP };

if (require.main === module) {
  const out = writePdfViewer();
  console.log(`wrote ${out}`);
}
