import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS,
  useCurrentUser,
  useDirectory,
  useMemberByUserId,
  useMemberDisplayNames,
  usePickableRoles,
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
import { color, size, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { type MenuEntry } from "../ui/menu";
import { PickerPill } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Tabs } from "../ui/segments";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { OwnFactRow } from "./fact-row";
import { HoursTab } from "./hours-tab";
import { OwnDetails } from "./own-details";
import { useOwnStatus } from "./own-status";
import { usePhotoChange } from "./photo-change";
import { PickRolesSheet } from "./pick-roles-sheet";
import { PointsTab } from "./points-tab";
import { StatusSheet } from "./status-sheet";
import { useProfileStudy } from "./study-panel";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * The Profile tab is your page (R9bPhones, #6454 step 3D5, #7437): web's
 * `frapp/profile/profile-pane.tsx` as the tab's own screen. Your face, your
 * name, and your status under your name, which opens the status sheet (your
 * class is a fact below, not said twice, #7898 row 10). No button for
 * editing sits on it: "..." holds, in its groups (#7898 row 9), Edit
 * profile, Set a status and Pick your roles (while there is one to pick);
 * the photo; What's new and Appearance; the preview's test screens, on a
 * build for development or a tester's account only; then Leave preview and
 * Sign out. About holds your roles (three, then "N more", and Add role for
 * an officer who may give themselves one), your bio, your facts, each a
 * row that opens Edit profile on its field, a missing one reading Add in
 * its own place (your class and email are your chapter's and plain), your
 * More details (`own-details.tsx`), then your Settings.
 *
 * Points and Hours are tabs under your status (3D6, #7438; R9bPhones), each
 * only where the chapter uses its module, as web's pane draws them:
 * `points-tab.tsx` and `hours-tab.tsx`. About holds today's content.
 *
 * Edit profile is its own screen (`edit-profile-screen.tsx`), pushed over
 * this one; a draft left there comes back when it opens again (R9bDraft).
 *
 * A route opens a tab (3D7, #7439), as web's `?open=`: `opening` is what
 * the tab's `open` (and New's `new`) names, `profileOpening`. Today's
 * Points, Service hours and Study screens open here at the flip, and so do
 * the inbox's Points and Service hours notices. The tab picked is said back
 * through `onDoor`, so the next notice that names a tab moves it again.
 */
export function ProfileScreen({
  opening,
  onDoor,
  onLogOpened,
}: {
  /** The tab the route names. */
  opening?: ProfileOpening;
  /** The tab picked, as the route names it (`null` for About). */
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
  const dir = useDirectory({
    list: "actives",
    sort: null,
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
  });
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  const photo = usePhotoChange();
  const [statusOpen, setStatusOpen] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const { tab, hoursView, show, pickTab, pickHoursView } = useProfileOpening(
    opening,
    onDoor,
  );
  const tabs = profileTabs({
    points: ready && modules.isEnabled("points"),
    hours: ready && modules.isEnabled("hours"),
  });
  const shownTab = tabs.includes(tab) ? tab : "about";
  // The study session lives here, not in the Study panel, so a tap on
  // another tab or on Service doesn't stop its heartbeat or its pause on
  // leaving the app (#7438).
  const { study, primer } = useProfileStudy({
    shown: shownTab === "hours" && hoursView === "study",
  });
  // A running session is never hidden: when one turns up (adopted from the
  // server on opening, or started here), Profile shows it, once per session.
  const sessionId = study.session?.id ?? null;
  // Shown through `show`, so the route names Study too and a notice that
  // names another tab still moves it.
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
  const edit = (focus: string | null = null) =>
    router.push(editProfilePath(focus));

  const pickable = usePickableRoles();
  const [picking, setPicking] = useState(false);
  const [givingSelf, setGivingSelf] = useState(false);
  // The preview's test screens, on a build for development or the tester's
  // account the ring proof names (#7638), never anyone else's.
  const tests = __DEV__ || ringProof;

  const more: MenuEntry[] = [
    { label: WORDS.editProfile, icon: "edit", onSelect: () => edit() },
    {
      label: WORDS.setStatus,
      icon: "status",
      onSelect: () => setStatusOpen(true),
    },
    ...(pickable.roles.length > 0
      ? [
          {
            label: WORDS.pickRoles,
            icon: "roles" as const,
            onSelect: () => setPicking(true),
          },
        ]
      : []),
    "separator",
    // R15Profile's photo sheet: take one or choose one.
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
    "separator",
    {
      label: SHELL_WORDS.whatsNew,
      icon: "news",
      onSelect: () => open(SHELL_PATHS.whatsNew),
    },
    // Your corners and spacing (#6720). A row here until your Settings are
    // built and hold the page (#6456).
    {
      label: SHELL_WORDS.appearance,
      icon: "appearance",
      onSelect: () => open(settingsPageRoute({ id: "appearance" })),
    },
    ...testScreenEntries(tests, open),
    "separator",
    {
      label: PREVIEW_WORDS.leave,
      icon: "undo",
      disabled: leaving,
      onSelect: leave,
    },
    {
      label: SHELL_WORDS.signOut,
      icon: "leave",
      onSelect: () => void signOut(),
    },
    // Destroys something: red, and last (the menu's rule).
    ...(profile?.photoUrl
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

  const settings = (
    <Group>
      <Row
        size="base"
        lead={<Symbol name="settings" tint={color.textMuted} />}
        title={SHELL_WORDS.settings}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() => open(SHELL_PATHS.settings)}
      />
    </Group>
  );

  if (!profile) {
    return (
      <Screen header={<Header title={WORDS.title} more={more} />}>
        {me.isError ? (
          <EmptyLine line={WORDS.loadFailed} />
        ) : (
          <Skeleton label={WORDS.loading}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="none" />
          </Skeleton>
        )}
        {settings}
      </Screen>
    );
  }

  const name = profile.displayName ?? "";
  const className = dir.classNameOf(member?.pledge_class_id ?? null);
  const roleIds = member?.role_ids ?? [];
  const roles = dir.heldRolesOf(roleIds);
  const cut = cutChips(roles, rolesOpen);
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
  });

  const about = (
    <View style={styles.body}>
      {roles.length > 0 || canAddRole ? (
        <View style={styles.section}>
          <View style={styles.chips}>
            {cut.shown.map((role) => (
              <Chip key={role.id} label={role.name} />
            ))}
            {canAddRole ? (
              <Chip
                label={WORDS.addRole}
                tone="on"
                onPress={() => setGivingSelf(true)}
              />
            ) : null}
          </View>
          {cut.toggle ? (
            <LinkButton
              size="meta"
              label={
                cut.toggle.expands
                  ? WORDS.moreRoles(cut.hidden)
                  : WORDS.fewerRoles
              }
              onPress={() => setRolesOpen(cut.toggle!.expands)}
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.section}>
        {profile.bio?.trim() ? (
          <Text style={styles.bio}>{profile.bio.trim()}</Text>
        ) : (
          <LinkButton
            size="meta"
            label={WORDS.noBio}
            onPress={() => edit("bio")}
          />
        )}
      </View>

      <Group>
        {facts.map((fact) => (
          <FactLine
            key={fact.key}
            fact={fact}
            onEdit={() => edit(ADD_FOCUS[fact.key])}
          />
        ))}
      </Group>

      <OwnDetails />

      {settings}
    </View>
  );

  return (
    <Screen header={<Header thing={WORDS.title} more={more} />}>
      <View style={styles.body}>
        <View style={styles.who}>
          <Face
            size="large"
            name={name}
            src={profile.photoUrl ?? faces.avatarFor(profile.id)}
            tint={faces.avatarTintFor(profile.id)}
            away={own.away}
          />
          <Text style={styles.name} accessibilityRole="header">
            {name}
          </Text>
          {own.status ? (
            <PickerPill
              shown={own.until ? `${own.line} · ${own.until}` : own.line}
              label={WORDS.status}
              size="small"
              held={statusOpen}
              onPress={() => setStatusOpen(true)}
            />
          ) : null}
        </View>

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
                    view={hoursView}
                    onView={pickHoursView}
                    study={study}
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
      </View>
      <StatusSheet open={statusOpen} onClose={() => setStatusOpen(false)} />
      <PickRolesSheet
        open={picking}
        onClose={() => setPicking(false)}
        pickable={pickable}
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
      {primer}
    </Screen>
  );
}

/**
 * The preview's test screens in Profile's "...", in their own group: the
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
 * One of your facts: a row that opens Edit profile on its field, except
 * your class and email, which are your chapter's and read as plain text, the
 * class with a lock whose word says so. A birthday only you see carries the
 * closed eye, its word "Only you".
 */
function FactLine({ fact, onEdit }: { fact: OwnFact; onEdit: () => void }) {
  const editable = ADD_FOCUS[fact.key] !== null;
  return (
    <OwnFactRow
      label={fact.label}
      value={fact.value}
      mark={
        fact.key === "class"
          ? { symbol: "lock", word: WORDS.nameLocked }
          : fact.note
            ? { symbol: "hidden", word: fact.note }
            : undefined
      }
      onEdit={editable ? onEdit : undefined}
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[4] },
  who: {
    gap: space[2],
    alignItems: "center",
    paddingHorizontal: size.screenInset,
  },
  name: { ...text("display", "light"), color: color.text, textAlign: "center" },
  section: { gap: space[2], paddingHorizontal: size.screenInset },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  bio: { ...text("body"), color: color.text },
});
