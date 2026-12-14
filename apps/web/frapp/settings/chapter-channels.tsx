"use client";

import { ChevronRight, Hash, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  CATEGORY_NAME_MAX,
  CHAPTER_CHANNELS_WORDS as WORDS,
  CHAPTER_CHAT_WORDS,
  useCategoryActions,
  useChannelTree,
  usePermissionList,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  categoryRows,
  useCategoryEditing,
} from "@repo/hooks/chapter-channels-model";
import { canCreateChannel } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { CategoryDialogs } from "../chat/category-dialogs";
import { NewChannelDialog } from "../chat/new-channel-dialog";

/**
 * Settings › Chapter › Chat › Channels (3F7, #7449): New channel, the
 * chapter's categories (add, rename, delete, drag to arrange), then every
 * channel under its category, each opening its details in Chat, where an
 * officer changes it (#7899; R12 rule 3: a setting about one thing stays on
 * that thing). It
 * replaces Chat admin's Channels group (`chat-admin-page.tsx`).
 *
 * The phone's view is `apps/mobile/frapp/settings/chapter-channels.tsx`:
 * the same sections, words and order; the model is `@repo/hooks`'
 * `chapter-channels.ts`.
 */
export function ChannelsView({
  onOpenChannel,
}: {
  /** Opens a channel's details in Chat. */
  onOpenChannel: (channelId: string) => void;
}) {
  const tree = useChannelTree();
  const permissions = usePermissionList();
  const [creating, setCreating] = useState(false);

  if (!tree.loaded && tree.failed) {
    return (
      <ErrorCard
        title={CHAPTER_CHAT_WORDS.channelsFailed}
        onRetry={tree.retry}
      />
    );
  }
  if (!tree.loaded) {
    return (
      <Skeleton label={CHAPTER_CHAT_WORDS.channels}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {canCreateChannel(permissions) ? (
        <Group>
          <Row
            setting="new-channel"
            title={WORDS.newChannel}
            lead={
              <Plus
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-muted"
              />
            }
            onOpen={() => setCreating(true)}
          />
        </Group>
      ) : null}
      <Categories categories={tree.categories} />
      {tree.sections.length === 0 ? (
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {CHAPTER_CHAT_WORDS.noChannels}
        </p>
      ) : (
        tree.sections.map((section) => (
          <section key={section.key} className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader
              title={section.title}
              count={section.channels.length}
            />
            {section.channels.length === 0 ? (
              <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
                {CHAPTER_CHAT_WORDS.noChannels}
              </p>
            ) : (
              <Group>
                {section.channels.map((channel) => (
                  <Row
                    key={channel.id}
                    size="compact"
                    lead={
                      <Hash
                        aria-hidden="true"
                        className="fr:size-icon-small fr:text-text-faint"
                      />
                    }
                    title={channel.name}
                    onOpen={() => onOpenChannel(channel.id)}
                    trailing={
                      <ChevronRight
                        aria-hidden="true"
                        className="fr:size-icon-small fr:text-text-faint"
                      />
                    }
                  />
                ))}
              </Group>
            )}
          </section>
        ))
      )}
      <NewChannelDialog
        open={creating}
        onOpenChange={setCreating}
        categories={tree.categories}
      />
    </div>
  );
}

function tell(line: string) {
  toast({ line });
}

/** The categories, in the order Chat shows them: drag to arrange. */
function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useNetwork();
  const actions = useCategoryActions(categories, tell);
  const { renaming, setRenaming, deleting, setDeleting, confirmDelete } =
    useCategoryEditing(actions.remove);
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={!isOffline}
        waiting={actions.waiting}
        rows={categoryRows(categories, {
          offline: isOffline,
          icons: {
            rename: <Pencil aria-hidden="true" />,
            delete: <Trash2 aria-hidden="true" />,
          },
          onRename: setRenaming,
          onDelete: setDeleting,
        })}
        onMove={actions.move}
      >
        <AddLine
          label={WORDS.newCategoryLabel}
          placeholder={WORDS.newCategory}
          maxLength={CATEGORY_NAME_MAX}
          disabled={isOffline}
          gripSpace={!isOffline}
          onAdd={actions.create}
        />
      </Sortable>
      <CategoryDialogs
        renaming={renaming}
        deleting={deleting}
        onRename={actions.rename}
        onCloseRename={() => setRenaming(null)}
        onCloseDelete={() => setDeleting(null)}
        onConfirmDelete={confirmDelete}
      />
    </section>
  );
}
