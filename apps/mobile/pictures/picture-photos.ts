/**
 * The photo library for the phone picture check (#8381): every pick hands
 * back the same eight photos, in order, as the system's picker would after
 * the member tapped them. The walk can't drive the system's picker, and the
 * simulator's library differs from one Mac to the next. Imported by
 * `entry.ts`, long before a composer asks.
 *
 * What this leaves out: the picker's sheet opening over the screen and
 * closing again. A bug in how the keyboard comes back behind that sheet
 * needs a device or the real picker to show.
 */
import { Image, type ImageSourcePropType } from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import { pinLibraryPick } from "../lib/chat/attachment-upload";

// Metro asset ids: a static import fails `tsc`, which has no `*.jpg` module
// declaration (`lib/launch/launch-look.ts`).
/* eslint-disable @typescript-eslint/no-require-imports */
const PHOTOS: readonly ImageSourcePropType[] = [
  require("./photos/1.jpg"),
  require("./photos/2.jpg"),
  require("./photos/3.jpg"),
  require("./photos/4.jpg"),
  require("./photos/5.jpg"),
  require("./photos/6.jpg"),
  require("./photos/7.jpg"),
  require("./photos/8.jpg"),
];
/* eslint-enable @typescript-eslint/no-require-imports */

pinLibraryPick(async () =>
  PHOTOS.map((photo, index): ImagePickerAsset => {
    const { uri, width, height } = Image.resolveAssetSource(photo);
    return {
      uri,
      width,
      height,
      type: "image",
      mimeType: "image/jpeg",
      fileName: `walk-${index + 1}.jpg`,
      assetId: null,
    };
  }),
);
