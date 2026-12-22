import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useRouter } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { hsvToHex, type Hsv } from "@repo/color";
import {
  useActiveChapterId,
  useChapterRoleColors,
  useIsPermissionHidden,
} from "@repo/hooks";
import { memberLabel } from "@repo/hooks/display-names";
import { parseChapterRoles } from "@repo/hooks/chapter-roles";
import {
  holderTakeable,
  MEMBER_ROLES_WORDS,
  ROLE_HOLDER_WORDS,
  useTakeRole,
} from "@repo/hooks/member-roles";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  mayGrant,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import {
  ROLE_CHANNELS_WORDS,
  useRoleChannels,
} from "@repo/hooks/role-channels";
import { rolesViewState } from "@repo/hooks/roles-view-model";
import {
  roleTierChoices,
  useRoleColorPicker,
  useRoleOverrides,
  useRoleOwnSwitches,
  useRoleView,
} from "@repo/hooks/use-role-view";
import {
  ROLE_COLOR_HUE_STOPS,
  ROLE_COLOR_PICKER_COPY,
  ROLE_NAME_MAX_LENGTH,
  ROLE_PREVIEW_WORDS,
  LOCKED_WORDS,
  isActiveRole,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";
import { HOME_PATH, settingsPageRoute } from "../shell/places";
import { color, radius, scrollbar, size, space, text } from "../theme";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { LockMark, LockedValue, ViewOnly } from "../ui/locked";
import { MenuSheet } from "../ui/menu";
import { Picker, PickerPill } from "../ui/picker";
import { useAccent } from "../ui/provider";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { Sheet } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { tellAs, toast } from "../ui/toast";
import {
  ColorDot,
  ConfirmDelete,
  PermissionSwitches,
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
 * A role, opened, on the phone (3F5, #7447; `view=role&item=<id>`): the
 * same rows in the same order and words as web's `RoleView`
 * (`apps/web/frapp/settings/roles-role.tsx`): Name, then Tier, Color,
 * Members and Can be @mentioned, each saved the moment it changes, then
 * the channels it sees (#5764), then its permissions, each with On or Off and a sheet of three answers (the
 * same as the tier, On, Off). One set apart from its tier wears the
 * chapter's colour on its value and says "Set for this role". View as
 * <role> sits where web's does, and the phone's preview runs as web's
 * (`lib/role-preview-store.ts`, the bar in `frapp/shell/role-preview-bar.tsx`).
 */
export function RoleScreen({ roleId }: { roleId: string | undefined }) {
  const data = useRolesPageData();
  const role = data.roles.find((candidate) => candidate.id === roleId) ?? null;
  const state = rolesViewState(data, "roles", role !== null);
  if (state !== "ready" || !role) {
    return (
      <ScreenFallback
        state={state}
        data={data}
        header={
          <Header lead="back" backTo={ROLES_PAGE_WORDS.title} thing="role" />
        }
        what="role"
      />
    );
  }
  return <RoleBody key={role.id} data={data} role={role} />;
}

function RoleBody({ data, role }: { data: RolesPageData; role: TieredRole }) {
  const { reach, words } = data;
  const isOffline = useOffline();
  const router = useRouter();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: () => router.back(),
  });
  const { everyone, lockedReason, writable, names, membersOpen } = view;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={ROLES_PAGE_WORDS.title}
          title={role.name}
          more={menuEntries(view.menu)}
        />
      }
    >
      <View style={rolesStyles.groups}>
        {everyone ? (
          <GroupNote>{ROLES_PAGE_WORDS.everyoneLine}</GroupNote>
        ) : null}
        {lockedReason ? <ReadOnlyLine why={lockedReason} /> : null}
        <SavedField
          label={ROLES_PAGE_WORDS.name}
          value={role.name}
          required
          maxLength={ROLE_NAME_MAX_LENGTH}
          disabled={isOffline || everyone}
          locked={lockedReason}
          onSave={(name) =>
            savedOrSaid(() => view.rename(name), view.renameFailed)
          }
        />
        <Group>
          <Row
            size="compact"
            title={words.Singular}
            trailing={
              <TierPicker
                data={data}
                role={role}
                disabled={isOffline || everyone || isActiveRole(role)}
                locked={lockedReason}
                onPick={(tierId) => view.saveQuietly({ tier_id: tierId })}
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.color}
            trailing={
              <ColorPicker
                value={roleColorOrNull(role.color)}
                disabled={isOffline || view.saving}
                locked={lockedReason}
                onPick={(next) => view.saveQuietly({ color: next })}
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.members}
            onOpen={
              names.length > 0
                ? () => view.setMembersOpen(!membersOpen)
                : undefined
            }
            trailing={
              <>
                <RowValue>{roleHoldersValue(view.count, names)}</RowValue>
                {names.length > 0 ? (
                  <Symbol
                    name={membersOpen ? "expand" : "open"}
                    size="small"
                    tint={color.textFaint}
                  />
                ) : null}
              </>
            }
          />
          {membersOpen ? (
            <Holders
              data={data}
              role={role}
              names={names}
              writable={writable}
            />
          ) : null}
          <Row
            size="compact"
            title={view.mentionWords}
            trailing={
              <Switch
                track="roles-role: mention words"
                label={view.mentionWords}
                checked={role.mentionable}
                disabled={isOffline || view.saving}
                locked={lockedReason}
                onCheckedChange={(on) => view.saveQuietly({ mentionable: on })}
              />
            }
          />
          {role.system_key ? null : (
            <Row
              size="compact"
              title={ROLES_PAGE_WORDS.nonChapterBusiness}
              meta={view.pickableMeta}
              trailing={
                <Switch
                  label={ROLES_PAGE_WORDS.nonChapterBusiness}
                  checked={role.self_assignable}
                  disabled={view.pickableDisabled}
                  locked={lockedReason}
                  onCheckedChange={(on) =>
                    view.saveQuietly({ self_assignable: on })
                  }
                />
              }
            />
          )}
        </Group>
        {everyone ? null : (
          <RoleChannels
            role={role}
            permissions={reach.held}
            isOffline={isOffline}
            wildcard={view.wildcard}
            lockedReason={lockedReason}
          />
        )}
        {view.viewAs ? (
          <ViewAsRow role={role} permissions={view.viewAs} />
        ) : null}
        {view.tier && !view.wildcard ? (
          <OverrideList
            role={role}
            tier={view.tier}
            reachHolds={(permission) => mayGrant(reach, permission)}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        ) : (
          <OwnSwitches
            data={data}
            role={role}
            wildcard={view.wildcard}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        )}
      </View>
      <ConfirmDelete
        open={view.confirming}
        onClose={() => view.setConfirming(false)}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
    </Screen>
  );
}

