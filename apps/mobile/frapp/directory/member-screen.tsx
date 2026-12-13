import { useEffect, useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  useDirectory,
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
  useMemberMessage,
  useMemberPage,
  useMemberPointsHistory,
  useRemoveMemberAsk,
  type MemberMenuIcon,
  type MemberPageMember,
  type MemberPageSay,
} from "@repo/hooks/member-page";
import {
  useLiftTimeoutAsk,
  useUnblockAsk,
  useUnmuteAsk,
} from "@repo/hooks/ask-first";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import {
  ADJUST_WORDS,
  POINTS_LEDGER_WORDS,
} from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { PROFILE_RECORDS_WORDS } from "@repo/hooks/profile-records";
import { messageRowDescription } from "@repo/chat-core/message-member";
import { useChapterModules } from "../chat/chapter-modules";
import {
  AskFirst,
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
} from "../chat/moderation-sheets";
import { AdjustForm } from "../settings/points-tools";
import { TABS, channelPath } from "../shell/places";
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
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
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
 * as the member read says: Edit name and year, Give a role, then Time out
 * or Lift timeout, Mute in all channels and Unmute, Block or Unblock
 * (#7529; `memberMenuActions`), and Remove from the chapter last and red,
 * after asking. A running timeout and each mute show under their name. The
 * forms are chat's own (`chat/moderation-sheets.tsx`).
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
  const target = { userId, name };
  const askedFor = (what: typeof asking) => (asking === what ? target : null);
  const closeAsk = () => setAsking(null);
  // Lift timeout, Unmute and Unblock ask first (#7529): their words and
  // writes are `@repo/hooks/ask-first`'s, shown in chat's `AskFirst`.
  const memberId = profile?.id ?? null;
  const unmuteTarget = page.unmuting
    ? {
        ...target,
        channel: { id: page.unmuting.channelId, name: page.unmuting.channelName },
      }
    : null;
  const lift = useLiftTimeoutAsk(askedFor("liftTimeout"), memberId);
  const unmute = useUnmuteAsk(unmuteTarget, memberId);
  const unblock = useUnblockAsk(askedFor("unblock"));
  // An address the list doesn't hold is read again once before it is
  // called gone (#4084's rule), as web's pane does.
  const gone = useGoneAfterRecheck(userId, dir.read, (rows, id) =>
    rows.some((each) => each.user_id === id),
  );

  // Your own page is your Profile tab (#7546): a link or a row that names
  // you lands there, gone down to rather than pushed, as web's Directory
  // opens your Profile beside the list. Every row already opens it
  // (`personPath`); this catches an address that still names you.
  const self = Boolean(dir.viewerId) && userId === dir.viewerId;
  useEffect(() => {
    if (self) router.dismissTo(TABS.profile.path);
  }, [self, router]);

  if (!member || self) {
    return (
      <Screen header={<Header lead="back" thing={name || WORDS.title} />}>
        {!self && (gone || read.isError) ? (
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
        moderationLines={page.moderationLines}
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
          <TimeOutSheet target={askedFor("timeOut")} onClose={closeAsk} />
          <AskFirst
            open={asking === "liftTimeout"}
            onClose={closeAsk}
            {...lift}
          />
          <MuteSheet
            target={
              asking === "muteEverywhere" ? { ...target, channel: null } : null
            }
            onClose={closeAsk}
          />
          <AskFirst
            open={page.unmuting !== null}
            onClose={() => page.setUnmuting(null)}
            {...unmute}
          />
        </>
      ) : null}
      <BlockDialog
        target={
          asking === "block"
            ? { ...target, inDirectory: dir.rowFor(userId) !== null }
            : null
        }
        onClose={closeAsk}
      />
      <AskFirst
        open={asking === "unblock"}
        onClose={closeAsk}
        {...unblock}
      />
    </Screen>
  );
}

const MENU_ICONS = {
  edit: "edit",
  role: "invite",
  remove: "leave",
  // As a message's sheet draws them (`message-sheet.tsx`).
  timeOut: "waiting",
  mute: "hide",
  block: "unavailable",
} as const satisfies Record<MemberMenuIcon, string>;

/** The phone's toasts: the title, then why (`toastLine`). */
const SAY: MemberPageSay = {
  toast: (line) => toast({ line }),
  failedLine: (title, error) => toastLine(title, errorCopy(error)),
};

function MemberBody({
  member,
  name,
  dir,
  moderationLines,
  onAddRole,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** A running timeout and each mute (`useMemberPage`). */
  moderationLines: readonly string[];
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
}) {
  const words = usePointWords();
  const router = useRouter();
  const faces = useMemberDisplayNames();
  const userId = member.user_id;
  const body = useMemberBody(member, dir);
  const { alumnus, line, facts, phone, email, held, cut, missingBase } = body;

  const {
    state: messageState,
    pending: messagePending,
    message,
  } = useMemberMessage({
    userId,
    viewerId: dir.viewerId,
    name,
    openChannel: (channelId) => router.push(channelPath(channelId)),
    say: SAY,
  });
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
          {moderationLines.map((each) => (
            <Text key={each} style={styles.warn}>
              {each}
            </Text>
          ))}
        </View>
        <View style={styles.actions}>
          {messageState.kind !== "hidden" ? (
            <Button
              variant="main"
              size="base"
              label={WORDS.message}
              pending={messagePending || messageState.kind === "checking"}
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
            <Text style={styles.pointsLabel}>{WORDS.points(words)}</Text>
            <Text style={styles.pointsValue}>{body.points}</Text>
          </View>
        </Group>
      ) : null}
      <PointsHistory
        userId={userId}
        name={name}
        shows={dir.modules.points && !alumnus && userId !== dir.viewerId}
      />
    </View>
  );
}

