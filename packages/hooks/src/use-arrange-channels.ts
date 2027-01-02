import { useQueryClient } from "@tanstack/react-query";
import { TOAST_UNDO_WORD } from "@repo/validation";
import {
  ARRANGE_CHANNELS_WORDS as WORDS,
  arrangeEntries,
  channelPlace,
  putCategoryBack,
  putChannelBack,
  type ArrangeCategoryInput,
  type ArrangeChannelInput,
  type ArrangeEntry,
  type CategoryMove,
  type ChannelMove,
} from "./channel-arrange";
import { CATEGORY_LIST_KEY, CHANNEL_LIST_KEY } from "./channel-list-key";
import { failureLine } from "./error-copy";
import { useReorderCategories, useReorderChannels } from "./use-chat";
import type { SaysToasts } from "./use-failure-line";

/**
 * Saves a channel or a category an officer moved, wherever they moved it:
 * web's sidebar, the phone's Arrange channels, and Settings' categories on
 * both. The list shows the new order at once (`useReorderChannels`,
 * `useReorderCategories`) and goes back if the server refuses, which a toast
 * says. Once it is saved a toast says what moved, with an Undo.
 *
 * Undo puts that one thing back among the channels as they are when it is
 * pressed, so a move someone else made since stays.
 */
export function useArrangeChannels({
  toast,
  errorToast,
}: Pick<SaysToasts, "toast" | "errorToast">) {
  const queryClient = useQueryClient();
  const channels = useReorderChannels();
  const categories = useReorderCategories();

  /** Resolves once the save is through or has failed; it has been said. */
  async function save(
    name: string,
    saving: Promise<unknown>,
    failed: string,
    /** Writes it back; `null` once there is nothing to put back. */
    putBack: () => Promise<unknown> | null,
  ): Promise<void> {
    try {
      await saving;
    } catch (error) {
      errorToast({
        line: failureLine(error, failed),
        track: "arrange channels: save failed",
      });
      return;
    }
    const undoFailed = (error?: unknown) =>
      errorToast({
        line: failureLine(error, WORDS.undoFailed),
        track: "arrange channels: undo failed",
      });
    toast({
      line: WORDS.moved(name),
      track: "arrange channels: moved",
      action: {
        label: TOAST_UNDO_WORD,
        onAction: () => {
          const back = putBack();
          if (back) back.catch(undoFailed);
          else undoFailed();
        },
      },
    });
  }

  const kept = <T>(key: readonly string[]): T[] => {
    const rows = queryClient.getQueryData(key);
    return Array.isArray(rows) ? (rows as T[]) : [];
  };

  return {
    /** A save is out: nothing else moves until it is back. */
    waiting: channels.isPending || categories.isPending,
    /** Saves `moved`, which was worked out on `entries`. */
    moveChannel(
      entries: readonly ArrangeEntry[],
      moved: ChannelMove,
    ): Promise<void> {
      const channel = moved.entries[moved.at];
      if (channel?.kind !== "channel") return Promise.resolve();
      const was = channelPlace(entries, channel.id);
      return save(
        channel.name,
        channels.mutateAsync(moved.write),
        WORDS.saveFailed,
        () => {
          const now = arrangeEntries(
            kept<ArrangeChannelInput>(CHANNEL_LIST_KEY),
            kept<ArrangeCategoryInput>(CATEGORY_LIST_KEY),
          );
          const back = was && putChannelBack(now, was);
          return back && channels.mutateAsync(back);
        },
      );
    },
    /** Saves `moved`, which was worked out on `before`, every category in order. */
    moveCategory(
      before: readonly ArrangeCategoryInput[],
      { category, ids }: CategoryMove,
    ): Promise<void> {
      return save(
        category.name,
        categories.mutateAsync(ids),
        WORDS.categoryFailed,
        () => {
          const back = putCategoryBack(
            kept<ArrangeCategoryInput>(CATEGORY_LIST_KEY),
            category.id,
            before,
          );
          return back && categories.mutateAsync(back);
        },
      );
    },
  };
}
