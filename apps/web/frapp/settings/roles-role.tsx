"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { hsvToHex, type Hsv } from "@repo/color";
import {
  memberLabel,
  settingsPageById,
  settingsPagePath,
  useChapterRoleColors,
  useIsPermissionHidden,
} from "@repo/hooks";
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
  type OverrideChoice,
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
  CONTROL_WORDS,
  ROLE_COLOR_HUE_STOPS,
  ROLE_COLOR_PICKER_COPY,
  ROLE_NAME_MAX_LENGTH,
  ROLE_PREVIEW_WORDS,
  LOCKED_WORDS,
  isActiveRole,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { CHAT_PATH } from "../shell/pages";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { Picker, PickerPill, type PickerOption } from "../ui/picker";
import { Field, TextField } from "../ui/field";
import { LockMark, LockedValue, ViewOnly } from "../ui/locked";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RowValue } from "./notifications-page";
import {
  ColorDot,
  ConfirmDelete,
  LockedLine,
  PermissionSwitches,
  ViewFallback,
  ViewHead,
  failed,
  menuEntries,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * A role, opened (R15Settings "A role, opened"; `?view=role&item=<id>`):
 * its name, then Tier, Color, Members and Can be @mentioned, each saved the
 * moment it changes (rulebook § 9), then the channels it sees (#5764),
 * then its permissions. A role in a tier
 * lists each permission with what it ends up with, On or Off, and a menu of
 * three answers: the same as the tier, On, Off (Discord's per-role override:
 * inherit, allow, deny). One set apart from its tier takes the chapter's
 * colour on its value and says "Set for this role" under its name, since
 * colour alone is weak. A role outside the tiers has no tier to follow, so
 * it shows one switch per permission. Move up, Move down and Delete sit in
 * the ⋯.
 *
 * View as <role> (#4072, #7552; Discord's View Server As Role) opens the
 * app as a member holding only this role and the Everyone role would see
 * it, from Chat, under the shell's Viewing as bar (`shell-notices.tsx`),
 * whose Exit comes back here. It's offered to a `roles:manage` holder on
 * every role but the President's (`useRoleView`'s `viewAs`), and writes
 * are refused in the client while it runs (`frapp-client-provider.tsx`).
 *
 * Reads take `members:view`; every write `roles:manage` and the rank rules
 * (`PATCH /v1/roles/:id`, `DELETE /v1/roles/:id`, `PUT /v1/roles/order`).
 *
 * The phone's screen is `RoleScreen` in
 * `apps/mobile/frapp/settings/roles-role.tsx`.
 */
export function RoleView({
  data,
  roleId,
  onBack,
}: {
  data: RolesPageData;
  roleId: string | undefined;
  onBack: () => void;
}) {
  const role = data.roles.find((candidate) => candidate.id === roleId) ?? null;
  const state = rolesViewState(data, "roles", role !== null);
  if (state !== "ready" || !role) {
    return (
      <ViewFallback
        state={state}
        data={data}
        head={<ViewHead backTo={ROLES_PAGE_WORDS.title} onBack={onBack} />}
        what="role"
        onBack={onBack}
      />
    );
  }
  return <RoleBody key={role.id} data={data} role={role} onBack={onBack} />;
}

function RoleBody({
  data,
  role,
  onBack,
}: {
  data: RolesPageData;
  role: TieredRole;
  onBack: () => void;
}) {
  const { reach, words, hues } = data;
  const { isOffline } = useNetwork();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: onBack,
  });
  const { everyone, lockedReason, writable, names, membersOpen } = view;

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <ViewHead
        backTo={ROLES_PAGE_WORDS.title}
        onBack={onBack}
        title={role.name}
        lead={<ColorDot hex={hues.get(role.id)} />}
        menu={menuEntries(view.menu)}
      />
      {everyone ? (
        <LockedLine>{ROLES_PAGE_WORDS.everyoneLine}</LockedLine>
      ) : null}
      {lockedReason ? <ReadOnlyLine why={lockedReason} /> : null}
      <SavedField
        label={ROLES_PAGE_WORDS.name}
        value={role.name}
        maxLength={ROLE_NAME_MAX_LENGTH}
        required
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
              onPick={(color) => view.saveQuietly({ color })}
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
                membersOpen ? (
                  <S.expand
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                ) : (
                  <S.open
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                )
              ) : null}
            </>
          }
        />
        {membersOpen ? (
          <HolderRows data={data} role={role} writable={writable} />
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
      {view.viewAs ? <ViewAsRow role={role} permissions={view.viewAs} /> : null}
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
      <ConfirmDelete
        open={view.confirming}
        onOpenChange={view.setConfirming}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
    </div>
  );
}

