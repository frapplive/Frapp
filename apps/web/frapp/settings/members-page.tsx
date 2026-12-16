"use client";

import { useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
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
  type MembersPageRows,
  type SettingsPagesContext,
  type SettingsPageView,
} from "@repo/hooks";
import {
  defaultRolePicker,
  joinLinkControls,
  saveMembersCanChangeName,
  type MembersConfigRead,
} from "@repo/hooks/members-page-model";
import { WEB_ADDRESS_PARAMS, can, mintJoinUrl } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { PLACE_PATHS } from "../shell/pages";
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { PledgeClassesView } from "./members-classes";
import { MemberFieldsView } from "./members-fields";
import { opens, useRefuseOffline } from "./members-parts";
import { RowValue } from "./notifications-page";

function say(line: string) {
  toast({ line });
}

/**
 * Settings › Chapter › Members and invites in the new Frapp (3F6, #7448;
 * R15Settings). Two groups, as the board draws them. Invites: "Invited,
 * not joined yet" with its count, which opens the Directory's Invited list
 * (Paul's 2:38 PM pick: this page keeps no list of its own); "Join link",
 * On or Off, which opens its switch; and "Role for new invites", picked in
 * place. Members: "Member fields" with its count and the chapter's pledge
 * classes under the newest one's name, each opening as a view of this page
 * (`fields`, `classes`), and the switch for members changing their own
 * name. Every row saves at once (rulebook § 9), and a row the viewer can't
 * change isn't drawn (`membersPageRows`).
 *
 * The phone's page is `apps/mobile/frapp/settings/members-screen.tsx`: the
 * same rows in the same order and words, from `members-settings.ts` in
 * `@repo/hooks`.
 */
export function MembersPage({
  context,
  view: opened,
  item,
}: {
  context: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  // A search for a list (`home.view`), or a link to one, opens it.
  const [view, setView] = useState<"page" | "fields" | "classes">(
    opened === "fields" || opened === "classes" ? opened : "page",
  );
  // The address's item opens only the first view opened from the address:
  // Back to the overview and into the list again opens the list itself.
  const [addressItem, setAddressItem] = useState(item);
  const back = () => {
    setAddressItem(undefined);
    setView("page");
  };
  const rows = membersPageRows(context);
  if (view === "fields") {
    return (
      <MemberFieldsView
        allowed={rows.fields}
        item={opened === "fields" ? addressItem : undefined}
        onBack={back}
      />
    );
  }
  if (view === "classes") {
    return (
      <PledgeClassesView
        allowed={rows.classes}
        mayMention={can("roles:manage", context.permissions)}
        item={opened === "classes" ? addressItem : undefined}
        onBack={back}
      />
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <Invites rows={rows} />
      <Members
        rows={rows}
        onOpenFields={() => setView("fields")}
        onOpenClasses={() => setView("classes")}
      />
    </div>
  );
}

/**
 * The chapter config the page's two config rows read: asked only for a
 * viewer with one of them, since the read takes `chapter-config:view`.
 */
function usePageConfig(rows: MembersPageRows) {
  const read = useOrgConfig({ enabled: rows.defaultRole || rows.names });
  return {
    read,
    config: read.data as MembersConfigRead | undefined,
  };
}

function Invites({ rows }: { rows: MembersPageRows }) {
  const { read, config } = usePageConfig(rows);
  if (!rows.invited && !rows.joinLink && !rows.defaultRole) return null;
  return (
    <section id="settings-invites" className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.invites} />
      <Group>
        {rows.invited ? <InvitedRow /> : null}
        {rows.joinLink ? <JoinLinkRow /> : null}
        {rows.defaultRole ? (
          config ? (
            <DefaultRoleRow
              configuredId={config.default_invite_role_id ?? null}
              mayInvite={rows.invited}
            />
          ) : read.isError ? null : (
            <SkeletonRow lead="none" size="compact" />
          )
        ) : null}
      </Group>
      {rows.defaultRole && !config && read.isError ? (
        <ErrorCard
          title={WORDS.configFailed}
          error={read.error}
          onRetry={() => void read.refetch()}
        />
      ) : null}
    </section>
  );
}

/** The Directory's Invited list, at its address (`?tab=invited`). */
const INVITED_PATH = `${PLACE_PATHS.directory}?${WEB_ADDRESS_PARAMS.members.tab}=invited`;

function InvitedRow() {
  const invited = useInvitedList();
  return (
    <Row
      size="compact"
      title={WORDS.invited}
      href={INVITED_PATH}
      trailing={
        <>
          {invited.data ? (
            <RowValue>{invited.data.waiting.length}</RowValue>
          ) : null}
          {opens}
        </>
      }
    />
  );
}

/**
 * The join link: On while any link works, opening a short dialog with its
 * switch and, while on, each live link with Copy link. Nobody is handed a
 * token (rulebook § 4): Copy link writes the whole join address.
 */
function JoinLinkRow() {
  const [open, setOpen] = useState(false);
  const link = useJoinLink({ enabled: true });
  const controls = joinLinkControls({
    link,
    choices: useInviteRoleChoices().choices,
    refuseOffline: useRefuseOffline(),
    say,
    mint: (token) => mintJoinUrl(window.location.origin, token),
    copy: copyText,
  });
  return (
    <>
      <Row
        size="compact"
        title={WORDS.joinLink}
        onOpen={() => setOpen(true)}
        trailing={
          <>
            {link.on === null ? null : (
              <RowValue>{link.on ? WORDS.on : WORDS.off}</RowValue>
            )}
            {opens}
          </>
        }
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={WORDS.joinLink}
        line={WORDS.joinLinkLine}
        actions={
          <Button variant="quiet" onClick={() => setOpen(false)}>
            {WORDS.done}
          </Button>
        }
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
          <div className="fr:flex fr:flex-col fr:gap-3">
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
                      size="small"
                      onClick={() => controls.copyLink(entry)}
                    >
                      {WORDS.copyLink}
                    </Button>
                  }
                />
              ))}
            </Group>
          </div>
        )}
      </Dialog>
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
    isOffline: useNetwork().isOffline,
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
          align="end"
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

