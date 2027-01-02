import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ARRANGE_CHANNELS_LABEL,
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
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { AddLine } from "@repo/ui/phone/add-line";
import { Sortable } from "@repo/ui/phone/sortable";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, tellAs, toast } from "@repo/ui/phone/toast";
import { CategoryDialogs } from "../chat/category-dialogs";
import { NewChannelSheet } from "../chat/new-channel-sheet";

/**
 * Settings › Chapter › Chat › Channels on the phone (3F7, #7449): the same
 * sections, words and order as web's
 * `apps/web/frapp/settings/chapter-channels.tsx`. New channel, then the
 * chapter's categories (add, rename, delete, hold and drag to arrange: new
 * on the phone), then every channel under its category, each opening its
 * details (#7899). Under the categories, Arrange channels opens
 * the chapter's channel order (#7696), for who may arrange it.
 */
export function ChannelsView({
  backTo,
  onOpenChannel,
  onArrange,
}: {
  backTo: string;
  onOpenChannel: (channelId: string) => void;
  /** Opens Arrange channels; given only to who may arrange them. */
  onArrange?: () => void;
}) {
  const tree = useChannelTree();
  const permissions = usePermissionList();
  const [creating, setCreating] = useState(false);

  let body;
  if (!tree.loaded) {
    body = tree.failed ? (
      <ErrorCard
        title={CHAPTER_CHAT_WORDS.channelsFailed}
        onRetry={tree.retry}
      />
    ) : null;
  } else {
    body = (
      <View style={styles.stack}>
        {canCreateChannel(permissions) ? (
          <Group>
            <Row
              size="base"
              setting="new-channel"
              lead={<Symbol name="plus" size="small" tint={color.textMuted} />}
              title={WORDS.newChannel}
              onOpen={() => setCreating(true)}
            />
          </Group>
        ) : null}
        <Categories categories={tree.categories} />
        {onArrange ? (
          <Group>
            <Row
              size="base"
              lead={
                <Symbol name="handle" size="small" tint={color.textMuted} />
              }
              title={ARRANGE_CHANNELS_LABEL}
              trailing={<RowArrow />}
              onOpen={onArrange}
            />
          </Group>
        ) : null}
        {tree.sections.length === 0 ? (
          <EmptyLine line={CHAPTER_CHAT_WORDS.noChannels} />
        ) : (
          tree.sections.map((section) => (
            <View key={section.key}>
              <SectionHeader
                title={section.title}
                count={section.channels.length}
              />
              {section.channels.length === 0 ? (
                <GroupNote>{CHAPTER_CHAT_WORDS.noChannels}</GroupNote>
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
                          tint={color.textFaint}
                        />
                      }
                      title={channel.name}
                      trailing={<RowArrow />}
                      onOpen={() => onOpenChannel(channel.id)}
                    />
                  ))}
                </Group>
              )}
            </View>
          ))
        )}
      </View>
    );
  }

  return (
    <Screen
      bar={{ backTo: backTo }}

      header={<Header title={CHAPTER_CHAT_WORDS.channels} picture="keyRack" />}
    >
      {body}
      <NewChannelSheet
        open={creating}
        onClose={() => setCreating(false)}
        categories={tree.categories}
      />
    </Screen>
  );
}

const tell = tellAs("chapter-channels: line");

function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useConnection();
  const actions = useCategoryActions(categories, tell);
  const arrange = useArrangeChannels({ toast, errorToast });
  const { renaming, setRenaming, deleting, setDeleting, confirmDelete } =
    useCategoryEditing(actions.remove);
  return (
    <View>
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={!isOffline && categories.length > 1}
        waiting={actions.waiting || arrange.waiting}
        rows={categoryRows(categories, {
          offline: isOffline,
          icons: { rename: "edit", delete: "delete" },
          onRename: setRenaming,
          onDelete: setDeleting,
        })}
        onMove={(from, to) => {
          const moved = placeCategory(categories, categories[from]!.id, to);
          if (moved) void arrange.moveCategory(categories, moved);
        }}
      >
        <AddLine
          label={WORDS.newCategoryLabel}
          placeholder={WORDS.newCategory}
          maxLength={CATEGORY_NAME_MAX}
          disabled={isOffline}
          ruled={categories.length > 0}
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
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
});
