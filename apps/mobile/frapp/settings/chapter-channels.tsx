import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  CATEGORY_NAME_MAX,
  CHAPTER_CHANNELS_WORDS as WORDS,
  CHAPTER_CHAT_WORDS,
  categoryNameProblem,
  categoryRenameUnmet,
  useCategoryActions,
  useChannelTree,
  useMyPermissions,
  useNewChannelForm,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { CONTROL_WORDS, canCreateChannel } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { Footnote } from "./feature-page-screen";

/**
 * Settings › Chapter › Chat › Channels on the phone (3F7, #7449): the same
 * sections, words and order as web's
 * `apps/web/frapp/settings/chapter-channels.tsx`. New channel, then the
 * chapter's categories (add, rename, delete, hold and drag to arrange: new
 * on the phone), then every channel under its category, each opening its
 * settings where they are today.
 */
export function ChannelsView({
  backTo,
  onOpenChannel,
}: {
  backTo: string;
  onOpenChannel: (channelId: string) => void;
}) {
  const tree = useChannelTree();
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted) ? (granted as string[]) : [];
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
              lead={<Symbol name="plus" size="small" tint={color.textMuted} />}
              title={WORDS.newChannel}
              onOpen={() => setCreating(true)}
            />
          </Group>
        ) : null}
        <Categories categories={tree.categories} />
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
        <Footnote>{CHAPTER_CHAT_WORDS.channelsLine}</Footnote>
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
      <Sheet
        open={creating}
        onClose={() => setCreating(false)}
        title={WORDS.newChannel}
      >
        {creating ? (
          <NewChannelForm
            categories={tree.categories}
            onClose={() => setCreating(false)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function tell(line: string) {
  toast({ line });
}

function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useConnection();
  const actions = useCategoryActions(categories, tell);
  const [renaming, setRenaming] = useState<ChapterCategoryRow | null>(null);
  const [deleting, setDeleting] = useState<ChapterCategoryRow | null>(null);
  return (
    <View>
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={!isOffline && categories.length > 1}
        waiting={actions.waiting}
        rows={categories.map((category) => ({
          key: category.id,
          label: category.name,
          title: category.name,
          menu: [
            {
              label: WORDS.rename,
              icon: "edit",
              onSelect: () => setRenaming(category),
              disabled: isOffline,
            },
            {
              label: WORDS.delete,
              icon: "delete",
              onSelect: () => setDeleting(category),
              danger: true,
              disabled: isOffline,
            },
          ],
        }))}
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
      <Footnote>{WORDS.categoriesLine}</Footnote>
      {renaming ? (
        <RenameDialog
          category={renaming}
          onRename={actions.rename}
          onClose={() => setRenaming(null)}
        />
      ) : null}
      <Dialog
        open={deleting !== null}
        title={WORDS.deleteTitle(deleting?.name ?? "")}
        line={WORDS.deleteLine}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              size="base"
              label={WORDS.deleteConfirm}
              onPress={() => {
                const category = deleting;
                setDeleting(null);
                if (category) void actions.remove(category);
              }}
            />
          </>
        }
      />
    </View>
  );
}

function RenameDialog({
  category,
  onRename,
  onClose,
}: {
  category: ChapterCategoryRow;
  onRename: (id: string, name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(category.name);
  const [sending, setSending] = useState(false);
  const unmet = categoryRenameUnmet(draft, category.name);
  const save = () => {
    if (unmet || sending) return;
    setSending(true);
    void onRename(category.id, draft).then((done) => {
      setSending(false);
      if (done) onClose();
    });
  };
  return (
    <Dialog
      open
      title={WORDS.renameTitle}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={WORDS.save}
            pending={sending}
            unmet={unmet}
            onPress={save}
          />
        </>
      }
    >
      <Field label={WORDS.nameField} error={categoryNameProblem(draft)}>
        <TextField
          size="base"
          autoFocus
          selectTextOnFocus
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}

function NewChannelForm({
  categories,
  onClose,
}: {
  categories: readonly ChapterCategoryRow[];
  onClose: () => void;
}) {
  const { isOffline } = useConnection();
  const form = useNewChannelForm({ categories, tell, onDone: onClose });
  return (
    <View style={styles.form}>
      <Footnote>{WORDS.newChannelLine}</Footnote>
      <Field label={WORDS.channelName} error={form.problem}>
        <TextField
          size="base"
          autoFocus
          value={form.name}
          placeholder={WORDS.channelNamePlaceholder}
          onChangeText={form.setName}
          onSubmitEditing={form.save}
          returnKeyType="done"
        />
      </Field>
      <Group>
        <Row
          size="compact"
          title={WORDS.category}
          trailing={
            <Picker<string>
              size="chip"
              label={WORDS.category}
              value={form.categoryId}
              options={form.categoryOptions}
              onChange={form.setCategoryId}
            />
          }
        />
        <Row
          size="compact"
          title={WORDS.private}
          meta={WORDS.privateLine}
          trailing={
            <Switch
              label={WORDS.private}
              checked={form.isPrivate}
              onCheckedChange={form.setPrivate}
            />
          }
        />
      </Group>
      <Button
        variant="main"
        label={WORDS.create}
        pending={form.sending}
        unmet={form.unmet ?? (isOffline ? WORDS.offline : null)}
        onPress={form.save}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  form: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[4] },
});
