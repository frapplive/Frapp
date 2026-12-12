"use client";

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
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { LinkButton } from "../ui/section-header";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { OTHER_CARD_WORDS } from "./card-words";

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
  const [failure, setFailure] = useState<{ id: string; text: string } | null>(
    null,
  );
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
        id: row.id,
        text: errorCopy(
          error,
          join
            ? OTHER_CARD_WORDS.joinFailed(row.name)
            : OTHER_CARD_WORDS.leaveFailed(row.name),
        ),
      });
    } finally {
      setPendingId(null);
    }
  }

  const heldUnknown = !pickable.heldKnown;
  let body;
  if (pickable.isLoading || (heldUnknown && !pickable.isError)) {
    body = (
      <CardLine className="fr:mt-2">{OTHER_CARD_WORDS.rolesLoading}</CardLine>
    );
  } else if (pickable.isError && (rows.length === 0 || heldUnknown)) {
    body = (
      <CardLine className="fr:mt-2">
        {OTHER_CARD_WORDS.rolesFailed}{" "}
        <LinkButton size="meta" onClick={pickable.refetch}>
          {OTHER_CARD_WORDS.tryAgain}
        </LinkButton>
      </CardLine>
    );
  } else if (rows.length === 0) {
    body = (
      <CardLine className="fr:mt-2">{OTHER_CARD_WORDS.rolesGone}</CardLine>
    );
  } else {
    body = (
      <ul className="fr:m-0 fr:mt-2 fr:flex fr:list-none fr:flex-col fr:divide-y fr:divide-line fr:p-0">
        {rows.map((row) => (
          <li key={row.id} className="fr:py-2 fr:first:pt-0 fr:last:pb-0">
            <div className="fr:flex fr:items-center fr:justify-between fr:gap-3">
              <span className="fr:min-w-0">
                <span className="fr:block fr:break-words fr:text-label fr:text-text">
                  <EmojiText text={row.name} />
                </span>
                {row.action === "closed" ? (
                  <span className="fr:block fr:text-meta fr:text-text-muted">
                    {ROLE_PICKER_CLOSED_CAPTION}
                  </span>
                ) : null}
              </span>
              {row.action === "closed" ? null : (
                <Button
                  size="small"
                  variant={row.action === "join" ? "quiet" : "quietOn"}
                  aria-label={
                    row.action === "join"
                      ? OTHER_CARD_WORDS.joinRole(row.name)
                      : OTHER_CARD_WORDS.leaveRole(row.name)
                  }
                  disabled={!confirmed}
                  pending={pendingId !== null}
                  onClick={() => void press(row)}
                >
                  {row.action === "join"
                    ? OTHER_CARD_WORDS.join
                    : OTHER_CARD_WORDS.leave}
                </Button>
              )}
            </div>
            {failure?.id === row.id ? (
              <p
                role="alert"
                className="fr:m-0 fr:mt-1 fr:text-meta fr:text-bad"
              >
                {failure.text}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <CardShell>
      <CardType>{OTHER_CARD_WORDS.rolePicker}</CardType>
      <CardTitle text={payload.title} />
      {body}
    </CardShell>
  );
}
