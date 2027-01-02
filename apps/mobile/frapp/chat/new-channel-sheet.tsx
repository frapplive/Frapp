import { StyleSheet, View } from "react-native";
import {
  CHANNEL_DESCRIPTION_MAX,
  CHANNEL_EDIT_WORDS,
  CHAPTER_CHANNELS_WORDS as WORDS,
  channelAccessPills,
  useMemberDisplayNames,
  useNewChannelForm,
  usePermissionList,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { channelAccessSummaryLine } from "@repo/hooks/channel-access";
import { CHANNEL_SETTINGS_COPY, OFFLINE_WORD, can } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { ChannelFact } from "@repo/ui/phone/channel-fact";
import { Field, TextArea, TextField } from "@repo/ui/phone/field";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { tellAs } from "@repo/ui/phone/toast";
import { RolePills } from "./role-pills";

const tell = tellAs("new-channel-sheet: line");

/**
 * New channel on the phone (#7449, #7833, #7899 row 12, #8451), as web's
 * `NewChannelDialog`, in the same order: a name, what it's for, and a
 * category in a sheet, and for whoever may manage channels who can see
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
  const access = form.access;
  return (
    <Sheet
      open
      onClose={() => onClose(null)}
      title={WORDS.newChannel}
      changed={form.changed}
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
                size="small"
                label={WORDS.category}
                value={form.categoryId}
                options={form.categoryOptions}
                onChange={form.setCategoryId}
              />
            }
          />
        </Group>
        {access ? (
          <View>
            <SectionHeader title={CHANNEL_SETTINGS_COPY.permissions} />
            <Group>
              <ChannelFact answer="under" label={CHANNEL_SETTINGS_COPY.canSee}>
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
                  onChange={access.setSee}
                />
              </ChannelFact>
              <ChannelFact answer="under" label={CHANNEL_SETTINGS_COPY.canPost}>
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
                  onChange={access.setPost}
                />
              </ChannelFact>
            </Group>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingBottom: space[4] },
});
