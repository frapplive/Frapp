import { inviteRoleLabel, type InviteRoleChoice } from "./invite-role-choices";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  type useDefaultInviteRole,
  type useJoinLink,
} from "./members-settings";
import type { Say } from "./screen-model-deps";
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
    members_can_change_name?: boolean;
    default_invite_role_id?: string | null;
  }) => Promise<unknown>;
};

/** The chapter config the page's two config rows read. */
export type MembersConfigRead = {
  members_can_change_name?: boolean;
  default_invite_role_id?: string | null;
};

type JoinLink = ReturnType<typeof useJoinLink>;

/**
 * The join link's switch and its live links. Turning it says which way it
 * failed; Copy link writes the whole join address (`mint`, each app's own,
 * from the token), never the token alone (rulebook § 4).
 */
export function joinLinkControls({
  link,
  choices,
  refuseOffline,
  say,
  mint,
  copy,
}: {
  link: JoinLink;
  choices: readonly InviteRoleChoice[];
  refuseOffline: () => boolean;
  say: Say;
  mint: (token: string) => string;
  copy: (text: string, done: string, failed: string) => void;
}) {
  return {
    turn: (next: boolean) => {
      if (refuseOffline()) return;
      link
        .turn(next)
        .catch(() =>
          say(next ? WORDS.joinLinkOnFailed : WORDS.joinLinkOffFailed),
        );
    },
    /** Off with no role to make one at: says why the switch is held. */
    switchMeta: !link.on && !link.canMake ? WORDS.joinLinkNoRole : undefined,
    switchDisabled: link.pending || (!link.on && !link.canMake),
    rowTitle: (entry: JoinLink["links"][number]) =>
      WORDS.joinLinkRow(
        inviteRoleLabel(entry.role, choices),
        chapterLinkExpiryLabel(entry),
      ),
    copyLink: (entry: JoinLink["links"][number]) => {
      let url: string;
      try {
        url = mint(entry.token);
      } catch {
        say(WORDS.copyLinkFailed);
        return;
      }
      copy(url, WORDS.linkCopied, WORDS.copyLinkFailed);
    },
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
  say: Say;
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
        .catch(() => say(WORDS.defaultRoleFailed)),
  };
}

/** Members can change their own name (#5801): off locks names to officers. */
export function saveMembersCanChangeName(
  patch: ConfigPatch,
  say: Say,
): (next: boolean) => Promise<unknown> {
  return (next) =>
    patch
      .mutateAsync({ members_can_change_name: next })
      .catch(() => say(WORDS.namesFailed));
}