function Members({
  rows,
  onOpenFields,
  onOpenClasses,
}: {
  rows: MembersPageRows;
  onOpenFields: () => void;
  onOpenClasses: () => void;
}) {
  const { read, config } = usePageConfig(rows);
  if (!rows.fields && !rows.classes && !rows.names) return null;
  return (
    <section id="settings-members" className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.members} />
      <Group>
        {rows.fields ? <FieldsRow onOpen={onOpenFields} /> : null}
        {rows.classes ? <ClassRow onOpen={onOpenClasses} /> : null}
        {rows.names ? (
          config ? (
            <NamesRow enabled={config.members_can_change_name === true} />
          ) : read.isError ? null : (
            <SkeletonRow lead="none" size="compact" />
          )
        ) : null}
      </Group>
      {rows.names && !rows.defaultRole && !config && read.isError ? (
        // The Invites group says a failed read once when it has the
        // config's other row; otherwise it is said here.
        <ErrorCard
          title={WORDS.configFailed}
          error={read.error}
          onRetry={() => void read.refetch()}
        />
      ) : null}
    </section>
  );
}

function FieldsRow({ onOpen }: { onOpen: () => void }) {
  const fields = useCustomFields();
  return (
    <Row
      size="compact"
      setting="member-fields"
      title={WORDS.fields}
      onOpen={onOpen}
      trailing={
        <>
          {fields.data ? <RowValue>{fields.data.length}</RowValue> : null}
          {opens}
        </>
      }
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
      onOpen={onOpen}
      trailing={
        <>
          {classes.data ? (
            <RowValue>{newest?.name ?? WORDS.noClass}</RowValue>
          ) : null}
          {opens}
        </>
      }
    />
  );
}

/** Members can change their own name (#5801): off locks names to officers. */
function NamesRow({ enabled }: { enabled: boolean }) {
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("members_can_change_name");
  const { isOffline } = useNetwork();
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