/**
 * Who holds the role, A to Z, each with Remove for an officer who may take
 * it from them (#7898 row 1): the role is theirs to change (`writable`),
 * isn't Everyone or the President's, and the member sits within their reach
 * by the rank rules, as giving it is gated (the API checks both again). Removing one role is undone by
 * giving it back, so it isn't asked first; a toast says it's done.
 */
function HolderRows({
  data,
  role,
  writable,
}: {
  data: RolesPageData;
  role: TieredRole;
  /** The viewer may change this role, and is online (`useRoleView`). */
  writable: boolean;
}) {
  const { reach, roles, tiers, canManage, rolesQuery, membersQuery } = data;
  const takeRole = useTakeRole();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const chapterRoles = useMemo(
    () => parseChapterRoles(rolesQuery.data),
    [rolesQuery.data],
  );
  const holders = useMemo(
    () =>
      (membersQuery.data ?? [])
        .filter((member) => (member.role_ids ?? []).includes(role.id))
        .map((member) => ({
          member,
          name: memberLabel(member.display_name, member.user_id),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [membersQuery.data, role.id],
  );
  const mayTake = (member: { user_id: string; role_ids?: string[] | null }) =>
    holderTakeable({ writable, canManage, reach, role, roles, tiers, member });
  const take = (member: (typeof holders)[number]["member"], name: string) => {
    if (!member.id || pending.has(member.id)) return;
    const id = member.id;
    setPending((prev) => new Set(prev).add(id));
    takeRole
      .take({
        memberId: id,
        userId: member.user_id,
        roleId: role.id,
        roles: chapterRoles,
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
      key={member.user_id}
      size="compact"
      title={name}
      trailing={
        mayTake(member) ? (
          <IconButton
            size="small"
            label={ROLE_HOLDER_WORDS.remove(name, role.name)}
            word={CONTROL_WORDS.remove}
            disabled={pending.has(member.id)}
            onClick={() => take(member, name)}
          >
            <S.close aria-hidden="true" />
          </IconButton>
        ) : undefined
      }
    />
  ));
}

/**
 * Channels (#5764): the channels whose who can see names this role, each
 * with Remove, and Add a channel in the header, offering only channels that
 * already have a list (`useRoleChannels`). Who can see only; who can post
 * stays on the channel. A channel whose list is this role alone shows the
 * lock instead of Remove, since the API refuses an empty list; one the role
 * sees through its tier is a fact. Without `channels:manage`, or on a role
 * locked to the viewer, the rows are facts under View only; the President's
 * role reads "Every channel". The Everyone role has no section: it sees
 * every channel open to everyone already.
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
    tell: (line) => toast({ line, track: "roles-role: line" }),
    failed,
    wildcard,
    lockedReason,
  });
  if (!channels.loaded) return null;
  const { rows, choices, canManage, writable, pending } = channels;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={ROLE_CHANNELS_WORDS.title}
        action={
          wildcard ? undefined : !canManage ? (
            <ViewOnly why={channels.viewOnlyWhy} />
          ) : choices.length > 0 ? (
            <Picker<string>
              value={null}
              placeholder={ROLE_CHANNELS_WORDS.add}
              label={ROLE_CHANNELS_WORDS.addLabel(role.name)}
              align="end"
              options={choices}
              disabled={!writable}
              onChange={(id) => void channels.add(id)}
            />
          ) : undefined
        }
      />
      <Group>
        {wildcard ? (
          <EmptyLine>{ROLE_CHANNELS_WORDS.everyChannel}</EmptyLine>
        ) : rows.length === 0 ? (
          <EmptyLine>{channels.none}</EmptyLine>
        ) : (
          rows.map((row) => (
            <Row
              key={row.id}
              size="compact"
              lead={
                <S.channel
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-faint"
                />
              }
              title={row.name}
              meta={
                row.throughTier ? ROLE_CHANNELS_WORDS.throughTier : undefined
              }
              trailing={
                !canManage || row.throughTier ? undefined : row.onlyOne ? (
                  <LockMark why={ROLE_CHANNELS_WORDS.onlyOne} />
                ) : (
                  <IconButton
                    size="small"
                    label={ROLE_CHANNELS_WORDS.remove(row.name, role.name)}
                    word={CONTROL_WORDS.remove}
                    disabled={!writable || pending.has(row.id)}
                    onClick={() => void channels.remove(row.id)}
                  >
                    <S.close aria-hidden="true" />
                  </IconButton>
                )
              }
            />
          ))
        )}
      </Group>
    </section>
  );
}

/** The role's tier, as a picker (`roleTierChoices`). */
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
      size="chip"
      align="end"
      label={data.words.Singular}
      value={choices.value}
      options={choices.options}
      disabled={disabled || choices.options.length < 2}
      onChange={(next) => onPick(choices.tierIdOf(next))}
    />
  );
}

/**
 * View as <role>: starts the preview with Exit coming back to this role's
 * page, then opens Chat, where every member lands, with the shell as the
 * role would have it.
 */
function ViewAsRow({
  role,
  permissions,
}: {
  role: TieredRole;
  permissions: readonly string[];
}) {
  const router = useRouter();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const start = useRolePreviewStore((s) => s.start);
  const title = ROLE_PREVIEW_WORDS.viewAs(role.name);
  return (
    <Group>
      <Row
        size="compact"
        lead={
          <S.viewAs
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
        }
        title={title}
        meta={ROLE_PREVIEW_WORDS.viewAsLine}
        onOpen={() => {
          if (!activeChapterId) return;
          start({
            chapterId: activeChapterId,
            roleId: role.id,
            roleName: role.name,
            permissions,
            returnTo: roleAddress(role.id),
          });
          router.push(CHAT_PATH);
        }}
      />
    </Group>
  );
}

/** This role's page in the Settings window: where the preview's Exit returns. */
function roleAddress(roleId: string): string {
  const query = new URLSearchParams({ view: "role", item: roleId });
  return `${settingsPagePath(settingsPageById("roles"))}?${query}`;
}

/**
 * Color: the value and its dot, opening No color and Custom, then the
 * thirty readable swatches by hue and the chapter's own colours (the role
 * colour control's set, `ROLE_COLOR_SWATCHES`). A swatch saves at once;
 * Custom's square, hue bar and hex field show the colour as it's set and
 * save it once, when the chooser closes (`useRoleColorPicker`).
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
  onPick: (color: string | null) => void;
}) {
  const picker = useRoleColorPicker(value, onPick, useChapterRoleColors());
  const { open, setOpen, swatches, pick, same, shown, custom } = picker;
  if (locked) {
    return (
      <span className="fr:inline-flex fr:items-center fr:gap-2">
        <ColorDot hex={value} />
        <LockedValue why={locked}>{roleColorLabel(value)}</LockedValue>
      </span>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      width="content"
      label={ROLES_PAGE_WORDS.color}
      trigger={
        <PickerPill
          size="chip"
          label={ROLES_PAGE_WORDS.color}
          shown={roleColorLabel(value)}
          lead={<ColorDot hex={value} />}
          disabled={disabled}
        />
      }
    >
      <div className="fr:flex fr:w-min fr:flex-col fr:gap-2">
        <div className="fr:flex fr:flex-col">
          <ColorTile
            pressed={shown === null}
            lead={
              <S.block
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-muted"
              />
            }
            onClick={() => pick(null)}
          >
            {ROLE_COLOR_PICKER_COPY.none}
          </ColorTile>
          <ColorTile
            pressed={picker.customPressed}
            expanded={custom.open}
            lead={
              picker.customPressed ? (
                <ColorDot hex={shown} />
              ) : (
                <S.customTint
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-muted"
                />
              )
            }
            onClick={custom.toggle}
          >
            {ROLE_COLOR_PICKER_COPY.custom}
          </ColorTile>
        </div>
        {custom.open ? <CustomColor custom={custom} /> : null}
        <div
          role="group"
          aria-label={ROLES_PAGE_WORDS.color}
          className="fr:grid fr:grid-cols-10 fr:gap-1.5"
        >
          {swatches.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              aria-label={swatch.label}
              aria-pressed={same(swatch.hex)}
              onClick={() => pick(swatch.hex)}
              className={cn(
                "fr:size-icon fr:cursor-pointer fr:rounded-full fr:border-2 fr:p-0",
                same(swatch.hex) ? "fr:border-text" : "fr:border-transparent",
                FOCUS_CLASS,
              )}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>
      </div>
    </Popover>
  );
}

/** No color or Custom: a short row at the chooser's head, held when it's the colour. */
function ColorTile({
  pressed,
  expanded,
  lead,
  onClick,
  children,
}: {
  pressed: boolean;
  expanded?: boolean;
  lead: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        "fr:flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2 fr:text-label fr:text-text fr:hover:bg-fill-hover",
        pressed && "fr:bg-held",
        FOCUS_CLASS,
      )}
    >
      {lead}
      {children}
    </button>
  );
}

