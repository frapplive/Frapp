import { useState } from "react";
import { View } from "react-native";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  membersPageRows,
  newestPledgeClass,
  useClassWords,
  useCustomFields,
  useDefaultInviteRole,
  useInviteRoleChoices,
  useInvitedList,
  useJoinLink,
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
  saveMembersCanChangeName,
  type MembersConfigRead,
} from "@repo/hooks/members-page-model";
import { can } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { directoryPath, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { PledgeClassesScreen } from "./members-classes";
import { MemberFieldsScreen } from "./members-fields";
import {
  Footnote,
  membersStyles as styles,
  opens,
  useRefuseOffline,
} from "./members-parts";
import { SETTINGS_LIST_TITLES } from "./settings-list";

function say(line: string) {
  toast({ line });
}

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

export function MembersScreen({
  rows,
  straight = false,
}: {
  rows: MembersPageRows;
  straight?: boolean;
}) {
  const open = useShellNav();
  const read = useOrgConfig({ enabled: rows.defaultRole || rows.names });
  const config = read.data as MembersConfigRead | undefined;
  const configFailed = !config && read.isError;
  const invites = rows.invited || rows.joinLink || rows.defaultRole;
  const members = rows.fields || rows.classes || rows.names;
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={WORDS.title}
        />
      }
    >
      {invites || members ? null : (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      )}
      <View style={styles.groups}>
        {invites ? (
          <View style={styles.section}>
            <SectionHeader title={WORDS.invites} />
            <Group>
              {rows.invited ? (
                <InvitedRow onOpen={() => open(directoryPath("invited"))} />
              ) : null}
              {rows.joinLink ? <JoinLinkRow /> : null}
              {rows.defaultRole ? (
                config ? (
                  <DefaultRoleRow
                    configuredId={config.default_invite_role_id ?? null}
                    mayInvite={rows.invited}
                  />
                ) : configFailed ? null : (
                  <Skeleton label={WORDS.defaultRole}>
                    <SkeletonRow lead="none" size="compact" />
                  </Skeleton>
                )
              ) : null}
            </Group>
          </View>
        ) : null}
        {members ? (
          <View style={styles.section}>
            <SectionHeader title={WORDS.members} />
            <Group>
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
              {rows.names ? (
                config ? (
                  <NamesRow enabled={config.members_can_change_name === true} />
                ) : configFailed ? null : (
                  <Skeleton label={WORDS.names}>
                    <SkeletonRow lead="none" size="compact" />
                  </Skeleton>
                )
              ) : null}
            </Group>
          </View>
        ) : null}
        {(rows.defaultRole || rows.names) && configFailed ? (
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
      size="compact"
      title={WORDS.invited}
      meta={invited.data ? String(invited.data.waiting.length) : undefined}
      trailing={opens}
      onOpen={onOpen}
    />
  );
}

/**
 * The join link: On while any link works, opening a short sheet with its
 * switch and, while on, each live link with Copy link (web's dialog).
 */
function JoinLinkRow() {
  const [open, setOpen] = useState(false);
  const link = useJoinLink({ enabled: true });
  const controls = joinLinkControls({
    link,
    choices: useInviteRoleChoices().choices,
    refuseOffline: useRefuseOffline(),
    say,
    mint: webJoinUrl,
    copy: copyText,
  });
  return (
    <>
      <Row
        size="compact"
        title={WORDS.joinLink}
        meta={link.on === null ? undefined : link.on ? WORDS.on : WORDS.off}
        trailing={opens}
        onOpen={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={WORDS.joinLink}
        info
      >
        {link.on === null ? (
          link.read.isError ? (
            <ErrorCard
              title={WORDS.joinLinkLoadFailed}
              error={link.read.error}
              onRetry={() => void link.read.refetch()}
            />
          ) : (
            <Skeleton label={WORDS.joinLink}>
              <SkeletonRow lead="none" size="compact" />
            </Skeleton>
          )
        ) : (
          <View style={styles.section}>
            <Group>
              <Row
                size="compact"
                title={WORDS.joinLink}
                meta={controls.switchMeta}
                trailing={
                  <Switch
                    label={WORDS.joinLink}
                    checked={link.on}
                    disabled={controls.switchDisabled}
                    onCheckedChange={controls.turn}
                  />
                }
              />
              {link.links.map((entry) => (
                <Row
                  key={entry.id}
                  size="compact"
                  title={controls.rowTitle(entry)}
                  trailing={
                    <Button
                      size="base"
                      label={WORDS.copyLink}
                      onPress={() => controls.copyLink(entry)}
                    />
                  }
                />
              ))}
            </Group>
            <Footnote>{WORDS.joinLinkLine}</Footnote>
          </View>
        )}
      </Sheet>
    </>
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
      size="compact"
      setting="default-invite-role"
      title={WORDS.defaultRole}
      meta={picker.meta}
      trailing={
        <Picker<string>
          size="chip"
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

function FieldsRow({ onOpen }: { onOpen: () => void }) {
  const fields = useCustomFields();
  return (
    <Row
      size="compact"
      setting="member-fields"
      title={WORDS.fields}
      meta={fields.data ? String(fields.data.length) : undefined}
      trailing={opens}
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
      size="compact"
      setting="pledge-class"
      title={classTerm}
      meta={classes.data ? (newest?.name ?? WORDS.noClass) : undefined}
      trailing={opens}
      onOpen={onOpen}
    />
  );
}

/** Members can change their own name (#5801): off locks names to officers. */
function NamesRow({ enabled }: { enabled: boolean }) {
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("members_can_change_name");
  const { isOffline } = useConnection();
  return (
    <Row
      size="compact"
      setting="member-names"
      title={WORDS.names}
      trailing={
        <Switch
          label={WORDS.names}
          checked={enabled}
          disabled={pending || isOffline}
          onCheckedChange={saveMembersCanChangeName(patch, say)}
        />
      }
    />
  );
}
