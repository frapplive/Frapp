"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { CHAT_MUTE_REASON_MAX } from "@repo/validation";
import { CHAT_MUTE_COPY, muteIn } from "@repo/chat-core/chat-mute";
import { useMemberByUserId, useMuteMember, useUnmuteMember } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedChoice } from "@/components/ui/segmented";

/**
 * Who the dialog is about, by their `users.id`, and the channel it opened
 * from: a message's channel, or `null` from the profile, which mutes in all
 * channels.
 */
export interface MuteTarget {
  userId: string;
  name: string;
  channel: { id: string; name: string } | null;
}

type Scope = "channel" | "everywhere";

/**
 * Mute a member (#6334, `spec/behavior/chat/README.md` § Mutes) in one
 * channel or in all channels. From a message's More menu it offers both,
 * the message's channel first; from the profile, all channels. An optional
 * reason the member sees, and Mute. A member already muted where it points
 * shows it, and Unmute ends it, as the timeout dialog offers Lift timeout.
 *
 * It reads the member's profile first, so a member ranked too high is told
 * so here, before anything is sent (`viewer_can_mute`, the server's own rank
 * rule); the server checks again.
 */
export function MuteMemberDialog({
  target,
  onClose,
}: {
  target: MuteTarget | null;
  onClose: () => void;
}) {
  const profile = useMemberByUserId(target?.userId ?? "");
  const mute = useMuteMember();
  const unmute = useUnmuteMember();
  const [scope, setScope] = useState<Scope>("channel");
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const reasonId = useId();
  const pending = mute.isPending || unmute.isPending;

  // Each opening starts fresh, as the timeout dialog does.
  const openedKey = target
    ? `${target.userId}:${target.channel?.id ?? "everywhere"}`
    : null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    if (openedKey) {
      setScope("channel");
      setReason("");
      setFailure(null);
    }
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_mute === true;
  const channel = target?.channel ?? null;
  // Where it points: the message's channel, or all channels (`null`).
  const where = channel && scope === "channel" ? channel : null;
  const whereName = where?.name ?? null;
  const current = muteIn(member?.chat_mutes, where?.id ?? null);

  async function submit() {
    if (!memberId || !allowed || pending) return;
    setFailure(null);
    try {
      await mute.mutateAsync({
        memberId,
        channelId: where?.id ?? null,
        reason,
      });
      onClose();
    } catch (error) {
      setFailure(
        errorCopy(error, CHAT_MUTE_COPY.failed, {
          serverWritesForMembers: true,
        }),
      );
    }
  }

  async function unmuteNow() {
    if (!memberId || pending) return;
    setFailure(null);
    try {
      await unmute.mutateAsync({ memberId, channelId: where?.id ?? null });
      onClose();
    } catch (error) {
      setFailure(
        errorCopy(error, CHAT_MUTE_COPY.unmuteFailed, {
          serverWritesForMembers: true,
        }),
      );
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {CHAT_MUTE_COPY.title(target?.name ?? "", whereName)}
            </DialogTitle>
            <DialogDescription>
              {CHAT_MUTE_COPY.effect(whereName)}
            </DialogDescription>
          </DialogHeader>
          {channel ? (
            <SegmentedChoice
              label={CHAT_MUTE_COPY.where}
              options={[
                { value: "channel", label: `#${channel.name}` },
                { value: "everywhere", label: CHAT_MUTE_COPY.everywhere },
              ]}
              value={scope}
              onChange={setScope}
              disabled={pending}
              fill
            />
          ) : null}
          {current ? (
            <p className="text-sm text-foreground">
              {CHAT_MUTE_COPY.mutedIn(whereName, current.reason)}
            </p>
          ) : null}
          {member && !allowed ? (
            <p role="alert" className="text-sm text-muted-foreground">
              {CHAT_MUTE_COPY.outOfReach}
            </p>
          ) : current ? null : (
            <fieldset
              className="flex flex-col gap-1.5"
              disabled={pending || !member}
            >
              <label htmlFor={reasonId} className="text-sm font-medium">
                {CHAT_MUTE_COPY.reason}
              </label>
              <Input
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={CHAT_MUTE_REASON_MAX}
                placeholder={CHAT_MUTE_COPY.reasonPlaceholder}
              />
            </fieldset>
          )}
          {failure ? (
            <p role="alert" className="text-sm text-destructive-text">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            {current ? (
              <Button
                type="button"
                onClick={() => void unmuteNow()}
                disabled={!allowed || pending}
              >
                {unmute.isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {CHAT_MUTE_COPY.unmute(whereName)}
              </Button>
            ) : (
              <Button type="submit" disabled={!allowed || pending}>
                {mute.isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {CHAT_MUTE_COPY.commit}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
