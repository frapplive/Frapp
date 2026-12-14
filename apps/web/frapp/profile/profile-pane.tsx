"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Smile, Tags } from "lucide-react";
import {
  useCurrentUser,
  useMemberByUserId,
  useMemberDisplayNames,
  usePickableRoles,
  DIRECTORY_WORDS,
  type Directory,
} from "@repo/hooks";
import { cutChips } from "@repo/hooks/member-assignments";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  ownProfileOf,
  type OwnFact,
} from "@repo/hooks/own-profile";
import {
  profileTabs,
  type ProfileDoor,
  type ProfileOpening,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { useProfileOpening } from "@repo/hooks/use-profile-opening";
import { formatPhone } from "@repo/formatting";
import { useChapterModules } from "../chat/chapter-modules";
import { MemberRolesDialog } from "../directory/member-roles";
import { ownStatusEntries, useOwnStatus } from "../shell/own-status";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { AboutMark } from "../ui/about-mark";
import { Menu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Tabs } from "../ui/segments";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { cn } from "../ui/cn";
import { EditProfile, useHasOwnProfileDraft } from "./edit-profile";
import { HoursTab, ServiceEntryPane } from "./hours-tab";
import { EditableFact, OwnDetails } from "./own-details";
import { usePhotoChange } from "./photo-change";
import { PickRolesDialog } from "./pick-roles";
import { PointsTab } from "./points-tab";
import { StatusDialog } from "./status-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { pointsTitle } from "@repo/validation";

/**
 * Your own Profile (#6454 step 3D5, #7437; R9bBeside, R9bStatus, R9bEdit,
 * R15Profile's photo menu): your member page, opened beside the Directory
 * at `/profile`, where anyone else's opens at `/members?member=<id>`.
 *
 * Your face, your name, and your status under your name, which opens Set
 * status (Online, Idle, Do Not Disturb, Invisible, and your own line with
 * when it clears). No Edit button sits on the page: Edit profile, Set a
 * status, Pick your roles (while your chapter offers any) and Change photo
 * are behind "..." (Paul, 2026-11-30, 10:48 AM; #7898 row 9). About holds
 * your bio, your roles (three, then "N more", and Add role, the Roles list
 * on yourself, for an officer who may give roles), your facts and your More
 * details. Each fact you can change is a row that opens its editor, one you
 * haven't given reading Add inside it (R9bPhones' new member); your class,
 * the chapter's to set, is plain with a lock, and your email plain.
 *
 * Points and Hours are tabs beside About (3D6, #7438; R9bRecord, R9bHours,
 * R15Profile), each only where the chapter uses its module, read from the
 * flag the Directory's standings read: `points-tab.tsx` and `hours-tab.tsx`.
 * A service entry opens in this same pane, back to Hours.
 *
 * An address opens a tab (3D7, #7439): `opening` is what `?open=` (and
 * New's `&new=1`) names, read by the page, `profileOpening`. Today's
 * `/points`, `/service` and `/study` send there, and so do the bell's Points
 * and Service hours notices. A tab the chapter turned off shows About. The
 * pane says the tab back through `onDoor` so a reload or Back lands on it.
 *
 * Edit profile opens in this same pane (R9bEdit): `edit-profile.tsx`.
 */
export function ProfilePane({
  dir,
  onClose,
  back,
  opening,
  onDoor,
  onLogOpened,
}: {
  dir: Directory;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  /** The tab the address names, when the page reads one. */
  opening?: ProfileOpening;
  /** The tab picked, as the address names it (`null` for About). */
  onDoor?: (door: ProfileDoor | null) => void;
  /** New's Log hours is open: drop its mark from the address. */
  onLogOpened?: () => void;
}) {
  const words = usePointWords();
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const member = useMemberByUserId(profile?.id ?? "").data;
  // A draft kept from an earlier visit opens Edit again (R9bDraft).
  const draftWaiting = useHasOwnProfileDraft();
  const [editing, setEditing] = useState<{ focus: string | null } | null>(() =>
    draftWaiting ? { focus: null } : null,
  );
  const [asking, setAsking] = useState<"status" | "role" | "pick" | null>(
    null,
  );
  const pickable = usePickableRoles();
  const { tab, hoursView, pickTab, pickHoursView } = useProfileOpening(
    opening,
    onDoor,
  );
  const [entry, setEntry] = useState<ServiceEntryModel | null>(null);
  const photo = usePhotoChange();
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const tabs = profileTabs({
    points: ready && modules.isEnabled("points"),
    hours: ready && modules.isEnabled("hours"),
  });
  const shownTab = tabs.includes(tab) ? tab : "about";

  if (!profile) {
    return (
      <Pane width={back ? "fill" : "side"}>
        <PaneHeader
          title={WORDS.title}
          compact
          back={back}
          onClose={back ? undefined : onClose}
        />
        <PaneBody>
          {me.isError ? (
            <EmptyLine>{WORDS.loadFailed}</EmptyLine>
          ) : (
            <Skeleton label={WORDS.loading}>
              <SkeletonRow lead="person" />
              <SkeletonRow lead="none" />
            </Skeleton>
          )}
        </PaneBody>
      </Pane>
    );
  }

  const name = profile.displayName ?? "";
  const roleIds = member?.role_ids ?? [];
  // The roles you may give yourself, by the rank rules too (#7534), as
  // the Directory's member pane works them out for anyone else.
  // By your user id (as `?member=` is), so the rule that you always reach
  // yourself holds even while two reads of your roles briefly disagree.
  const givable = member
    ? dir.givableRolesFor({ userId: profile.id, roleIds })
    : [];
  const canAddRole = dir.can.giveRole && givable.length > 0;
  const addRole = canAddRole && member ? () => setAsking("role") : undefined;

  if (editing) {
    return (
      <>
        <EditProfile
          profile={profile}
          heldRoles={dir.heldRolesOf(roleIds)}
          focus={editing.focus}
          photo={photo}
          onAddRole={addRole}
          onClose={() => setEditing(null)}
          width={back ? "fill" : "side"}
        />
        {member ? (
          <MemberRolesDialog
            open={asking === "role"}
            onOpenChange={(open) => setAsking(open ? "role" : null)}
            memberId={member.id}
            userId={profile.id}
            name={name}
            dir={dir}
            held={roleIds}
          />
        ) : null}
      </>
    );
  }

  if (entry && shownTab === "hours") {
    return (
      <ServiceEntryPane
        entry={entry}
        width={back ? "fill" : "side"}
        onBack={() => setEntry(null)}
      />
    );
  }

  const more: MenuEntry[] = [
    {
      label: WORDS.editProfile,
      icon: <Pencil />,
      onSelect: () => setEditing({ focus: null }),
    },
    {
      label: WORDS.setStatus,
      icon: <Smile />,
      onSelect: () => setAsking("status"),
    },
    ...(pickable.roles.length > 0
      ? [
          {
            label: WORDS.pickRoles,
            icon: <Tags />,
            onSelect: () => setAsking("pick"),
          },
        ]
      : []),
    photo.entry(Boolean(profile.photoUrl)),
  ];

  const about = (
    <About
      bio={profile.bio}
      facts={ownFacts({
        profile,
        phoneShown: formatPhone(profile.phone),
        className: dir.classNameOf(member?.pledge_class_id ?? null),
        classWord: dir.classWord,
        graduatingWord: DIRECTORY_WORDS.graduating,
      })}
      roles={dir.heldRolesOf(roleIds)}
      onAdd={(focus) => setEditing({ focus })}
      onAddRole={addRole}
    />
  );

  return (
    <Pane width={back ? "fill" : "side"}>
      <PaneHeader
        title={WORDS.title}
        compact
        back={back}
        more={more}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <div className="fr:flex fr:flex-col fr:gap-5">
          <Header
            name={name}
            userId={profile.id}
            photoUrl={profile.photoUrl}
            onCustom={() => setAsking("status")}
          />
          {tabs.length > 1 ? (
            <Tabs
              label={WORDS.tabs}
              value={shownTab}
              onChange={pickTab}
              tabs={tabs.map((key) => ({
                value: key,
                // The Points tab in the chapter's own word (#7551).
                label: key === "points" ? pointsTitle(words) : WORDS[key],
                content:
                  key === "points" ? (
                    <PointsTab />
                  ) : key === "hours" ? (
                    <HoursTab
                      zonesOn={ready && modules.isEnabled("geofences")}
                      onOpenEntry={setEntry}
                      view={hoursView}
                      onView={pickHoursView}
                      logRequested={opening?.logHours ?? false}
                      onLogOpened={onLogOpened}
                    />
                  ) : (
                    about
                  ),
              }))}
            />
          ) : (
            about
          )}
        </div>
      </PaneBody>
      {photo.input}
      <StatusDialog
        open={asking === "status"}
        onOpenChange={(open) => setAsking(open ? "status" : null)}
      />
      {member ? (
        <MemberRolesDialog
          open={asking === "role"}
          onOpenChange={(open) => setAsking(open ? "role" : null)}
          memberId={member.id}
          userId={profile.id}
          name={name}
          dir={dir}
          held={roleIds}
        />
      ) : null}
      <PickRolesDialog
        open={asking === "pick"}
        onOpenChange={(open) => setAsking(open ? "pick" : null)}
      />
    </Pane>
  );
}

/**
 * Your face and name, and your status under your name (R9bStatus). Your
 * class is About's fact, said once (#7898 row 10).
 */
function Header({
  name,
  userId,
  photoUrl,
  onCustom,
}: {
  name: string;
  userId: string;
  photoUrl: string | null;
  onCustom: () => void;
}) {
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  const entries: MenuEntry[] = [
    ...ownStatusEntries(own.status, own.setStatus),
    "separator",
    {
      label: WORDS.customStatus,
      icon: <Pencil aria-hidden="true" />,
      onSelect: onCustom,
    },
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Face
        size="large"
        name={name}
        src={photoUrl ?? faces.avatarFor(userId)}
        tint={faces.avatarTintFor(userId)}
        away={own.away}
      />
      <div className="fr:min-w-0">
        <h2 className="fr:m-0 fr:truncate fr:text-display">{name}</h2>
      </div>
      {own.status ? (
        <div>
          <Menu
            label={WORDS.status}
            align="start"
            entries={entries}
            trigger={
              <button
                type="button"
                aria-label={`${WORDS.status}: ${own.line}${own.until ? `, ${own.until}` : ""}`}
                className={cn(
                  "fr:inline-flex fr:h-control-small fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:border-line fr:bg-transparent fr:px-3 fr:text-meta fr:text-text fr:hover:bg-fill-hover",
                  FOCUS_CLASS,
                )}
              >
                <span className="fr:truncate">{own.line}</span>
                {own.until ? (
                  <span className="fr:shrink-0 fr:text-text-muted">
                    · {own.until}
                  </span>
                ) : null}
                <ChevronDown
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
              </button>
            }
          />
        </div>
      ) : null}
    </div>
  );
}

/** Bio, roles, then your facts, a missing one reading Add, then More details. */
function About({
  bio,
  facts,
  roles,
  onAdd,
  onAddRole,
}: {
  bio: string | null;
  facts: readonly OwnFact[];
  roles: readonly { id: string; name: string }[];
  onAdd: (focus: string | null) => void;
  onAddRole?: () => void;
}) {
  const [rolesOpen, setRolesOpen] = useState(false);
  const cut = cutChips(roles, rolesOpen);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {bio?.trim() ? (
        <p className="fr:m-0 fr:whitespace-pre-line fr:text-body fr:text-text">
          {bio.trim()}
        </p>
      ) : (
        <LinkButton
          size="meta"
          className="fr:self-start"
          onClick={() => onAdd("bio")}
        >
          {WORDS.noBio}
        </LinkButton>
      )}

      {roles.length > 0 || onAddRole ? (
        <section
          className="fr:flex fr:flex-col fr:gap-2"
          aria-label={WORDS.roles}
        >
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
            {cut.shown.map((role) => (
              <Chip key={role.id}>{role.name}</Chip>
            ))}
            {cut.toggle ? (
              <LinkButton
                size="meta"
                aria-expanded={!cut.toggle.expands}
                onClick={() => setRolesOpen(cut.toggle!.expands)}
              >
                {cut.toggle.expands
                  ? WORDS.moreRoles(cut.hidden)
                  : WORDS.fewerRoles}
              </LinkButton>
            ) : null}
            {onAddRole ? (
              <Chip tone="on" onPress={onAddRole}>
                {WORDS.addRole}
              </Chip>
            ) : null}
          </div>
        </section>
      ) : null}

      <Group aria-label={WORDS.about} className="fr:grid fr:grid-cols-2">
        {facts.map((fact) => (
          <FactLine key={fact.key} fact={fact} onAdd={onAdd} />
        ))}
      </Group>
      <OwnDetails />
    </div>
  );
}

