import { useMemo } from "react";
import {
  ROLE_PICKER_CLOSED_CAPTION,
  rolePickerRows,
  type RolePickerPayload,
} from "@repo/chat-core/role-pickers";
import { usePickableRoles, useRoles } from "@repo/hooks";
import { parseChapterRoles } from "@repo/hooks/chapter-roles";
import {
  CHAT_CARD_WORDS,
  MORE_CARD_WORDS,
  OFFLINE_WORD,
} from "@repo/validation";
import {
  CardFoot,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { useConnection } from "@/lib/connection/use-connection";
import { Button } from "@repo/ui/phone/button";
import { ChatOffers, ChatOffersComing } from "@repo/ui/phone/chat-offer";
import { LinkButton } from "@repo/ui/phone/link-button";
import { usePickRole } from "../profile/use-pick-role";

/**
 * A role picker in a conversation (#4958), today's phone card in the new
 * look (R6Cards): an officer's list of Non-chapter business roles with a
 * Join or Leave beside each, as Discord's button-role bots and Slack's
 * interactive messages hand out interest roles.
 *
 * The card stores nothing per member. Each row is this viewer's
 * (`rolePickerRows` over `usePickableRoles` and the chapter's roles; a role
 * deleted since the card was posted is left out), and a tap is the Add roles
 * sheet's own write (`usePickRole`). One tap at a time: every button
 * waits while a write is out or the message is still sending, says why
 * offline, and a refusal is a toast.
 */
export function RolePickerCard({
  payload,
  confirmed,
}: {
  payload: RolePickerPayload;
  /** The message is on the server: a card still sending takes no taps. */
  confirmed: boolean;
}) {
  const pickable = usePickableRoles();
  const rolesQuery = useRoles();
  const chapterRoles = useMemo(
    () => parseChapterRoles(rolesQuery.data),
    [rolesQuery.data],
  );
  const rows = useMemo(
    () => rolePickerRows(payload, pickable.roles, chapterRoles),
    [payload, pickable.roles, chapterRoles],
  );
  const { isOffline } = useConnection();
  const { pick, tapped } = usePickRole();

  let body;
  // Until the viewer's own roles are read every role would read as one to
  // join, so the card waits rather than offer the wrong button.
  const heldUnknown = !pickable.heldKnown;
  if (
    (pickable.isLoading && rows.length === 0) ||
    (heldUnknown && !pickable.isError)
  ) {
    body = (
      <ChatOffersComing
        label={MORE_CARD_WORDS.rolesLoading}
        ids={payload.role_ids}
      />
    );
  } else if (pickable.isError && (rows.length === 0 || heldUnknown)) {
    body = (
      <CardFoot
        end={
          <LinkButton
            size="meta"
            label={CHAT_CARD_WORDS.retry}
            onPress={pickable.refetch}
          />
        }
      >
        {MORE_CARD_WORDS.rolesFailed}
      </CardFoot>
    );
  } else if (rows.length === 0) {
    body = <CardLine over="far">{MORE_CARD_WORDS.rolesGone}</CardLine>;
  } else {
    body = (
      <ChatOffers
        offers={rows.map(({ id, name, action }) => {
          if (action === "closed")
            return { id, name, note: ROLE_PICKER_CLOSED_CAPTION };
          const joins = action === "join";
          return {
            id,
            name,
            end: (
              <Button
                label={joins ? MORE_CARD_WORDS.join : MORE_CARD_WORDS.leave}
                size="small"
                variant={joins ? "quiet" : "quietOn"}
                says={
                  joins
                    ? MORE_CARD_WORDS.joinRole(name)
                    : MORE_CARD_WORDS.leaveRole(name)
                }
                unmet={isOffline ? OFFLINE_WORD : null}
                pending={!confirmed || tapped === id}
                onPress={() => pick(id, name, joins)}
              />
            ),
          };
        })}
      />
    );
  }

  return (
    <ChatCard>
      <CardType>{MORE_CARD_WORDS.rolePicker}</CardType>
      <CardTitle text={payload.title} />
      {body}
    </ChatCard>
  );
}
