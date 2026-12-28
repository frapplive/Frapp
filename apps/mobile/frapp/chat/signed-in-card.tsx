import { useSignedInCard } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { usePushReminder } from "@/lib/notifications/use-push-primer";
import { useKeyboardUp } from "@/lib/use-keyboard-up";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { NoteBar, type NoteBarLine } from "@repo/ui/phone/note-bar";
import { toast } from "@repo/ui/phone/toast";
import { useSettledAccounts } from "./signed-in-memory";

/**
 * Over the words in a channel's composer once a member has signed in on this phone: their
 * other phone is still signed in, and this one's notifications are off, each
 * with its one press. Web's twin is `apps/web/frapp/chat/signed-in-card.tsx`.
 *
 * It reads the devices list and posts nothing to the channel. A row goes when
 * it is answered, the card once it is closed or the sign-in is days old, and
 * neither is in the way while the member types.
 */
export function SignedInCard() {
  const card = useSignedInCard({
    ...useSettledAccounts(),
    onSignedOut: (label) =>
      toast({
        line: SIGNED_IN_CARD_WORDS.signedOut(label),
        track: "signed-in-card: signed out",
      }),
  });
  useFailureToast(
    card.failed
      ? { line: SIGNED_IN_CARD_WORDS.signOutFailed, retry: true }
      : null,
    { track: "signed-in-card: sign out failed", retry: card.signOutOther },
  );
  const phone = card.note;
  // The push reminder is read only for someone who has just come back.
  if (card.back) return <WithNotifications phone={phone} close={card.close} />;
  return phone ? <Notes lines={[phone]} close={card.close} /> : null;
}

function WithNotifications({
  phone,
  close,
}: {
  phone: NoteBarLine | null;
  close: () => void;
}) {
  const reminder = usePushReminder();
  const lines: NoteBarLine[] = phone ? [phone] : [];
  if (reminder.show)
    lines.push({
      symbol: "notificationsOff",
      says: SIGNED_IN_CARD_WORDS.notificationsOff,
      action: {
        label:
          reminder.action === "settings"
            ? SIGNED_IN_CARD_WORDS.openSettings
            : SIGNED_IN_CARD_WORDS.turnOn,
        track: "Turn on notifications",
        pending: reminder.isRequesting,
        onPress: () => void reminder.turnOn(),
      },
    });
  if (lines.length === 0) return null;
  return (
    <Notes
      lines={lines}
      close={() => {
        if (reminder.show) reminder.dismiss();
        close();
      }}
    />
  );
}

function Notes({
  lines,
  close,
}: {
  lines: readonly NoteBarLine[];
  close: () => void;
}) {
  if (useKeyboardUp()) return null;
  return (
    <NoteBar
      label={SIGNED_IN_CARD_WORDS.label}
      lines={lines}
      dismiss={{ label: SIGNED_IN_CARD_WORDS.dismiss, onPress: close }}
    />
  );
}
