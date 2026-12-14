import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  ROLES_PAGE_WORDS,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { type TierRow } from "@repo/hooks/role-tiers";
import { useRoleRowMenus } from "@repo/hooks/role-row-menu";
import { rolesViewState } from "@repo/hooks/roles-view-model";
import { useTierView } from "@repo/hooks/use-tier-view";
import { ROLE_TIER_NAME_MAX_LENGTH } from "@repo/validation";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color } from "../theme";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import {
  ConfirmDelete,
  PermissionSwitches,
  RoleRow,
  RowValue,
  ScreenFallback,
  failed,
  menuEntries,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { ReadOnlyLine } from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * A tier, opened, on the phone (3F5, #7447; `view=tier&item=<id>`): the
 * same rows in the same order and words as web's `TierView`
 * (`apps/web/frapp/settings/roles-tier.tsx`): Name, Can be @mentioned,
 * Roles in this tier, then a switch per permission by place in the app.
 * Move up, Move down and Delete sit in the header's ⋯.
 */
export function TierScreen({ tierId }: { tierId: string | undefined }) {
  const data = useRolesPageData();
  const { words } = data;
  const tier = data.tiers.find((candidate) => candidate.id === tierId) ?? null;
  const header = (title?: string, more?: readonly MenuEntry[]) => (
    <Header
      lead="back"
      backTo={ROLES_PAGE_WORDS.title}
      title={title ?? words.Singular}
      more={more}
    />
  );
  const state = rolesViewState(data, "tiers", tier !== null);
  if (state !== "ready" || !tier) {
    return (
      <ScreenFallback
        state={state}
        data={data}
        header={header()}
        what={words.singular}
      />
    );
  }
  return <TierBody key={tier.id} data={data} tier={tier} header={header} />;
}

function TierBody({
  data,
  tier,
  header,
}: {
  data: RolesPageData;
  tier: TierRow;
  header: (title?: string, more?: readonly MenuEntry[]) => React.ReactNode;
}) {
  const { words } = data;
  const isOffline = useOffline();
  const router = useRouter();
  const open = useShellNav();
  const view = useTierView(data, tier, {
    isOffline,
    failed,
    onDeleted: () => router.back(),
  });
  const rowMenus = useRoleRowMenus(data, { isOffline, failed });
  const { tierRoles, rolesOpen } = view;

  return (
    <Screen header={header(tier.name, menuEntries(view.menu))}>
      <View style={rolesStyles.groups}>
        {view.lockedReason ? <ReadOnlyLine why={view.lockedReason} /> : null}
        <SavedField
          label={ROLES_PAGE_WORDS.name}
          value={tier.name}
          required
          maxLength={ROLE_TIER_NAME_MAX_LENGTH}
          disabled={isOffline}
          locked={view.lockedReason}
          onSave={(name) =>
            savedOrSaid(
              () => view.rename(name),
              ROLES_PAGE_WORDS.renameFailed(tier.name),
            )
          }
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
                  <Symbol
                    name={rolesOpen ? "expand" : "open"}
                    size="small"
                    tint={color.textFaint}
                  />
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
                  items={rowMenus.menuFor(role)}
                  onOpen={() =>
                    open(
                      settingsPageRoute(
                        { id: "roles" },
                        { view: "role", item: role.id },
                      ),
                    )
                  }
                />
              ))
            : null}
        </Group>
        <PermissionSwitches {...view.switches} />
      </View>
      <ConfirmDelete
        open={view.confirming}
        onClose={() => view.setConfirming(false)}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
      <ConfirmDelete
        open={rowMenus.deleting !== null}
        onClose={rowMenus.cancelDelete}
        words={rowMenus.confirmWords}
        onConfirm={rowMenus.remove}
      />
    </Screen>
  );
}
