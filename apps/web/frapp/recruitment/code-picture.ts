import { accent } from "@repo/theme/tokens";
import { paper } from "@repo/theme/paper";
import { exportFileName } from "@repo/formatting";
import type { QrDrawing } from "@repo/formatting/qr";
import { markLetterPlace } from "@repo/hooks/chapter-identity";
import type { FormCode } from "@repo/hooks/form-code";

/** Across, in pixels: sharp on a poster, light enough to send. */
const ACROSS = 1200;

/** Whose code it is, and the colors its letters stand in. */
type Mark = Pick<FormCode["chapter"], "logoUrl" | "letters"> & {
  colors: { primary: string; onPrimary: string } | null;
};

/** Saves a code as a picture named for it. Rejects when it can't. */
export async function saveCodePicture(
  drawing: QrDrawing,
  name: string,
  mark?: Mark,
): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = ACROSS;
  canvas.height = ACROSS;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("No canvas to draw the code on.");
  const { side, quiet, path, mark: spot } = drawing;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, ACROSS, ACROSS);
  const square = ACROSS / (side + quiet * 2);
  pen.scale(square, square);
  pen.translate(quiet, quiet);
  pen.fillStyle = paper.ink;
  pen.fill(new Path2D(path));
  if (mark && spot) await drawMark(pen, spot, mark);
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = exportFileName(name, "png");
  link.click();
}

async function drawMark(
  pen: CanvasRenderingContext2D,
  { at, size, corner }: NonNullable<QrDrawing["mark"]>,
  { logoUrl, letters, colors }: Mark,
) {
  const logo = logoUrl ? await picture(logoUrl) : null;
  const { primary, onPrimary } = colors ?? accent;
  pen.beginPath();
  pen.roundRect(at, at, size, size, corner);
  pen.clip();
  pen.fillStyle = primary;
  pen.fillRect(at, at, size, size);
  if (logo) {
    // Fills the square, as the mark does in the app.
    const scale = Math.max(size / logo.width, size / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    pen.drawImage(
      logo,
      at + (size - width) / 2,
      at + (size - height) / 2,
      width,
      height,
    );
    return;
  }
  const set = markLetterPlace(letters, size);
  pen.fillStyle = onPrimary;
  pen.textAlign = "center";
  pen.font = `700 ${set.size}px ${getComputedStyle(document.body).fontFamily}`;
  pen.fillText(letters, at + set.x, at + set.y);
}

/**
 * A chapter's photo, asked for as one this page may read back, or null when it
 * didn't come: the code still saves, with the chapter's letters.
 */
async function picture(url: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
