import { useMessageAttachments } from "@repo/hooks";
import { viewerImages } from "@/components/chat/image-viewer";
import { ListRow } from "@/components/list-section";
import { CAMERA_ROLL_NAME } from "@/lib/save-photos";
import { useSavePhotos } from "@/lib/use-save-photos";

/**
 * Save to Photos on a message's photos (`lib/save-photos.ts`), after Copy
 * text, where WhatsApp and Messenger put Save in a photo message's long
 * press. Like Copy text, the row itself says how it went ("Saved to
 * Photos"), so the sheet stays put rather than closing on nothing. Nothing
 * when the build has no media library or the message has no photo.
 */
export function SavePhotosRow({
  channelId,
  messageId,
}: {
  channelId: string;
  messageId: string;
}) {
  const query = useMessageAttachments(channelId, messageId, true, {
    refetchOnMount: false,
  });
  const saver = useSavePhotos();
  const images = query.data ? viewerImages(query.data) : [];
  if (!saver.available || images.length === 0) return null;
  const state = saver.stateFor(messageId);
  const idle =
    images.length === 1
      ? `Save to ${CAMERA_ROLL_NAME}`
      : `Save ${images.length} photos to ${CAMERA_ROLL_NAME}`;
  return (
    <ListRow
      label={state?.status === "saving" ? "Saving…" : (state?.message ?? idle)}
      action
      onPress={() => void saver.save(messageId, images)}
    />
  );
}
