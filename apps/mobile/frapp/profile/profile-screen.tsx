import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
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
  type OwnFact,
} from "@repo/hooks/own-profile";
import {
  ownProfileComing,
  profileFigures,
  profileTabs,
  type ProfileDoor,
  type ProfileOpening,
} from "@repo/hooks/profile-records";
import { useProfileOpening } from "@repo/hooks/use-profile-opening";
import {
  nameCardLine,
  ownCardRoles,
  ownCardStatus,
  nameCardColour,
} from "@repo/hooks/name-card";
import { formatPhone } from "@repo/formatting";
import { pointsTitle } from "@repo/validation";
import { useChapterModules } from "../chat/chapter-modules";
import { MemberRolesSheet } from "../directory/member-roles-sheet";
import { OwnSettings, ProfileFoot } from "../settings/own-settings";
import { OwnNotifications } from "../shell/own-notifications";
import { editProfilePath } from "../shell/places";
import { paper } from "@repo/theme/paper";
import { color, size, space } from "@repo/theme/phone";
import { Figures } from "@repo/ui/phone/figures";
import { NameCard } from "@repo/ui/phone/name-card";
import { FactBars, FigureBars, ProfileBars } from "./profile-bars";
import { useAndroidBack } from "../ui/android-back";
import { Header } from "../ui/header";
import { Face } from "../ui/face";
import { FactRow } from "../ui/fact-row";
import { Menu, type MenuEntry, useMenu } from "../ui/menu";
import { pressTag } from "../ui/press-name";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine } from "../ui/states";
import { SectionHeader } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { HoursTab } from "./hours-tab";
import { useOwnDetailRows } from "./own-details";
import { useOwnStatus } from "./own-status";
import { usePhotoChange } from "./photo-change";
import { PickRolesSheet } from "./pick-roles-sheet";
import { PointsTab } from "./points-tab";
import { RolesSheet } from "./roles-sheet";
import { RecordPage } from "./record-page";
import { StatusSheet } from "./status-sheet";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * The Profile tab is your page (#9149), as web's
 * `frapp/profile/profile-pane.tsx` is: who you are on a name card, your
 * points and hours, your notifications, your settings, then the facts about you. Edit is the
 * bar's own button. On the card your photo opens its menu, your status its
 * sheet, and your roles the whole list. A number opens its page.
 *
 * A fact is read as a fact: no pencils. One you can change opens Edit profile
 * on its field when pressed; your empty facts are left out (Edit profile
 * lists them all). Your chapter's fields you haven't filled still read Add,
 * as this is their only editor.
 *
 * Points and Hours are pages of this tab (3D6, #7438), with a way back to
 * the profile. A route still opens either (3D7, #7439): `opening` is what the
 * tab's `open` (and New's `new`) names, `profileOpening`, so today's Points,
 * Service hours and Study screens and the inbox's notices land on them. What
 * is shown is said back through `onDoor`, so the next notice that names a
 * page moves it again.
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
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const memberRead = useMemberByUserId(profile?.id ?? "");
  const member = memberRead.data;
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
  const photoMenu = useMenu();
  const details = useOwnDetailRows();
  const [statusOpen, setStatusOpen] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const { tab, hoursView, show, pickTab, pickHoursView } = useProfileOpening(
    opening,
    onDoor,
  );
  const tabs = profileTabs({ points: pointsOn, hours: hoursOn });
  const shownTab = tabs.includes(tab) ? tab : "about";
  // The numbers are the same reads the pages lead with, so a number and
  // the page it opens never disagree.
  const pointsRead = useMyPoints("semester", undefined, { enabled: pointsOn });
  const standing = useActivityStanding({ enabled: hoursOn });
  const { nameComing, figuresComing, cardComing } = ownProfileComing({
    modules: modules.status,
    points: pointsRead,
    standing,
    directory: dir,
    member: memberRead,
    details,
    status: own,
  });
  const figures = profileFigures({
    points: { on: pointsOn, data: pointsRead.data },
    hours: { on: hoursOn, standing: standing.data },
    words,
  });
  // Android's back on Points or Hours goes back to the profile, as the
  // page's own does, rather than out of the app.
  useAndroidBack(shownTab !== "about" ? () => pickTab("about") : undefined);
  const edit = (focus: string | null = null) =>
    router.push(editProfilePath(focus));

  const pickable = usePickableRoles();
  const [picking, setPicking] = useState(false);
  const [givingSelf, setGivingSelf] = useState(false);
  if (!profile) {
    return (
      <Screen
        refreshable
        header={me.isError ? <Header title={WORDS.title} /> : undefined}
      >
        <View style={styles.page}>
          {me.isError ? <EmptyLine line={WORDS.loadFailed} /> : <ProfileBars />}
          <OwnNotifications />
          <OwnSettings />
          <ProfileFoot />
        </View>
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
    </>
  );

  if (shownTab !== "about") {
    // A page of its own, with the way back to your profile (the route says
    // which, so a notice lands here too).
    return (
      <RecordPage
        title={shownTab === "points" ? pointsTitle(words) : WORDS.hours}
        onBack={() => pickTab("about")}
      >
        {shownTab === "points" ? (
          <PointsTab />
        ) : (
          <HoursTab
            view={hoursView}
            onView={pickHoursView}
            logRequested={opening?.logHours ?? false}
            onLogOpened={onLogOpened}
          />
        )}
        {sheets}
      </RecordPage>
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

  const card = ownCardRoles(roles, canAddRole);
  const status = ownCardStatus(own);
  const numbers = [
    { key: "points", number: figures.points, open: () => pickTab("points") },
    {
      key: "service",
      number: figures.hours,
      open: () => show("hours", "service"),
    },
    { key: "study", number: figures.study, open: () => show("hours", "study") },
  ].flatMap(({ number, ...each }) => (number ? [{ ...each, ...number }] : []));

  return (
    <Screen
      bar={{
        main: { label: WORDS.edit, symbol: "edit", onPress: () => edit() },
      }}
      refreshable
    >
      <View style={styles.page}>
        {nameComing ? (
          <ProfileBars />
        ) : (
          <View style={styles.top}>
            <NameCard
              color={nameCardColour(profile.id)}
              face={
                <Pressable
                  {...pressTag(WORDS.changePhoto)}
                  accessibilityRole="button"
                  accessibilityLabel={WORDS.changePhoto}
                  onPress={photoMenu.openAt}
                >
                  <Face
                    size="card"
                    name={name}
                    src={profile.photoUrl ?? faces.avatarFor(profile.id)}
                    tint={faces.avatarTintFor(profile.id)}
                  />
                </Pressable>
              }
              name={name}
              line={nameCardLine({
                isAlumni: member?.is_alumni,
                major: profile.major,
                year: profile.graduationYear,
              })}
              status={
                status && {
                  ...status,
                  mark: (
                    <Symbol name="expand" size="small" tint={paper.inkLight} />
                  ),
                }
              }
              bio={profile.bio?.trim()}
              roles={card.roles}
              more={card.more}
              around={{
                status: (drawn) => (
                  <Pressable
                    {...pressTag(WORDS.setStatus)}
                    accessibilityRole="button"
                    accessibilityLabel={`${WORDS.status}, ${status?.word}`}
                    hitSlop={LINE_REACH}
                    onPress={() => setStatusOpen(true)}
                  >
                    {drawn}
                  </Pressable>
                ),
                roles: card.opens
                  ? (drawn) => (
                      <Pressable
                        {...pressTag(WORDS.roles)}
                        accessibilityRole="button"
                        accessibilityLabel={[
                          WORDS.roles,
                          ...roles.map((role) => role.name),
                        ].join(", ")}
                        hitSlop={LINE_REACH}
                        onPress={() => setRolesOpen(true)}
                      >
                        {drawn}
                      </Pressable>
                    )
                  : undefined,
              }}
            />
            {figuresComing ? (
              <FigureBars />
            ) : numbers.length > 0 ? (
              <Figures
                figures={numbers}
                around={({ key, label }, drawn) => {
                  const number = numbers.find((each) => each.key === key)!;
                  return (
                    <Pressable
                      {...pressTag(label)}
                      accessibilityRole="button"
                      accessibilityLabel={number.spoken}
                      onPress={number.open}
                      style={({ pressed }) => [
                        styles.figure,
                        pressed && styles.pressed,
                      ]}
                    >
                      {drawn}
                    </Pressable>
                  );
                }}
              />
            ) : null}
          </View>
        )}
        <OwnNotifications />
        <OwnSettings />
        <View>
          <SectionHeader title={WORDS.about} />
          {cardComing ? (
            <FactBars />
          ) : (
            <Group>
              {facts.map((fact) => (
                <OwnFactLine
                  key={`${fact.key} ${fact.value}`}
                  fact={fact}
                  onEdit={() => edit(ADD_FOCUS[fact.key])}
                />
              ))}
              {details.rows}
            </Group>
          )}
        </View>
        <ProfileFoot
          onPickRoles={
            pickable.roles.length > 0 ? () => setPicking(true) : undefined
          }
        />
      </View>
      <Menu
        at={photoMenu.at}
        entries={photoEntries}
        onClose={photoMenu.close}
        label={WORDS.changePhoto}
      />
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
 * One of your facts: a press opens Edit profile on its field, except your
 * class and email, which are your chapter's and read as plain text. A
 * birthday only you see carries the closed eye, its word "Only you".
 */
function OwnFactLine({ fact, onEdit }: { fact: OwnFact; onEdit: () => void }) {
  return (
    <FactRow
      label={fact.label}
      value={fact.value}
      mark={fact.note ? { symbol: "hidden", word: fact.note } : undefined}
      hint={WORDS.editProfile}
      track="Profile fact"
      onPress={ADD_FOCUS[fact.key] === null ? undefined : onEdit}
    />
  );
}

/** A line of the card answers a touch across 44. */
const LINE_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  page: { gap: space[5] },
  top: { gap: space[4], paddingHorizontal: size.screenInset },
  figure: { flex: 1 },
  pressed: { backgroundColor: color.fillActive },
});
