import { useMemo, useState } from "react";
import { isDirectChannel } from "@repo/validation";
import { selectChannelAccessOptions } from "./channel-access";
import { groupChannelsByCategory } from "./channel-sections";
import { compareChannelOrder } from "./channel-sidebar";
import { isSystemChannel } from "./channel-start";
import { failureLine } from "./error-copy";
import {
  useCategories,
  useChannelAccessOptions,
  useChannels,
  useCreateCategory,
  useCreateChannel,
  useDeleteCategory,
  useReorderCategories,
  useUpdateCategory,
} from "./use-chat";
import { usePermissionList, useViewerUserId } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Chapter › Chat › Channels (3F7, #7449): the chapter's channels
 * under their categories, the categories themselves (New category, rename,
 * delete, arrange), and New channel. One model for web's view
 * (`apps/web/frapp/settings/chapter-channels.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/chapter-channels.tsx`), so both read the
 * same tree, say the same words and refuse the same drafts. It replaces
 * today's Chat admin Channels group (`chat-admin-page.tsx`) and the phone's
 * Chapter settings → New channel; the phone gets categories for the first
 * time.
 */

/** A `GET /v1/channels` row, as far as this view reads it. */
export type ChapterChannelRow = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  display_order?: number | null;
  is_read_only?: boolean | null;
  is_audit_log?: boolean | null;
};

/** A `GET /v1/channels/categories/list` row, as far as this view reads it. */
export type ChapterCategoryRow = {
  id: string;
  name: string;
  display_order: number;
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
};

/** The API's limits (`@MaxLength(100)` on `CreateCategoryDto` and `CreateChannelDto`). */
export const CATEGORY_NAME_MAX = 100;
export const CHANNEL_NAME_MAX = 100;
/** What Details lets a description run to, kept the same at New channel. */
export const CHANNEL_DESCRIPTION_MAX = 500;

export const CHAPTER_CHANNELS_WORDS = {
  categories: "Categories",
  noCategory: "No category",
  system: "System",
  newCategory: "New category",
  newCategoryLabel: "Add a category",
  categoryChannels: (count: number) =>
    count === 1 ? "1 channel" : `${count.toLocaleString("en-US")} channels`,
  rename: "Rename",
  renameTitle: "Rename category",
  nameField: "Name",
  save: "Save",
  delete: "Delete",
  deleteTitle: (name: string) => `Delete “${name}”?`,
  deleteLine: "Its channels move to No category. This can't be undone.",
  deleteConfirm: "Delete category",
  created: (name: string) => `Category “${name}” created.`,
  renamed: "Category renamed.",
  deleted: (name: string) => `Category “${name}” deleted.`,
  createFailed: "Couldn't create the category.",
  renameFailed: "Couldn't rename the category.",
  deleteFailed: "Couldn't delete the category.",
  arrangeFailed: "Couldn't save the order.",
  categoriesFailed: "Couldn't load the categories.",
  nameTooLong: (max: number) => `Keep it to ${max} characters.`,
  newChannel: "New channel",
  channelName: "Channel name",
  channelNamePlaceholder: "e.g. study-group",
  category: "Category",
  create: "Create channel",
  channelCreated: (name: string) => `#${name} created.`,
  channelFailed: "Couldn't create the channel.",
  nameFirst: "Name it first",
  sameName: "Change the name first",
  offline: "You're offline",
} as const;

export type ChannelTreeSection = {
  /** The category's id, `"none"` for channels in no category, `"system"`. */
  key: string;
  title: string;
  category: ChapterCategoryRow | null;
  channels: ChapterChannelRow[];
};

/**
 * Every channel under its category, sectioned the way the chat rail sections
 * them: channels in no category first, then the categories in the server's
 * order, then System; inside each, the chapter's drag order, then A to Z.
 * DMs never show. A category with no channels still gets its section, so it
 * can be seen and deleted.
 */
export function channelTree(
  channels: readonly ChapterChannelRow[],
  categories: readonly ChapterCategoryRow[],
): ChannelTreeSection[] {
  const system = channels.filter((channel) => isSystemChannel(channel));
  const rest = channels.filter((channel) => !isSystemChannel(channel));
  const grouped = groupChannelsByCategory(rest, categories);
  const byOrder = compareChannelOrder<ChapterChannelRow>((c) => c.name);
  const sections: ChannelTreeSection[] = [];
  if (grouped.uncategorized.length > 0) {
    sections.push({
      key: "none",
      title: CHAPTER_CHANNELS_WORDS.noCategory,
      category: null,
      channels: [...grouped.uncategorized].sort(byOrder),
    });
  }
  for (const { category, channels: inIt } of grouped.categories) {
    sections.push({
      key: category.id,
      title: category.name,
      category,
      channels: [...inIt].sort(byOrder),
    });
  }
  if (system.length > 0) {
    sections.push({
      key: "system",
      title: CHAPTER_CHANNELS_WORDS.system,
      category: null,
      channels: [...system].sort(byOrder),
    });
  }
  return sections;
}

