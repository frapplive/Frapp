import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { useIsPermissionHidden } from "@repo/hooks";
import { CONTROL_WORDS, roleColorOrNull } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/*
 * The pieces Settings › Roles and permissions' screens share on the phone
 * (3F5, #7447), mirroring web's `apps/web/frapp/settings/roles-parts.tsx`:
 * the name field that saves on leaving it, the name dialog Add role and Add
 * a tier open, and the switches a tier or an outside role is edited with.
 */

/** "What failed. Why.", one toast line. */
export function failed(title: string, error: unknown): void {
  toast({ line: `${title}. ${errorCopy(error)}` });
}

/** Whether the phone can reach the server now. */
export function useOffline(): boolean {
  return useConnection().isOffline;
}

export const opens = (
  <Symbol name="open" size="small" tint={color.textFaint} />
);

/** A row's value, quiet before its chevron. */
export function RowValue({ children }: { children: ReactNode }) {
  return (
    <Text numberOfLines={1} style={styles.value}>
      {children}
    </Text>
  );
}

/** A row's value, then its chevron. */
export function RoleValueTrailing({ value }: { value: string }) {
  return (
    <>
      {value ? <RowValue>{value}</RowValue> : null}
      {opens}
    </>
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

/** One muted line under a group, or above a screen that can't change. */
export function Footnote({ children }: { children: ReactNode }) {
  return <Text style={styles.footnote}>{children}</Text>;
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
export function GoneLine({ what }: { what: string }) {
  return (
    <EmptyLine
      line={`${ROLES_PAGE_WORDS.gone(what)}. ${ROLES_PAGE_WORDS.goneLine}`}
    />
  );
}

/**
 * A name that saves on its own, as web's: on Done or on leaving the field,
 * with a quiet "Saved"; a blank name or a failed save puts the old one back.
 */
export function NameField({
  value,
  maxLength,
  disabled,
  onSave,
}: {
  value: string;
  maxLength: number;
  disabled: boolean;
  onSave: (name: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  const [saved, setSaved] = useState(false);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => {
    const name = draft.trim();
    if (!name || name === value) {
      setDraft(value);
      return;
    }
    setSaved(false);
    onSave(name).then(
      () => setSaved(true),
      () => setDraft(value),
    );
  };
  return (
    <View>
      <Field label={ROLES_PAGE_WORDS.name}>
        <TextField
          value={draft}
          maxLength={maxLength}
          disabled={disabled}
          returnKeyType="done"
          onChangeText={(next) => {
            setSaved(false);
            setDraft(next);
          }}
          onEndEditing={commit}
        />
      </Field>
      <Text accessibilityLiveRegion="polite" style={styles.saved}>
        {saved ? ROLES_PAGE_WORDS.saved : ""}
      </Text>
    </View>
  );
}

/** Add role and Add a tier, as web's: one field, Add greyed until named. */
export function NameDialog({
  open,
  onClose,
  title,
  placeholder,
  maxLength,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  placeholder: string;
  maxLength: number;
  onAdd: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const close = () => {
    setName("");
    onClose();
  };
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    setPending(true);
    void onAdd(trimmed).then((ok) => {
      setPending(false);
      if (ok) close();
    });
  };
  return (
    <Dialog
      open={open}
      title={title}
      onClose={close}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            size="base"
            onPress={close}
          />
          <Button
            label={ROLES_PAGE_WORDS.add}
            variant="main"
            size="base"
            pending={pending}
            unmet={name.trim() ? null : ROLES_PAGE_WORDS.needsName}
            onPress={submit}
          />
        </>
      }
    >
      <Field label={ROLES_PAGE_WORDS.name}>
        <TextField
          size="base"
          autoFocus
          value={name}
          maxLength={maxLength}
          placeholder={placeholder}
          returnKeyType="done"
          onChangeText={setName}
          onSubmitEditing={submit}
        />
      </Field>
    </Dialog>
  );
}

/**
 * One switch per permission, grouped by place in the app, as web's
 * `PermissionSwitches`: a switch the viewer can't change is greyed and its
 * row says why.
 */
export function PermissionSwitches({
  holderName,
  extra,
  isOn,
  onToggle,
  lockedReason,
  rowLockedReason,
  pendingPermission,
  disabled,
}: {
  holderName: string;
  extra: readonly string[];
  isOn: (permission: string) => boolean;
  onToggle: (permission: string, on: boolean) => void;
  lockedReason: string | null;
  rowLockedReason: (permission: string, on: boolean) => string | null;
  pendingPermission: string | null;
  disabled: boolean;
}) {
  const isHidden = useIsPermissionHidden();
  const groups = permissionGroups(extra, isHidden);
  return (
    <>
      {groups.map((group) => (
        <View key={group.label}>
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((row) => {
              const on = isOn(row.permission);
              const reason = lockedReason
                ? null
                : rowLockedReason(row.permission, on);
              return (
                <Row
                  key={row.permission}
                  size="compact"
                  title={row.label}
                  meta={
                    reason
                      ? `${ROLES_PAGE_WORDS.locked} · ${reason}`
                      : undefined
                  }
                  trailing={
                    <Switch
                      label={`${row.label} for ${holderName}`}
                      checked={on}
                      disabled={
                        disabled ||
                        Boolean(lockedReason) ||
                        reason !== null ||
                        pendingPermission === row.permission
                      }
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
  value: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  dot: { width: size.dot, height: size.dot, borderRadius: size.dot },
  dotNone: { borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
  saved: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
