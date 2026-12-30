"use client";

import { useIsPermissionHidden } from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { type TierRow } from "@repo/hooks/role-tiers";
import { useRoleRowMenus } from "@repo/hooks/role-row-menu";
import { rolesViewState } from "@repo/hooks/roles-view-model";
import { useTierView } from "@repo/hooks/use-tier-view";
import { ROLE_TIER_NAME_MAX_LENGTH } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow, RowValue } from "@repo/ui/web/row";
import { Switch } from "@repo/ui/web/switch";
import { Symbol } from "@repo/ui/web/symbol";
import {
  ConfirmDelete,
  PermissionColumns,
  PermissionSwitchRow,
  RoleRow,
  ViewFallback,
  ViewHead,
  failed,
  menuEntries,
} from "./roles-parts";
import { SavedField } from "./saved-field";

/** Its name, Can be @mentioned and Roles in this tier, in rows. */
const ABOUT_ROWS = 4;

/**
 * A tier, opened (R15Settings "A tier, opened"; `?view=tier&item=<id>`):
 * its name, Can be @mentioned and Roles in this tier, then one switch per
 * permission by place in the app. A switch changes every role in the tier
 * at once; a role set apart from its tier keeps that difference (the API
 * rewrites each role "with its own overrides applied"). Move up, Move down
 * and Delete sit in the ⋯; Delete waits until the tier is empty, as the API
 * does.
 *
 * Reads take `members:view` (`GET /v1/roles`, `GET /v1/role-tiers`); every
 * write here takes `roles:manage` and the rank rules, so a viewer without
 * them reads the page with nothing to change.
 *
 * The phone's screen is `TierScreen` in
 * `apps/mobile/frapp/settings/roles-tier.tsx`.
 */
export function TierView({
  data,
  tierId,
  onBack,
  onOpenRole,
}: {
  data: RolesPageData;
  tierId: string | undefined;
  onBack: () => void;
  onOpenRole: (roleId: string) => void;
}) {
  const tier = data.tiers.find((candidate) => candidate.id === tierId) ?? null;
  const head = (title?: string, menu?: readonly MenuEntry[]) => (
    <ViewHead
      backTo={ROLES_PAGE_WORDS.title}
      onBack={onBack}
      title={title}
      menu={menu}
    />
  );
  const state = rolesViewState(data, "tiers", tier !== null);
  if (state !== "ready" || !tier) {
    return (
      <ViewFallback
        state={state}
        data={data}
        head={head()}
        what={data.words.singular}
        onBack={onBack}
      />
    );
  }
  return (
    <TierBody
      key={tier.id}
      data={data}
      tier={tier}
      onBack={onBack}
      onOpenRole={onOpenRole}
      head={head}
    />
  );
}

function TierBody({
  data,
  tier,
  onBack,
  onOpenRole,
  head,
}: {
  data: RolesPageData;
  tier: TierRow;
  onBack: () => void;
  onOpenRole: (roleId: string) => void;
  head: (title?: string, menu?: readonly MenuEntry[]) => React.ReactNode;
}) {
  const { words } = data;
  const { isOffline } = useNetwork();
  const view = useTierView(data, tier, {
    isOffline,
    failed,
    onDeleted: onBack,
  });
  const rowMenus = useRoleRowMenus(data, { isOffline, failed });
  const isHidden = useIsPermissionHidden();
  const { tierRoles, rolesOpen } = view;

  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      {head(tier.name, menuEntries(view.menu))}
      <PermissionColumns
        aboutRows={ABOUT_ROWS}
        groups={permissionGroups(view.switches.extra, isHidden)}
        row={(entry) => (
          <PermissionSwitchRow
            key={entry.permission}
            entry={entry}
            switches={view.switches}
          />
        )}
        about={
          <>
            <SavedField
              label={ROLES_PAGE_WORDS.name}
              value={tier.name}
              maxLength={ROLE_TIER_NAME_MAX_LENGTH}
              required
              disabled={isOffline}
              locked={view.lockedReason}
              onSave={view.rename}
            />
            <Group>
              <Row
                size="compact"
                title={ROLES_PAGE_WORDS.mention}
                trailing={
                  <Switch
                    label={ROLES_PAGE_WORDS.mention}
                    checked={tier.mentionable}
                    disabled={view.mentionDisabled}
                    locked={view.lockedReason}
                    onCheckedChange={view.setMentionable}
                  />
                }
              />
              <Row
                size="compact"
                title={ROLES_PAGE_WORDS.rolesInTier(words.singular)}
                onOpen={
                  tierRoles.length > 0
                    ? () => view.setRolesOpen(!rolesOpen)
                    : undefined
                }
                trailing={
                  <>
                    <RowValue>{tierRoles.length}</RowValue>
                    {tierRoles.length > 0 ? (
                      rolesOpen ? (
                        <Symbol
                          name="expand"
                          size="small"
                          className="fr:text-text-faint"
                        />
                      ) : (
                        <RowArrow />
                      )
                    ) : null}
                  </>
                }
              />
              {rolesOpen
                ? tierRoles.map((role) => (
                    <RoleRow
                      key={role.id}
                      data={data}
                      role={role}
                      menu={menuEntries(rowMenus.menuFor(role))}
                      onOpen={() => onOpenRole(role.id)}
                    />
                  ))
                : null}
            </Group>
          </>
        }
      />
      <ConfirmDelete
        open={view.confirming}
        onOpenChange={view.setConfirming}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
      <ConfirmDelete
        open={rowMenus.deleting !== null}
        onOpenChange={(next) => {
          if (!next) rowMenus.cancelDelete();
        }}
        words={rowMenus.confirmWords}
        onConfirm={rowMenus.remove}
      />
    </div>
  );
}