/** Why a category rename's Save is greyed, or `null` when it may send. */
export function categoryRenameUnmet(
  draft: string,
  current: string,
): string | null {
  const name = draft.trim();
  if (!name) return CHAPTER_CHANNELS_WORDS.nameFirst;
  if (categoryNameProblem(name)) return categoryNameProblem(name);
  return name === current ? CHAPTER_CHANNELS_WORDS.sameName : null;
}

/** What a category's name field says is wrong, or `null`. */
export function categoryNameProblem(draft: string): string | null {
  return draft.trim().length > CATEGORY_NAME_MAX
    ? CHAPTER_CHANNELS_WORDS.nameTooLong(CATEGORY_NAME_MAX)
    : null;
}

/** `ids` with the one at `from` moved to `to`'s place. */
export function movedIds(
  ids: readonly string[],
  from: number,
  to: number,
): string[] {
  const next = [...ids];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length) {
    return next;
  }
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** A list read's rows, or none while it loads or fails. */
export function asRows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

/**
 * The channels and categories, read together, and the tree they make. The
 * view waits on both: a channel's section can't be told without its
 * category.
 */
export function useChannelTree() {
  const channelsQuery = useChannels();
  const categoriesQuery = useCategories();
  const channels = useMemo(
    () =>
      asRows<ChapterChannelRow>(channelsQuery.data).filter(
        (channel) => !isDirectChannel(channel),
      ),
    [channelsQuery.data],
  );
  const categories = useMemo(
    () => asRows<ChapterCategoryRow>(categoriesQuery.data),
    [categoriesQuery.data],
  );
  const sections = useMemo(
    () => channelTree(channels, categories),
    [channels, categories],
  );
  const loaded =
    channelsQuery.data !== undefined && categoriesQuery.data !== undefined;
  const failed =
    !loaded &&
    ((channelsQuery.isError && channelsQuery.data === undefined) ||
      (categoriesQuery.isError && categoriesQuery.data === undefined));
  return {
    loaded,
    failed,
    channels,
    categories,
    sections,
    retry: () => {
      void channelsQuery.refetch();
      void categoriesQuery.refetch();
    },
  };
}

/**
 * New category, rename, delete and arrange, each saying how it went through
 * `tell` (the app's toast). Each answers whether it went through, so a
 * dialog closes only on success.
 */
export function useCategoryActions(
  categories: readonly ChapterCategoryRow[],
  tell: Tell,
) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const remove = useDeleteCategory();
  const reorder = useReorderCategories();
  return {
    waiting:
      create.isPending ||
      update.isPending ||
      remove.isPending ||
      reorder.isPending,
    /** False (and nothing sent) for a blank or too-long name. */
    create: (draft: string): boolean => {
      const name = draft.trim();
      if (!name || categoryNameProblem(name)) return false;
      // Max + 1, not the count: after a deletion the count no longer equals
      // one past the highest order, and two categories would tie.
      const nextOrder =
        categories.reduce((max, c) => Math.max(max, c.display_order), -1) + 1;
      create
        .mutateAsync({ name, display_order: nextOrder })
        .then(() => tell(CHAPTER_CHANNELS_WORDS.created(name)))
        .catch((error: unknown) =>
          tell(
            failureLine(error, CHAPTER_CHANNELS_WORDS.createFailed),
            "failed",
          ),
        );
      return true;
    },
    rename: async (id: string, draft: string): Promise<boolean> => {
      const name = draft.trim();
      if (!name || categoryNameProblem(name)) return false;
      try {
        await update.mutateAsync({ id, body: { name } });
        tell(CHAPTER_CHANNELS_WORDS.renamed);
        return true;
      } catch (error) {
        tell(failureLine(error, CHAPTER_CHANNELS_WORDS.renameFailed), "failed");
        return false;
      }
    },
    remove: async (category: ChapterCategoryRow): Promise<boolean> => {
      try {
        await remove.mutateAsync(category.id);
        tell(CHAPTER_CHANNELS_WORDS.deleted(category.name));
        return true;
      } catch (error) {
        tell(failureLine(error, CHAPTER_CHANNELS_WORDS.deleteFailed), "failed");
        return false;
      }
    },
    /** A drop in the Categories list; the list moves at once and reverts on a failure. */
    move: (from: number, to: number) => {
      if (from === to) return;
      const ids = movedIds(
        categories.map((category) => category.id),
        from,
        to,
      );
      reorder
        .mutateAsync(ids)
        .catch((error: unknown) =>
          tell(
            failureLine(error, CHAPTER_CHANNELS_WORDS.arrangeFailed),
            "failed",
          ),
        );
    },
  };
}

export const IN_NO_CATEGORY = "none";

/**
 * New channel's form, for web's dialog and the phone's sheet (#7899 row 12,
 * #8451): a name, what it's for, a category, and, for whoever may manage
 * channels, who can see and who can post (which can name tiers, roles,
 * pledge classes, and individual people). The lists show the category's
 * until they're changed, and are sent only once they are, so an untouched
 * channel copies its category's answer on the server (#3722) and follows it;
 * a channel in no category is open to everyone. `canSetAccess` is whether
 * the lists are asked (`GET /v1/channels/access-options` asks
 * `channels:manage`); every way into the form today asks `canCreateChannel`,
 * which includes it. `onDone` gets the new channel's id.
 */
