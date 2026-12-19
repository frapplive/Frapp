import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  WHO_CAN_WORDS,
  permissionToggleFailed,
  useWhoCan,
  type WhoCanRow,
} from "@repo/hooks";
import { modulePermissions } from "@repo/hooks/module-settings";
import { WHO_CAN_FOOTNOTE, WHO_CAN_ROLES_FOOTNOTE } from "@repo/validation";
import { color, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { ViewOnly } from "../ui/locked";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * Who can on a feature page, on the phone (3F7, #7449; R12Phones): the
 * same rows and words as web's `apps/web/frapp/settings/who-can.tsx`, one
 * per permission of the tab's module showing who holds it, each opening
 * that permission as its own screen, its tiers as switches and the roles
 * set apart from their tier. The model is `useWhoCan` (`@repo/hooks`).
 */
function useWhoCanHere() {
  const onError = useCallback(
    (holder: { name: string }) =>
      toast({
        line: permissionToggleFailed(holder),
        track: "who-can: permission toggle failed",
      }),
    [],
  );
  return useWhoCan(onError);
}

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

export function WhoCanGroup({
  moduleKey,
  onOpen,
}: {
  moduleKey: string;
  onOpen: (row: WhoCanRow) => void;
}) {
  const whoCan = useWhoCanHere();
  const rows = whoCan.rowsFor(moduleKey);
  if (rows.length === 0) return null;
  return (
    <View>
      <SectionHeader title={WHO_CAN_WORDS.heading} />
      {whoCan.failed ? (
        <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />
      ) : (
        <Group>
          {rows.map((row) => (
            <Row
              key={row.permission}
              size="base"
              title={row.label}
              meta={row.value}
              trailing={opens}
              onOpen={() => onOpen(row)}
            />
          ))}
        </Group>
      )}
      <Text style={styles.footnote}>{WHO_CAN_FOOTNOTE}</Text>
    </View>
  );
}

/** One permission's screen, opened from its Who can row. */
export function PermissionScreen({
  moduleKey,
  permission,
  backTo,
}: {
  moduleKey: string | undefined;
  permission: string;
  /** The feature page's title, which back returns to. */
  backTo: string;
}) {
  const whoCan = useWhoCanHere();
  const [adding, setAdding] = useState(false);
  const entry = moduleKey
    ? modulePermissions(moduleKey).find(
        (candidate) => candidate.permission === permission,
      )
    : undefined;
  const header = (
    <Header lead="back" backTo={backTo} title={entry?.label ?? backTo} />
  );
  if (!entry) return <Screen header={header}>{null}</Screen>;
  if (whoCan.failed) {
    return (
      <Screen header={header}>
        <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />
      </Screen>
    );
  }
  if (whoCan.loading) return <Screen header={header}>{null}</Screen>;
  const view = whoCan.viewOf(permission);
  return (
    <Screen header={header}>
      <View style={styles.groups}>
        <Text style={styles.line}>{entry.description}</Text>
        <View>
          <SectionHeader
            title={view.tierHeading}
            action={
              view.canEdit ? undefined : (
                <ViewOnly why={WHO_CAN_WORDS.cantChange} />
              )
            }
          />
          <Group>
            {view.tiers.map(({ tier, held, reason, pending }) => (
              <Row
                key={tier.id}
                title={tier.name}
                trailing={
                  <Switch
                    track="who-can: tier name"
                    label={tier.name}
                    checked={held}
                    locked={view.canEdit ? reason : true}
                    disabled={pending}
                    onCheckedChange={() => view.setTier(tier, held)}
                  />
                }
              />
            ))}
          </Group>
          <Text style={styles.footnote}>{WHO_CAN_FOOTNOTE}</Text>
        </View>
        {view.rolesApart.length > 0 ||
        (view.canEdit && view.addable.length > 0) ? (
          <View>
            <SectionHeader title={WHO_CAN_WORDS.rolesApart} />
            <Group>
              {view.rolesApart.map(({ role, kept, removable, pending }) => (
                <Row
                  key={role.id}
                  size={kept ? "large" : "base"}
                  title={role.name}
                  meta={kept ? view.keptNote : undefined}
                  trailing={
                    removable && !pending ? (
                      <IconButton
                        track="who-can: take away"
                        symbol="close"
                        size="base"
                        label={WHO_CAN_WORDS.takeAway(role.name)}
                        onPress={() => view.takeAway(role)}
                      />
                    ) : undefined
                  }
                />
              ))}
              {view.canEdit && view.addable.length > 0 ? (
                <Row
                  size="base"
                  title={WHO_CAN_WORDS.addRole}
                  trailing={opens}
                  onOpen={() => setAdding(true)}
                />
              ) : null}
            </Group>
            <Text style={styles.footnote}>{WHO_CAN_ROLES_FOOTNOTE}</Text>
          </View>
        ) : null}
      </View>
      <MenuSheet
        open={adding}
        onClose={() => setAdding(false)}
        title={WHO_CAN_WORDS.addRole}
        label={WHO_CAN_WORDS.addRole}
        entries={view.addable.map((role) => ({
          label: role.name,
          track: "who-can: role name",
          icon: "people" as const,
          onSelect: () => view.add(role),
        }))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  line: { ...text("label"), color: color.textMuted },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
