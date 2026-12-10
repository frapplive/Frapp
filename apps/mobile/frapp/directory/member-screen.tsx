import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  dmChannelIdOf,
  memberFacts,
  useBlockedUserIds,
  useCorrectMemberProfile,
  useDirectory,
  useGetOrCreateDm,
  useGiveRole,
  useMemberByUserId,
  useMemberDisplayNames,
  useRemoveMember,
  useStandings,
  type Directory,
  type MemberFact,
  memberCorrection,
} from "@repo/hooks";
import { cutChips } from "@repo/hooks/member-assignments";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import {
  messageRowDescription,
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import { formatWeekdayDay } from "@repo/formatting";
import {
  MEMBER_CONTACT_COPY,
  needsBaseRole,
  phoneReachStateLabel,
} from "@repo/validation";
import { useChapterModules } from "../chat/chapter-modules";
import { channelPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { type MenuEntry } from "../ui/menu";
import { PickerList } from "../ui/picker";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { toast, toastLine } from "../ui/toast";

/**
 * A member's page on the phone (R8Phones' second and last screens,
 * R15Directory's alumnus on the phone; #6454 step 3D3), web's
 * `frapp/directory/member-pane.tsx` as a pushed screen, back to where it
 * was opened from (the Directory, a channel's members, who reacted). It
 * reads like a contact: Message, Call and Text sized to their words, then
 * their facts as plain lines (each email and number with Copy), then their
 * roles as chips, three and "N more", then Points with their place in the
 * chapter. An alumnus leads with where they are now and has Email instead
 * of Call and Text, and no points. An officer on a member who has no base
 * role yet sees it, with Add role beside it.
 *
 * The rare actions are behind "...", each only for someone who may use it,
 * as the member read says: Edit name and year, Give a role, and Remove from
 * the chapter last and red, after asking.
 */
export function MemberScreen({ userId }: { userId: string }) {
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const dir = useDirectory({
    list: "actives",
    sort: null,
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
  });
  const router = useRouter();
  const read = useMemberByUserId(userId);
  const row = dir.rowFor(userId);
  const profile = read.data;
  const name = row?.name ?? profile?.display_name ?? "";
  const [asking, setAsking] = useState<"edit" | "role" | "remove" | null>(null);
  // An address the list doesn't hold is read again once before it is
  // called gone (#4084's rule), as web's pane does.
  const gone = useGoneAfterRecheck(userId, dir.read, (rows, id) =>
    rows.some((each) => each.user_id === id),
  );

  if (!row && !profile) {
    return (
      <Screen header={<Header lead="back" thing={name || WORDS.title} />}>
        {gone || read.isError ? (
          <EmptyLine line={WORDS.memberGone} />
        ) : (
          <Skeleton label={WORDS.memberLoading}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="none" />
          </Skeleton>
        )}
      </Screen>
    );
  }

  const member = { ...row?.member, ...profile } as NonNullable<typeof profile>;
  // The roles the viewer may give this member, by the rank rules too.
  const givable = dir.givableRolesFor({
    userId,
    roleIds: member.role_ids ?? [],
  });
  const more: MenuEntry[] = [
    ...(profile?.viewer_can_edit_profile
      ? [
          {
            label: WORDS.editNameAndYear,
            icon: "edit" as const,
            onSelect: () => setAsking("edit"),
          },
        ]
      : []),
    ...(dir.can.giveRole && givable.length > 0
      ? [
          {
            label: WORDS.giveRole,
            icon: "invite" as const,
            onSelect: () => setAsking("role"),
          },
        ]
      : []),
    ...(profile?.viewer_can_remove
      ? [
          "separator" as const,
          {
            label: WORDS.removeFrom(dir.chapterName ?? WORDS.title),
            icon: "leave" as const,
            danger: true,
            onSelect: () => setAsking("remove"),
          },
        ]
      : []),
  ];
  // A lone separator before nothing is no menu.
  const entries = more.filter(
    (entry, index) => entry !== "separator" || index > 0,
  );

  return (
    <Screen
      header={<Header lead="back" thing={name || WORDS.title} more={entries} />}
    >
      <MemberBody
        member={member}
        name={name}
        dir={dir}
        onAddRole={givable.length > 0 ? () => setAsking("role") : undefined}
      />
      {profile ? (
        <>
          <EditNameDialog
            open={asking === "edit"}
            onClose={() => setAsking(null)}
            memberId={profile.id}
            name={profile.display_name}
            year={profile.graduation_year}
          />
          <GiveRoleSheet
            open={asking === "role"}
            onClose={() => setAsking(null)}
            memberId={profile.id}
            name={name}
            dir={dir}
            givable={givable}
            held={profile.role_ids}
          />
          <RemoveDialog
            open={asking === "remove"}
            onClose={() => setAsking(null)}
            memberId={profile.id}
            name={name}
            chapterName={dir.chapterName ?? WORDS.title}
            onRemoved={() => {
              if (router.canGoBack()) router.back();
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}

type Member = NonNullable<ReturnType<typeof useMemberByUserId>["data"]>;

function MemberBody({
  member,
  name,
  dir,
  onAddRole,
}: {
  member: Member;
  name: string;
  dir: Directory;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
}) {
  const router = useRouter();
  const faces = useMemberDisplayNames();
  const userId = member.user_id;
  const alumnus = member.is_alumni === true;
  const [rolesOpen, setRolesOpen] = useState(false);

  // Message: another real member you haven't blocked (`message-member`).
  const blockList = useBlockedUserIds();
  const dm = useGetOrCreateDm({ awaitRefetch: false });
  const messageState = messageRowState({
    memberId: otherRealMemberId(userId, dir.viewerId),
    blockList,
  });
  const message = () => {
    if (messageState.kind === "retry") {
      blockList.retry();
      return;
    }
    if (messageState.kind !== "ready") return;
    dm.mutate(
      { member_id: userId },
      {
        onSuccess: (data) => {
          const channelId = dmChannelIdOf(data);
          if (channelId) router.push(channelPath(channelId));
          else toast({ line: startDmFailedTitle(name) });
        },
        onError: (error) =>
          toast({
            line: toastLine(startDmFailedTitle(name), errorCopy(error)),
          }),
      },
    );
  };

  // Their line: an office (R8Phones), an alumnus's class and city, or for a
  // member who joined lately how they came in, from the Invited list an
  // officer reads.
  const joined = dir.invited.recent.find(
    (entry) => entry.status === "joined" && entry.joined_user_id === userId,
  );
  const joinedDay = formatWeekdayDay(joined?.joined_at ?? member.created_at);
  const line = alumnus
    ? (dir.rowFor(userId)?.line ?? null)
    : member.has_completed_onboarding !== true || joined
      ? [
          joinedDay ? WORDS.joinedOn(joinedDay) : null,
          joined
            ? joined.reusable
              ? WORDS.joinedWithLink
              : joined.invited_by_name.trim()
                ? WORDS.invitedBy(joined.invited_by_name.trim())
                : null
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : dir.titleOf(member.role_ids ?? []);

  const facts = memberFacts({
    member,
    className: dir.classNameOf(member.pledge_class_id),
    classWord: dir.classWord,
    place: dir.placeOf(userId),
  });
  const reach = dir.reachOf(userId);
  const phone = facts.find((fact) => fact.key === "phone")?.raw ?? null;
  const email = member.email?.trim() || null;

  // Roles, highest first, the Everyone role left out (three, then "N more").
  const held = dir.heldRolesOf(member.role_ids ?? []);
  const cut = cutChips(held, rolesOpen);
  // Asked of the roles themselves, not the row's line, which may lead with
  // an office ("Secretary · No base role yet").
  const missingBase =
    dir.can.giveRole &&
    !alumnus &&
    needsBaseRole(dir.roles, member.role_ids ?? []);

  // Points: the semester's total and place, for an active in a chapter that
  // keeps points (`GET /v1/points/leaderboard` is readable to anyone with
  // members:view, as web's page says).
  const showsPoints = dir.modules.points && !alumnus;
  const standings = useStandings(showsPoints ? "points" : null, "semester");
  const rank = showsPoints ? standings.rankOf(userId) : null;
  const open = (address: string) =>
    void Linking.openURL(address).catch(() => undefined);

  return (
    <View style={styles.body}>
      <View style={styles.who}>
        <Face
          size="large"
          name={name}
          src={faces.avatarFor(userId)}
          tint={faces.avatarTintFor(userId)}
        />
        <View>
          <Text
            style={styles.name}
            numberOfLines={2}
            accessibilityRole="header"
          >
            {name}
          </Text>
          {line ? <Text style={styles.line}>{line}</Text> : null}
        </View>
        <View style={styles.actions}>
          {messageState.kind !== "hidden" ? (
            <Button
              variant="main"
              size="base"
              label={WORDS.message}
              pending={dm.isPending || messageState.kind === "checking"}
              unmet={
                messageState.kind === "waitingForNetwork"
                  ? messageRowDescription(messageState)
                  : null
              }
              onPress={message}
            />
          ) : null}
          {alumnus ? (
            email ? (
              <Button
                size="base"
                variant="quiet"
                label={WORDS.email}
                onPress={() => open(`mailto:${email}`)}
              />
            ) : null
          ) : phone ? (
            <>
              <Button
                size="base"
                variant="quiet"
                label={WORDS.call}
                onPress={() => open(`tel:${dialable(phone)}`)}
              />
              <Button
                size="base"
                variant="quiet"
                label={WORDS.text}
                onPress={() => open(`sms:${dialable(phone)}`)}
              />
            </>
          ) : null}
        </View>
        {messageState.kind === "retry" || messageState.kind === "checking" ? (
          <Text style={styles.line}>{messageRowDescription(messageState)}</Text>
        ) : null}
      </View>

      {missingBase ? (
        <Section title={WORDS.roles}>
          <View style={styles.chips}>
            <Chip label={WORDS.noBaseRoleYet} />
            {onAddRole ? (
              <Chip label={WORDS.addRole} tone="on" onPress={onAddRole} />
            ) : null}
          </View>
        </Section>
      ) : null}

      {facts.length > 0 || reach ? (
        <Group>
          {facts.map((fact) => (
            <FactRow key={fact.key} fact={fact} />
          ))}
          {reach ? (
            <FactRow
              fact={{
                key: "phone",
                label: WORDS.phoneApp,
                value: phoneReachStateLabel(reach.state),
              }}
              plain
            />
          ) : null}
        </Group>
      ) : null}

      {!missingBase && held.length > 0 ? (
        <Section title={WORDS.roles} count={held.length}>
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
        </Section>
      ) : null}

      {showsPoints && !standings.isLoading && !standings.isError ? (
        <Group>
          <View style={styles.fact}>
            <Text style={styles.pointsLabel}>{WORDS.points}</Text>
            <Text style={styles.pointsValue}>
              {WORDS.pointsLine(
                standings.figure(standings.totalOf(userId)),
                rank !== null ? WORDS.placeOf(rank, dir.counts.actives) : null,
              )}
            </Text>
          </View>
        </Group>
      ) : null}
    </View>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
        {count !== undefined ? (
          <Text style={styles.sectionCount}>{`  ${count}`}</Text>
        ) : null}
      </Text>
      {children}
    </View>
  );
}

/** One fact as a plain line: its label, its value, and Copy for an email or number. */
function FactRow({
  fact,
  plain = false,
}: {
  fact: MemberFact;
  plain?: boolean;
}) {
  const copy =
    plain || (fact.key !== "email" && fact.key !== "phone")
      ? null
      : fact.key === "email"
        ? {
            label: MEMBER_CONTACT_COPY.copyEmail,
            failed: MEMBER_CONTACT_COPY.copyEmailFailed,
          }
        : {
            label: MEMBER_CONTACT_COPY.copyPhone,
            failed: MEMBER_CONTACT_COPY.copyPhoneFailed,
          };
  return (
    <View style={styles.fact} accessible={!copy}>
      <Text style={styles.factLabel} numberOfLines={1}>
        {fact.label}
      </Text>
      <Text style={styles.factValue} numberOfLines={1} selectable>
        {fact.value}
      </Text>
      {copy ? (
        <CopyButton
          value={fact.raw ?? fact.value}
          label={copy.label}
          failed={copy.failed}
        />
      ) : null}
    </View>
  );
}

/** Edit name and year (R15Directory's officer "..."): a short dialog, saved on Save. */
function EditNameDialog({
  open,
  onClose,
  memberId,
  name,
  year,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  name: string;
  year: number | null;
}) {
  const [draftName, setDraftName] = useState(name);
  const [draftYear, setDraftYear] = useState(year ? String(year) : "");
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Opened again: it starts from what is saved.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraftName(name);
      setDraftYear(year ? String(year) : "");
      setTried(false);
    }
  }
  const save = useCorrectMemberProfile();
  const check = memberCorrection(
    { name, year },
    { name: draftName, year: draftYear },
  );
  const submit = () => {
    setTried(true);
    if (!check.patch) return;
    // Only what changed is sent (`correctionPatch`); nothing changed closes.
    if (Object.keys(check.patch).length === 0) {
      onClose();
      return;
    }
    save.mutate(
      { id: memberId, ...check.patch },
      {
        onSuccess: () => {
          toast({ line: WORDS.saved });
          onClose();
        },
        onError: (error) =>
          toast({ line: toastLine(WORDS.saveFailed, errorCopy(error)) }),
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORDS.editNameAndYear}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={WORDS.save}
            pending={save.isPending}
            onPress={submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={WORDS.nameLabel} error={tried ? check.nameError : null}>
          <TextField
            size="base"
            value={draftName}
            onChangeText={setDraftName}
          />
        </Field>
        <Field label={WORDS.yearLabel} error={tried ? check.yearError : null}>
          <TextField
            size="base"
            value={draftYear}
            onChangeText={setDraftYear}
            keyboardType="number-pad"
          />
        </Field>
      </View>
    </Dialog>
  );
}

/** Give a role to this one member: the roles the viewer may give that they don't hold. */
function GiveRoleSheet({
  open,
  onClose,
  memberId,
  name,
  dir,
  givable,
  held,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  name: string;
  dir: Directory;
  givable: Directory["givableRoles"];
  held: readonly string[];
}) {
  const give = useGiveRole();
  const holds = new Set(held);
  const options = givable
    .filter((role) => !holds.has(role.id))
    .map((role) => ({ value: role.id, label: role.name }));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={WORDS.giveRole}
      label={`${WORDS.giveRole}: ${name}`}
      height="tall"
    >
      <PickerList
        value={null}
        options={options}
        onPick={(roleId) => {
          if (give.isPending) return;
          const role = dir.roles.find((r) => r.id === roleId)?.name ?? "";
          give.mutate(
            { role_id: roleId, member_ids: [memberId] },
            {
              onSuccess: ([answer]) => {
                if (
                  answer?.outcome === "given" ||
                  answer?.outcome === "already_held"
                ) {
                  toast({ line: WORDS.gaveRole(role, 1) });
                  onClose();
                } else {
                  toast({ line: answer?.message ?? WORDS.failed });
                }
              },
              onError: (error) =>
                toast({ line: toastLine(WORDS.failed, errorCopy(error)) }),
            },
          );
        }}
      />
    </Sheet>
  );
}

/** Removing a member: asked, because it can't be undone from here (R15Directory). */
function RemoveDialog({
  open,
  onClose,
  memberId,
  name,
  chapterName,
  onRemoved,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  name: string;
  chapterName: string;
  onRemoved: () => void;
}) {
  const remove = useRemoveMember();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORDS.removeTitle(name, chapterName)}
      line={REMOVE_CONFIRM_BODY}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="danger"
            size="base"
            label={WORDS.remove}
            pending={remove.isPending}
            onPress={() =>
              remove.mutate(memberId, {
                onSuccess: () => {
                  toast({ line: WORDS.removed(name) });
                  onClose();
                  onRemoved();
                },
                onError: (error) =>
                  toast({
                    line: toastLine(WORDS.removeFailed(name), errorCopy(error)),
                  }),
              })
            }
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[4] },
  who: { gap: space[3], paddingHorizontal: size.screenInset },
  name: { ...text("display", "light"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  section: { gap: space[2], paddingHorizontal: size.screenInset },
  sectionTitle: { ...text("label"), color: color.textMuted },
  sectionCount: { ...text("label"), color: color.textFaint },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  factLabel: { ...text("label"), width: "33%", color: color.textMuted },
  factValue: { ...text("label"), flex: 1, color: color.text },
  pointsLabel: { ...text("body", "semibold"), flex: 1, color: color.text },
  pointsValue: { ...text("meta"), color: color.textMuted },
  fields: { gap: space[4] },
});
