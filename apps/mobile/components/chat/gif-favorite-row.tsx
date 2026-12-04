import { Alert } from "react-native";
import {
  ADD_GIF_FAVORITE_LABEL,
  REMOVE_GIF_FAVORITE_LABEL,
} from "@repo/chat-core/message-actions";
import type { MessageGif } from "@repo/chat-core/types";
import { useMessageGifFavorite } from "@repo/hooks";
import { ListRow } from "@/components/list-section";

/**
 * Add GIF to favorites on a GIF message's long press, beside Save to Photos:
 * the member keeps a GIF someone posted for their own picker's Favorites
 * tab, where iMessage puts Save and WhatsApp Star in the same sheet. The row
 * flips at once and the sheet stays put, as Save message's does, so the new
 * label says it worked; a refusal flips it back and says why.
 */
export function GifFavoriteRow({
  messageId,
  gif,
}: {
  messageId: string;
  gif: MessageGif;
}) {
  const favorite = useMessageGifFavorite(messageId, gif, (error, starring) =>
    Alert.alert(
      starring ? "Couldn't add to favorites" : "Couldn't remove from favorites",
      error.message,
    ),
  );
  if (!favorite.visible) return null;
  return (
    <ListRow
      label={
        favorite.starred ? REMOVE_GIF_FAVORITE_LABEL : ADD_GIF_FAVORITE_LABEL
      }
      action
      onPress={favorite.toggle}
    />
  );
}
