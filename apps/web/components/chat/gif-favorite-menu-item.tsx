"use client";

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
import { StarGlyph } from "@/components/documents/resources-glyphs";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useToast } from "@/lib/hooks/use-toast";

/**
 * "Add GIF to favorites" in a GIF message's More menu, beside Save: the
 * member keeps a GIF someone posted for their own picker's Favorites tab, as
 * Discord's star on a GIF in chat does. Its own component so the favorites
 * query runs only for a row that shows a GIF. Nothing where GIFs aren't set
 * up, or for a GIF from a provider this server no longer uses, which
 * Favorites could never send.
 */
export function GifFavoriteMenuItem({
  messageId,
  gif,
}: {
  messageId: string;
  gif: MessageGif;
}) {
  const { available, provider } = useGifAvailability();
  const favorites = useGifFavorites(available);
  const toggle = useToggleMessageGifFavorite();
  const { toast } = useToast();
  if (!available || gif.provider !== provider.toLowerCase()) return null;
  const starred = isMessageGifStarred(favorites.favorites, gif, provider);
  return (
    <DropdownMenuItem
      onSelect={() =>
        toggle.mutate(
          { messageId, gif, starred: !starred },
          {
            onError: (error) =>
              toast({
                title: starred
                  ? "Couldn't remove from favorites"
                  : "Couldn't add to favorites",
                description: error.message,
                variant: "destructive",
              }),
          },
        )
      }
    >
      <StarGlyph className="size-4" active={starred} />
      {starred ? REMOVE_GIF_FAVORITE_LABEL : ADD_GIF_FAVORITE_LABEL}
    </DropdownMenuItem>
  );
}
