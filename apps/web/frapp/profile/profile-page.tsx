"use client";

import { useEffect, useRef, useState } from "react";
import {
  useActivityStanding,
  useCurrentUser,
  useMemberByUserId,
  useMyPoints,
  usePickableRoles,
  useServiceEntries,
  DIRECTORY_WORDS,
} from "@repo/hooks";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  ownProfileOf,
} from "@repo/hooks/own-profile";
import {
  ownProfileComing,
  PROFILE_RECORDS_WORDS,
  profileFigures,
  profileOpening,
  profileTabs,
  serviceEntries,
  type HoursView,
  type ProfileDoor,
} from "@repo/hooks/profile-records";
import { useFiguresFailed } from "@repo/hooks/use-figures-failed";
import { formatPhone } from "@repo/formatting";
import { FigureBars, Figures } from "@repo/ui/web/figures";
import { addressWith } from "@/lib/address/address";
import { useChapterModules } from "../chat/chapter-modules";
import { MemberRolesDialog } from "../directory/member-roles";
import { FOCUS_INSIDE_CLASS } from "@repo/ui/web/focus";
import { type MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { pressAttributes } from "@repo/ui/web/press-name";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/web/skeleton";
import { useSearchParams } from "@repo/ui/web/page-move";
import { placeBefore, wasCameBackTo } from "../shell/screen-history";
import { useAddress, useCameBack } from "../shell/use-address";
import { useChapterDirectory } from "../directory/use-chapter-directory";
import { useOwnStatus } from "../shell/own-status";
import { cn } from "../ui/cn";
import { useFocusOnReturn } from "../ui/use-focus-back";
import type { LevelBack, ProfileLevel } from "./edit-frame";
import { EditProfile } from "./edit-profile";
import { HoursPage, ServiceEntryPane } from "./hours-page";
import { useOwnDetailRows } from "./own-details";
import { OwnNameCard } from "./own-name-card";
import { usePhotoChange } from "./photo-change";
import { PickRolesDialog } from "./pick-roles";
import { PointsPage } from "./points-page";
import { ProfileBars } from "./profile-bars";
import { StatusDialog } from "./status-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { useHasOwnProfileDraft } from "@repo/hooks/use-own-profile-form";
import { pointsTitle, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { FactBars, FactRow, Facts } from "@repo/ui/web/fact";

const P = WEB_ADDRESS_PARAMS.profile;

/** `open=edit`: Edit profile. */
const EDIT = "edit";

/**
 * Your own Profile (#9149), at the side of whatever page is open.
 *
 * It leads with the name card every member's page leads with: your
 * photo, which opens Change photo, your name, your status, which opens the
 * four statuses and your own line, your bio, and your roles, every one of
 * them there, with Add role for an officer who may give roles. Under it your
 * points, service hours and study hours, each only where the chapter uses its
 * module; then the facts you have and your chapter's own fields. Each you can
 * change opens its form here (`edit-frame.tsx`), a level of its own as the
 * numbers' pages are. Edit profile, Set a status
 * and Pick your roles (while your chapter offers any) sit behind the gear
 * (a settings symbol, not "...").
 *
 * A number opens its page in this same pane with an arrow back (3D6, #7438;
 * 3D7, #7439), and one of your service entries opens over the page it was
 * pressed on. Opened from another page (a notice, a source), a page or an
 * entry goes back to that page. The address names each (`?open=`, `&entry=`, `?field=`), so Back, a
 * reload and the bell's notices land on them. A page the chapter turned off shows
 * your Profile.
 */
export function ProfilePage() {
  const params = useSearchParams();
  const address = useAddress();
  const dir = useChapterDirectory();
  const words = usePointWords();
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const memberRead = useMemberByUserId(profile?.id ?? "");
  const member = memberRead.data;
  const asked = params.get(P.open);
  // The fact that was pressed, whose field Edit profile opens on.
  const [focus, setFocus] = useState<string | null>(null);
  const edit = (on: string | null) => {
    setFocus(on);
    address.push({ [P.open]: EDIT });
  };
  // A draft kept from an earlier visit opens Edit again (R9bDraft), over your
  // Profile. Whoever goes back to your Profile wants that instead.
  const cameBack = useCameBack();
  const draftWaiting = useHasOwnProfileDraft();
  const atItself = asked === null && params.get(P.field) === null;
  const resumes = useRef(draftWaiting && !cameBack && atItself);
  useEffect(() => {
    if (!resumes.current) return;
    resumes.current = false;
    address.push({ [P.open]: EDIT });
  }, [address]);
  const [asking, setAsking] = useState<"status" | "role" | "pick" | null>(null);
  const pickable = usePickableRoles();
  // A form or a number's page takes the place of what it was pressed on, which
  // has the focus back there.
  const [pane, setPane] = useState<HTMLElement | null>(null);
  useFocusOnReturn(pane, `profile:${asked}`, wasCameBackTo);
  const { tab, hoursView } = profileOpening(asked);
  const open = (door: ProfileDoor) => address.push({ [P.open]: door });
  const photo = usePhotoChange();
  // Points and Hours are pages of their own, opened from the numbers,
  // with a back arrow to your Profile (Paul, 2026-12-14), not tabs.
  // So is an entry of them, from its list, and each form. One opened straight
  // from another page has the shell's arrow, back to that page; a link from
  // outside was pressed on no page, and goes up.
  const levelBack = (to: string, part: string): LevelBack | undefined => {
    const above = addressWith(address.now(), { [part]: null });
    return address.lastAt((was) => was === above) !== undefined ||
      placeBefore() === undefined
      ? { to, onBack: () => address.close([part]) }
      : undefined;
  };
  const formLevel = (part: string): ProfileLevel => {
    const back = levelBack(WORDS.title, part);
    return { back, done: back?.onBack ?? (() => address.finish()) };
  };
  const details = useOwnDetailRows({
    at: params.get(P.field),
    open: (row) => address.push({ [P.field]: row }),
    level: formLevel(P.field),
  });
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
  const figuresFailed = useFiguresFailed(
    { points: pointsRead, standing },
    words,
  );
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
      <Pane>
        <PaneHeader title={WORDS.title} compact />
        <PaneBody>
          {me.isError ? <EmptyLine line={WORDS.loadFailed} /> : <ProfileBars />}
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

  if (asked === EDIT) {
    return (
      <EditProfile
        profile={profile}
        focus={focus}
        photo={photo}
        level={formLevel(P.open)}
      />
    );
  }
  if (details.form) return details.form;

  if (shownTab !== "about") {
    const title = shownTab === "points" ? pointsTitle(words) : WORDS.hours;
    const entryId = hoursOn ? params.get(P.entry) : null;
    if (entryId) {
      return (
        <OwnServiceEntry
          key={entryId}
          id={entryId}
          userId={profile.id}
          back={levelBack(title, P.entry)}
          onGone={() => address.finish()}
        />
      );
    }
    return (
      <Pane ref={setPane}>
        <PaneHeader
          title={title}
          compact
          back={levelBack(WORDS.title, P.open)}
        />
        <PaneBody>
          {shownTab === "points" ? (
            <PointsPage hoursOpen={hoursOn} />
          ) : (
            <HoursPage
              view={hoursView ?? "service"}
              onView={(view: HoursView) => address.replace({ [P.open]: view })}
            />
          )}
        </PaneBody>
      </Pane>
    );
  }

  const settings: MenuEntry[] = [
    {
      label: WORDS.editProfile,
      icon: "edit",
      onSelect: () => edit(null),
    },
    {
      label: WORDS.setStatus,
      icon: "status",
      onSelect: () => setAsking("status"),
    },
    ...(pickable.roles.length > 0
      ? [
          {
            label: WORDS.pickRoles,
            icon: "roles" as const,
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
    { key: "points", number: figures.points, open: () => open("points") },
    {
      key: "service",
      number: figures.hours,
      open: () => open("service"),
    },
    { key: "study", number: figures.study, open: () => open("study") },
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
    <Pane ref={setPane}>
      <PaneHeader
        title={WORDS.title}
        compact
        more={settings}
        moreIsSettings={{ label: WORDS.profileSettings }}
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
              photoEntries={photo.entries(Boolean(profile.photoUrl))}
              onCustomStatus={() => setAsking("status")}
              onAddRole={addRole}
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
            {figuresFailed ? <ErrorCard {...figuresFailed} /> : null}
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
                      mark={
                        fact.note === undefined
                          ? undefined
                          : { symbol: "hidden", word: fact.note }
                      }
                      track="Profile fact"
                      onPress={focus === null ? undefined : () => edit(focus)}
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

/** One of your service entries, as your hours hold it. */
function OwnServiceEntry({
  id,
  userId,
  back,
  onGone,
}: {
  id: string;
  userId: string;
  back: LevelBack | undefined;
  /** Withdrawn, with no list to go back to. */
  onGone: () => void;
}) {
  const read = useServiceEntries(userId);
  const entry = serviceEntries(read.data).find((each) => each.id === id);
  return entry ? (
    <ServiceEntryPane
      entry={entry}
      back={back}
      onWithdrawn={back?.onBack ?? onGone}
    />
  ) : (
    <Pane>
      <PaneHeader
        title={PROFILE_RECORDS_WORDS.entryTitle}
        compact
        back={back}
      />
      <PaneBody>
        {read.data === undefined && !read.isError ? (
          <Skeleton label={PROFILE_RECORDS_WORDS.loadingHours}>
            <SkeletonTicket />
          </Skeleton>
        ) : (
          <EmptyLine
            line={
              read.isError
                ? PROFILE_RECORDS_WORDS.hoursFailed
                : PROFILE_RECORDS_WORDS.entryGone
            }
          />
        )}
      </PaneBody>
    </Pane>
  );
}
