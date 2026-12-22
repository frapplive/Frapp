import { failureLine } from "./error-copy";
import {
  grantedRoleNames,
  inviteRoleLabel,
  type InviteRoleChoice,
} from "./invite-role-choices";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  type useDefaultInviteRole,
  type useJoinLink,
} from "./members-settings";
import type { CopyState } from "./use-copy-state";
import type { Tell } from "./use-failure-line";
import { chapterLinkExpiryLabel } from "./use-invites";

/*
 * Settings › Chapter › Members and invites (3F6, #7448): the rows' rules
 * both apps draw, web's `apps/web/frapp/settings/members-page.tsx` and the
 * phone's `apps/mobile/frapp/settings/members-screen.tsx`. Each app reads
 * the hooks itself and hands their results in, with its toast, and keeps
 * only the drawing.
 */

type ConfigPatch = {
  mutateAsync: (body: {
    default_invite_role_id?: string | null;
  }) => Promise<unknown>;
};

/** The chapter config the page's two config rows read. */
export type MembersConfigRead = {
  default_invite_role_id?: string | null;
};

type JoinLink = ReturnType<typeof useJoinLink>;

/**
 * The join link's switch and its live links. Turning it says which way it
 * failed; Copy link writes the whole join address (`mint`, each app's own,
 * from the token), never the token alone.
 */
export function joinLinkControls({
  link,
  choices,
  refuseOffline,
  say,
  mint,
  copying,
}: {
  link: JoinLink;
  choices: readonly InviteRoleChoice[];
  refuseOffline: () => boolean;
  say: Tell;
  mint: (token: string) => string;
  /** Each app's `useCopying`: a link's own button says how its copy went. */
  copying: CopyState;
}) {
  return {
    turn: (next: boolean) => {
      if (refuseOffline()) return;
      link
        .turn(next)
        .catch((error: unknown) =>
          say(
            failureLine(
              error,
              next ? WORDS.joinLinkOnFailed : WORDS.joinLinkOffFailed,
            ),
            "failed",
          ),
        );
    },
    /** Off with no role to make one at: says why the switch is held. */
    switchMeta: !link.on && !link.canMake ? WORDS.joinLinkNoRole : undefined,
    switchDisabled: link.pending || (!link.on && !link.canMake),
    rowTitle: (entry: JoinLink["links"][number]) =>
      WORDS.joinLinkRow(
        grantedRoleNames(entry.role, entry.extraRoles)
          .map((name) => inviteRoleLabel(name, choices))
          .join(", "),
      ),
    /** A line of its own, so the date is never cut beside the button. */
    rowMeta: chapterLinkExpiryLabel,
    copyLink: (entry: JoinLink["links"][number]) =>
      void copying.copy(entry.id, () => mint(entry.token), "Copy join link"),
    copyShown: (entry: JoinLink["links"][number]) => copying.shownFor(entry.id),
  };
}

/** "No role" in the picker: an invite with no default joins at Everyone. */
const NO_ROLE = "none";

/**
 * Role for new invites (#422): the roles an invite may grant, picked in
 * place and saved at once. A role since deleted says so in its line.
 */
export function defaultRolePicker({
  reading,
  pending,
  isOffline,
  patch,
  say,
}: {
  reading: ReturnType<typeof useDefaultInviteRole>;
  pending: boolean;
  isOffline: boolean;
  patch: ConfigPatch;
  say: Tell;
}) {
  const options = [
    { value: NO_ROLE, label: WORDS.noDefaultRole },
    ...reading.options.map((role) => ({ value: role.id, label: role.name })),
  ];
  return {
    options,
    value:
      reading.selectedId === null
        ? NO_ROLE
        : options.some((option) => option.value === reading.selectedId)
          ? reading.selectedId
          : null,
    meta: reading.dangling
      ? WORDS.defaultRoleGone
      : reading.failed
        ? WORDS.rolesFailed
        : undefined,
    disabled: reading.loading || reading.failed || pending || isOffline,
    onChange: (next: string) =>
      patch
        .mutateAsync({ default_invite_role_id: next === NO_ROLE ? null : next })
        .catch((error: unknown) =>
          say(failureLine(error, WORDS.defaultRoleFailed), "failed"),
        ),
  };
}
