import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import {
  DELETE_CHANNEL_CONFIRM_BODY,
  DELETE_CHANNEL_LABEL,
  deleteChannelConfirmTitle,
  deleteChannelNameMatches,
  deleteChannelTypeLabel,
  useDeleteChannel,
} from "@repo/hooks";
import { CHANNEL_SETTINGS_COPY, CONTROL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { errorToast } from "../ui/toast";

/**
 * Deleting a channel asks for its name, typed exactly (Paul, #3838:
 * "deleting a channel should be harder"), from a channel's long press and
 * its details alike (#7833), as web's `DeleteChannelDialog`. Mounted only
 * while open, so each opening starts empty.
 */
export function DeleteChannelDialog({
  channel,
  onClose,
  onDeleted,
}: {
  /** The channel being asked about; `null` keeps the dialog shut. */
  channel: { id: string; name: string } | null;
  onClose: () => void;
  onDeleted?: (channelId: string) => void;
}) {
  if (!channel) return null;
  return (
    <DeleteChannelAsk
      channel={channel}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

function DeleteChannelAsk({
  channel,
  onClose,
  onDeleted,
}: {
  channel: { id: string; name: string };
  onClose: () => void;
  onDeleted?: (channelId: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const deleteChannel = useDeleteChannel();
  const matches = deleteChannelNameMatches(typed, channel.name);
  const send = () => {
    if (!matches || deleteChannel.isPending) return;
    deleteChannel
      .mutateAsync(channel.id)
      .then(() => {
        onClose();
        onDeleted?.(channel.id);
      })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, CHANNEL_SETTINGS_COPY.saveFailed),
          track: "delete-channel-dialog: save failed",
        }),
      );
  };
  return (
    <Dialog
      track="delete-channel-dialog: delete channel confirm title"
      open
      onClose={onClose}
      title={deleteChannelConfirmTitle(channel.name)}
      line={DELETE_CHANNEL_CONFIRM_BODY}
      actions={
        <>
          <Button size="base" label={CONTROL_WORDS.cancel} onPress={onClose} />
          <Button
            size="base"
            variant="danger"
            label={DELETE_CHANNEL_LABEL}
            unmet={matches ? null : deleteChannelTypeLabel(channel.name)}
            pending={deleteChannel.isPending}
            onPress={send}
          />
        </>
      }
    >
      <Field label={deleteChannelTypeLabel(channel.name)}>
        <TextField
          size="base"
          value={typed}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={send}
          onChangeText={setTyped}
        />
      </Field>
    </Dialog>
  );
}
