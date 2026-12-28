"use client";

import { useState } from "react";
import {
  eventInviteSheet,
  useInviteToEvent,
  type EventChannelReach,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { EVENT_INVITE_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Choice } from "@repo/ui/web/segments";
import { errorToast, toast } from "@repo/ui/web/toast";

type InviteAs = "optional" | "required";

const INVITE_AS = [
  {
    value: "optional",
    label: EVENT_INVITE_WORDS.optional,
    line: EVENT_INVITE_WORDS.optionalLine,
  },
  {
    value: "required",
    label: EVENT_INVITE_WORDS.required,
    line: EVENT_INVITE_WORDS.requiredLine,
  },
] as const satisfies readonly {
  value: InviteAs;
  label: string;
  line: string;
}[];

/**
 * What a waiting event's Invite or See who opens (#8279; the concept Paul
 * approved 2026-12-19, "Invite from the box"): who here the event leaves
 * out, and, for a sender who may add people to it, Invite as Optional, or
 * Required where they may set requirements. Inviting adds them to the
 * event's own list and sends the usual invite, so the card then shows them
 * the event; it never changes who can post here. A sender who can't add
 * anyone reads who will see it as private, and Done.
 */
export function EventInviteDialog({
  open,
  onClose,
  eventId,
  eventName,
  reach,
  nameOf,
}: {
  open: boolean;
  onClose: () => void;
  eventId: string;
  eventName: string;
  reach: EventChannelReach;
  nameOf: (userId: string) => string;
}) {
  const sheet = eventInviteSheet(reach, eventName, nameOf);
  const [as, setAs] = useState<InviteAs>("optional");
  const invite = useInviteToEvent();
  const picked = sheet.canRequire ? as : "optional";
  const commit = () =>
    invite.mutate(
      { eventId, userIds: sheet.userIds, as: picked },
      {
        onSuccess: () => {
          toast({
            line: EVENT_INVITE_WORDS.invited(sheet.who),
            track: "event-invite-dialog: invited",
          });
          onClose();
        },
        onError: (error) =>
          errorToast({ line: failureLine(error, EVENT_INVITE_WORDS.failed) }),
      },
    );
  return (
    <Dialog
      track="event-invite-dialog: sheet title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={sheet.title}
      line={sheet.line}
      actions={
        sheet.commit ? (
          <>
            <Button
              label={EVENT_INVITE_WORDS.notNow}
              variant="quiet"
              onClick={onClose}
            />
            <Button
              label={sheet.commit}
              track="event-invite-dialog: sheet commit"
              variant="main"
              pending={invite.isPending}
              onClick={commit}
            />
          </>
        ) : (
          <Button
            label={EVENT_INVITE_WORDS.done}
            variant="main"
            onClick={onClose}
          />
        )
      }
    >
      {sheet.names ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{sheet.names}</p>
      ) : null}
      {sheet.commit && sheet.canRequire ? (
        <div className="fr:mt-3 fr:flex fr:flex-col fr:gap-1.5">
          <Choice
            label={EVENT_INVITE_WORDS.inviteAs}
            options={INVITE_AS}
            value={as}
            onChange={setAs}
          />
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {INVITE_AS.find((option) => option.value === as)?.line}
          </p>
        </div>
      ) : null}
    </Dialog>
  );
}
