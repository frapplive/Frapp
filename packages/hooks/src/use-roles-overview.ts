import { useKeptView } from "./kept-view";
import { CLASS_MENTION_COPY } from "@repo/validation";
import {
  addsTiers,
  reachesOutside,
  reachesTier,
  shownPermissionCount,
} from "./role-tiers";
import {
  ROLES_PAGE_WORDS,
  TIER_ROLES_SHOWN,
  foldTierRoles,
  groupsByKind,
  presidencyCandidates,
  rolesOverview,
  type RolesPageData,
} from "./roles-page";
import { type RolesFailed } from "./roles-view-model";
import { type MemberProfile } from "./use-members";
import { useGroups, useSetGroupMentionable } from "./use-groups";
import { useCreateRoleTier } from "./use-role-tiers";
import { useCreateRole, useTransferPresidency } from "./use-roles";

/*
 * Settings › Chapter › Roles and permissions' list, Groups and Transfer
 * presidency (3F5, #7447), on web (`apps/web/frapp/settings/roles-page.tsx`)
 * and the phone (`apps/mobile/frapp/settings/roles-screen.tsx`): what each
 * group shows, the folds, the roles and tiers typed in, the @mention switches and
 * the hand-over. Each app draws them and goes where a new role opens its
 * own way.
 */

/** Where a typed role is made: a tier, outside them, or the ones members pick. */
type RolePlace = { tierId: string | null; pickable?: boolean };

const ALL_FOLDED: ReadonlySet<string> = new Set();

/** The list's groups and what each offers, above its drawing. */
export function useRolesOverview(
  data: RolesPageData,
  {
    isHidden,
    failed,
    onCreated,
  }: {
    isHidden: (permission: string) => boolean;
    failed: RolesFailed;
    /** A role was made: open its page. */
    onCreated: (roleId: string) => void;
  },
) {
  const { roles, tiers, reach, canManage, words } = data;
  const createRole = useCreateRole();
  const createTier = useCreateRoleTier();
  const [unfolded, setUnfolded] = useKeptView("roles:unfolded", ALL_FOLDED);

  const overview = rolesOverview(roles, tiers);
  const toggleFold = (id: string) => {
    const next = new Set(unfolded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setUnfolded(next);
  };

  /** Makes the typed role and opens its page; one that fails stays typed. */
  const addRole = async (
    typed: string,
    { tierId, pickable = false }: RolePlace,
  ): Promise<boolean> => {
    const name = typed.trim();
    if (!name) return false;
    try {
      // `permissions: []` takes the tier's (`createAsMember`); outside the
      // tiers that is nothing, which a Non-chapter business role must hold.
      const created = await createRole.mutateAsync({
        name,
        permissions: [],
        tier_id: tierId,
        ...(pickable ? { self_assignable: true } : {}),
      });
      if (created.id) onCreated(created.id);
      return true;
    } catch (error) {
      failed(ROLES_PAGE_WORDS.addRoleFailed, error);
      return false;
    }
  };

  const addTier = async (typed: string): Promise<boolean> => {
    const name = typed.trim();
    if (!name) return false;
    try {
      await createTier.mutateAsync({ name, permissions: [] });
      return true;
    } catch (error) {
      failed(ROLES_PAGE_WORDS.addTierFailed(words.singular), error);
      return false;
    }
  };

  const addsOutside = canManage && reachesOutside(reach);

  return {
    /** A group per tier: its fold, and whether a role can be typed into it. */
    tiers: overview.tiers.map(({ tier, roles: tierRoles }) => {
      const open = unfolded.has(tier.id);
      return {
        tier,
        fold: foldTierRoles(tierRoles, open),
        /** Unfolded past the fold: Show fewer closes it again. */
        fewer: open && tierRoles.length > TIER_ROLES_SHOWN,
        adds: canManage && reachesTier(reach, tier),
        permissions: ROLES_PAGE_WORDS.permissions(
          shownPermissionCount(tier.permissions, isHidden),
        ),
      };
    }),
    toggleFold,
    outside: overview.outside,
    pickable: overview.pickable,
    /** Whether each section shows: it has roles, or the viewer may add one. */
    showsOutside: overview.outside.length > 0 || canManage,
    showsPickable: overview.pickable.length > 0 || canManage,
    addsOutside,
    addsTier: canManage && addsTiers(reach),
    addRole,
    addTier,
  };
}

/**
 * Groups: the class years and majors Frapp keeps from member details, each
 * with its @mention switch (#6317). The switch takes `roles:manage`.
 */
export function useGroupMentions({
  canManage,
  isOffline,
  failed,
}: {
  canManage: boolean;
  isOffline: boolean;
  failed: RolesFailed;
}) {
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  return {
    groups,
    lists: groupsByKind(groups.data),
    disabled: !canManage || isOffline || setMentionable.isPending,
    setMentionable: (id: string, on: boolean) =>
      void setMentionable
        .mutateAsync({ id, mentionable: on })
        .catch((error: unknown) =>
          failed(CLASS_MENTION_COPY.saveFailed, error),
        ),
  };
}

/** A member the presidency can go to, by name. */
export type PresidencyCandidate = { member: MemberProfile; name: string };

/**
 * Transfer presidency (`POST /v1/roles/transfer-presidency`, the
 * President's wildcard): who it can go to, and the hand-over once asked.
 * `onTransferred` says it worked and leaves (each app's toast and back).
 */
export function usePresidencyTransfer(
  data: Pick<RolesPageData, "membersQuery" | "reach">,
  {
    failed,
    onTransferred,
  }: {
    failed: RolesFailed;
    onTransferred: (line: string) => void;
  },
) {
  const transfer = useTransferPresidency();
  const candidates = presidencyCandidates(
    data.membersQuery.data,
    data.reach.userId,
  );
  return {
    candidates,
    options: candidates.map((candidate) => ({
      value: String(candidate.member.id),
      label: candidate.name,
    })),
    /** The candidate a picked value names. */
    find: (id: string) =>
      candidates.find((candidate) => String(candidate.member.id) === id),
    pending: transfer.isPending,
    transferTo: (picked: PresidencyCandidate) =>
      void transfer
        .mutateAsync({ target_member_id: String(picked.member.id) })
        .then(() => onTransferred(ROLES_PAGE_WORDS.transferred(picked.name)))
        .catch((error: unknown) =>
          failed(ROLES_PAGE_WORDS.transferFailed, error),
        ),
  };
}
