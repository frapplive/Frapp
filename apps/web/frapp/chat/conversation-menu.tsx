import { useNameConversationForm } from "@repo/hooks";
import {
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_CONFIRM_BODY,
  hideConversationConfirmTitle,
} from "@repo/hooks/hide-conversation";
import { CONTROL_WORDS, CONVERSATION_MENU_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";
import { useFailureToast } from "@repo/ui/web/failure-toast";

/**
 * Asks before a conversation leaves the member's list. Leaving a group
 * can't be taken back, so its button is red; hiding a one-to-one destroys
 * nothing and says what does and doesn't happen
 * (`@repo/hooks/hide-conversation`).
 */
export function LeaveConversationDialog({
  open,
  group,
  name,
  onClose,
  onConfirm,
}: {
  open: boolean;
  group: boolean;
  /** The other person, for a one-to-one's question. */
  name: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      track="conversation-menu: leave title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={
        group
          ? CONVERSATION_MENU_WORDS.leaveTitle
          : hideConversationConfirmTitle(name)
      }
      line={
        group
          ? CONVERSATION_MENU_WORDS.leaveLine
          : HIDE_CONVERSATION_CONFIRM_BODY
      }
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={onClose}
          />
          <Button
            label={
              group
                ? CONVERSATION_MENU_WORDS.leave
                : HIDE_CONVERSATION_CONFIRM_ACTION
            }
            variant={group ? "danger" : "main"}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          />
        </>
      }
    />
  );
}

/**
 * Names a group conversation, or takes its name off (#7220). It opens on the
 * group's name, or empty for a group named for its people; Save stays off
 * until there is a new name of 1 to 100 characters, and "Remove name" shows
 * only when the group has a name of its own. The answer goes straight into
 * this client's channel caches (`useNameGroupConversation`), so the header
 * and the list change at once; nothing is pushed to the others, who see the
 * name on their next read of the list.
 */
export function NameConversationDialog({
  open,
  channelId,
  name,
  onClose,
}: {
  open: boolean;
  channelId: string;
  /** The group's stored name: `group-dm-…` when it has none. */
  name: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={CONVERSATION_MENU_WORDS.nameTitle}
    >
      {/* Mounted while open, so each opening starts on the name it has now. */}
      {open ? (
        <NameConversationForm
          channelId={channelId}
          name={name}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
  );
}

function NameConversationForm({
  channelId,
  name,
  onClose,
}: {
  channelId: string;
  name: string;
  onClose: () => void;
}) {
  const form = useNameConversationForm({ channelId, name, onDone: onClose });
  useFailureToast(form.failure, {
    track: "conversation-menu: name not saved",
    retry: form.retry,
  });
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.save();
      }}
    >
      <Field label={CONVERSATION_MENU_WORDS.nameField} error={form.problem}>
        <TextField
          size="base"
          value={form.draft}
          placeholder={CONVERSATION_MENU_WORDS.namePlaceholder}
          autoFocus
          onChange={(event) => form.setDraft(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:gap-2">
        {form.canRemove ? (
          <Button
            label={CONVERSATION_MENU_WORDS.nameRemove}
            variant="quiet"
            pending={form.sending === "remove"}
            onClick={form.remove}
          />
        ) : null}
        <span className="fr:flex-1" />
        <Button
          label={CONTROL_WORDS.cancel}
          variant="quiet"
          onClick={onClose}
        />
        <Button
          label={CONVERSATION_MENU_WORDS.nameSave}
          type="submit"
          variant="main"
          unmet={form.unmet}
          pending={form.sending === "save"}
        />
      </div>
    </form>
  );
}
