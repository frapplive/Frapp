import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { exportFileName } from "@repo/formatting";

/** A code on screen, which hands back its picture (react-native-svg's `Svg`). */
export interface DrawnCode {
  toDataURL: (done: (base64: string) => void, options?: object) => void;
}

/** Across, in pixels: sharp on a projector, light enough to send. */
const PICTURE_SIZE = 1200;

/**
 * A QR code on screen, handed to the phone's own share sheet as a PNG: the
 * sheet saves it to the camera roll, or sends it to the computer the slides
 * are on. False when it couldn't be written or shared; putting the sheet
 * away is not a failure.
 */
export async function shareCodePicture(
  drawing: DrawnCode,
  name: string,
): Promise<boolean> {
  try {
    if (!(await Sharing.isAvailableAsync())) return false;
    const base64 = await new Promise<string>((resolve) =>
      drawing.toDataURL(resolve, {
        width: PICTURE_SIZE,
        height: PICTURE_SIZE,
      }),
    );
    const file = new File(
      Paths.cache,
      "qr-pictures",
      String(Date.now()),
      exportFileName(name, "png"),
    );
    file.create({ intermediates: true });
    file.write(base64.replace(/\s/g, ""), { encoding: "base64" });
    await Sharing.shareAsync(file.uri, {
      dialogTitle: name,
      mimeType: "image/png",
      UTI: "public.png",
    });
    return true;
  } catch {
    return false;
  }
}
