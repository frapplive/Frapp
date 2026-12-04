import { Alert } from "react-native";
import {
  ADD_GIF_FAVORITE_LABEL,
  REMOVE_GIF_FAVORITE_LABEL,
} from "@repo/chat-core/message-actions";
import type { MessageGif } from "@repo/chat-core/types";
import {
  isMessageGifStarred,
  useGifAvailability,
  useGifFavorites,
  useToggleMessageGifFavorite,
} from "@repo/hooks";
import { ListRow } from "@/components/list-section";

/**
 * Add GIF to favorites on a GIF message's long press, beside Save to Photos:
 * the member keeps a GIF someone posted for their own picker's Favorites
 * tab, where iMessage puts Save and WhatsApp Star in the same sheet. The row
 * flips at once and the sheet stays put, as Save message's does, so the new
 * label says it worked. Nothing where GIFs aren't set up, or for a GIF from a
 * provider this server no longer uses, which Favorites could never send.
 */
export function GifFavoriteRow({
  messageId,
  gif,
}: {
  messageId: string;
  gif: MessageGif;
}) {
  const { available, provider } = useGifAvailability();
  const favorites = useGifFavorites(available);
  const toggle = useToggleMessageGifFavorite();
  if (!available || gif.provider !== provider.toLowerCase()) return null;
  const starred = isMessageGifStarred(favorites.favorites, gif, provider);
  return (
    <ListRow
      label={starred ? REMOVE_GIF_FAVORITE_LABEL : ADD_GIF_FAVORITE_LABEL}
      action
      onPress={() =>
        toggle.mutate(
          { messageId, gif, starred: !starred },
          {
            onError: (error) =>
              Alert.alert(
                starred
                  ? "Couldn't remove from favorites"
                  : "Couldn't add to favorites",
                error.message,
              ),
          },
        )
      }
    />
  );
}
