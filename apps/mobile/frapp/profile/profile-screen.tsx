import { useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import {
  DIRECTORY_WORDS,
  useActivityStanding,
  useCurrentUser,
  useDirectory,
  useMemberByUserId,
  useMemberDisplayNames,
  useMyPoints,
  usePickableRoles,
} from "@repo/hooks";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  ownProfileOf,
  profileRolesLine,
  type OwnFact,
} from "@repo/hooks/own-profile";
import {
  profileFigures,
  profileTabs,
  type ProfileDoor,
  type ProfileOpening,
} from "@repo/hooks/profile-records";
import { useProfileOpening } from "@repo/hooks/use-profile-opening";
import { formatPhone } from "@repo/formatting";
import { PREVIEW_WORDS, SHELL_WORDS, pointsTitle } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useChapterModules } from "../chat/chapter-modules";
import { useRingProofAllowed } from "../dev/ring-proof";
import { MemberRolesSheet } from "../directory/member-roles-sheet";
import {
  SHELL_PATHS,
  editProfilePath,
  settingsPageRoute,
} from "../shell/places";
import { useLeavePreview } from "../shell/use-leave-preview";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { type MenuEntry } from "../ui/menu";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { OwnFactRow, StackedRow } from "./fact-row";
import { HoursTab } from "./hours-tab";
import { useOwnDetailRows } from "./own-details";
import { useOwnStatus } from "./own-status";
import { usePhotoChange } from "./photo-change";
import { PickRolesSheet } from "./pick-roles-sheet";
import { PointsTab } from "./points-tab";
import { ProfileTop } from "./profile-top";
import { RolesSheet } from "./roles-sheet";
import { StatusSheet } from "./status-sheet";
import { useProfileStudy } from "./study-panel";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * The Profile tab is your page (#6454 step 3D5, #7437), rebuilt as one page
 * (Paul, 2026-12-14: "12 different surfaces on the same page... paradigm
 * shift"; picks: "Photo poster", "Two numbers that open pages"). Web's
 * `frapp/profile/profile-pane.tsx` draws the same, in the same order.
 *
 * Top to bottom: your photo as a poster with your name and status on it, or
 * a portrait when you have no photo (`profile-top.tsx`); your points and
 * service hours as two numbers, each opening its page; then one card: Bio,
 * Roles (three named, "and N more", the whole list on a press), your facts,
 * and your chapter's own fields. A fact is read as a fact: no pencils. One
 * you can change opens Edit profile on its field when pressed; your empty
 * facts are left out (Edit profile lists them all). Your chapter's fields
 * you haven't filled still read Add, as this card is their only editor.
 *
 * The round gear in the corner holds the options, your profile's first
 * (Edit profile, Set a status, Pick your roles while there is one to
 * pick), then the app's (Settings, Appearance, What's new), the preview's
 * test screens on a build for development or a tester's account only, then
 * Leave preview and Sign out. The photo's own rows open from the photo.
 *
 * Points and Hours are pages of this tab (3D6, #7438): a number opens one,
 * with a way back to the profile. A route still opens either (3D7, #7439):
 * `opening` is what the tab's `open` (and New's `new`) names,
 * `profileOpening`, so today's Points, Service hours and Study screens and
 * the inbox's notices land on them. What is shown is said back through
 * `onDoor`, so the next notice that names a page moves it again.
 */
export function ProfileScreen({
  opening,
  onDoor,
  onLogOpened,
}: {
  /** The page the route names. */
  opening?: ProfileOpening;
  /** The page shown, as the route names it (`null` for the profile). */
  onDoor?: (door: ProfileDoor | null) => void;
  /** New's Log hours is open: drop its mark from the route. */
  onLogOpened?: () => void;
} = {}) {
  const words = usePointWords();
  const router = useRouter();
  const open = useShellNav();
  const { signOut } = useAuthSession();
  const { leave, leaving } = useLeavePreview();
  const ringProof = useRingProofAllowed();
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const member = useMemberByUserId(profile?.id ?? "").data;
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const pointsOn = ready && modules.isEnabled("points");
  const hoursOn = ready && modules.isEnabled("hours");
  const dir = useDirectory({
    list: "actives",
    sort: null,
    pointsOn,
    serviceOn: hoursOn,
  });
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  const photo = usePhotoChange();
  const details = useOwnDetailRows();
  const [statusOpen, setStatusOpen] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const { tab, hoursView, show, pickTab, pickHoursView } = useProfileOpening(
    opening,
    onDoor,
  );
  const tabs = profileTabs({ points: pointsOn, hours: hoursOn });
  const shownTab = tabs.includes(tab) ? tab : "about";
  // The two numbers are the same reads the pages lead with, so a number and
  // the page it opens never disagree.
  const pointsRead = useMyPoints("semester", undefined, { enabled: pointsOn });
  const standing = useActivityStanding({ enabled: hoursOn });
  const figures = profileFigures({
    points: { on: pointsOn, data: pointsRead.data },
    hours: { on: hoursOn, standing: standing.data },
    words,
  });
  // The study session lives here, not in the Study panel, so a move to
  // another page doesn't stop its heartbeat or its pause on leaving the app
  // (#7438).
  const { study, primer } = useProfileStudy({
    shown: shownTab === "hours" && hoursView === "study",
  });
  // A running session is never hidden: when one turns up (adopted from the
  // server on opening, or started here), Profile shows it, once per session.
  const sessionId = study.session?.id ?? null;
  // Shown through `show`, so the route names Study too and a notice that
  // names another page still moves it.
  const revealedRef = useRef<string | null>(null);
  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });
  useEffect(() => {
    if (!sessionId || revealedRef.current === sessionId) return;
    revealedRef.current = sessionId;
    showRef.current("hours", "study");
  }, [sessionId]);
  // Android's back on Points or Hours goes back to the profile, as the
  // header's arrow does, rather than out of the app. Only while this tab is
  // in front (every tab stays mounted), and one subscription for the page's
  // life reading the latest `pickTab`: re-subscribing on each render would
  // put it above a sheet opened on the page, which must answer back first
  // (`ui/layer.tsx` says why).
  const focused = useIsFocused();
  const onPage = shownTab !== "about" && focused;
  const backToProfile = useRef(() => pickTab("about"));
  useEffect(() => {
    backToProfile.current = () => pickTab("about");
  });
  useEffect(() => {
    if (!onPage) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      backToProfile.current();
      return true;
    });
    return () => sub.remove();
  }, [onPage]);
  const edit = (focus: string | null = null) =>
    router.push(editProfilePath(focus));

  const pickable = usePickableRoles();
  const [picking, setPicking] = useState(false);
  const [givingSelf, setGivingSelf] = useState(false);
  // The preview's test screens, on a build for development or the tester's
  // account the ring proof names (#7638), never anyone else's.
  const tests = __DEV__ || ringProof;

  const settingsMenu: MenuEntry[] = [
    { label: WORDS.editProfile, icon: "edit", onSelect: () => edit() },
    {
      label: WORDS.setStatus,
      icon: "react",
      onSelect: () => setStatusOpen(true),
    },
    ...(pickable.roles.length > 0
      ? [
          {
            label: WORDS.pickRoles,
            icon: "people" as const,
            onSelect: () => setPicking(true),
          },
        ]
      : []),
    "separator",
    {
      label: SHELL_WORDS.settings,
      icon: "settings",
      onSelect: () => open(SHELL_PATHS.settings),
    },
    // Your corners and spacing (#6720). A row here until your Settings are
    // built and hold the page (#6456).
    {
      label: SHELL_WORDS.appearance,
      icon: "edit",
      onSelect: () => open(settingsPageRoute({ id: "appearance" })),
    },
    {
      label: SHELL_WORDS.whatsNew,
      icon: "news",
      onSelect: () => open(SHELL_PATHS.whatsNew),
    },
    ...testScreenEntries(tests, open),
    "separator",
    {
      label: PREVIEW_WORDS.leave,
      icon: "back",
      disabled: leaving,
      onSelect: leave,
    },
    {
      label: SHELL_WORDS.signOut,
      icon: "leave",
      onSelect: () => void signOut(),
    },
  ];
  const gear = { label: SHELL_WORDS.settings };

  if (!profile) {
    return (
      <Screen
        header={
          <Header
            title={WORDS.title}
            more={settingsMenu}
            moreIsSettings={gear}
          />
        }
      >
        {me.isError ? (
          <EmptyLine line={WORDS.loadFailed} />
        ) : (
          <Skeleton label={WORDS.loading}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="none" />
          </Skeleton>
        )}
      </Screen>
    );
  }

  const sheets = (
    <>
      <StatusSheet open={statusOpen} onClose={() => setStatusOpen(false)} />
      <PickRolesSheet
        open={picking}
        onClose={() => setPicking(false)}
        pickable={pickable}
      />
      {details.editors}
      {primer}
    </>
  );

  if (shownTab !== "about") {
    // A page of its own, with the way back to your profile (the route says
    // which, so a notice lands here too).
    return (
      <Screen
        header={
          <Header
            lead="back"
            backTo={WORDS.title}
            onLead={() => pickTab("about")}
            title={shownTab === "points" ? pointsTitle(words) : WORDS.hours}
          />
        }
      >
        {shownTab === "points" ? (
          <PointsTab />
        ) : (
          <HoursTab
            view={hoursView}
            onView={pickHoursView}
            study={study}
            logRequested={opening?.logHours ?? false}
            onLogOpened={onLogOpened}
          />
        )}
        {sheets}
      </Screen>
    );
  }

  const name = profile.displayName ?? "";
  const className = dir.classNameOf(member?.pledge_class_id ?? null);
  const roleIds = member?.role_ids ?? [];
  const roles = dir.heldRolesOf(roleIds);
  // An officer gives themselves a role from the same list as a member's
  // page (#7898 row 2), as web's pane does.
  const givable = member
    ? dir.givableRolesFor({ userId: profile.id, roleIds })
    : [];
  const canAddRole = dir.can.giveRole && givable.length > 0;
  const facts = ownFacts({
    profile,
    phoneShown: formatPhone(profile.phone),
    className,
    classWord: dir.classWord,
    graduatingWord: DIRECTORY_WORDS.graduating,
  }).filter((fact) => fact.value !== null);
  const bio = profile.bio?.trim() ?? "";
  const photoSrc = profile.photoUrl ?? faces.avatarFor(profile.id) ?? null;
  const photoEntries: MenuEntry[] = [
    {
      label: WORDS.takePhoto,
      icon: "camera",
      disabled: photo.busy,
      onSelect: () => photo.pick("camera"),
    },
    {
      label: WORDS.choosePhoto,
      icon: "photo",
      disabled: photo.busy,
      onSelect: () => photo.pick("library"),
    },
    // Destroys something: red, and last (the menu's rule).
    ...(profile.photoUrl
      ? [
          "separator" as const,
          {
            label: WORDS.removePhoto,
            icon: "delete" as const,
            danger: true,
            disabled: photo.busy,
            onSelect: photo.drop,
          },
        ]
      : []),
  ];

  const card = [
    ...(bio
      ? [
          <StackedRow key="bio" label={WORDS.bio} spoken={`${WORDS.bio}: ${bio}`}>
            <Text style={styles.value}>{bio}</Text>
          </StackedRow>,
        ]
      : []),
    ...(roles.length > 0 || canAddRole
      ? [
          <RolesRow
            key="roles"
            roles={roles}
            onPress={() => setRolesOpen(true)}
          />,
        ]
      : []),
    ...facts.map((fact) => (
      <FactLine
        key={fact.key}
        fact={fact}
        onEdit={() => edit(ADD_FOCUS[fact.key])}
      />
    )),
    ...details.rows,
  ];

  return (
    <Screen
      headerFloats
      bleed={typeof photoSrc === "string"}
      header={
        <Header thing={WORDS.title} more={settingsMenu} moreIsSettings={gear} />
      }
    >
      <ProfileTop
        name={name}
        photoUrl={typeof photoSrc === "string" ? photoSrc : null}
        tint={faces.avatarTintFor(profile.id)}
        status={
          own.status
            ? { status: own.status, line: own.line, until: own.until }
            : null
        }
        onStatus={() => setStatusOpen(true)}
        photoEntries={photoEntries}
        points={figures.points}
        hours={figures.hours}
        onPoints={() => pickTab("points")}
        onHours={() => pickTab("hours")}
      />
      {card.length > 0 ? (
        <View style={styles.card}>
          <Group>{card}</Group>
        </View>
      ) : null}
      {sheets}
      <RolesSheet
        open={rolesOpen}
        onClose={() => setRolesOpen(false)}
        roles={roles}
        onAddRole={canAddRole && member ? () => setGivingSelf(true) : undefined}
      />
      {member ? (
        <MemberRolesSheet
          open={givingSelf}
          onClose={() => setGivingSelf(false)}
          memberId={member.id}
          userId={profile.id}
          name={name}
          dir={dir}
          held={roleIds}
        />
      ) : null}
    </Screen>
  );
}