type CustomState = ReturnType<typeof useRoleColorPicker>["custom"];

/** The hue bar's track: pure hues every 60 degrees, as every HSV picker draws it. */
const HUE_TRACK = `linear-gradient(to right, ${ROLE_COLOR_HUE_STOPS.map((h) =>
  hsvToHex({ h, s: 1, v: 1 }),
).join(", ")})`;

/** The square's two ends: no saturation at full brightness, and no brightness. */
const SQUARE_LIGHT = hsvToHex({ h: 0, s: 0, v: 1 });
const SQUARE_DARK = hsvToHex({ h: 0, s: 0, v: 0 });

const KEY_STEP = 0.02;
const KEY_STEP_BIG = 0.1;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Custom: the square picks saturation (across) and brightness (up) for the
 * hue the bar sets, the way Discord's, Figma's and iOS's pickers draw it,
 * and the hex field takes an exact brand colour on Enter or on leaving it.
 * The line under the field says when the colour was made lighter or moved
 * off red or gold.
 */
function CustomColor({ custom }: { custom: CustomState }) {
  const { hsv, move } = custom;
  const noteId = useId();
  const noteHidden = custom.hexInvalid || !custom.note;
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const percent = (n: number) => Math.round(n * 100);
  const square = useDrag(({ x, y }) => move({ ...hsv, s: x, v: 1 - y }));
  const bar = useDrag(({ x }) => move({ ...hsv, h: Math.min(x * 360, 359) }));

  const squareKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: clamp(hsv.s - step) },
      ArrowRight: { s: clamp(hsv.s + step) },
      ArrowUp: { v: clamp(hsv.v + step) },
      ArrowDown: { v: clamp(hsv.v - step) },
    };
    const change = moves[event.key];
    if (!change) return;
    event.preventDefault();
    move({ ...hsv, ...change });
  };
  const barKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1;
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? step
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? -step
          : 0;
    if (!delta) return;
    event.preventDefault();
    move({ ...hsv, h: (hsv.h + delta + 360) % 360 });
  };

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <div
        role="slider"
        tabIndex={0}
        aria-label={ROLE_COLOR_PICKER_COPY.square}
        aria-describedby={noteId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent(hsv.s)}
        aria-valuetext={`Saturation ${percent(hsv.s)}%, brightness ${percent(hsv.v)}%`}
        onKeyDown={squareKeys}
        {...square}
        className={cn(
          "fr:relative fr:aspect-3/2 fr:w-full fr:cursor-crosshair fr:touch-none fr:rounded-tile",
          FOCUS_CLASS,
        )}
        // The hue is the member's pick, so the square paints it as a raw
        // gradient: white to that hue across, clear to black upward.
        style={{
          backgroundImage: `linear-gradient(to top, ${SQUARE_DARK}, transparent), linear-gradient(to right, ${SQUARE_LIGHT}, ${pure})`,
        }}
      >
        <Thumb
          hex={hsvToHex(hsv)}
          left={`${hsv.s * 100}%`}
          top={`${(1 - hsv.v) * 100}%`}
        />
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={ROLE_COLOR_PICKER_COPY.hue}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={`${Math.round(hsv.h)} degrees`}
        onKeyDown={barKeys}
        {...bar}
        className={cn(
          "fr:relative fr:h-3 fr:w-full fr:cursor-pointer fr:touch-none fr:rounded-full",
          FOCUS_CLASS,
        )}
        style={{ backgroundImage: HUE_TRACK }}
      >
        <Thumb hex={pure} left={`${(hsv.h / 360) * 100}%`} top="50%" />
      </div>
      <Field
        label={ROLE_COLOR_PICKER_COPY.hex}
        error={custom.hexInvalid ? custom.note : null}
      >
        <TextField
          size="base"
          value={custom.hexText}
          spellCheck={false}
          autoComplete="off"
          aria-describedby={noteId}
          onChange={(event) => custom.setHexText(event.target.value)}
          onBlur={custom.commitHex}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              custom.commitHex();
            }
          }}
          className="fr:font-mono fr:uppercase"
        />
      </Field>
      <p
        id={noteId}
        aria-live="polite"
        className={cn(
          "fr:m-0 fr:text-meta fr:text-text-muted",
          noteHidden && "fr:sr-only",
        )}
      >
        {custom.hexInvalid ? null : custom.note}
      </p>
    </div>
  );
}

