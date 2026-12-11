import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS,
  useCurrentUser,
  useDirectory,
  useMemberByUserId,
  useMemberDisplayNames,
  useConfirmAvatar,
  useRemoveAvatar,
  useRequestAvatarUploadUrl,
  useActiveChapterId,
} from "@repo/hooks";
import { cutChips } from "@repo/hooks/member-assignments";
import { errorCopy } from "@repo/hooks/error-copy";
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
} from "@repo/hooks/profile-records";
import { formatPhone } from "@repo/formatting";
import { PREVIEW_WORDS, SHELL_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { pickAndSetProfilePhoto } from "@/lib/more/profile-photo";
import { useChapterModules } from "../chat/chapter-modules";
import { useRingProofAllowed } from "../dev/ring-proof";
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
import { toast, toastLine } from "../ui/toast";
import { HoursTab } from "./hours-tab";
import { useOwnStatus } from "./own-status";
import { PointsTab } from "./points-tab";
import { StatusSheet } from "./status-sheet";
import { useProfileStudy } from "./study-panel";

/**
 * The Profile tab is your page (R9bPhones, #6454 step 3D5, #7437): web's
 * `frapp/profile/profile-pane.tsx` as the tab's own screen. Your face, your
 * name, your class, and your status under your name, which opens the status
 * sheet. No button for editing sits on it: Edit profile, Set a status and
 * Change photo are first in "...", then the shell's own entries (What's
 * new, Appearance, and while the new Frapp is a preview its two screens and
 * the way back), then Sign out. About holds your roles (three, then "N
 * more"), your bio and your facts, a missing one reading Add in its own
 * place, then your Settings.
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
  const [tab, setTab] = useState<ProfileTab>(opening?.tab ?? "about");
  const tabs = profileTabs({
    points: ready && modules.isEnabled("points"),
    hours: ready && modules.isEnabled("hours"),
  });
  const shownTab = tabs.includes(tab) ? tab : "about";
  const [hoursView, setHoursView] = useState<HoursView>(
    opening?.hoursView ?? "service",
  );
  // A route that names another tab while Profile is open (a notice tapped
  // in the inbox) moves it there.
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
  // The study session lives here, not in the Study panel, so a tap on
  // another tab or on Service doesn't stop its heartbeat or its pause on
  // leaving the app (#7438).
  const { study, primer } = useProfileStudy({
    shown: shownTab === "hours" && hoursView === "study",
  });
  // A running session is never hidden: when one turns up (adopted from the
  // server on opening, or started here), Profile shows it, once per session.
  const sessionId = study.session?.id ?? null;
  const revealedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionId || revealedRef.current === sessionId) return;
    revealedRef.current = sessionId;
    setTab("hours");
    setHoursView("study");
  }, [sessionId]);
  const edit = (focus: string | null = null) =>
    router.push(editProfilePath(focus));

  const more: MenuEntry[] = [
    { label: WORDS.editProfile, icon: "edit", onSelect: () => edit() },
    {
      label: WORDS.setStatus,
      icon: "react",
      onSelect: () => setStatusOpen(true),
    },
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
    // The ring proof (#7638): drawn for one tester's account on staging only.
    ...(ringProof
      ? [
          {
            label: "Ring switch test",
            icon: "filter" as const,
            onSelect: () => open(SHELL_PATHS.ringProof),
          },
        ]
      : []),
    // Your corners and spacing (#6720). A row here until your Settings are
    // built and hold the page (#6456).
    {
      label: SHELL_WORDS.appearance,
      icon: "edit",
      onSelect: () => open(settingsPageRoute({ id: "appearance" })),
    },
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
  const roles = dir.heldRolesOf(member?.role_ids ?? []);
  const cut = cutChips(roles, rolesOpen);
  const facts = ownFacts({
    profile,
    phoneShown: formatPhone(profile.phone),
    className,
    classWord: dir.classWord,
    graduatingWord: DIRECTORY_WORDS.graduating,
  });

  const about = (
    <View style={styles.body}>
      {roles.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.chips}>
            {cut.shown.map((role) => (
              <Chip key={role.id} label={role.name} />
            ))}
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
            onAdd={() => edit(ADD_FOCUS[fact.key])}
          />
        ))}
      </Group>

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
          {className ? <Text style={styles.line}>{className}</Text> : null}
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
              label: WORDS[key],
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
      {primer}
    </Screen>
  );
}

function FactLine({ fact, onAdd }: { fact: OwnFact; onAdd: () => void }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel} numberOfLines={1}>
        {fact.label}
      </Text>
      {fact.value === null ? (
        <View style={styles.factValueBox}>
          <LinkButton size="meta" label={WORDS.add} onPress={onAdd} />
        </View>
      ) : (
        <Text style={styles.factValue} numberOfLines={2} selectable>
          {fact.value}
          {fact.note ? (
            <Text style={styles.factNote}>{` · ${fact.note}`}</Text>
          ) : null}
        </Text>
      )}
    </View>
  );
}

/**
 * Change photo and Remove photo, the phone's form of web's
 * `frapp/profile/photo-change.tsx`: the pick, the crop to a square, the
 * upload and the confirm are `pickAndSetProfilePhoto`, today's Profile's
 * own, so a photo set from either is the same file.
 */
function usePhotoChange() {
  const chapterId = useActiveChapterId();
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  const remove = useRemoveAvatar();
  const [busy, setBusy] = useState(false);
  const pick = (source: "library" | "camera") => {
    if (!chapterId) {
      toast({ line: WORDS.photoNeedsChapter });
      return;
    }
    setBusy(true);
    void pickAndSetProfilePhoto(
      {
        requestUploadUrl: (body) => requestUrl.mutateAsync(body),
        confirm: (path) => confirm.mutateAsync(path),
      },
      source,
    ).then((result) => {
      setBusy(false);
      if (result.status === "updated") toast({ line: WORDS.photoUpdated });
      if (result.status === "refused")
        toast({ line: toastLine(WORDS.photoFailed, result.reason) });
    });
  };
  const drop = () => {
    setBusy(true);
    remove.mutate(undefined, {
      onSuccess: () => toast({ line: WORDS.photoRemoved }),
      onError: (error) =>
        toast({ line: toastLine(WORDS.photoFailed, errorCopy(error)) }),
      onSettled: () => setBusy(false),
    });
  };
  return { busy, pick, drop };
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[4] },
  who: {
    gap: space[2],
    alignItems: "center",
    paddingHorizontal: size.screenInset,
  },
  name: { ...text("display", "light"), color: color.text, textAlign: "center" },
  line: { ...text("meta"), color: color.textMuted },
  section: { gap: space[2], paddingHorizontal: size.screenInset },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  bio: { ...text("body"), color: color.text },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  factLabel: { ...text("label"), width: "33%", color: color.textMuted },
  factValue: { ...text("label"), flex: 1, color: color.text },
  factValueBox: { flex: 1, alignItems: "flex-start" },
  factNote: { ...text("label"), color: color.textMuted },
});

function sameOpening(a: ProfileOpening, b: ProfileOpening | undefined) {
  return (
    b !== undefined &&
    a.tab === b.tab &&
    a.hoursView === b.hoursView &&
    a.logHours === b.logHours
  );
}
