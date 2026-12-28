import { useState } from "react";
import { View } from "react-native";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  membersPageRows,
  newestPledgeClass,
  useChapterColor,
  useClassWords,
  useCustomFields,
  useDefaultInviteRole,
  useInviteRoleChoices,
  useInvitedList,
  useJoinLink,
  useNicknamesSetting,
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
  usePledgeClasses,
  useSettingsPages,
  type MembersPageRows,
  type SettingsPageView,
} from "@repo/hooks";
import {
  defaultRolePicker,
  joinLinkControls,
  type MembersConfigRead,
} from "@repo/hooks/members-page-model";
import { can } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { directoryPath, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Plate, PlateRow, PlateTile } from "@repo/ui/phone/plate";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { PledgeClassesScreen } from "./members-classes";
import { MemberFieldsScreen } from "./members-fields";
import { membersStyles as styles, useRefuseOffline } from "./members-parts";
import { ConfirmDelete } from "./roles-parts";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { CopyButton } from "@repo/ui/phone/copy-button";

const say = tellAs("members-screen: line");

/**
 * Settings › Chapter › Members and invites on the phone (3F6, #7448;
 * R15Settings): the same groups, rows, words and order as web's page
 * (`apps/web/frapp/settings/members-page.tsx`), from `members-settings.ts`
 * in `@repo/hooks`. Member fields and the pledge classes open as screens of
 * their own (`?view=fields`, `?view=classes`), in place of today's
 * `member-fields`, `pledge-classes` and `invite` screens, which the new tree
 * no longer links to.
 */
export function MembersPageScreen({
  view,
  item,
  straight = false,
}: {
  view?: SettingsPageView;
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  // `SettingsPageScreen` draws this once the permissions are read.
  const { context } = useSettingsPages("phone");
  const rows = membersPageRows(context);
  if (view === "fields") {
    return <MemberFieldsScreen allowed={rows.fields} item={item} />;
  }
  if (view === "classes") {
    return (
      <PledgeClassesScreen
        allowed={rows.classes}
        mayMention={can("roles:manage", context.permissions)}
        item={item}
      />
    );
  }
  return <MembersScreen rows={rows} straight={straight} />;
}

function MembersScreen({
  rows,
  straight = false,
}: {
  rows: MembersPageRows;
  straight?: boolean;
}) {
  const open = useShellNav();
  const read = useOrgConfig({ enabled: rows.defaultRole });
  const config = read.data as MembersConfigRead | undefined;
  const link = useJoinLink({ enabled: rows.joinLink });
  const configFailed = !config && read.isError;
  const invites = rows.invited || rows.joinLink || rows.defaultRole;
  const members = rows.fields || rows.classes || rows.nicknames;
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}
      header={<Header title={WORDS.title} picture="lanyard" />}
    >
      {invites || members ? null : (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      )}
      <View style={styles.groups}>
        {rows.joinLink && link.on ? <JoinLink link={link} /> : null}
        {invites ? (
          <Group>
            {rows.joinLink && !link.on ? <JoinRow link={link} /> : null}
            {rows.invited ? (
              <InvitedRow onOpen={() => open(directoryPath("invited"))} />
            ) : null}
            {rows.defaultRole ? (
              config ? (
                <DefaultRoleRow
                  configuredId={config.default_invite_role_id ?? null}
                  mayInvite={rows.invited}
                />
              ) : configFailed ? null : (
                <Skeleton label={WORDS.defaultRole}>
                  <SkeletonRow lead="none" size="base" />
                </Skeleton>
              )
            ) : null}
          </Group>
        ) : null}
        {rows.joinLink && link.on === null && link.read.isError ? (
          <ErrorCard
            title={WORDS.joinLinkLoadFailed}
            error={link.read.error}
            onRetry={() => void link.read.refetch()}
          />
        ) : null}
        {members ? (
          <View style={styles.section}>
            <SectionHeader title={WORDS.members} />
            <Group>
              {rows.nicknames ? <NicknamesRow /> : null}
              {rows.fields ? (
                <FieldsRow
                  onOpen={() =>
                    open(
                      settingsPageRoute({ id: "members" }, { view: "fields" }),
                    )
                  }
                />
              ) : null}
              {rows.classes ? (
                <ClassRow
                  onOpen={() =>
                    open(
                      settingsPageRoute({ id: "members" }, { view: "classes" }),
                    )
                  }
                />
              ) : null}
            </Group>
          </View>
        ) : null}
        {rows.defaultRole && configFailed ? (
          <ErrorCard
            title={WORDS.configFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        ) : null}
      </View>
    </Screen>
  );
}

function InvitedRow({ onOpen }: { onOpen: () => void }) {
  const invited = useInvitedList();
  return (
    <Row
      size="base"
      title={WORDS.invited}
      value={invited.data ? String(invited.data.waiting.length) : ""}
      onOpen={onOpen}
    />
  );
}

