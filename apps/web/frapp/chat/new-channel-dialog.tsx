"use client";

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
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "@repo/ui/web/dialog";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { tellAs } from "@repo/ui/web/toast";
import { ChannelFact } from "@repo/ui/web/channel-fact";
import { RolePills } from "./role-pills";

const tell = tellAs("new-channel-dialog: line");

/**
 * New channel (#7449, #7833, #7899 row 12, #8451): a name, what it's for,
 * and a category in a dialog, and for whoever may manage channels who can
 * see and who can post, as Details' role pills, showing the category's
 * until they're changed (`useNewChannelForm`). Opened from Settings ›
 * Channels, from the + at the top of the sidebar's list, and from a
 * channel's or a category's right click, which starts it in that category.
 * The phone's `NewChannelSheet` asks the same, in the same order.
 */
export function NewChannelDialog({
  open,
  onOpenChange,
  categories,
  startCategoryId = null,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly ChapterCategoryRow[];
  /** The category it starts in, else none. */
  startCategoryId?: string | null;
  /** The new channel's id, to open it. */
  onCreated?: (channelId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={WORDS.newChannel}>
      {open ? (
        <NewChannelForm
          categories={categories}
          startCategoryId={startCategoryId}
          onClose={(channelId) => {
            onOpenChange(false);
            if (channelId) onCreated?.(channelId);
          }}
        />
      ) : null}
    </Dialog>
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
  const { isOffline } = useNetwork();
  const { byId } = useMemberDisplayNames();
  const form = useNewChannelForm({
    categories,
    tell,
    onDone: onClose,
    startCategoryId,
    canSetAccess: can("channels:manage", usePermissionList()),
  });
  useDialogChanged(form.changed);
  useDialogBusy(form.sending);
  const access = form.access;
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.save();
      }}
    >
      <Field label={WORDS.channelName} error={form.problem}>
        <TextField
          size="base"
          value={form.name}
          placeholder={WORDS.channelNamePlaceholder}
          autoFocus
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <Field
        label={CHANNEL_SETTINGS_COPY.description}
        error={form.descriptionProblem}
      >
        <TextArea
          rows={2}
          value={form.description}
          placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
          maxLength={CHANNEL_DESCRIPTION_MAX}
          onChange={(event) => form.setDescription(event.target.value)}
        />
      </Field>
      <Group>
        <Row
          size="compact"
          title={WORDS.category}
          trailing={
            <Picker<string>
              size="chip"
              align="end"
              label={WORDS.category}
              value={form.categoryId}
              options={form.categoryOptions}
              onChange={form.setCategoryId}
            />
          }
        />
      </Group>
      {access ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={CHANNEL_SETTINGS_COPY.permissions} />
          <Group role="group" aria-label={CHANNEL_SETTINGS_COPY.permissions}>
            <dl className="fr:m-0">
              <ChannelFact label={CHANNEL_SETTINGS_COPY.canSee}>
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
              <ChannelFact label={CHANNEL_SETTINGS_COPY.canPost}>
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
            </dl>
          </Group>
        </section>
      ) : null}
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <DialogCancel />
        <Button
          label={WORDS.create}
          type="submit"
          variant="main"
          unmet={form.unmet ?? (isOffline ? OFFLINE_WORD : null)}
          pending={form.sending}
        />
      </div>
    </form>
  );
}
