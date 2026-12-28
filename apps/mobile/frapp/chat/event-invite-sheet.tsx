import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  eventInviteSheet,
  useInviteToEvent,
  type EventChannelReach,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { EVENT_INVITE_WORDS } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, toast } from "@repo/ui/phone/toast";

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
 * What a waiting event's Invite or See who opens on the phone (#8279; the
 * concept Paul approved 2026-12-19, "Invite from the box"), web's
 * `EventInviteDialog`: who here the event leaves out and, for a sender who
 * may add people to it, Invite as Optional, or Required where they may set
 * requirements. Inviting adds them to the event's own list and sends the
 * usual invite; it never changes who can post here. A sender who can't add
 * anyone reads who will see it as private.
 */
export function EventInviteSheet({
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
  const commit = sheet.commit;
  return (
    <Sheet
      track="event-invite-sheet: short title"
      open={open}
      onClose={onClose}
      title={sheet.shortTitle}
      meta={eventName}
      commit={
        commit
          ? {
              label: commit,
              track: "event-invite-sheet: commit",
              pending: invite.isPending,
              onPress: () =>
                invite.mutate(
                  { eventId, userIds: sheet.userIds, as: picked },
                  {
                    onSuccess: () => {
                      toast({
                        line: EVENT_INVITE_WORDS.invited(sheet.who),
                        track: "event-invite-sheet: invited",
                      });
                      onClose();
                    },
                    onError: (error) =>
                      errorToast({
                        line: failureLine(error, EVENT_INVITE_WORDS.failed),
                      }),
                  },
                ),
            }
          : undefined
      }
    >
      <View style={styles.body}>
        {sheet.line ? <Text style={styles.line}>{sheet.line}</Text> : null}
        {sheet.names ? <Text style={styles.line}>{sheet.names}</Text> : null}
        {commit && sheet.canRequire ? (
          <View style={styles.choice}>
            <Choice
              label={EVENT_INVITE_WORDS.inviteAs}
              options={INVITE_AS}
              value={as}
              onChange={setAs}
            />
            <Text style={styles.line}>
              {INVITE_AS.find((option) => option.value === as)?.line}
            </Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[2], paddingBottom: space[3] },
  line: { ...text("meta"), color: color.textMuted },
  choice: { gap: space[1.5], marginTop: space[1] },
});
