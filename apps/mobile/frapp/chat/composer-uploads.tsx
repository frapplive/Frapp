import { formatTimer } from "@repo/formatting";
import { COMPOSER_WORDS } from "@repo/validation";
import { UploadTiles } from "@repo/ui/phone/waiting-picture";
import { View } from "react-native";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";

/**
 * A phone photo has no file name to read out, so it is "Photo 2", and a
 * video "Video 2", in the one count.
 */
export const uploadName = (index: number, video = false) =>
  `${video ? COMPOSER_WORDS.video : COMPOSER_WORDS.photo} ${index + 1}`;

/**
 * The photos waiting for the next send (`UploadTiles`), over the words: a
 * chat's, or those on Ask's field (#8327).
 */
export function ComposerUploads({
  photos,
  pending = false,
  offline = false,
  onRemove,
  onRetry,
}: {
  photos: readonly Pick<
    StagedPhoto,
    "key" | "previewUri" | "status" | "progress" | "reason" | "video"
  >[];
  /** Photos are on their way from the library or the camera. */
  pending?: boolean;
  /** No signal: a photo not up yet waits for it, with no ring. */
  offline?: boolean;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  return (
    <View testID="composer-uploads">
      <UploadTiles
        uploads={photos.map(({ previewUri, video, ...photo }, index) => ({
          ...photo,
          name: uploadName(index, Boolean(video)),
          // A pick the phone is still copying out has no picture yet.
          picture: previewUri || null,
          pictureComing: previewUri === "",
          length: video?.seconds != null ? formatTimer(video.seconds) : null,
        }))}
        pending={pending}
        offline={offline}
        onRemove={onRemove}
        onRetry={onRetry}
      />
    </View>
  );
}
