import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ARRANGE_CHANNELS_LABEL,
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
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { CategoryDialogs } from "../chat/category-dialogs";
import { NewChannelSheet } from "../chat/new-channel-sheet";
import { Footnote } from "./feature-page-screen";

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
  const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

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
              trailing={opens}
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
                          tint={color.textFaint}
                        />
                      }
                      title={channel.name}
                      trailing={opens}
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
      header={
        <Header
          lead="back"
          backTo={backTo}
          title={CHAPTER_CHAT_WORDS.channels}
        />
      }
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

function tell(line: string) {
  toast({ line, track: "chapter-channels: line" });
}

function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useConnection();
  const actions = useCategoryActions(categories, tell);
  const { renaming, setRenaming, deleting, setDeleting, confirmDelete } =
    useCategoryEditing(actions.remove);
  return (
    <View>
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={!isOffline && categories.length > 1}
        waiting={actions.waiting}
        rows={categoryRows(categories, {
          offline: isOffline,
          icons: { rename: "edit", delete: "delete" },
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
