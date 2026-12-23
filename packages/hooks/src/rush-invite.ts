import { useState } from "react";
import { midSentence } from "@repo/validation";
import { parseChapterRoles } from "./chapter-roles";
import { useCandidateForm } from "./use-interest-form";
import { useInvitableRoleIds } from "./use-invites";
import { useRoles } from "./use-roles";
import {
  useRushSettings,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";

/**
 * What the app's invite opens with when it was asked for from a prospect.
 * Web's `InviteDialog` and the phone's `InviteSheet` take it as their one
 * `prospect` prop, and send `candidateId` as `rush_candidate_id` with the
 * email and with the link they make, so the join marks the prospect.
 */
export type RushInviteProspect = {
  candidateId: string;
  /** The address they signed up with, or `null` for one a member added. */
  email: string | null;
  /**
   * The chapter's new-member role by name, as an invite takes it. `null` when
   * the viewer can't invite into it, and the invite starts where it always
   * does.
   */
  role: string | null;
};

/** The empty address field's words on a prospect's invite, which takes one. */
export const RUSH_INVITE_ADDRESS_HINT = "Type or paste an address";

/** What a prospect's own link is called: it works once, for them. */
export const RUSH_INVITE_LINK_TITLE = "One-time link";

/** With when it stops working: "One-time link, works until Wednesday, January 6". */
export const rushInviteLinkLine = (expiry: string | null) =>
  expiry
    ? `${RUSH_INVITE_LINK_TITLE}, ${midSentence(expiry)}`
    : RUSH_INVITE_LINK_TITLE;

/** Why Send waits on an invite from a prospect that holds two addresses. */
export const RUSH_INVITE_ONE_ADDRESS = "One address only";

/**
 * Inviting a prospect. What the invite opens with is read as soon as the
 * action is offered, so a press opens it filled in; one that comes sooner
 * waits (`pending`). A read that failed leaves its part empty, and the
 * member types it.
 */
export function useRushInvite(
  candidate: Pick<RushPipelineCandidate, "id" | "origin">,
  { offered }: { offered: boolean },
): {
  open: boolean;
  /** Asked for, and still reading what to fill in. */
  pending: boolean;
  start: () => void;
  close: () => void;
  prospect: RushInviteProspect;
} {
  // By prospect, so a pane that turns to another one doesn't open on them.
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const signedUp = candidate.origin === "pnm";
  const form = useCandidateForm(candidate.id, { enabled: offered && signedUp });
  const settings = useRushSettings({ enabled: offered });
  const invitable = useInvitableRoleIds({ enabled: offered });
  const roles = useRoles({ enabled: offered });

  const roleId =
    settings.data?.new_member_role_id ??
    settings.data?.default_new_member_role_id ??
    null;
  const role =
    roleId !== null && invitable.data?.includes(roleId)
      ? parseChapterRoles(roles.data).find((each) => each.id === roleId)
      : undefined;
  const ready = !(
    (signedUp && form.isPending) ||
    settings.isPending ||
    invitable.isPending ||
    roles.isPending
  );
  const asked = askedFor === candidate.id;
  return {
    open: asked && ready,
    pending: asked && !ready,
    start: () => setAskedFor(candidate.id),
    close: () => setAskedFor(null),
    prospect: {
      candidateId: candidate.id,
      email: form.data?.email || null,
      role: role?.name ?? null,
    },
  };
}
