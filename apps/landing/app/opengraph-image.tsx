import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { ImageResponse } from "next/og";
import { BRAND_TAGLINE } from "../lib/site";

export const runtime = "nodejs";

export const alt = "Frapp. Ask your chapter anything.";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

/*
 * The share card: the crest, the name and the tagline over the site's wash.
 *
 * Satori cannot parse the variable `.woff2` the site loads, so the card reads
 * the static Figtree instances beside it. `next.config.js` lists them in
 * `outputFileTracingIncludes` for the day this route stops being static.
 */
const FONT_DIR = join(process.cwd(), "..", "..", "packages", "theme", "fonts");

export default async function OpenGraphImage() {
  const [figtreeRegular, figtreeBold] = await Promise.all([
    readFile(join(FONT_DIR, "Figtree-Regular.ttf")),
    readFile(join(FONT_DIR, "Figtree-Bold.ttf")),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#0b0a0d",
        backgroundImage: "linear-gradient(120deg, #3a2f52 0%, #5a3b3b 58%, #2d4a55 100%)",
        fontFamily: "Figtree",
      }}
    >
      <svg width={120} height={144} viewBox={FRAPP_CREST_VIEW_BOX}>
        <path fill="#ddb844" d={FRAPP_CREST_PATH} />
      </svg>
      <div
        style={{
          display: "flex",
          marginTop: 30,
          fontSize: 88,
          fontWeight: 700,
          letterSpacing: "-0.02em",
          lineHeight: 1,
          color: "#f5f5f5",
        }}
      >
        Frapp
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 18,
          fontSize: 38,
          fontWeight: 400,
          lineHeight: 1.3,
          color: "rgba(255,255,255,0.82)",
        }}
      >
        {BRAND_TAGLINE}
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Figtree", data: figtreeRegular, weight: 400, style: "normal" },
        { name: "Figtree", data: figtreeBold, weight: 700, style: "normal" },
      ],
    },
  );
}
