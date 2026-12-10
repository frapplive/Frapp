import type { ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  dmChannelIdOf,
  useBlockedUserIds,
  useDirectory,
  useGetOrCreateDm,
  useMemberDisplayNames,
  type Directory,
  type MemberFact,
} from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import {
  memberFactCopy,
  useEditMemberName,
  useGiveMemberRole,
  useMemberBody,
  useMemberPage,
  useRemoveMemberAsk,
  type MemberPageMember,
  type MemberPageSay,
} from "@repo/hooks/member-page";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import {
  messageRowDescription,
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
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
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  const router = useRouter();
  const page = useMemberPage(userId, dir, MENU_ICONS);
  const { read, profile, name, member, givable, asking, setAsking } = page;
  // An address the list doesn't hold is read again once before it is
  // called gone (#4084's rule), as web's pane does.
  const gone = useGoneAfterRecheck(userId, dir.read, (rows, id) =>
    rows.some((each) => each.user_id === id),
  );

  if (!member) {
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

  const entries: MenuEntry[] = page.entries;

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

const MENU_ICONS = {
  edit: "edit",
  role: "invite",
  remove: "leave",
} as const;

/** The phone's toasts: the title, then why (`toastLine`). */
const SAY: MemberPageSay = {
  toast: (line) => toast({ line }),
  failedLine: (title, error) => toastLine(title, errorCopy(error)),
};

function MemberBody({
  member,
  name,
  dir,
  onAddRole,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
}) {
  const router = useRouter();
  const faces = useMemberDisplayNames();
  const userId = member.user_id;
  const body = useMemberBody(member, dir);
  const { alumnus, line, facts, phone, email, held, cut, missingBase } = body;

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
          toast({ line: SAY.failedLine(startDmFailedTitle(name), error) }),
      },
    );
  };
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

      {facts.length > 0 || body.reachFact ? (
        <Group>
          {facts.map((fact) => (
            <FactRow key={fact.key} fact={fact} />
          ))}
          {body.reachFact ? <FactRow fact={body.reachFact} plain /> : null}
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
              onPress={() => body.setRolesOpen(cut.toggle!.expands)}
            />
          ) : null}
        </Section>
      ) : null}

      {body.points ? (
        <Group>
          <View style={styles.fact}>
            <Text style={styles.pointsLabel}>{WORDS.points}</Text>
            <Text style={styles.pointsValue}>{body.points}</Text>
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
  const copy = memberFactCopy(fact, plain);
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
  const edit = useEditMemberName({
    open,
    close: onClose,
    memberId,
    name,
    year,
    say: SAY,
  });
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
            pending={edit.pending}
            onPress={edit.submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={WORDS.nameLabel} error={edit.nameError}>
          <TextField
            size="base"
            value={edit.draftName}
            onChangeText={edit.setDraftName}
          />
        </Field>
        <Field label={WORDS.yearLabel} error={edit.yearError}>
          <TextField
            size="base"
            value={edit.draftYear}
            onChangeText={edit.setDraftYear}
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
  const role = useGiveMemberRole({
    memberId,
    dir,
    givable,
    held,
    close: onClose,
    say: SAY,
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={WORDS.giveRole}
      label={`${WORDS.giveRole}: ${name}`}
      height="tall"
    >
      <PickerList value={null} options={role.options} onPick={role.give} />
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
  const ask = useRemoveMemberAsk({
    memberId,
    name,
    close: onClose,
    onRemoved,
    say: SAY,
  });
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
            pending={ask.pending}
            onPress={ask.remove}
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
