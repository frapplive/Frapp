"use client";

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
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";
import { errorToast } from "@repo/ui/web/toast";

/**
 * Deleting a channel asks for its name, typed exactly (Paul, #3838:
 * "deleting a channel should be harder"), from a channel's right click and
 * its Details alike (#7833).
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
  return (
    <Dialog
      track="delete-channel-dialog: delete channel confirm title"
      open={channel !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={channel ? deleteChannelConfirmTitle(channel.name) : ""}
      line={DELETE_CHANNEL_CONFIRM_BODY}
    >
      {channel ? (
        <DeleteChannelForm
          channel={channel}
          onClose={onClose}
          onDeleted={onDeleted}
        />
      ) : null}
    </Dialog>
  );
}

function DeleteChannelForm({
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
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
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
      }}
    >
      <Field label={deleteChannelTypeLabel(channel.name)}>
        <TextField
          size="base"
          value={typed}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setTyped(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button
          label={CONTROL_WORDS.cancel}
          variant="quiet"
          onClick={onClose}
        />
        <Button
          label={DELETE_CHANNEL_LABEL}
          type="submit"
          variant="danger"
          unmet={matches ? null : deleteChannelTypeLabel(channel.name)}
          pending={deleteChannel.isPending}
        />
      </div>
    </form>
  );
}
