import { StyleSheet, View } from "react-native";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { type TieredRole } from "@repo/hooks/role-tiers";
import {
  permissionSwitchRow,
  roleRowValue,
  type PermissionSwitchesProps,
  type RolesMenuItem,
} from "@repo/hooks/roles-view-model";
import { useIsPermissionHidden } from "@repo/hooks";
import { CONTROL_WORDS, roleColorOrNull } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { type MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast } from "@repo/ui/phone/toast";

/*
 * The pieces Settings › Roles and permissions' screens share on the phone
 * (3F5, #7447), mirroring web's `apps/web/frapp/settings/roles-parts.tsx`:
 * a role's row, and the switches a tier or an outside role is edited with. A
 * name saves through `SavedField` (`./saved-field`).
 */

/** "What failed. Why.", one toast line. */
export function failed(title: string, error: unknown): void {
  errorToast({
    line: failureLine(error, title),
    track: "roles-parts: title",
  });
}

/** Whether the phone can reach the server now. */
export function useOffline(): boolean {
  return useConnection().isOffline;
}

const MENU_ICONS = {
  moveUp: "arrowUp",
  moveDown: "arrowDown",
  delete: "delete",
} as const;

/**
 * A tier's or a role's ⋯ entries, each with its symbol. A role row's Move
 * to opens its places as its submenu, as web's does.
 */
export function menuEntries(items: readonly RolesMenuItem[]): MenuEntry[] {
  return items.flatMap((item): MenuEntry[] => {
    if (item === "separator") return [item];
    if (item.kind === "moveTo") {
      return [
        {
          label: item.label,
          track: "roles-parts: item label",
          icon: "tier",
          disabled: item.disabled,
          onSelect: () => undefined,
          submenu: item.choices.map((choice) => ({
            label: choice.label,
            track: "roles-parts: choice label",
            icon: "tier" as const,
            onSelect: choice.onSelect,
          })),
        },
      ];
    }
    const { kind, ...entry } = item;
    return [{ ...entry, icon: MENU_ICONS[kind] }];
  });
}

/**
 * A role's row, on the screen's tiers and a tier's Roles in this tier,
 * mirroring web's `RoleRow` (`apps/web/frapp/settings/roles-parts.tsx`):
 * its colour, its name and who holds it. A long press opens a menu for a role
 * the caller can change (Move up, Move down, Move to, Delete role;
 * `useRoleRowMenus`), whose actions the role's own page has too.
 */
export function RoleRow({
  data,
  role,
  items,
  onOpen,
}: {
  data: RolesPageData;
  role: TieredRole;
  items: readonly RolesMenuItem[];
  onOpen: () => void;
}) {
  return (
    <Row
      size="base"
      lead={<ColorDot hex={data.hues.get(role.id)} />}
      title={role.name}
      onOpen={onOpen}
      menu={menuEntries(items)}
      value={roleRowValue(data, role.id)}
    />
  );
}

/** A role's colour, as the dot before its name. */
export function ColorDot({ hex }: { hex: string | null | undefined }) {
  const paint = roleColorOrNull(hex);
  return (
    <View
      style={[styles.dot, paint ? { backgroundColor: paint } : styles.dotNone]}
    />
  );
}

/** A loading screen, in the loaded shape. */
export function ScreenSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Skeleton label={ROLES_PAGE_WORDS.title}>
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" size="compact" />
        ))}
      </Group>
    </Skeleton>
  );
}

/** The roles and tiers didn't load: what failed, and Try again. */
export function RolesLoadFailed({ data }: { data: RolesPageData }) {
  return (
    <ErrorCard
      title={ROLES_PAGE_WORDS.loadFailed}
      error={data.rolesQuery.error ?? data.tiersQuery.error}
      onRetry={() => {
        void data.rolesQuery.refetch();
        void data.tiersQuery.refetch();
      }}
    />
  );
}

/** A tier or a role an address named that isn't there; the header's back goes back. */
function GoneLine({ what }: { what: string }) {
  return (
    <EmptyLine
      line={`${ROLES_PAGE_WORDS.gone(what)}. ${ROLES_PAGE_WORDS.goneLine}`}
    />
  );
}

/**
 * A tier's or a role's screen that can't draw its thing yet, as web's
 * `ViewFallback`: the skeleton, what failed, or that it's gone.
 */
export function ScreenFallback({
  state,
  data,
  title,
  what,
}: {
  state: "loading" | "failed" | "gone" | "ready";
  data: RolesPageData;
  /** The page's title until the thing's own name is read. */
  title?: string;
  what: string;
}) {
  return (
    <Screen
      bar={{ backTo: ROLES_PAGE_WORDS.title }}
      header={<Header title={title} />}
    >
      {state === "loading" ? (
        <ScreenSkeleton />
      ) : state === "failed" ? (
        <RolesLoadFailed data={data} />
      ) : (
        <GoneLine what={what} />
      )}
    </Screen>
  );
}

/** Delete's question, as web's `ConfirmDelete`: Cancel, or the red answer. */
export function ConfirmDelete({
  open,
  onClose,
  words,
  onConfirm,
  unmet,
  pending = false,
  track,
}: {
  open: boolean;
  onClose: () => void;
  words: { title: string; body?: string; action: string };
  onConfirm: () => void;
  /** Holds the answer while it can't be done (offline), as web's. */
  unmet?: string | null;
  /** The answer is on its way: the question stays up until it lands. */
  pending?: boolean;
  /** What is asked, in the record, as web's. */
  track?: string;
}) {
  const close = () => {
    if (!pending) onClose();
  };
  return (
    <Dialog
      track={track ?? "roles-parts: words title"}
      open={open}
      title={words.title}
      line={words.body}
      onClose={close}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onPress={close}
          />
          <Button
            track={track ? `${track}, confirmed` : "roles-parts: words action"}
            label={words.action}
            variant="danger"
            pending={pending}
            unmet={unmet}
            onPress={onConfirm}
          />
        </>
      }
    />
  );
}

/**
 * One switch per permission, grouped by place in the app, as web's
 * `PermissionSwitches`. A switch the viewer can't change is a fact, "On" or
 * "Off" with a lock whose word says why (Paul, 2026-12-14), never greyed.
 */
export function PermissionSwitches(props: PermissionSwitchesProps) {
  const { holderName, extra, onToggle } = props;
  const isHidden = useIsPermissionHidden();
  const groups = permissionGroups(extra, isHidden);
  return (
    <>
      {groups.map((group) => (
        <View key={group.label}>
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((row) => {
              const { on, locked, disabled } = permissionSwitchRow(
                props,
                row.permission,
              );
              return (
                <Row
                  key={row.permission}
                  size="compact"
                  title={row.label}
                  trailing={
                    <Switch
                      track="roles-parts: row label"
                      label={`${row.label} for ${holderName}`}
                      checked={on}
                      locked={locked}
                      disabled={disabled}
                      onCheckedChange={() => onToggle(row.permission, on)}
                    />
                  }
                />
              );
            })}
          </Group>
        </View>
      ))}
    </>
  );
}

export const rolesStyles = StyleSheet.create({
  groups: { gap: space[4] },
});

const styles = StyleSheet.create({
  dot: { width: size.dot, height: size.dot, borderRadius: size.dot },
  dotNone: { borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
});
