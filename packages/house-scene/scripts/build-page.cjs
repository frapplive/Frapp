/**
 * The page the phone shows the house in, as one string of HTML: `src/page.ts`
 * and everything it draws with, and Frapp's own letters. The app's Metro
 * config writes it into the bundle (`apps/mobile/scripts/build-house-page.cjs`),
 * so it ships over the air like any other change.
 */
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { buildSync } = require("esbuild");

const PACKAGE = join(__dirname, "..");

/** Nothing is fetched but the pictures members added, for the frames on the wall. */
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "font-src data:",
  "img-src https: data:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** One character outside ASCII is enough for Hermes to store the whole page at twice its size. */
const ascii = (text) =>
  text.replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

function buildHousePage() {
  const { outputFiles } = buildSync({
    entryPoints: [join(PACKAGE, "src", "page.ts")],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    // The oldest WebViews that open the app.
    target: ["safari15", "chrome87"],
  });
  const script = ascii(outputFiles[0].text).replace(/<\//g, "<\\/");
  const font = readFileSync(
    join(PACKAGE, "..", "theme", "fonts", "FigtreeVF.woff2"),
  ).toString("base64");
  return [
    "<!doctype html>",
    `<html lang="en"><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">`,
    "<style>",
    `@font-face{font-family:Figtree;font-weight:300 900;src:url(data:font/woff2;base64,${font}) format("woff2");}`,
    "html,body{margin:0;height:100%;background:#0b0a0d;overflow:hidden;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}",
    "canvas{position:fixed;inset:0;width:100%;height:100%;display:block;}",
    "</style></head><body>",
    // The words around it say everything a screen reader needs.
    '<canvas aria-hidden="true"></canvas>',
    `<script>${script}</script>`,
    "</body></html>",
  ].join("\n");
}

module.exports = { buildHousePage, CSP };
