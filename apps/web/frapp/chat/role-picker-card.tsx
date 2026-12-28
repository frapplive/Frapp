"use client";

import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";

import { useMemo, useState } from "react";
import {
  ROLE_PICKER_CLOSED_CAPTION,
  rolePickerRows,
  type RolePickerPayload,
  type RolePickerRow,
} from "@repo/chat-core/role-pickers";
import type { ChatMessage } from "@repo/chat-core/types";
import { usePickableRoles, useRoles, useSetPickedRole } from "@repo/hooks";
import { parseChapterRoles } from "@repo/hooks/chapter-roles";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CardFoot,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { Button } from "@repo/ui/web/button";
import { ChatOffers, ChatOffersComing } from "@repo/ui/web/chat-offer";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "@repo/ui/web/failure-toast";
import { LinkButton } from "@repo/ui/web/link-button";

/**
 * A role picker in a conversation (#4958, #7590): an officer's list of
 * Non-chapter business roles, each with Join or Leave for the viewer, as
 * Discord's button-role bots and Slack's interactive messages hand out
 * interest roles. A press is the same join or leave the profile's "Your
 * roles" makes (`useSetPickedRole`), so the card keeps nothing per member:
 * each viewer's buttons read their own roles. Which rows show, and which
 * button each gets, is `rolePickerRows` in `@repo/chat-core/role-pickers`,
 * shared with today's cards and the phone.
 *
 * Until the viewer's own roles are read every role would read as one to
 * join, so the card waits rather than offer the wrong button. One press at
 * a time per card; a refused press says why under its row.
 */
export function RolePickerCard({
  message,
  payload,
}: {
  message: ChatMessage;
  payload: RolePickerPayload;
}) {
  const pickable = usePickableRoles();
  const rolesRead = useRoles();
  const setPicked = useSetPickedRole();
  const chapterRoles = useMemo(
    () => parseChapterRoles(rolesRead.data),
    [rolesRead.data],
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { row: RolePickerRow }) | null
  >(null);
  const confirmed = message._status === "confirmed";
  const rows = rolePickerRows(payload, pickable.roles, chapterRoles);

  async function press(row: RolePickerRow) {
    if (pendingId !== null || row.action === "closed") return;
    const join = row.action === "join";
    setPendingId(row.id);
    setFailure(null);
    try {
      await setPicked.mutateAsync({ id: row.id, join });
    } catch (error) {
      setFailure({
        ...actionFailure(
          error,
          failureLine(
            error,
            join
              ? MORE_CARD_WORDS.joinFailed(row.name)
              : MORE_CARD_WORDS.leaveFailed(row.name),
          ),
        ),
        row,
      });
    } finally {
      setPendingId(null);
    }
  }
  useFailureToast(failure, {
    track: "Role picker card: failed",
    retry: () => {
      if (failure) void press(failure.row);
    },
  });

  const heldUnknown = !pickable.heldKnown;
  let body;
  if (pickable.isLoading || (heldUnknown && !pickable.isError)) {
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
            label={CHAT_CARD_WORDS.retry}
            size="meta"
            onClick={pickable.refetch}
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
        offers={rows.map((row) => {
          const { id, name, action } = row;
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
                disabled={!confirmed}
                pending={pendingId !== null}
                onClick={() => void press(row)}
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
