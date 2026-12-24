"use client";

import { CardBars, ProfileBars } from "./profile-bars";
import { useState, type ReactElement } from "react";
import {
  useActivityStanding,
  useCurrentUser,
  useMemberByUserId,
  useMyPoints,
  usePickableRoles,
  DIRECTORY_WORDS,
  type Directory,
} from "@repo/hooks";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  profileRolesLine,
  ownProfileOf,
  type OwnFact,
} from "@repo/hooks/own-profile";
import {
  ownProfileComing,
  profileFigures,
  profileTabs,
  type ProfileDoor,
  type ProfileOpening,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { useProfileOpening } from "@repo/hooks/use-profile-opening";
import { formatPhone } from "@repo/formatting";
import { useChapterModules } from "../chat/chapter-modules";
import { MemberRolesDialog } from "../directory/member-roles";
import { FOCUS_CLASS } from "../ui/focus";
import { AboutMark } from "../ui/about-mark";
import { type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { EmptyLine } from "../ui/states";
import { cn } from "../ui/cn";
import { EditProfile } from "./edit-profile";
import { HoursTab, ServiceEntryPane } from "./hours-tab";
import { EditableFact, useOwnDetailRows } from "./own-details";
import { usePhotoChange } from "./photo-change";
import { PickRolesDialog } from "./pick-roles";
import { PointsTab } from "./points-tab";
import { ProfileTop } from "./profile-top";
import { RolesDialog } from "./roles-dialog";
import { StatusDialog } from "./status-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { useHasOwnProfileDraft } from "@repo/hooks/use-own-profile-form";
import { pointsTitle } from "@repo/validation";
import { S } from "../ui/symbol";

/**
 * Your own Profile (#6454 step 3D5, #7437; redrawn on Paul's picks,
 * 2026-12-14), your member page, opened beside the Directory at `/profile`,
 * where anyone else's opens at `/members?member=<id>`.
 *
 * The top is `profile-top.tsx`: your photo as a poster (a large circle when
 * you have none), which opens Change photo; your name; your status as one
 * quiet line, which opens Set status; and your points, service hours and
 * study hours as three numbers, each opening its page here with a back arrow
 * (3D6, #7438), each only where the chapter uses its module. Under it one card: Bio,
 * Roles (three, then "and N more", opening the whole list and, for an
 * officer who may give roles, Add role), the facts you have, and your
 * chapter's own fields. Each fact you can change opens Edit profile on it.
 * Edit profile, Set a status and Pick your roles (while your chapter offers
 * any) sit behind the gear (Paul, 2026-12-14: a settings symbol, not "...").
 *
 * An address opens a page (3D7, #7439): `opening` is what `?open=` (and
 * New's `&new=1`) names, read by the page, `profileOpening`. Today's
 * `/points`, `/service` and `/study` send there, and so do the bell's Points
 * and Service hours notices. A page the chapter turned off shows your
 * Profile. The pane says the page back through `onDoor` so a reload or Back
 * lands on it. A service entry opens in this same pane, back to Hours.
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
  /** The page the address names, when the route reads one. */
  opening?: ProfileOpening;
  /** The page shown, as the address names it (`null` for your Profile). */
  onDoor?: (door: ProfileDoor | null) => void;
  /** New's Log hours is open: drop its mark from the address. */
  onLogOpened?: () => void;
}) {
  const words = usePointWords();
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const memberRead = useMemberByUserId(profile?.id ?? "");
  const member = memberRead.data;
  // A draft kept from an earlier visit opens Edit again (R9bDraft).
  const draftWaiting = useHasOwnProfileDraft();
  const [editing, setEditing] = useState<{ focus: string | null } | null>(() =>
    draftWaiting ? { focus: null } : null,
  );
  const [asking, setAsking] = useState<
    "status" | "role" | "roles" | "pick" | null
  >(null);
  const pickable = usePickableRoles();
  const { tab, hoursView, pickTab, pickHoursView } = useProfileOpening(
    opening,
    onDoor,
  );
  const [entry, setEntry] = useState<ServiceEntryModel | null>(null);
  const photo = usePhotoChange();
  const details = useOwnDetailRows();
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const pointsOn = ready && modules.isEnabled("points");
  const hoursOn = ready && modules.isEnabled("hours");
  const tabs = profileTabs({ points: pointsOn, hours: hoursOn });
  const shownTab = tabs.includes(tab) ? tab : "about";
  // The numbers are the reads their pages lead with, so a number and
  // the page it opens never disagree.
  const pointsRead = useMyPoints("semester", undefined, { enabled: pointsOn });
  const standing = useActivityStanding({ enabled: hoursOn });
  const { figuresComing, cardComing } = ownProfileComing({
    modules: modules.status,
    points: pointsRead,
    standing,
    directory: dir,
    member: memberRead,
    details,
  });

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
            <ProfileBars />
          )}
        </PaneBody>
      </Pane>
    );
  }

  const name = profile.displayName ?? "";
  const width = back ? "fill" : "side";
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
          width={width}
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

  // Points and Hours are pages of their own, opened from the numbers,
  // with a back arrow to your Profile (Paul, 2026-12-14), not tabs.
  if (shownTab !== "about") {
    return (
      <Pane width={width}>
        <PaneHeader
          title={shownTab === "points" ? pointsTitle(words) : WORDS.hours}
          compact
          back={{ to: WORDS.title, onBack: () => pickTab("about") }}
          onClose={back ? undefined : onClose}
        />
        <PaneBody>
          {shownTab === "points" ? (
            <PointsTab />
          ) : (
            <HoursTab
              onOpenEntry={setEntry}
              view={hoursView}
              onView={pickHoursView}
              logRequested={opening?.logHours ?? false}
              onLogOpened={onLogOpened}
            />
          )}
        </PaneBody>
      </Pane>
    );
  }

  const settings: MenuEntry[] = [
    {
      label: WORDS.editProfile,
      icon: <S.edit />,
      onSelect: () => setEditing({ focus: null }),
    },
    {
      label: WORDS.setStatus,
      icon: <S.status />,
      onSelect: () => setAsking("status"),
    },
    ...(pickable.roles.length > 0
      ? [
          {
            label: WORDS.pickRoles,
            icon: <S.roles />,
            onSelect: () => setAsking("pick"),
          },
        ]
      : []),
  ];

  const figures = profileFigures({
    points: { on: pointsOn, data: pointsRead.data },
    hours: { on: hoursOn, standing: standing.data },
    words,
  });
  const facts = ownFacts({
    profile,
    phoneShown: formatPhone(profile.phone),
    className: dir.classNameOf(member?.pledge_class_id ?? null),
    classWord: dir.classWord,
    graduatingWord: DIRECTORY_WORDS.graduating,
  }).filter((fact) => fact.value !== null);
  const roles = dir.heldRolesOf(roleIds);

  return (
    <Pane width={width}>
      <PaneHeader
        title={WORDS.title}
        compact
        back={back}
        more={settings}
        moreIsSettings={{ label: WORDS.profileSettings }}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <ProfileTop
          name={name}
          userId={profile.id}
          photoUrl={profile.photoUrl}
          photoEntries={photo.entries(Boolean(profile.photoUrl))}
          onCustomStatus={() => setAsking("status")}
          figuresComing={figuresComing}
          figures={[
            ...(figures.points
              ? [{ figure: figures.points, onOpen: () => pickTab("points") }]
              : []),
            ...(figures.hours
              ? [
                  {
                    figure: figures.hours,
                    onOpen: () => pickHoursView("service"),
                  },
                ]
              : []),
            ...(figures.study
              ? [
                  {
                    figure: figures.study,
                    onOpen: () => pickHoursView("study"),
                  },
                ]
              : []),
          ]}
        />
        {cardComing ? (
          <CardBars />
        ) : (
          <Card
            bio={profile.bio}
            roles={roles}
            canAddRole={Boolean(addRole)}
            onRoles={() => setAsking("roles")}
            facts={facts}
            onEdit={(focus) => setEditing({ focus })}
            details={details.rows}
          />
        )}
      </PaneBody>
      {photo.input}
      {details.editors}
      <StatusDialog
        open={asking === "status"}
        onOpenChange={(open) => setAsking(open ? "status" : null)}
      />
      <RolesDialog
        open={asking === "roles"}
        onOpenChange={(open) => setAsking(open ? "roles" : null)}
        roles={roles}
        onAddRole={
          addRole
            ? () => {
                setAsking("role");
              }
            : undefined
        }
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
 * Everything about you on one card (Paul, 2026-12-14: "12 different
 * surfaces on the same page"): Bio, labelled; Roles as plain words, three
 * then "and N more", opening the whole list; then only the facts you have,
 * and your chapter's own fields. Each fact you can change opens Edit
 * profile on it, with no pencil; your email is plain, as it isn't edited
 * here. What you haven't given is left out, and Edit profile reaches it.
 */
function Card({
  bio,
  roles,
  canAddRole,
  onRoles,
  facts,
  onEdit,
  details,
}: {
  bio: string | null;
  roles: readonly { id: string; name: string }[];
  /** You may give yourself a role: the row shows even with none held. */
  canAddRole: boolean;
  onRoles: () => void;
  facts: readonly OwnFact[];
  onEdit: (focus: string | null) => void;
  details: readonly ReactElement[];
}) {
  const rolesLine = profileRolesLine(roles);
  return (
    <Group aria-label={WORDS.about} className="fr:grid fr:grid-cols-2">
      {bio?.trim() ? (
        <div
          role="listitem"
          className="fr:col-span-2 fr:flex fr:flex-col fr:px-control-inset fr:py-2"
        >
          <span className="fr:text-meta fr:text-text-muted">{WORDS.bio}</span>
          <span className="fr:whitespace-pre-line fr:text-body fr:text-text">
            {bio.trim()}
          </span>
        </div>
      ) : null}
      {roles.length > 0 || canAddRole ? (
        <div role="listitem" className="fr:col-span-2 fr:flex">
          <button
            type="button"
            onClick={onRoles}
            aria-label={rolesLine.spoken}
            className={cn(
              "fr:flex fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-control-inset fr:py-2 fr:text-left fr:font-sans fr:hover:bg-fill-hover",
              FOCUS_CLASS,
            )}
          >
            <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
              <span className="fr:text-meta fr:text-text-muted">
                {WORDS.roles}
              </span>
              <span className="fr:text-body fr:text-text">
                {rolesLine.line}
                {rolesLine.more ? (
                  <span className="fr:text-text-muted"> {rolesLine.more}</span>
                ) : null}
              </span>
            </span>
            <S.open
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0 fr:text-text-faint"
            />
          </button>
        </div>
      ) : null}
      {facts.map((fact) => (
        <FactLine
          key={`${fact.key} ${fact.value}`}
          fact={fact}
          onEdit={onEdit}
        />
      ))}
      {details}
    </Group>
  );
}

/**
 * One fact. One you change is a row that opens Edit profile on its field
 * (`ADD_FOCUS`); your class and your email are plain. A birthday nobody
 * else sees carries a struck-through eye whose word is "Only you".
 */
function FactLine({
  fact,
  onEdit,
}: {
  fact: OwnFact;
  onEdit: (focus: string | null) => void;
}) {
  const focus = ADD_FOCUS[fact.key];
  if (focus !== null) {
    return (
      <EditableFact
        label={fact.label}
        value={fact.value}
        note={fact.note}
        onEdit={() => onEdit(focus)}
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
      {fact.note ? <AboutMark mark="hidden" word={fact.note} /> : null}
    </div>
  );
}
