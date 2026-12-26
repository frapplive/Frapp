"use client";

import { useState } from "react";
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
  ownProfileOf,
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
import { Figures } from "@repo/ui/web/figures";
import { useChapterModules } from "../chat/chapter-modules";
import { MemberRolesDialog } from "../directory/member-roles";
import { FactBars, FactRow, Facts } from "../ui/fact-row";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { pressAttributes } from "../ui/press-name";
import { EmptyLine, Skeleton } from "../ui/states";
import { useOwnStatus } from "../shell/own-status";
import { cn } from "../ui/cn";
import { EditProfile } from "./edit-profile";
import { HoursTab, ServiceEntryPane } from "./hours-tab";
import { useOwnDetailRows } from "./own-details";
import { OwnNameCard } from "./own-name-card";
import { usePhotoChange } from "./photo-change";
import { PickRolesDialog } from "./pick-roles";
import { PointsTab } from "./points-tab";
import { FigureBars, ProfileBars } from "./profile-bars";
import { RolesDialog } from "./roles-dialog";
import { StatusDialog } from "./status-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { useHasOwnProfileDraft } from "@repo/hooks/use-own-profile-form";
import { pointsTitle } from "@repo/validation";
import { S } from "../ui/symbol";

/**
 * Your own Profile (#9149), opened beside the Directory at `/profile`, where
 * anyone else's opens at `/members?member=<id>`.
 *
 * It leads with the paper name card every member's page leads with: your
 * photo, which opens Change photo, your name, your status, which opens the
 * four statuses and your own line, your bio, and your roles, which open the
 * whole list and, for an officer who may give roles, Add role. Under it your
 * points, service hours and study hours, each opening its page here with a
 * back arrow (3D6, #7438) and each only where the chapter uses its module;
 * then the facts you have and your chapter's own fields. Each fact you can
 * change opens Edit profile on it.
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
  const own = useOwnStatus();
  const { nameComing, figuresComing, cardComing } = ownProfileComing({
    modules: modules.status,
    points: pointsRead,
    standing,
    directory: dir,
    member: memberRead,
    details,
    status: own,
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
  const numbers = [
    { key: "points", number: figures.points, open: () => pickTab("points") },
    {
      key: "service",
      number: figures.hours,
      open: () => pickHoursView("service"),
    },
    { key: "study", number: figures.study, open: () => pickHoursView("study") },
  ].flatMap(({ number, ...each }) => (number ? [{ ...each, ...number }] : []));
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
        {nameComing ? (
          <ProfileBars />
        ) : (
          <>
            <OwnNameCard
              profile={profile}
              own={own}
              isAlumni={member?.is_alumni}
              roles={roles}
              canAddRole={Boolean(addRole)}
              photoEntries={photo.entries(Boolean(profile.photoUrl))}
              onCustomStatus={() => setAsking("status")}
              onRoles={() => setAsking("roles")}
            />
            {figuresComing ? (
              <FigureBars />
            ) : numbers.length > 0 ? (
              <Figures
                figures={numbers}
                around={({ key, label }, drawn) => {
                  const number = numbers.find((each) => each.key === key)!;
                  return (
                    <button
                      type="button"
                      {...pressAttributes(label)}
                      aria-label={number.spoken}
                      onClick={number.open}
                      className={cn(
                        "fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:transition-colors fr:hover:bg-fill-hover fr:active:bg-fill-active",
                        FOCUS_INSIDE_CLASS,
                      )}
                    >
                      {drawn}
                    </button>
                  );
                }}
              />
            ) : null}
            {cardComing ? (
              <Skeleton label={WORDS.loading}>
                <FactBars />
              </Skeleton>
            ) : facts.length + details.rows.length > 0 ? (
              <Facts label={WORDS.about}>
                {facts.map((fact) => {
                  const focus = ADD_FOCUS[fact.key];
                  return (
                    <FactRow
                      key={`${fact.key} ${fact.value}`}
                      label={fact.label}
                      value={fact.value}
                      mark={fact.note}
                      track="Profile fact"
                      onPress={
                        focus === null ? undefined : () => setEditing({ focus })
                      }
                    />
                  );
                })}
                {details.rows}
              </Facts>
            ) : null}
          </>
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