/**
 * Who holds the role, A to Z, under its Members row. Someone who may change
 * the role gets a Remove on each row that takes it from that member at once
 * (`PATCH /v1/members/{id}/roles`, which checks their rank again and says
 * why it refuses); giving it back undoes it, so nothing asks first.
 */
function Holders({
  data,
  role,
  names,
  writable,
}: {
  data: RolesPageData;
  role: TieredRole;
  names: readonly string[];
  /** The viewer may change this role (`useRoleView`). */
  writable: boolean;
}) {
  const takeRole = useTakeRole();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const holders = (data.membersQuery.data ?? [])
    .filter((member) => member.role_ids?.includes(role.id))
    .map((member) => ({
      member,
      name: memberLabel(member.display_name, member.user_id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (holders.length === 0) {
    return names.map((name, index) => (
      <Row key={`${name}-${index}`} size="compact" title={name} />
    ));
  }
  const take = (member: (typeof holders)[number]["member"], name: string) => {
    if (pending.has(member.id)) return;
    const id = member.id;
    setPending((prev) => new Set(prev).add(id));
    // From a fresh read of their roles, as web's holder rows take it.
    takeRole
      .take({
        memberId: id,
        userId: member.user_id,
        roleId: role.id,
        roles: parseChapterRoles(data.rolesQuery.data),
      })
      .then(
        () =>
          toast({
            line: ROLE_HOLDER_WORDS.removed(name, role.name),
            track: "roles-role: removed",
          }),
        (error: unknown) => failed(MEMBER_ROLES_WORDS.failed, error),
      )
      .finally(() =>
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        }),
      );
  };
  return holders.map(({ member, name }) => (
    <Row
      key={member.id}
      size="compact"
      title={name}
      trailing={
        holderTakeable({
          writable,
          canManage: data.canManage,
          reach: data.reach,
          role,
          roles: data.roles,
          tiers: data.tiers,
          member,
        }) ? (
          <IconButton
            track="roles-role: remove"
            size="small"
            symbol="close"
            label={ROLE_HOLDER_WORDS.remove(name, role.name)}
            onPress={() => take(member, name)}
          />
        ) : undefined
      }
    />
  ));
}

/**
 * Channels (#5764), as web's `RoleChannels`: the channels whose who can see
 * names this role, each with Remove, and Add a channel in the header,
 * offering only channels that already have a list (`useRoleChannels`). A
 * channel whose list is this role alone shows the lock instead of Remove;
 * one it sees through its tier is a fact. Without `channels:manage`, or on a
 * role locked to the viewer, the rows are facts under View only; the
 * President's role reads "Every channel".
 */
function RoleChannels({
  role,
  permissions,
  isOffline,
  wildcard,
  lockedReason,
}: {
  role: TieredRole;
  permissions: Iterable<string>;
  isOffline: boolean;
  /** The President's role reads every channel: one fact, no list. */
  wildcard: boolean;
  /** The page's lock on this role: its channels are facts too. */
  lockedReason: string | null;
}) {
  const channels = useRoleChannels(role, {
    permissions,
    isOffline,
    tell: tellAs("roles-role: line"),
    failed,
    wildcard,
    lockedReason,
  });
  if (!channels.loaded) return null;
  const { rows, choices, canManage, writable, pending } = channels;
  return (
    <View>
      <SectionHeader
        title={ROLE_CHANNELS_WORDS.title}
        action={
          wildcard ? undefined : !canManage ? (
            <ViewOnly why={channels.viewOnlyWhy} />
          ) : choices.length > 0 ? (
            <Picker<string>
              size="small"
              value={null}
              placeholder={ROLE_CHANNELS_WORDS.add}
              label={ROLE_CHANNELS_WORDS.addLabel(role.name)}
              options={choices}
              disabled={!writable}
              onChange={(id) => void channels.add(id)}
            />
          ) : undefined
        }
      />
      <Group>
        {wildcard ? (
          <EmptyLine line={ROLE_CHANNELS_WORDS.everyChannel} />
        ) : rows.length === 0 ? (
          <EmptyLine line={channels.none} />
        ) : (
          rows.map((row) => (
            <Row
              key={row.id}
              size="compact"
              lead={
                <Symbol name="channel" size="small" tint={color.textFaint} />
              }
              title={row.name}
              meta={
                row.throughTier ? ROLE_CHANNELS_WORDS.throughTier : undefined
              }
              trailing={
                !canManage || row.throughTier ? undefined : row.onlyOne ? (
                  <LockMark why={ROLE_CHANNELS_WORDS.onlyOne} />
                ) : writable && !pending.has(row.id) ? (
                  <IconButton
                    track="roles-role: remove"
                    size="small"
                    symbol="close"
                    label={ROLE_CHANNELS_WORDS.remove(row.name, role.name)}
                    onPress={() => void channels.remove(row.id)}
                  />
                ) : undefined
              }
            />
          ))
        )}
      </Group>
    </View>
  );
}

/** The role's tier, as web's `TierPicker` (`roleTierChoices`). */
function TierPicker({
  data,
  role,
  disabled,
  locked,
  onPick,
}: {
  data: RolesPageData;
  role: TieredRole;
  disabled: boolean;
  /** The viewer's role can't change it: the tier as a fact, with a lock. */
  locked: string | null;
  onPick: (tierId: string | null) => void;
}) {
  const choices = roleTierChoices(data, role);
  if (locked) {
    return (
      <LockedValue why={locked}>
        {choices.options.find((option) => option.value === choices.value)
          ?.label ?? LOCKED_WORDS.notSet}
      </LockedValue>
    );
  }
  return (
    <Picker<string>
      size="small"
      label={data.words.Singular}
      value={choices.value}
      options={choices.options}
      disabled={disabled || choices.options.length < 2}
      onChange={(next) => onPick(choices.tierIdOf(next))}
    />
  );
}

/**
 * View as <role>, as web's: starts the preview with Exit coming back to
 * this role's screen, then goes down to Chat, where every member lands.
 */
function ViewAsRow({
  role,
  permissions,
}: {
  role: TieredRole;
  permissions: readonly string[];
}) {
  const router = useRouter();
  const chapterId = useActiveChapterId();
  return (
    <Group>
      <Row
        size="compact"
        lead={<Symbol name="viewAs" size="small" tint={color.textMuted} />}
        title={ROLE_PREVIEW_WORDS.viewAs(role.name)}
        meta={ROLE_PREVIEW_WORDS.viewAsLine}
        onOpen={() => {
          if (!chapterId) return;
          rolePreviewStore.start({
            chapterId,
            roleId: role.id,
            roleName: role.name,
            permissions,
            returnTo: settingsPageRoute(
              { id: "roles" },
              { view: "role", item: role.id },
            ),
          });
          router.dismissTo(HOME_PATH);
        }}
      />
    </Group>
  );
}

/**
 * Color, as web's: No color and Custom, the thirty swatches, the chapter's
 * own. A swatch applies on the tap and closes the sheet; Custom applies
 * once, when the sheet closes, however many drags it took
 * (`useRoleColorPicker`).
 */
function ColorPicker({
  value,
  disabled,
  locked,
  onPick,
}: {
  value: string | null;
  disabled: boolean;
  /** The viewer's role can't change it: the color as a fact, with a lock. */
  locked: string | null;
  onPick: (next: string | null) => void;
}) {
  const picker = useRoleColorPicker(value, onPick, useChapterRoleColors());
  const { open, setOpen, swatches, pick, same, shown, custom } = picker;
  if (locked) {
    return (
      <View style={styles.lockedHue}>
        <ColorDot hex={value} />
        <LockedValue why={locked}>{roleColorLabel(value)}</LockedValue>
      </View>
    );
  }
  return (
    <>
      <PickerPill
        size="small"
        label={ROLES_PAGE_WORDS.color}
        shown={roleColorLabel(value)}
        lead={<ColorDot hex={value} />}
        held={open}
        disabled={disabled}
        onPress={() => setOpen(true)}
      />
      <Sheet
        scrolls={false}
        open={open}
        onClose={() => setOpen(false)}
        title={ROLES_PAGE_WORDS.color}
      >
        <ScrollView
          indicatorStyle={scrollbar.indicatorOnPhone}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.colors}
        >
          <Group>
            <Row
              size="compact"
              lead={
                <Symbol
                  name="unavailable"
                  size="small"
                  tint={color.textMuted}
                />
              }
              title={ROLE_COLOR_PICKER_COPY.none}
              current={shown === null}
              onOpen={() => pick(null)}
            />
            <Row
              size="compact"
              lead={
                picker.customPressed ? (
                  <ColorDot hex={shown} />
                ) : (
                  <Symbol
                    name="customTint"
                    size="small"
                    tint={color.textMuted}
                  />
                )
              }
              title={ROLE_COLOR_PICKER_COPY.custom}
              current={picker.customPressed}
              trailing={
                <Symbol
                  name={custom.open ? "expand" : "open"}
                  size="small"
                  tint={color.textFaint}
                />
              }
              onOpen={custom.toggle}
            />
          </Group>
          {custom.open ? <CustomColor custom={custom} /> : null}
          <View style={styles.grid} accessibilityRole="radiogroup">
            {swatches.map((swatch) => (
              <Pressable
                key={swatch.hex}
                accessibilityRole="radio"
                accessibilityLabel={swatch.label}
                accessibilityState={{ checked: same(swatch.hex) }}
                onPress={() => pick(swatch.hex)}
                style={[
                  styles.swatch,
                  { backgroundColor: swatch.hex },
                  same(swatch.hex) && styles.swatchHeld,
                ]}
              />
            ))}
          </View>
        </ScrollView>
      </Sheet>
    </>
  );
}

type CustomState = ReturnType<typeof useRoleColorPicker>["custom"];

/**
 * A square's or a bar's thumb, in the colour it sits on, centred on its
 * point: a box of no size at the point, holding the thumb in its middle.
 */
function Thumb({
  hex,
  at,
}: {
  hex: string;
  /** The point; a bar's thumb spans its height (`top` and `bottom` 0). */
  at: { left: number; top: number; bottom?: number; height?: number };
}) {
  return (
    <View pointerEvents="none" style={[styles.thumbAt, at]}>
      <View style={[styles.thumb, { backgroundColor: hex }]} />
    </View>
  );
}

/** The square's two ends: no saturation at full brightness, and no brightness. */
const SQUARE_LIGHT = hsvToHex({ h: 0, s: 0, v: 1 });
const SQUARE_DARK = hsvToHex({ h: 0, s: 0, v: 0 });
/** The square's shape, as web's (`fr:aspect-3/2`). */
const SQUARE_ASPECT = 3 / 2;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Custom on the phone, as web's: the square and the bar follow a finger,
 * and the hex field takes its text on Done or on leaving it. The line under
 * the field says when the colour was made lighter or moved off red or gold.
 */
function CustomColor({ custom }: { custom: CustomState }) {
  const { hsv, move } = custom;
  const [width, setWidth] = useState(0);
  const height = width / SQUARE_ASPECT;
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const percent = (n: number) => Math.round(n * 100);
  const onLayout = (event: LayoutChangeEvent) =>
    setWidth(event.nativeEvent.layout.width);
  const squareAt = (x: number, y: number): Hsv => ({
    ...hsv,
    s: clamp(x / Math.max(width, 1)),
    v: 1 - clamp(y / Math.max(height, 1)),
  });
  const hueAt = (x: number): Hsv => ({
    ...hsv,
    h: Math.min(clamp(x / Math.max(width, 1)) * 360, 359),
  });
  // JS-thread callbacks: the colour is React state. `minDistance(0)` takes
  // a tap as well as a drag.
  const squarePan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((event) => move(squareAt(event.x, event.y)))
    .onUpdate((event) => move(squareAt(event.x, event.y)));
  const huePan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((event) => move(hueAt(event.x)))
    .onUpdate((event) => move(hueAt(event.x)));
  const step = (change: Partial<Hsv>) => move({ ...hsv, ...change });
  // Where the thumbs sit: saturation across and brightness up the square,
  // the hue along the bar.
  const squareX = hsv.s * width;
  const squareY = (1 - hsv.v) * height;
  const hueX = (hsv.h / 360) * width;

  return (
    <View style={styles.custom} onLayout={onLayout}>
      <GestureDetector gesture={squarePan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={ROLE_COLOR_PICKER_COPY.square}
          accessibilityValue={{
            text: `Saturation ${percent(hsv.s)}%, brightness ${percent(hsv.v)}%`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) =>
            step({
              v: clamp(
                hsv.v +
                  (event.nativeEvent.actionName === "increment" ? 0.1 : -0.1),
              ),
            })
          }
          style={styles.square}
        >
          {width > 0 ? (
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id="sat" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={SQUARE_LIGHT} />
                  <Stop offset="1" stopColor={pure} />
                </LinearGradient>
                <LinearGradient id="val" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={SQUARE_DARK} stopOpacity="0" />
                  <Stop offset="1" stopColor={SQUARE_DARK} stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect width={width} height={height} fill="url(#sat)" />
              <Rect width={width} height={height} fill="url(#val)" />
            </Svg>
          ) : null}
          <Thumb
            hex={hsvToHex(hsv)}
            at={{ left: squareX, top: squareY, height: 0 }}
          />
        </View>
      </GestureDetector>
      <GestureDetector gesture={huePan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={ROLE_COLOR_PICKER_COPY.hue}
          accessibilityValue={{ text: `${Math.round(hsv.h)} degrees` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) =>
            step({
              h:
                (hsv.h +
                  (event.nativeEvent.actionName === "increment" ? 10 : -10) +
                  360) %
                360,
            })
          }
          style={styles.hueTouch}
        >
          {width > 0 ? (
            <Svg width={width} height={space[3]}>
              <Defs>
                <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
                  {ROLE_COLOR_HUE_STOPS.map((h) => (
                    <Stop
                      key={h}
                      offset={String(h / 360)}
                      stopColor={hsvToHex({ h, s: 1, v: 1 })}
                    />
                  ))}
                </LinearGradient>
              </Defs>
              <Rect
                width={width}
                height={space[3]}
                rx={space[3] / 2}
                fill="url(#hue)"
              />
            </Svg>
          ) : null}
          <Thumb hex={pure} at={{ left: hueX, top: 0, bottom: 0 }} />
        </View>
      </GestureDetector>
      <Field
        label={ROLE_COLOR_PICKER_COPY.hex}
        error={custom.hexInvalid ? custom.note : null}
      >
        <TextField
          value={custom.hexText}
          onChangeText={custom.setHexText}
          onSubmitEditing={custom.commitHex}
          onBlur={custom.commitHex}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
        />
      </Field>
      {!custom.hexInvalid && custom.note ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {custom.note}
        </Text>
      ) : null}
    </View>
  );
}

/** A role in a tier, set apart where it needs to be, as web's `OverrideList`. */
function OverrideList({
  role,
  tier,
  reachHolds,
  lockedReason,
  disabled,
}: {
  role: TieredRole;
  tier: TierRow;
  reachHolds: (permission: string) => boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const accent = useAccent();
  const [asking, setAsking] = useState<{
    permission: string;
    label: string;
  } | null>(null);
  const { groups, rowOf, pending, pick } = useRoleOverrides(role, tier, {
    reachHolds,
    isHidden: useIsPermissionHidden(),
    lockedReason,
    failed,
  });
  const askingRow = asking ? rowOf(asking.permission) : null;
  return (
    <>
      {groups.map((group) => (
        <View key={group.label}>
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((entry) => {
              const row = rowOf(entry.permission);
              const meta: string[] = [];
              if (row.setApart) meta.push(ROLES_PAGE_WORDS.setForRole);
              if (row.onRefused) meta.push(ROLES_PAGE_WORDS.lockedOwn);
              return (
                <Row
                  key={entry.permission}
                  size="compact"
                  title={entry.label}
                  meta={meta.length > 0 ? meta.join(" · ") : undefined}
                  trailing={
                    lockedReason ? (
                      <LockedValue why={lockedReason}>{row.shown}</LockedValue>
                    ) : (
                      <PickerPill
                        size="small"
                        label={`${entry.label} for ${role.name}`}
                        shown={row.shown}
                        lead={
                          row.setApart ? (
                            <View
                              style={[
                                styles.mark,
                                { backgroundColor: accent.text },
                              ]}
                            />
                          ) : undefined
                        }
                        held={asking?.permission === entry.permission}
                        disabled={disabled || pending === entry.permission}
                        onPress={() =>
                          setAsking({
                            permission: entry.permission,
                            label: entry.label,
                          })
                        }
                      />
                    )
                  }
                />
              );
            })}
          </Group>
        </View>
      ))}
      <MenuSheet
        track="roles-role: asking label"
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking?.label}
        label={asking?.label ?? ROLES_PAGE_WORDS.permissions}
        entries={(askingRow?.options ?? []).map((option) => ({
          label: option.label,
          track: "roles-role: option label",
          detail: "detail" in option ? option.detail : undefined,
          icon:
            option.value === "tier" ? ("people" as const) : ("check" as const),
          checked: askingRow?.choice === option.value,
          onSelect: () => {
            if (asking && askingRow?.choice !== option.value) {
              pick(asking.permission, option.value);
            }
          },
        }))}
      />
    </>
  );
}

/** A role with no tier to follow: one switch per permission, as web's. */
function OwnSwitches({
  data,
  role,
  wildcard,
  lockedReason,
  disabled,
}: {
  data: RolesPageData;
  role: TieredRole;
  wildcard: boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  return (
    <PermissionSwitches
      {...useRoleOwnSwitches(data, role, {
        wildcard,
        lockedReason,
        disabled,
        failed,
      })}
    />
  );
}

const styles = StyleSheet.create({
  lockedHue: { flexDirection: "row", alignItems: "center", gap: space[2] },
  colors: { gap: space[4] },
  custom: { gap: space[3] },
  square: {
    width: "100%",
    aspectRatio: SQUARE_ASPECT,
    // The thumb sits over the edge at the ends, as web's does.
    overflow: "visible",
  },
  hueTouch: { height: size.touch, justifyContent: "center" },
  thumbAt: {
    position: "absolute",
    width: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  thumb: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.text,
  },
  note: { ...text("small"), color: color.textMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  swatch: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: size.controlLarge,
  },
  swatchHeld: { borderWidth: 2, borderColor: color.text },
  mark: { width: size.dot, height: size.dot, borderRadius: size.dot },
});