/** A square's or a bar's thumb, in the colour it sits on. */
function Thumb({ hex, left, top }: { hex: string; left: string; top: string }) {
  return (
    <span
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:size-icon-small fr:-translate-x-1/2 fr:-translate-y-1/2 fr:rounded-full fr:border-2 fr:border-text fr:shadow-float"
      style={{ left, top, backgroundColor: hex }}
    />
  );
}

/** Where a pointer sits inside an element, as 0 to 1 across and down. */
function pointerFraction(event: PointerEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp((event.clientX - box.left) / Math.max(box.width, 1)),
    y: clamp((event.clientY - box.top) / Math.max(box.height, 1)),
  };
}

/** Pointer handlers that follow a press and a drag, captured so a drag can leave the box. */
function useDrag(onAt: (at: { x: number; y: number }) => void) {
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.currentTarget.focus();
      onAt(pointerFraction(event));
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        onAt(pointerFraction(event));
      }
    },
  };
}

/**
 * A role in a tier (`useRoleOverrides`): each permission with what the role
 * ends up with, and a picker of the three answers.
 */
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
  const { groups, rowOf, pending, pick } = useRoleOverrides(role, tier, {
    reachHolds,
    isHidden: useIsPermissionHidden(),
    lockedReason,
    failed,
  });
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((entry) => {
              const row = rowOf(entry.permission);
              return (
                <Row
                  key={entry.permission}
                  size="compact"
                  title={entry.label}
                  meta={
                    row.setApart || row.onRefused ? (
                      <>
                        {row.setApart ? (
                          <span className="fr:text-accent-text">
                            {ROLES_PAGE_WORDS.setForRole}
                          </span>
                        ) : null}
                        {row.setApart && row.onRefused ? " · " : null}
                        {row.onRefused ? ROLES_PAGE_WORDS.lockedOwn : null}
                      </>
                    ) : undefined
                  }
                  trailing={
                    lockedReason ? (
                      <LockedValue why={lockedReason}>{row.shown}</LockedValue>
                    ) : (
                      <SetApartPicker
                        label={`${entry.label} for ${role.name}`}
                        value={row.choice}
                        shown={row.shown}
                        setApart={row.setApart}
                        options={row.options}
                        disabled={disabled || pending === entry.permission}
                        onPick={(choice) => pick(entry.permission, choice)}
                      />
                    )
                  }
                />
              );
            })}
          </Group>
        </section>
      ))}
    </>
  );
}

/** The override's value: what the role ends up with, marked in the chapter's colour when set apart. */
function SetApartPicker({
  label,
  value,
  shown,
  setApart,
  options,
  disabled,
  onPick,
}: {
  label: string;
  value: OverrideChoice;
  shown: string;
  setApart: boolean;
  options: readonly PickerOption<OverrideChoice>[];
  disabled: boolean;
  onPick: (choice: OverrideChoice) => void;
}) {
  const marked = options.map((option) =>
    option.value === value && setApart
      ? {
          ...option,
          lead: (
            <span
              aria-hidden="true"
              className="fr:block fr:size-dot fr:rounded-full fr:bg-accent-text"
            />
          ),
        }
      : option,
  );
  return (
    <Picker<OverrideChoice>
      size="chip"
      align="end"
      label={label}
      value={value}
      options={marked}
      says={() => shown}
      disabled={disabled}
      onChange={onPick}
    />
  );
}

/** A role with no tier to follow: one switch per permission (`useRoleOwnSwitches`). */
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