/**
 * Your roles on the card: the first three by name, "and N more" muted, a
 * press opening them all (`RolesSheet`). With none yet (an officer who may
 * give themselves one), the row still opens the sheet with Add role.
 */
function RolesRow({
  roles,
  onPress,
}: {
  roles: readonly { id: string; name: string }[];
  onPress: () => void;
}) {
  const { line, more, spoken } = profileRolesLine(roles);
  return (
    <StackedRow
      label={WORDS.roles}
      spoken={spoken}
      onPress={onPress}
      trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
    >
      <Text style={styles.value}>
        {line}
        {more ? <Text style={styles.muted}> {more}</Text> : null}
      </Text>
    </StackedRow>
  );
}

/**
 * The preview's test screens in Profile's gear, in their own group: the
 * gallery, the glass test and the ring switch test, only where `shown`
 * (a build for development, or the ring proof's tester, #7898 row 9).
 */
export function testScreenEntries(
  shown: boolean,
  open: (path: string) => void,
): MenuEntry[] {
  if (!shown) return [];
  return [
    "separator",
    {
      label: PREVIEW_WORDS.gallery,
      icon: "photo",
      onSelect: () => open(SHELL_PATHS.gallery),
    },
    {
      label: PREVIEW_WORDS.glassTest,
      icon: "filter",
      onSelect: () => open(SHELL_PATHS.glassTest),
    },
    {
      label: "Ring switch test",
      icon: "filter",
      onSelect: () => open(SHELL_PATHS.ringProof),
    },
  ];
}

/**
 * One of your facts: a press opens Edit profile on its field, except your
 * class and email, which are your chapter's and read as plain text. A
 * birthday only you see carries the closed eye, its word "Only you".
 */
function FactLine({ fact, onEdit }: { fact: OwnFact; onEdit: () => void }) {
  const editable = ADD_FOCUS[fact.key] !== null;
  return (
    <OwnFactRow
      label={fact.label}
      value={fact.value}
      mark={fact.note ? { symbol: "hidden", word: fact.note } : undefined}
      onEdit={editable ? onEdit : undefined}
    />
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: space[5], paddingBottom: space[4] },
  value: { ...text("label"), color: color.text },
  muted: { color: color.textMuted },
});
