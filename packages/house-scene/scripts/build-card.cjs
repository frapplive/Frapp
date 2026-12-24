/**
 * The script that draws the house for the picture of an invite link
 * (`src/card.ts`), to be run in a browser by whoever keeps that picture
 * (`apps/web/scripts/join-card.cjs`).
 */
const { join } = require("node:path");
const { buildSync } = require("esbuild");

const buildHouseCard = () =>
  buildSync({
    entryPoints: [join(__dirname, "..", "src", "card.ts")],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
  }).outputFiles[0].text;

module.exports = { buildHouseCard };
