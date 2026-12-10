/**
 * The file's bytes reach the viewer page as base64 in pieces, one
 * `injectJavaScript` call each (3C8, #7300): one string of tens of
 * megabytes over the bridge at once is what stalls an older Android phone.
 * Base64 is only letters, digits, `+`, `/` and `=`, so a piece sits inside a
 * JavaScript string as it is.
 */

/** Characters per piece: 512 KB of base64, about 384 KB of the file. */
export const CHUNK_CHARS = 512 * 1024;

/**
 * The scripts, in order: each piece, then the call that opens the file.
 * Made one at a time, so only the piece being sent is held twice.
 */
export function* bytesScripts(
  base64: string,
  chunk = CHUNK_CHARS,
): Generator<string> {
  if (!/^[A-Za-z0-9+/=]*$/.test(base64)) {
    throw new Error("Not base64");
  }
  for (let at = 0; at < base64.length; at += chunk) {
    yield `window.frappPdf.chunk("${base64.slice(at, at + chunk)}");true;`;
  }
  yield "window.frappPdf.end();true;";
}

/**
 * Sends the pieces one at a time, letting the bridge drain between them
 * rather than queueing the whole file at once. False once `stillWanted`
 * says the screen has moved on.
 */
export async function sendBytes(
  base64: string,
  inject: (script: string) => void,
  stillWanted: () => boolean,
  pause: () => Promise<void> = () => new Promise((done) => setTimeout(done, 0)),
): Promise<boolean> {
  for (const script of bytesScripts(base64)) {
    if (!stillWanted()) return false;
    inject(script);
    await pause();
  }
  return true;
}