export function useNewChannelForm({
  categories,
  tell,
  onDone,
  startCategoryId = null,
  canSetAccess = false,
}: {
  categories: readonly ChapterCategoryRow[];
  tell: Tell;
  onDone: (channelId: string | null) => void;
  /**
   * The category it opens on: the one a channel's or a category's right
   * click asked from ("New channel in Rush", #7833), else none.
   */
  startCategoryId?: string | null;
  /** `channels:manage`: ask who can see and who can post. */
  canSetAccess?: boolean;
}) {
  const createChannel = useCreateChannel();
  const viewerId = useViewerUserId();
  const permissions = usePermissionList();
  const isPresident = permissions.includes("*");
  const optionsQuery = useChannelAccessOptions(canSetAccess);
  const options = useMemo(
    () => selectChannelAccessOptions(optionsQuery.data),
    [optionsQuery.data],
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string>(
    startCategoryId ?? IN_NO_CATEGORY,
  );
  // Until a list is changed, both show (and the server copies) the
  // category's; the first change takes both over.
  const [chosen, setChosen] = useState<{
    see: string[] | null;
    post: string[] | null;
  } | null>(null);
  const trimmed = name.trim();
  const tooLong = trimmed.length > CHANNEL_NAME_MAX;
  const category = categories.find((each) => each.id === categoryId) ?? null;
  const see = chosen ? chosen.see : (category?.who_can_see ?? null);
  const post = chosen ? chosen.post : (category?.who_can_post ?? null);
  const descriptionTooLong =
    description.trim().length > CHANNEL_DESCRIPTION_MAX;
  const changed =
    name !== "" ||
    description !== "" ||
    categoryId !== (startCategoryId ?? IN_NO_CATEGORY) ||
    chosen !== null;
  const unmet = !trimmed
    ? CHAPTER_CHANNELS_WORDS.nameFirst
    : tooLong
      ? CHAPTER_CHANNELS_WORDS.nameTooLong(CHANNEL_NAME_MAX)
      : descriptionTooLong
        ? CHAPTER_CHANNELS_WORDS.nameTooLong(CHANNEL_DESCRIPTION_MAX)
        : null;
  const setSee = (next: string[] | null) => {
    let resolved = next;
    if (
      resolved !== null &&
      !(see ?? []).some((entry) => entry.startsWith("user:")) &&
      resolved.some((entry) => entry.startsWith("user:"))
    ) {
      // Wait for the viewer's id before taking the first person tick so a
      // non-President creator cannot save a channel they cannot read.
      if (!viewerId) return;
      if (!isPresident) {
        const selfEntry = `user:${viewerId}`;
        const reached =
          resolved.includes(selfEntry) ||
          resolved.some((entry) =>
            options
              .find((option) => option.entry === entry)
              ?.user_ids.includes(viewerId),
          );
        if (!reached) resolved = [selfEntry, ...resolved];
      }
    }
    setChosen({ see: resolved, post });
  };
  return {
    name,
    setName,
    description,
    setDescription,
    categoryId,
    setCategoryId,
    viewerId,
    changed,
    /**
     * Who can see and who can post, for whoever may set them; `null`
     * otherwise. `null` lists are everyone.
     */
    access: canSetAccess
      ? {
          see,
          post,
          options,
          known: optionsQuery.data !== undefined && viewerId !== null,
          setSee,
          setPost: (next: string[] | null) => setChosen({ see, post: next }),
        }
      : null,
    problem: tooLong
      ? CHAPTER_CHANNELS_WORDS.nameTooLong(CHANNEL_NAME_MAX)
      : null,
    descriptionProblem: descriptionTooLong
      ? CHAPTER_CHANNELS_WORDS.nameTooLong(CHANNEL_DESCRIPTION_MAX)
      : null,
    /** Why Create is greyed, or `null` when it may send. */
    unmet,
    sending: createChannel.isPending,
    categoryOptions: [
      { value: IN_NO_CATEGORY, label: CHAPTER_CHANNELS_WORDS.noCategory },
      ...categories.map((each) => ({ value: each.id, label: each.name })),
    ],
    save: () => {
      if (unmet || createChannel.isPending) return;
      const lists = chosen !== null;
      createChannel
        .mutateAsync({
          name: trimmed,
          description: description.trim() || undefined,
          type: see === null ? "PUBLIC" : "ROLE_GATED",
          category_id: category ? category.id : undefined,
          ...(lists ? { who_can_see: see, who_can_post: post } : {}),
        })
        .then((created) => {
          tell(CHAPTER_CHANNELS_WORDS.channelCreated(trimmed));
          const id = (created as { id?: unknown } | undefined)?.id;
          onDone(typeof id === "string" ? id : null);
        })
        .catch((error: unknown) =>
          tell(
            failureLine(error, CHAPTER_CHANNELS_WORDS.channelFailed),
            "failed",
          ),
        );
    },
  };
}
