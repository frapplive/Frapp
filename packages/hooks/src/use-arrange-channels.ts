import { useQueryClient } from "@tanstack/react-query";
import { TOAST_UNDO_WORD } from "@repo/validation";
import { asRows } from "./chapter-channels";
import {
  ARRANGE_CHANNELS_WORDS as WORDS,
  arrangeEntries,
  categoryMovedAnnouncement,
  channelPlace,
  movedAnnouncement,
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

/** What a list that was dragged hears: see `Sortable`'s `onMove`. */
type Answer = "" | false;

/**
 * Saves a channel or a category an officer moved, wherever they moved it:
 * web's sidebar, the phone's Arrange channels, and Settings' categories on
 * both. The list shows the new order at once (`useReorderChannels`,
 * `useReorderCategories`) and goes back if the server refuses, which a toast
 * says. Once it is saved a toast says what moved, with an Undo, and tells a
 * screen reader where it landed.
 *
 * Undo reads the order again and puts that one thing back in it, so a move
 * someone else made since stays.
 *
 * Each move answers the list it was made in: `false` when there is none to
 * save, else `""`, since the toast says it.
 */
export function useArrangeChannels({
  toast,
  errorToast,
}: Pick<SaysToasts, "toast" | "errorToast">) {
  const queryClient = useQueryClient();
  const channels = useReorderChannels();
  const categories = useReorderCategories();

  async function save(
    { name, where }: { name: string; where: string },
    saving: Promise<unknown>,
    failed: string,
    /** Writes it back; false once there is nothing to put back. */
    putBack: () => Promise<boolean>,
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
    const undo = async () => {
      try {
        if (!(await putBack())) undoFailed();
      } catch (error) {
        undoFailed(error);
      }
    };
    toast({
      line: WORDS.moved(name),
      spoken: where,
      track: "arrange channels: moved",
      action: { label: TOAST_UNDO_WORD, onAction: () => void undo() },
    });
  }

  /** The list as the server has it now. */
  async function read<T>(queryKey: readonly string[]): Promise<T[]> {
    await queryClient.refetchQueries(
      { queryKey, exact: true },
      { throwOnError: true },
    );
    return asRows<T>(queryClient.getQueryData(queryKey));
  }

  return {
    /** A save is out: nothing else moves until it is back. */
    waiting: channels.isPending || categories.isPending,
    /** Saves `moved`, which was worked out on `entries`. */
    moveChannel(
      entries: readonly ArrangeEntry[],
      moved: ChannelMove | null,
    ): Answer {
      const channel = moved?.entries[moved.at];
      if (!moved || channel?.kind !== "channel") return false;
      const was = channelPlace(entries, channel.id);
      void save(
        { name: channel.name, where: movedAnnouncement(moved) },
        channels.mutateAsync(moved.write),
        WORDS.saveFailed,
        async () => {
          const [all, groups] = await Promise.all([
            read<ArrangeChannelInput>(CHANNEL_LIST_KEY),
            read<ArrangeCategoryInput>(CATEGORY_LIST_KEY),
          ]);
          const back = was && putChannelBack(arrangeEntries(all, groups), was);
          if (back) await channels.mutateAsync(back);
          return Boolean(back);
        },
      );
      return "";
    },
    /** Saves `moved`, which was worked out on `before`, every category in order. */
    moveCategory(
      before: readonly ArrangeCategoryInput[],
      moved: CategoryMove | null,
    ): Answer {
      if (!moved) return false;
      const { category, ids } = moved;
      void save(
        { name: category.name, where: categoryMovedAnnouncement(moved) },
        categories.mutateAsync(ids),
        WORDS.categoryFailed,
        async () => {
          const now = await read<ArrangeCategoryInput>(CATEGORY_LIST_KEY);
          const back = putCategoryBack(now, category.id, before);
          if (back) await categories.mutateAsync(back);
          return Boolean(back);
        },
      );
      return "";
    },
  };
}
