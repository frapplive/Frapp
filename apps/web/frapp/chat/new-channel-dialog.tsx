"use client";

import {
  CHAPTER_CHANNELS_WORDS as WORDS,
  useNewChannelForm,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

function tell(line: string) {
  toast({ line });
}

/**
 * New channel (#7449, #7833): a name, a category and Private, in a dialog.
 * Opened from Settings › Channels, from the + at the top of the sidebar's
 * list, and from a channel's right click, which starts it in that
 * channel's category. Who can see and who can post copy the category's;
 * they are changed after, in the channel's Details.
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
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.newChannel}
      line={WORDS.newChannelLine}
    >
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
  const form = useNewChannelForm({
    categories,
    tell,
    onDone: onClose,
    startCategoryId,
  });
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
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={() => onClose(null)}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={form.unmet ?? (isOffline ? WORDS.offline : null)}
          pending={form.sending}
        >
          {WORDS.create}
        </Button>
      </div>
    </form>
  );
}
