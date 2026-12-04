"use client";

import {
  ADD_GIF_FAVORITE_LABEL,
  REMOVE_GIF_FAVORITE_LABEL,
} from "@repo/chat-core/message-actions";
import type { MessageGif } from "@repo/chat-core/types";
import { useMessageGifFavorite } from "@repo/hooks";
import { StarGlyph } from "@/components/documents/resources-glyphs";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/lib/hooks/use-toast";

/**
 * "Add GIF to favorites" in a GIF message's More menu, beside Save: the
 * member keeps a GIF someone posted for their own picker's Favorites tab, as
 * Discord's star on a GIF in chat does. Its own component so the favorites
 * query runs only for a row that shows a GIF. A refusal toasts after the
 * menu has closed (`useMessageGifFavorite`'s `onError` outlives it).
 */
export function GifFavoriteMenuItem({
  messageId,
  gif,
}: {
  messageId: string;
  gif: MessageGif;
}) {
  const favorite = useMessageGifFavorite(messageId, gif, (error, starring) =>
    toast({
      title: starring
        ? "Couldn't add to favorites"
        : "Couldn't remove from favorites",
      description: error.message,
      variant: "destructive",
    }),
  );
  if (!favorite.visible) return null;
  return (
    <DropdownMenuItem onSelect={favorite.toggle}>
      <StarGlyph className="size-4" active={favorite.starred} />
      {favorite.starred ? REMOVE_GIF_FAVORITE_LABEL : ADD_GIF_FAVORITE_LABEL}
    </DropdownMenuItem>
  );
}
