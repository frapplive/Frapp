/**
 * Trigger a browser download of in-memory bytes: object URL, hidden anchor,
 * click, revoke. The object URL is always revoked and the anchor always
 * removed, even if `.click()` throws, which a bare inline copy of the
 * sequence leaks. Defined once here, for the new Frapp's exports
 * (`settings/reports-export.ts`); today's app reads it through
 * `lib/utils.ts`.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }
}