/**
 * One fact. One you change is a row that opens Edit profile on its field
 * (`ADD_FOCUS`). Your class is the chapter's to set: plain, with a lock
 * whose word says so. Your email is plain: it isn't edited here. A birthday
 * nobody else sees carries a struck-through eye whose word is "Only you".
 */
function FactLine({
  fact,
  onAdd,
}: {
  fact: OwnFact;
  onAdd: (focus: string | null) => void;
}) {
  const focus = ADD_FOCUS[fact.key];
  if (focus !== null) {
    return (
      <EditableFact
        label={fact.label}
        value={fact.value}
        note={fact.note}
        onEdit={() => onAdd(focus)}
      />
    );
  }
  return (
    <div
      role="listitem"
      className={cn(
        "fr:flex fr:min-h-row fr:min-w-0 fr:items-center fr:gap-1 fr:pr-2",
        fact.key === "email" && "fr:col-span-2",
      )}
    >
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:justify-center fr:px-control-inset fr:py-2">
        <span className="fr:text-meta fr:text-text-muted">{fact.label}</span>
        <span className="fr:truncate fr:text-body fr:text-text">
          {fact.value}
        </span>
      </div>
      {fact.key === "class" ? <AboutMark mark="lock" word={WORDS.nameLocked} /> : null}
    </div>
  );
}