/**
 * The join link: while any works, a card in the chapter's color with each
 * one's address to copy; else its switch, first in the group.
 */
function JoinLink({ link }: { link: ReturnType<typeof useJoinLink> }) {
  const color = useChapterColor();
  const controls = useJoinControls(link);
  return (
    <AtInset>
      <Plate
        color={color}
        name={WORDS.joinLink}
        end={<JoinSwitch link={link} />}
      >
        {controls.links.flatMap(({ id, url, address, until, roles }) => [
          <PlateTile
            key={id}
            words={address}
            line={until}
            end={
              <CopyButton
                surface="card"
                size="large"
                value={url}
                label={WORDS.copyLink}
                failed={WORDS.copyFailed}
              />
            }
          />,
          <PlateRow key={`${id} role`} label={WORDS.joinAs} value={roles} />,
        ])}
      </Plate>
    </AtInset>
  );
}

function useJoinControls(link: ReturnType<typeof useJoinLink>) {
  return joinLinkControls({
    link,
    choices: useInviteRoleChoices().choices,
    refuseOffline: useRefuseOffline(),
    say,
    mint: webJoinUrl,
  });
}

function JoinSwitch({ link }: { link: ReturnType<typeof useJoinLink> }) {
  const controls = useJoinControls(link);
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Switch
        label={WORDS.joinLink}
        checked={link.on === true}
        disabled={controls.switchDisabled}
        onCheckedChange={(next) => {
          if (next) controls.turn(true);
          else if (!refuseOffline()) setAsking(true);
        }}
      />
      <ConfirmDelete
        track="members-screen: join link off"
        open={asking}
        onClose={() => setAsking(false)}
        words={WORDS.joinLinkOffAsk}
        onConfirm={() => {
          setAsking(false);
          controls.turn(false);
        }}
      />
    </>
  );
}

/** The link while none works, and while that isn't known. */
function JoinRow({ link }: { link: ReturnType<typeof useJoinLink> }) {
  const { switchMeta } = useJoinControls(link);
  if (link.on === null) {
    return link.read.isError ? null : (
      <Skeleton label={WORDS.joinLink}>
        <SkeletonRow lead="none" size="base" />
      </Skeleton>
    );
  }
  return (
    <Row
      size="base"
      title={WORDS.joinLink}
      meta={switchMeta}
      trailing={<JoinSwitch link={link} />}
    />
  );
}

/** Role for new invites (#422), picked in place (`defaultRolePicker`). */
function DefaultRoleRow({
  configuredId,
  mayInvite,
}: {
  configuredId: string | null;
  /** Reads the roles it may invite into only with `members:invite` (#7637). */
  mayInvite: boolean;
}) {
  const picker = defaultRolePicker({
    reading: useDefaultInviteRole(configuredId, mayInvite),
    pending: usePendingConfigKeys().has("default_invite_role_id"),
    isOffline: useConnection().isOffline,
    patch: usePatchOrgConfig(),
    say,
  });
  return (
    <Row
      size="base"
      setting="default-invite-role"
      title={WORDS.defaultRole}
      meta={picker.meta}
      trailing={
        <Picker<string>
          size="small"
          label={WORDS.defaultRole}
          value={picker.value}
          options={picker.options}
          disabled={picker.disabled}
          onChange={picker.onChange}
        />
      }
    />
  );
}

/** "Members can pick nicknames" (#8231): one switch, saved as it flips. */
function NicknamesRow() {
  const { isOffline } = useConnection();
  const nicknames = useNicknamesSetting({ enabled: true, tell: say });
  if (nicknames.status === "loading") {
    return <SkeletonRow lead="none" size="base" />;
  }
  return (
    <Row
      size="base"
      setting="nicknames"
      title={WORDS.nicknames}
      trailing={
        <Switch
          label={WORDS.nicknames}
          checked={nicknames.on}
          disabled={
            nicknames.status === "error" || nicknames.pending || isOffline
          }
          onCheckedChange={(on) => void nicknames.set(on)}
        />
      }
    />
  );
}

function FieldsRow({ onOpen }: { onOpen: () => void }) {
  const fields = useCustomFields();
  return (
    <Row
      size="base"
      setting="member-fields"
      title={WORDS.fields}
      value={fields.data ? String(fields.data.length) : ""}
      onOpen={onOpen}
    />
  );
}

function ClassRow({ onOpen }: { onOpen: () => void }) {
  const classes = usePledgeClasses();
  const { classTerm } = useClassWords();
  const newest = newestPledgeClass(classes.data);
  return (
    <Row
      size="base"
      setting="pledge-class"
      title={classTerm}
      value={classes.data ? (newest?.name ?? WORDS.noClass) : ""}
      onOpen={onOpen}
    />
  );
}
