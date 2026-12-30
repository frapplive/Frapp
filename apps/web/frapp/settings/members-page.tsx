"use client";

import { useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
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
  type MembersPageRows,
  type SettingsPagesContext,
  type SettingsPageView,
} from "@repo/hooks";
import {
  defaultRolePicker,
  joinLinkControls,
  type MembersConfigRead,
} from "@repo/hooks/members-page-model";
import { can, mintJoinUrl } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { INVITED_PATH } from "../shell/pages";
import { Picker } from "@repo/ui/web/picker";
import { Plate, PlateRow, PlateTile } from "@repo/ui/web/plate";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { PledgeClassesView } from "./members-classes";
import { MemberFieldsView } from "./members-fields";
import { useRefuseOffline } from "./members-parts";
import { PageLock } from "./page-lock";
import { ConfirmDelete } from "./roles-parts";
import { CopyButton } from "@repo/ui/web/copy-button";
import { TwoColumns } from "../ui/two-columns";

const say = tellAs("members-page: line");

/**
 * Settings › Chapter › Members and invites in the new Frapp (3F6, #7448;
 * R15Settings). Invites: the join link first, a card with its address while it is on
 * and a switch in the group while it is off; then "Invited" with its count,
 * which opens the Directory's Invited list (Paul's 2:38 PM pick: this page
 * keeps no list of its own), and "Role for new invites", picked in place.
 * Members: "Member fields" with its count and the chapter's pledge classes
 * under the newest one's name, each opening as a view of this page
 * (`fields`, `classes`), and the switch for members changing their own
 * name. Every row saves at once, and a row the viewer can't
 * change isn't drawn (`membersPageRows`).
 *
 * The phone's page is `apps/mobile/frapp/settings/members-screen.tsx`: the
 * same rows in the same order and words, from `members-settings.ts` in
 * `@repo/hooks`, its first group with no heading over it.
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
      <PageLock page="members" view="fields">
        <MemberFieldsView
          allowed={rows.fields}
          item={opened === "fields" ? addressItem : undefined}
          onBack={back}
        />
      </PageLock>
    );
  }
  if (view === "classes") {
    return (
      <PageLock page="members" view="classes">
        <PledgeClassesView
          allowed={rows.classes}
          mayMention={can("roles:manage", context.permissions)}
          item={opened === "classes" ? addressItem : undefined}
          onBack={back}
        />
      </PageLock>
    );
  }
  return (
    <TwoColumns
      first={<Invites rows={rows} />}
      side={
        <Members
          rows={rows}
          onOpenFields={() => setView("fields")}
          onOpenClasses={() => setView("classes")}
        />
      }
    />
  );
}

/**
 * The chapter config the default-role row reads: asked only for a viewer
 * who sees that row, since the read takes `chapter-config:view`.
 */
function usePageConfig(rows: MembersPageRows) {
  const read = useOrgConfig({ enabled: rows.defaultRole });
  return {
    read,
    config: read.data as MembersConfigRead | undefined,
  };
}

function Invites({ rows }: { rows: MembersPageRows }) {
  const { read, config } = usePageConfig(rows);
  const link = useJoinLink({ enabled: rows.joinLink });
  if (!rows.invited && !rows.joinLink && !rows.defaultRole) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.invites} />
      <div className="fr:flex fr:flex-col fr:gap-3">
        {rows.joinLink && link.on ? <JoinLink link={link} /> : null}
        <Group>
          {rows.joinLink && !link.on ? <JoinRow link={link} /> : null}
          {rows.invited ? <InvitedRow /> : null}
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
        {rows.joinLink && link.on === null && link.read.isError ? (
          <ErrorCard
            title={WORDS.joinLinkLoadFailed}
            error={link.read.error}
            onRetry={() => void link.read.refetch()}
          />
        ) : null}
        {rows.defaultRole && !config && read.isError ? (
          <ErrorCard
            title={WORDS.configFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        ) : null}
      </div>
    </section>
  );
}

function InvitedRow() {
  const invited = useInvitedList();
  return (
    <Row
      size="compact"
      title={WORDS.invited}
      href={INVITED_PATH}
      value={invited.data ? String(invited.data.waiting.length) : null}
    />
  );
}

/**
 * The join link: while any works, a card in the chapter's color with each
 * one's address to copy; else its switch, first in the group.
 */
function JoinLink({ link }: { link: ReturnType<typeof useJoinLink> }) {
  const accent = useChapterColor();
  const controls = useJoinControls(link);
  return (
    <Plate
      color={accent}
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
              size="small"
              value={url}
              label={WORDS.copyLink}
              failed={WORDS.copyFailed}
            />
          }
        />,
        <PlateRow key={`${id} role`} label={WORDS.joinAs} value={roles} />,
      ])}
    </Plate>
  );
}

function useJoinControls(link: ReturnType<typeof useJoinLink>) {
  return joinLinkControls({
    link,
    choices: useInviteRoleChoices().choices,
    refuseOffline: useRefuseOffline(),
    say,
    mint: (token) => mintJoinUrl(window.location.origin, token),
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
        track="members-page: join link off"
        open={asking}
        onOpenChange={setAsking}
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
      <SkeletonRow lead="none" size="compact" />
    );
  }
  return (
    <Row
      size="compact"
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
  if (!rows.fields && !rows.classes && !rows.nicknames) return null;
  return (
    <section id="settings-members" className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.members} />
      <Group>
        {rows.nicknames ? <NicknamesRow /> : null}
        {rows.fields ? <FieldsRow onOpen={onOpenFields} /> : null}
        {rows.classes ? <ClassRow onOpen={onOpenClasses} /> : null}
      </Group>
    </section>
  );
}

/** "Members can pick nicknames" (#8231): one switch, saved as it flips. */
function NicknamesRow() {
  const { isOffline } = useNetwork();
  const nicknames = useNicknamesSetting({ enabled: true, tell: say });
  if (nicknames.status === "loading") {
    return <SkeletonRow lead="none" size="compact" />;
  }
  return (
    <Row
      size="compact"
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
      size="compact"
      setting="member-fields"
      title={WORDS.fields}
      onOpen={onOpen}
      value={fields.data ? String(fields.data.length) : null}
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
      value={classes.data ? (newest?.name ?? WORDS.noClass) : null}
    />
  );
}
