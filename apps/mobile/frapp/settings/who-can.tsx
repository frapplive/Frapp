import { failureLine } from "@repo/hooks/error-copy";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  FEATURE_PAGE_WORDS,
  WHO_CAN_WORDS,
  permissionToggleFailed,
  useWhoCan,
  type WhoCanRow,
} from "@repo/hooks";
import { modulePermissions } from "@repo/hooks/module-settings";
import { WHO_CAN_FOOTNOTE, WHO_CAN_ROLES_FOOTNOTE } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { ViewOnly } from "@repo/ui/phone/locked";
import { PickerRow } from "@repo/ui/phone/picker-row";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Permissions on a feature page, on the phone (3F7, #7449; R12Phones): the
 * same rows and words as web's `apps/web/frapp/settings/who-can.tsx`, one
 * per permission of the tab's module showing who holds it, each opening
 * that permission as its own screen, its tiers as switches and the roles
 * set apart from their tier. The model is `useWhoCan` (`@repo/hooks`).
 */
function useWhoCanHere() {
  const onError = useCallback(
    (holder: { name: string }, error: unknown) =>
      errorToast({
        line: failureLine(error, permissionToggleFailed(holder)),
        track: "who-can: permission toggle failed",
      }),
    [],
  );
  return useWhoCan(onError);
}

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
      <SectionHeader title={FEATURE_PAGE_WORDS.sections.whoCan} />
      {whoCan.failed ? (
        <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />
      ) : (
        <Group>
          {rows.map((row) => (
            <Row
              key={row.permission}
              size="base"
              title={row.label}
              meta={row.value || undefined}
              metaComing={!row.value}
              trailing={<RowArrow />}
              onOpen={() => onOpen(row)}
            />
          ))}
        </Group>
      )}
      <GroupNote>{WHO_CAN_FOOTNOTE}</GroupNote>
    </View>
  );
}

/** One permission's screen, opened from its Permissions row. */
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
  const entry = moduleKey
    ? modulePermissions(moduleKey).find(
        (candidate) => candidate.permission === permission,
      )
    : undefined;
  const top = {
    bar: { backTo },
    header: <Header title={entry?.label ?? backTo} />,
  };
  if (!entry) return <Screen {...top}>{null}</Screen>;
  if (whoCan.failed) {
    return (
      <Screen {...top}>
        <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />
      </Screen>
    );
  }
  if (whoCan.loading) return <Screen {...top}>{null}</Screen>;
  const view = whoCan.viewOf(permission);
  return (
    <Screen {...top}>
      <AtInset style={styles.groups}>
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
          <GroupNote>{WHO_CAN_FOOTNOTE}</GroupNote>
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
                        size="small"
                        label={WHO_CAN_WORDS.takeAway(role.name)}
                        onPress={() => view.takeAway(role)}
                      />
                    ) : undefined
                  }
                />
              ))}
              {view.canEdit && view.addable.length > 0 ? (
                <PickerRow
                  size="base"
                  title={WHO_CAN_WORDS.addRole}
                  value={null}
                  options={view.addable.map((role) => ({
                    value: role.id,
                    label: role.name,
                  }))}
                  onChange={(id) => {
                    const role = view.addable.find((each) => each.id === id);
                    if (role) view.add(role);
                  }}
                />
              ) : null}
            </Group>
            <GroupNote>{WHO_CAN_ROLES_FOOTNOTE}</GroupNote>
          </View>
        ) : null}
      </AtInset>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  line: { ...text("label"), color: color.textMuted },
});
