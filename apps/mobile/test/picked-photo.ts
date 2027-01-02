import type { PickedChatPhoto } from "@/lib/chat/attachment-upload";

/** A photo as the library hands it over, for a spec that stages one. */
export const pickedPhoto = (
  uri = "file:///a.jpg",
  { width = 3, height = 4 }: { width?: number; height?: number } = {},
): PickedChatPhoto => ({
  previewUri: uri,
  width,
  height,
  asset: { uri, width, height, type: "image", takenAt: null },
});
