import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const MOBILE = path.resolve(__dirname, "../..");
const { buildPdfViewerHtml, buildBackworkReaderHtml, CSP } = require(
  path.join(MOBILE, "scripts/build-pdf-viewer.cjs"),
) as {
  buildPdfViewerHtml: () => string;
  buildBackworkReaderHtml: () => string;
  CSP: string;
};
const { workerForPieces } = require(
  path.join(MOBILE, "../../scripts/lib/pdfjs-worker.cjs"),
) as { workerForPieces: (worker: string) => string };

/**
 * The page the phone draws PDFs in (3C8, #7300), as
 * `scripts/build-pdf-viewer.cjs` builds it. That it really draws a PDF was
 * shown in Chromium for #7300 (named in its PR); these hold what keeps it
 * safe and in step with web.
 */
describe("the PDF viewer page", () => {
  const html = buildPdfViewerHtml();
  const page = readFileSync(
    path.join(MOBILE, "scripts/pdf-viewer/page.js"),
    "utf8",
  );

  it("fetches nothing: its policy names no host and no self", () => {
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    );
    expect(CSP).toContain("default-src 'none'");
    expect(CSP).not.toMatch(/https?:|'self'|\*/);
    expect(CSP).not.toContain("connect-src");
  });

  it("has no input, link, form or frame of its own (#6430's FileProvider rule)", () => {
    const shell = html.replace(/<script>[\s\S]*?<\/script>/g, "");
    expect(shell).not.toMatch(/<(input|a|form|iframe)\b/i);
    expect(page).not.toMatch(/createElement\("(input|a|form|iframe)"\)/);
    expect(page).not.toMatch(/\b(fetch|XMLHttpRequest)\s*\(/);
    expect(page).not.toMatch(/location\s*=|window\.open\(/);
  });

  it("carries the pdf.js web pins, with the decoders a copier scan needs", () => {
    const web = JSON.parse(
      readFileSync(path.join(MOBILE, "../web/package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    expect(html).toContain(
      `<meta name="pdfjs-version" content="${web.dependencies["pdfjs-dist"]}">`,
    );
    // The legacy build, as web uses, for older WebViews.
    const builder = readFileSync(
      path.join(MOBILE, "scripts/build-pdf-viewer.cjs"),
      "utf8",
    );
    expect(builder).toContain('read("legacy/build/pdf.min.mjs")');
    expect(builder).toContain('read("legacy/build/pdf.worker.min.mjs")');
    expect(html).toContain('\\"openjpeg.wasm\\"');
    expect(html).toContain('\\"jbig2.wasm\\"');
  });

  it("opens a file in pieces without first reading all of it (#9236)", () => {
    expect(html).toContain(
      'if(!this.streamManager)await this.ensureDoc(\\"checkLastPage\\",',
    );
    expect(html).toContain(
      "===this.toplevelPagesDict&&!this.pdfManager.streamManager&&",
    );
    // A pdf.js bump that moves a step fails here, not by slowing every large PDF down.
    expect(() => workerForPieces("a worker without the first step")).toThrow(
      /checkLastPage/,
    );
    expect(() =>
      workerForPieces('await this.ensureDoc("checkLastPage",'),
    ).toThrow(/toplevelPagesDict/);
  });

  it("closes no script early: every inlined source is escaped", () => {
    const scripts = html.match(/<script>/g) ?? [];
    const ends = html.match(/<\/script>/g) ?? [];
    expect(scripts).toHaveLength(2);
    expect(ends).toHaveLength(2);
  });

  it("is ASCII alone, so Hermes stores it at one byte a character", () => {
    expect([...html].every((char) => char.charCodeAt(0) < 128)).toBe(true);
  });

  it("leaves the app a place to set its colours", () => {
    expect(html).toContain("/*FRAPP_THEME*/");
  });
});

/**
 * The page Backwork files are read and covered in before they are uploaded
 * (`packages/redact/src/page.ts`). It holds a Student copy's own pages.
 */
describe("the Backwork reader page", () => {
  const html = buildBackworkReaderHtml();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const reader = scripts.at(-1)![1]!;

  it("is the viewer's page and policy under a script of its own", () => {
    const end = (page: string) => page.lastIndexOf("<script>");
    const viewer = buildPdfViewerHtml();
    expect(html.slice(0, end(html))).toBe(viewer.slice(0, end(viewer)));
    expect(scripts).toHaveLength(2);
    expect(reader).toContain("frappReader");
  });

  it("asks for nothing of anyone, and goes nowhere", () => {
    expect(reader).not.toMatch(/\b(XMLHttpRequest|WebSocket|sendBeacon)\b/);
    expect(reader).not.toMatch(/(?<![.\w])fetch\s*\((?!\{)/);
    expect(reader).not.toMatch(/location\s*=|window\.open\(/);
  });

  it("is ASCII alone, so Hermes stores it at one byte a character", () => {
    expect([...html].every((char) => char.charCodeAt(0) < 128)).toBe(true);
  });
});
