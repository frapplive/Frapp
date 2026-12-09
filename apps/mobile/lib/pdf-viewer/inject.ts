/**
 * The file's bytes reach the viewer page as base64 in pieces, one
 * `injectJavaScript` call each (3C8, #7300): one string of tens of
 * megabytes over the bridge at once is what stalls an older Android phone.
 * Base64 is only letters, digits, `+`, `/` and `=`, so a piece sits inside a
 * JavaScript string as it is.
 */

/** Characters per piece: 512 KB of base64, about 384 KB of the file. */
export const CHUNK_CHARS = 512 * 1024;

/** The scripts, in order: each piece, then the call that opens the file. */
export function bytesScripts(base64: string, chunk = CHUNK_CHARS): string[] {
  if (!/^[A-Za-z0-9+/=]*$/.test(base64)) {
    throw new Error("Not base64");
  }
  const scripts: string[] = [];
  for (let at = 0; at < base64.length; at += chunk) {
    scripts.push(`window.frappPdf.chunk("${base64.slice(at, at + chunk)}");true;`);
  }
  scripts.push("window.frappPdf.end();true;");
  return scripts;
}
