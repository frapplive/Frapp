import type { PdfPiece } from "./read-file";

/**
 * The file's bytes reach the viewer page as base64 in parts, one
 * `injectJavaScript` call each (3C8, #7300): one string of tens of
 * megabytes over the bridge at once is what stalls an older Android phone.
 * Base64 is only letters, digits, `+`, `/` and `=`, so a part sits inside a
 * JavaScript string as it is.
 */

/** Characters per part: 512 KB of base64, about 384 KB of the file. */
export const CHUNK_CHARS = 512 * 1024;

/**
 * The scripts, in order: each part of the piece, then the call that says it
 * is all there. Made one at a time, so only the part being sent is held
 * twice.
 */
export function* bytesScripts(
  { begin, total, base64 }: PdfPiece,
  chunk = CHUNK_CHARS,
): Generator<string> {
  if (!/^[A-Za-z0-9+/=]*$/.test(base64)) {
    throw new Error("Not base64");
  }
  if (!Number.isInteger(begin) || !Number.isInteger(total)) {
    throw new Error("Not a place in the file");
  }
  for (let at = 0; at < base64.length; at += chunk) {
    yield `window.frappPdf.chunk(${begin},"${base64.slice(at, at + chunk)}");true;`;
  }
  yield `window.frappPdf.end(${begin},${total});true;`;
}

/**
 * Sends the parts one at a time, letting the bridge drain between them
 * rather than queueing the whole piece at once. False once `stillWanted`
 * says the screen has moved on.
 */
export async function sendBytes(
  piece: PdfPiece,
  inject: (script: string) => void,
  stillWanted: () => boolean,
  pause: () => Promise<void> = () => new Promise((done) => setTimeout(done, 0)),
): Promise<boolean> {
  for (const script of bytesScripts(piece)) {
    if (!stillWanted()) return false;
    inject(script);
    await pause();
  }
  return true;
}
