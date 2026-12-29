/**
 * Text from outside, made one line. A reason lands in a markdown table cell and
 * in a `::error::` workflow command, and a newline ends both: the rest of a
 * multi-line error would start a stray line, or a workflow command of its own.
 */
export function oneLine(text) {
  return String(text).replace(/\s+/g, " ").trim();
}
