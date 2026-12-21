import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  CHANNEL_DESCRIPTION_MAX,
  CHANNEL_EDIT_WORDS,
  CHAPTER_CHANNELS_WORDS as WORDS,
  IN_NO_CATEGORY,
  channelAccessPills,
  useMemberDisplayNames,
  useNewChannelForm,
  usePermissionList,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { channelAccessSummaryLine } from "@repo/hooks/channel-access";
import {
  CHANNEL_SETTINGS_COPY,
  OFFLINE_WORD,
  SIDE_PANE_WORDS,
  can,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { Field, TextArea, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { Fact } from "./fact";
import { RolePills } from "./role-pills";

function tell(line: string) {
  toast({ line, track: "new-channel-sheet: line" });
}

/**
 * New channel on the phone (#7449, #7833, #7899 row 12), as web's
 * `NewChannelDialog`, in the same order: a name, what it's for, a category
 * and Private, in a sheet, and for whoever may manage channels who can see
 * and who can post, as the details' role pills, showing the category's until
 * they're changed (`useNewChannelForm`). Opened from Settings › Channels,
 * from the + over the Chat tab's list, and from a channel's or a category's
 * long press, which starts it in that category.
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
  // The form mounts with the sheet, so it opens empty each time.
  return open ? (
    <NewChannelForm
      categories={categories}
      startCategoryId={startCategoryId}
      onClose={(channelId) => {
        onClose();
        if (channelId) onCreated?.(channelId);
      }}
    />
  ) : null;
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
  const { byId } = useMemberDisplayNames();
  const form = useNewChannelForm({
    categories,
    tell,
    onDone: onClose,
    startCategoryId,
    canSetAccess: can("channels:manage", usePermissionList()),
  });
  // Who can see and who can post are typed work too, once changed.
  const [accessTouched, setAccessTouched] = useState(false);
  const access = form.access;
  const changed =
    form.name !== "" ||
    form.description !== "" ||
    form.categoryId !== (startCategoryId ?? IN_NO_CATEGORY) ||
    accessTouched;
  return (
    <Sheet
      open
      onClose={() => onClose(null)}
      title={WORDS.newChannel}
      changed={changed}
      commit={{
        label: WORDS.create,
        onPress: form.save,
        pending: form.sending,
        unmet: form.unmet ?? (isOffline ? OFFLINE_WORD : null),
      }}
    >
      <View style={styles.form}>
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
        <Field
          label={CHANNEL_SETTINGS_COPY.description}
          error={form.descriptionProblem}
        >
          <TextArea
            value={form.description}
            placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
            maxLength={CHANNEL_DESCRIPTION_MAX}
            onChangeText={form.setDescription}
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
        </Group>
        {access ? (
          <Group>
            <Fact label={SIDE_PANE_WORDS.whoCanSee}>
              <RolePills
                question="see"
                everyone={access.see === null}
                pills={channelAccessPills(
                  access.see,
                  access.options,
                  byId,
                  form.viewerId,
                )}
                options={access.options}
                disabled={!access.known}
                summary={channelAccessSummaryLine(
                  "see",
                  access.see,
                  access.options,
                  access.known,
                )}
                onChange={(next) => {
                  setAccessTouched(true);
                  access.setSee(next);
                }}
              />
            </Fact>
            <Fact label={SIDE_PANE_WORDS.whoCanPost}>
              <RolePills
                question="post"
                everyone={access.post === null}
                pills={channelAccessPills(
                  access.post,
                  access.options,
                  byId,
                  form.viewerId,
                )}
                options={access.options}
                disabled={!access.known}
                summary={channelAccessSummaryLine(
                  "post",
                  access.post,
                  access.options,
                  access.known,
                )}
                onChange={(next) => {
                  setAccessTouched(true);
                  access.setPost(next);
                }}
              />
            </Fact>
          </Group>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingBottom: space[4] },
});
