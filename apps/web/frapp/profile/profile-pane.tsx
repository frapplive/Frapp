"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Circle, Pencil, Smile } from "lucide-react";
import {
  useCurrentUser,
  useMemberByUserId,
  useMemberDisplayNames,
  DIRECTORY_WORDS,
  type Directory,
} from "@repo/hooks";
import { cutChips } from "@repo/hooks/member-assignments";
import {
  MEMBER_STATUS_HINT,
  MEMBER_STATUS_LABEL,
} from "@repo/hooks/member-status";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  ownProfileOf,
  type OwnFact,
} from "@repo/hooks/own-profile";
import {
  profileDoorFor,
  profileTabs,
  type HoursView,
  type ProfileDoor,
  type ProfileOpening,
  type ProfileTab,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { formatPhone } from "@repo/formatting";
import { useChapterModules } from "../chat/chapter-modules";
import { GiveRoleDialog } from "../directory/member-pane";
import { OWN_STATUSES, useOwnStatus } from "../shell/own-status";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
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
import { usePhotoChange } from "./photo-change";
import { PointsTab } from "./points-tab";
import { StatusDialog } from "./status-dialog";

/**
 * Your own Profile (#6454 step 3D5, #7437; R9bBeside, R9bStatus, R9bEdit,
 * R15Profile's photo menu): your member page, opened beside the Directory
 * at `/profile`, where anyone else's opens at `/members?member=<id>`.
 *
 * Your face, your name, your class, and your status under your name, which
 * opens Set status (Online, Idle, Do Not Disturb, Invisible, and your own
 * line with when it clears). No Edit button sits on the page: Edit profile,
 * Set a status and Change photo are behind "..." (Paul, 2026-11-30, 10:48 AM).
 * About holds your bio, your roles (three, then "N more") and your facts as
 * plain lines, where a fact you haven't given reads Add in its own place and
 * opens Edit profile on that field (R9bPhones' new member).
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
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const member = useMemberByUserId(profile?.id ?? "").data;
  // A draft kept from an earlier visit opens Edit again (R9bDraft).
  const draftWaiting = useHasOwnProfileDraft();
  const [editing, setEditing] = useState<{ focus: string | null } | null>(() =>
    draftWaiting ? { focus: null } : null,
  );
  const [asking, setAsking] = useState<"status" | "role" | null>(null);
  const [tab, setTab] = useState<ProfileTab>(opening?.tab ?? "about");
  const [hoursView, setHoursView] = useState<HoursView>(
    opening?.hoursView ?? "service",
  );
  // A new address over the open pane (a notice tapped while it is open)
  // moves it to the tab that address names.
  const [openedBy, setOpenedBy] = useState(opening);
  if (opening && !sameOpening(opening, openedBy)) {
    setOpenedBy(opening);
    setTab(opening.tab);
    if (opening.hoursView) setHoursView(opening.hoursView);
  }
  const pickTab = (next: ProfileTab) => {
    setTab(next);
    onDoor?.(profileDoorFor(next, hoursView));
  };
  const pickHoursView = (next: HoursView) => {
    setHoursView(next);
    onDoor?.(profileDoorFor("hours", next));
  };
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
          <GiveRoleDialog
            open={asking === "role"}
            onOpenChange={(open) => setAsking(open ? "role" : null)}
            memberId={member.id}
            name={name}
            dir={dir}
            givable={givable}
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
            line={dir.classNameOf(member?.pledge_class_id ?? null)}
            onCustom={() => setAsking("status")}
          />
          {tabs.length > 1 ? (
            <Tabs
              label={WORDS.tabs}
              value={shownTab}
              onChange={pickTab}
              tabs={tabs.map((key) => ({
                value: key,
                label: WORDS[key],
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
        <GiveRoleDialog
          open={asking === "role"}
          onOpenChange={(open) => setAsking(open ? "role" : null)}
          memberId={member.id}
          name={name}
          dir={dir}
          givable={givable}
          held={roleIds}
        />
      ) : null}
    </Pane>
  );
}

function sameOpening(a: ProfileOpening, b: ProfileOpening | undefined) {
  return (
    b !== undefined &&
    a.tab === b.tab &&
    a.hoursView === b.hoursView &&
    a.logHours === b.logHours
  );
}

/** Your face, name and class, and your status under your name (R9bStatus). */
function Header({
  name,
  userId,
  photoUrl,
  line,
  onCustom,
}: {
  name: string;
  userId: string;
  photoUrl: string | null;
  line: string | null;
  onCustom: () => void;
}) {
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  const entries: MenuEntry[] = [
    ...OWN_STATUSES.map((option) => ({
      label: MEMBER_STATUS_LABEL[option],
      detail: MEMBER_STATUS_HINT[option],
      icon: <Circle aria-hidden="true" />,
      checked: option === own.status,
      onSelect: () => own.setStatus(option),
    })),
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
        {line ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
        ) : null}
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
                aria-label={`${WORDS.status}: ${own.line}`}
                className={cn(
                  "fr:inline-flex fr:h-control-small fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:border-line fr:bg-transparent fr:px-3 fr:text-meta fr:text-text fr:hover:bg-fill-hover",
                  FOCUS_CLASS,
                )}
              >
                <span className="fr:truncate">{own.line}</span>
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

/** Bio, roles, then your facts as plain lines, a missing one reading Add. */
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
    </div>
  );
}

function FactLine({
  fact,
  onAdd,
}: {
  fact: OwnFact;
  onAdd: (focus: string | null) => void;
}) {
  let value: ReactNode;
  if (fact.value === null) {
    value = (
      <span className="fr:flex">
        <LinkButton size="meta" onClick={() => onAdd(ADD_FOCUS[fact.key])}>
          {WORDS.add}
        </LinkButton>
      </span>
    );
  } else {
    value = (
      <span className="fr:text-body fr:text-text">
        {fact.value}
        {fact.note ? (
          <span className="fr:text-text-muted"> · {fact.note}</span>
        ) : null}
      </span>
    );
  }
  return (
    <div
      role="listitem"
      className={cn(
        "fr:flex fr:min-h-row fr:min-w-0 fr:flex-col fr:justify-center fr:px-control-inset fr:py-2",
        fact.key === "email" && "fr:col-span-2",
      )}
    >
      <span className="fr:text-meta fr:text-text-muted">{fact.label}</span>
      {value}
    </div>
  );
}
