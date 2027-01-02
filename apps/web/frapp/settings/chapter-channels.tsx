"use client";

import { useState } from "react";
import {
  CATEGORY_NAME_MAX,
  CHAPTER_CHANNELS_WORDS as WORDS,
  CHAPTER_CHAT_WORDS,
  placeCategory,
  useArrangeChannels,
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
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { AddLine } from "@repo/ui/web/add-line";
import { Sortable } from "@repo/ui/web/sortable";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, tellAs, toast } from "@repo/ui/web/toast";
import { CategoryDialogs } from "../chat/category-dialogs";
import { NewChannelDialog } from "../chat/new-channel-dialog";
import { TwoColumns } from "../ui/two-columns";
import { Footnote } from "./footnote";
import { SkeletonSection } from "./skeleton-section";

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
        <TwoColumns
          coming
          first={
            <>
              {canCreateChannel(permissions) ? (
                <SkeletonSection
                  headed={false}
                  rows={1}
                  row={{ meta: false }}
                />
              ) : null}
              <SkeletonSection />
            </>
          }
          side={<SkeletonSection />}
        />
      </Skeleton>
    );
  }
  return (
    <>
      <TwoColumns
        first={
          <>
            {canCreateChannel(permissions) ? (
              <Group>
                <Row
                  setting="new-channel"
                  title={WORDS.newChannel}
                  lead={
                    <Symbol
                      name="plus"
                      size="small"
                      className="fr:text-text-muted"
                    />
                  }
                  onOpen={() => setCreating(true)}
                />
              </Group>
            ) : null}
            <Categories categories={tree.categories} />
          </>
        }
        side={
          tree.sections.length === 0 ? (
            <Footnote>{CHAPTER_CHAT_WORDS.noChannels}</Footnote>
          ) : (
            tree.sections.map((section) => (
              <section
                key={section.key}
                className="fr:flex fr:flex-col fr:gap-1"
              >
                <SectionHeader
                  title={section.title}
                  count={section.channels.length}
                />
                {section.channels.length === 0 ? (
                  <Footnote>{CHAPTER_CHAT_WORDS.noChannels}</Footnote>
                ) : (
                  <Group>
                    {section.channels.map((channel) => (
                      <Row
                        key={channel.id}
                        size="compact"
                        lead={
                          <Symbol
                            name="channel"
                            size="small"
                            className="fr:text-text-faint"
                          />
                        }
                        title={channel.name}
                        onOpen={() => onOpenChannel(channel.id)}
                        trailing={<RowArrow />}
                      />
                    ))}
                  </Group>
                )}
              </section>
            ))
          )
        }
      />
      <NewChannelDialog
        open={creating}
        onOpenChange={setCreating}
        categories={tree.categories}
      />
    </>
  );
}

const tell = tellAs("chapter-channels: line");

/** The categories, in the order Chat shows them: drag to arrange. */
function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useNetwork();
  const actions = useCategoryActions(categories, tell);
  const arrange = useArrangeChannels({ toast, errorToast });
  const { renaming, setRenaming, deleting, setDeleting, confirmDelete } =
    useCategoryEditing(actions.remove);
  const movable = !isOffline && categories.length > 1;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={movable}
        waiting={actions.waiting || arrange.waiting}
        rows={categoryRows(categories, {
          offline: isOffline,
          icons: {
            rename: "edit",
            delete: "delete",
          },
          onRename: setRenaming,
          onDelete: setDeleting,
        })}
        onMove={(from, to) =>
          arrange.moveCategory(
            categories,
            placeCategory(categories, categories[from]?.id, to),
          )
        }
      >
        <AddLine
          label={WORDS.newCategoryLabel}
          placeholder={WORDS.newCategory}
          maxLength={CATEGORY_NAME_MAX}
          disabled={isOffline}
          gripSpace={movable}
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