/**
 * Another member's points (R15Profile; 3D7, #7439), web's `PointsHistory`
 * in `member-pane.tsx`: for an officer who reads the ledger, every line
 * behind their number this semester, and Adjust opened on them.
 */
function PointsHistory({
  userId,
  name,
  shows,
}: {
  userId: string;
  name: string;
  shows: boolean;
}) {
  const history = useMemberPointsHistory(userId, shows);
  const words = usePointWords();
  const [adjusting, setAdjusting] = useState(false);
  if (!history.shown) return null;
  const { read, lines } = history;
  return (
    <Section
      title={PROFILE_RECORDS_WORDS.history}
      count={lines.length > 0 ? lines.length : undefined}
    >
      {history.canAdjust ? (
        <View style={styles.adjust}>
          <Button
            size="base"
            label={POINTS_LEDGER_WORDS.adjust(words)}
            onPress={() => setAdjusting(true)}
          />
        </View>
      ) : null}
      {read.isError && read.data === undefined ? (
        <ErrorCard
          title={PROFILE_RECORDS_WORDS.theirPointsFailed(words)}
          error={read.error}
          onRetry={() => void read.refetch()}
          retrying={read.isFetching}
        />
      ) : read.data === undefined ? (
        <Skeleton label={PROFILE_RECORDS_WORDS.theirPointsLoading(words)}>
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : lines.length === 0 ? (
        <EmptyLine line={PROFILE_RECORDS_WORDS.noPoints(words)} />
      ) : (
        <Group>
          {lines.map((line) => (
            <Row
              key={line.id}
              size="base"
              title={line.title}
              meta={line.meta || undefined}
              label={line.spoken}
              trailing={<Text style={styles.amount}>{line.amount}</Text>}
            />
          ))}
        </Group>
      )}
      <Sheet
        open={adjusting}
        onClose={() => setAdjusting(false)}
        title={ADJUST_WORDS.titleFor(name, words)}
      >
        {adjusting ? (
          <AdjustForm member={userId} onClose={() => setAdjusting(false)} />
        ) : null}
      </Sheet>
    </Section>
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
  warn: { ...text("meta"), color: color.warn },
  adjust: { alignSelf: "flex-start" },
  amount: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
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
