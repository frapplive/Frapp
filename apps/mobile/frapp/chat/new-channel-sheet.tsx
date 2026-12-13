import { StyleSheet, View } from "react-native";
import {
  CHAPTER_CHANNELS_WORDS as WORDS,
  useNewChannelForm,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { Button } from "../ui/button";
import { Field, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Footnote } from "../settings/feature-page-screen";

function tell(line: string) {
  toast({ line });
}

/**
 * New channel on the phone (#7449, #7833), as web's `NewChannelDialog`: a
 * name, a category and Private, in a sheet. Opened from Settings › Channels,
 * from the + over the Chat tab's list, and from a channel's long press,
 * which starts it in that channel's category. Who can see and who can post
 * copy the category's; they are changed after, in the channel's details.
 */
export function NewChannelSheet({
  open,
  onClose,
  categories,
  startCategoryId = null,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  categories: readonly ChapterCategoryRow[];
  /** The category it starts in, else none. */
  startCategoryId?: string | null;
  /** The new channel's id, to open it. */
  onCreated?: (channelId: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={WORDS.newChannel}>
      {open ? (
        <NewChannelForm
          categories={categories}
          startCategoryId={startCategoryId}
          onClose={(channelId) => {
            onClose();
            if (channelId) onCreated?.(channelId);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function NewChannelForm({
  categories,
  startCategoryId,
  onClose,
}: {
  categories: readonly ChapterCategoryRow[];
  startCategoryId: string | null;
  onClose: (channelId: string | null) => void;
}) {
  const { isOffline } = useConnection();
  const form = useNewChannelForm({
    categories,
    tell,
    onDone: onClose,
    startCategoryId,
  });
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
  form: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[4] },
});
