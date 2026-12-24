import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { exportFileName, rowsToCsv } from "@repo/formatting";
import { openShareSheet } from "@/lib/system-screens";

/**
 * Hands rows to the system share sheet as a `.csv` file (#3926 step 4): the
 * phone's Export for a form's responses and a sign-up's list, where the web
 * dashboard downloads the same rows. From the sheet a member
 * saves it to Files, sends it in Mail or Messages, or opens it in Sheets or
 * Numbers.
 *
 * The CSV is `rowsToCsv` (`@repo/formatting`), the dashboard's own writer, so
 * a phone export opens the same as a web one: a BOM for Excel, CRLF, and
 * formula-shaped cells made inert. The file takes the web's name from the
 * same helper (`exportFileName`), and is written into the cache the way
 * `share-attachment.ts` writes a shared image, because the share sheet takes
 * a local file.
 *
 * An image goes through React Native's own sheet on iOS so it can drop Save
 * Image; a CSV has no such activity to drop, so both platforms use
 * expo-sharing here.
 *
 * False when there was nothing to share or the file couldn't be written or
 * shared, for the caller to say so. A member who dismisses the sheet is not a
 * failure.
 */
export async function shareCsv(
  rows: Record<string, string>[],
  filenamePrefix: string,
  dialogTitle: string,
): Promise<boolean> {
  try {
    if (rows.length === 0) return false;
    if (!(await Sharing.isAvailableAsync())) return false;
    // One folder per export, so a second export of the same card that day
    // never overwrites a file a share sheet is still reading.
    const file = new File(
      Paths.cache,
      "chat-export",
      String(Date.now()),
      exportFileName(filenamePrefix, "csv"),
    );
    file.create({ intermediates: true });
    file.write(rowsToCsv(rows));
    await openShareSheet(file.uri, {
      dialogTitle,
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
    });
    return true;
  } catch {
    return false;
  }
}
