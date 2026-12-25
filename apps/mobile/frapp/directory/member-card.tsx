import { useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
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
  memberCardPoints,
  memberContactCopy,
  memberFactCopy,
  memberHistoryAsked,
  memberRoles,
  useEditMemberName,
  useMemberBody,
  useMemberMessage,
  useMemberPage,
  useMemberPointsHistory,
  useRemoveMemberAsk,
  type MemberMark,
  type MemberMenuIcon,
  type MemberPageMember,
  type MemberPageSay,
  type MemberPlainActions,
} from "@repo/hooks/member-page";
import {
  useLiftTimeoutAsk,
  useUnblockAsk,
  useUnmuteAsk,
} from "@repo/hooks/ask-first";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { useMemberByUserId } from "@repo/hooks/use-members";
import { ADJUST_WORDS } from "@repo/hooks/points-tools";
import { awayWordFor } from "@repo/hooks/presence-status";
import { usePointWords } from "@repo/hooks/use-point-words";
import { PROFILE_RECORDS_WORDS } from "@repo/hooks/profile-records";
import { messageRowDescription } from "@repo/chat-core/message-member";
import { CONTROL_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useChapterModules } from "../chat/chapter-modules";
import {
  AskFirst,
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
} from "../chat/moderation-sheets";
import { AdjustSheet } from "../settings/points-tools";
import { channelPath } from "../shell/places";
import { roleBand } from "@repo/theme/role-tint";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { HoverWord } from "../ui/hover-word";
import { Menu, MoreMenu, useMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonFace,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol, type SymbolName } from "../ui/symbol";
import { tellAs, toastLine } from "../ui/toast";
import { MemberRoleLine } from "./member-role-line";
import { MemberRolesSheet } from "./member-roles-sheet";
import { copyText } from "../ui/copy";

/**
 * A member's card on the phone (Paul, 2026-12-17: one card, no full
 * profile), the one way to read another member: a sheet over whatever
 * opened it (`member-sheet.tsx`), web's `frapp/directory/member-card.tsx`
 * as a sheet. A band in their title's colour with "..." on it, their face
 * over it (faded while away), their name with each mark beside it as a
 * symbol with its word on a tap (a running timeout, a mute, a block on
 * asking for more time, the phone app's reach), their roles in their
 * colours, their custom status, Message, three lines of their bio, then one
 * list of label and value: their facts, their More details and Points. A
 * tap on their number offers Call, Text and Copy beside it, and on their
 * email Email and Copy, as Contacts and WhatsApp do. Points opens their
 * history inside the sheet for an officer who reads the ledger. An officer
 * on a member who has no base role yet sees it, with Add role beside it.
 *
 * The rest is behind "...", in Paul's order (`memberMenuActions`, #7898
 * row 6): Roles (the toggle list that gives and takes,
 * `member-roles-sheet.tsx`), Adjust points, Restore extension requests,
 * Edit name and year, the moderation (#7529), then after a line Block or
 * Unblock and Remove from the chapter last and red, after asking. Someone
 * with none of those gets Message and Copy first. The moderation forms are
 * chat's own (`chat/moderation-sheets.tsx`), and open over the card.
 */
export function MemberCard({
  userId,
  onClose,
  onLeave,
}: {
  userId: string;
  /** Put away without going anywhere: a drag down, a tap outside. */
  onClose: () => void;
  /** Put away because the member is going somewhere else (a channel). */
  onLeave: () => void;
}) {
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  const router = useRouter();
  const words = usePointWords();
  const row = dir.rowFor(userId);
  const own = useMemberByUserId(userId).data;
  const listedName = row?.name ?? own?.display_name ?? "";
  // Message is read here, not only in the body, so "..." can offer it to a
  // viewer with nothing rarer to do (#7898 row 6).
  const messaging = useMemberMessage({
    userId,
    viewerId: dir.viewerId,
    name: listedName,
    openChannel: (channelId) => {
      onLeave();
      router.push(channelPath(channelId));
    },
    say: MEMBER_SAY,
  });
  const contact = useContactCopy({ ...row?.member, ...own });
  const page = useMemberPage(userId, dir, MEMBER_MENU_ICONS, {
    tasksOn: modules.status === "ready" && modules.isEnabled("tasks"),
    say: MEMBER_SAY,
    plain: {
      message: messaging.state.kind === "ready" ? messaging.message : undefined,
      copy: contact ?? undefined,
    },
  });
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
        channel: {
          id: page.unmuting.channelId,
          name: page.unmuting.channelName,
        },
      }
    : null;
  const lift = useLiftTimeoutAsk(askedFor("liftTimeout"), memberId);
  const unmute = useUnmuteAsk(unmuteTarget, memberId);
  const unblock = useUnblockAsk(askedFor("unblock"));
  // An address the list doesn't hold is read again once before it is
  // called gone (#4084's rule), as web's card does.
  const gone = useGoneAfterRecheck(userId, dir.read, (rows, id) =>
    rows.some((each) => each.user_id === id),
  );
  // The handle wears the band's colour too: their title's, as the body's.
  const titleRole = member ? memberRoles(member, dir, false).titleRole : null;
  const canSetRoles = dir.can.giveRole && givable.length > 0;
  // An officer who reads the ledger opens their points history in the card.
  const [showsHistory, setShowsHistory] = useState(false);

  return (
    <>
      <Sheet
        track="member-card: name"
        open
        onClose={onClose}
        onStepBack={showsHistory ? () => setShowsHistory(false) : undefined}
        label={name || WORDS.title}
        band={roleBand(titleRole?.color ?? null, color.raised)}
        // The band reaches the sheet's sides, and the card's rows carry
        // the sheet's edge themselves.
        edge="flush"
      >
        {member ? (
          <MemberBody
            member={member}
            name={name}
            dir={dir}
            marks={page.marks}
            messaging={messaging}
            more={page.entries}
            showsHistory={showsHistory}
            onHistory={setShowsHistory}
            onAddRole={canSetRoles ? () => setAsking("role") : undefined}
          />
        ) : gone || read.isError ? (
          <EmptyLine line={WORDS.memberGone} />
        ) : (
          <Skeleton label={WORDS.memberLoading}>
            <View style={styles.body}>
              <View
                style={[styles.band, { backgroundColor: color.fillHover }]}
              />
              <View style={styles.who}>
                <View style={styles.overBand}>
                  <SkeletonFace size="card" />
                </View>
                <View style={styles.nameBlock}>
                  <SkeletonWords size="display" />
                  <SkeletonWords size="meta" width="short" />
                </View>
                <SkeletonWords size="body" width="long" />
              </View>
            </View>
          </Skeleton>
        )}
      </Sheet>
      {profile && member ? (
        <>
          <EditNameDialog
            open={asking === "edit"}
            onClose={() => setAsking(null)}
            memberId={profile.id}
            name={profile.display_name}
            year={profile.graduation_year}
          />
          <MemberRolesSheet
            open={asking === "role"}
            onClose={closeAsk}
            memberId={profile.id}
            userId={userId}
            name={name}
            dir={dir}
            held={member.role_ids ?? []}
          />
          {asking === "adjust" ? (
            <AdjustSheet
              member={userId}
              title={ADJUST_WORDS.titleFor(name, words)}
              onClose={closeAsk}
            />
          ) : null}
          <RemoveDialog
            open={asking === "remove"}
            onClose={() => setAsking(null)}
            memberId={profile.id}
            name={name}
            chapterName={dir.chapterName ?? WORDS.title}
            // The member is gone; what opened the card (who reacted) comes
            // back, as a put-away card gives it back.
            onRemoved={onClose}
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
        target={asking === "block" ? target : null}
        onClose={closeAsk}
      />
      <AskFirst open={asking === "unblock"} onClose={closeAsk} {...unblock} />
    </>
  );
}

const MEMBER_MENU_ICONS = {
  role: "people",
  adjust: "points",
  restore: "retry",
  ring: "phoneApp",
  edit: "edit",
  message: "message",
  copy: "copy",
  remove: "leave",
  // As a message's sheet draws them (`message-sheet.tsx`).
  timeOut: "waiting",
  mute: "hide",
  block: "unavailable",
} as const satisfies Record<MemberMenuIcon, SymbolName>;

/** The phone's toasts: the title, then why (`toastLine`). */
const MEMBER_SAY: MemberPageSay = {
  toast: tellAs("member-card: line"),
  failedLine: (title, error) => toastLine(title, errorCopy(error)),
};

/**
 * "..."'s Copy for a viewer with nothing rarer to do: the number the page
 * shows, else the email, onto the clipboard with a toast.
 */
function useContactCopy(
  member: { phone?: string | null; email?: string | null } | undefined,
): MemberPlainActions["copy"] | null {
  const contact = memberContactCopy(member);
  if (!contact) return null;
  return {
    label: contact.label,
    track: "Copy contact",
    onSelect: () => {
      copyText(
        contact.value,
        MEMBER_CONTACT_COPY.copied,
        "Copy contact",
        contact.failed,
      );
    },
  };
}

function MemberBody({
  member,
  name,
  dir,
  marks,
  messaging,
  more,
  showsHistory,
  onHistory,
  onAddRole,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** The marks beside their name (`useMemberPage`). */
  marks: readonly MemberMark[];
  messaging: ReturnType<typeof useMemberMessage>;
  /** "..."'s rows (`useMemberPage`'s `entries`). */
  more: readonly MenuEntry[];
  /** Their points history is open in the card's place. */
  showsHistory: boolean;
  onHistory: (shown: boolean) => void;
  /** Absent when the viewer may set none of this member's roles. */
  onAddRole?: () => void;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const userId = member.user_id;
  const presence = usePresenceOf(userId);
  const body = useMemberBody(member, dir);
  const { line, titleRole, cut, missingBase } = body;
  // A nickname is their name on the card, with the real name under it (#8231).
  const shown = body.nickname ?? name;
  const history = useMemberPointsHistory(
    userId,
    memberHistoryAsked(member, dir),
  );
  const points = memberCardPoints(body.points, history.shown);
  const surface = color.raised;
  const { state: messageState, pending: messagePending, message } = messaging;

  const band = (
    <View
      testID="member-band"
      style={[
        styles.band,
        { backgroundColor: roleBand(titleRole?.color ?? null, surface) },
      ]}
    >
      <MoreMenu
        label={WORDS.memberActions(name)}
        entries={more}
        surface="glass"
      />
    </View>
  );

  if (showsHistory && history.shown) {
    return (
      <View style={styles.body}>
        {band}
        <View style={styles.historyHead}>
          <IconButton
            symbol="back"
            label={CONTROL_WORDS.back}
            onPress={() => onHistory(false)}
          />
          <Text style={styles.historyName} numberOfLines={1}>
            {shown}
          </Text>
        </View>
        <PointsHistory history={history} />
      </View>
    );
  }

  return (
    <View style={styles.body}>
      {band}
      <View style={styles.who}>
        <View style={styles.overBand}>
          <Face
            size="card"
            name={name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
            away={awayWordFor(presence.status)}
          />
        </View>
        <View style={styles.nameBlock}>
          <View style={styles.nameLine}>
            <Text
              style={styles.name}
              numberOfLines={2}
              accessibilityRole="header"
            >
              {shown}
            </Text>
            {marks.length > 0 ? (
              <View style={styles.marks}>
                {marks.map((mark) => (
                  <StatusSymbol
                    key={mark.key}
                    status={mark.status}
                    word={mark.word}
                    detail={mark.detail}
                  />
                ))}
              </View>
            ) : null}
          </View>
          {body.nickname ? (
            <Text style={styles.line} numberOfLines={1}>
              {name}
            </Text>
          ) : null}
          {/* The title chip says the office, except beside No base role
              yet, where the roles stay folded and the line says it. */}
          {line && (!titleRole || missingBase) ? (
            <Text style={styles.line}>{line}</Text>
          ) : null}
          {missingBase ? null : (
            <MemberRoleLine
              titleRole={titleRole}
              cut={cut}
              surface={surface}
              onToggle={body.setRolesOpen}
            />
          )}
          {presence.line ? (
            <Text style={styles.line} numberOfLines={2}>
              {presence.line}
            </Text>
          ) : null}
        </View>
        {messageState.kind !== "hidden" ? (
          <View style={styles.actions}>
            <Button
              variant="main"
              label={WORDS.message}
              pending={messagePending || messageState.kind === "checking"}
              unmet={
                messageState.kind === "waitingForNetwork"
                  ? messageRowDescription(messageState)
                  : null
              }
              onPress={message}
            />
          </View>
        ) : null}
        {messageState.kind === "retry" || messageState.kind === "checking" ? (
          <Text style={styles.line}>{messageRowDescription(messageState)}</Text>
        ) : null}
        {body.bio ? (
          <Text style={styles.bio} numberOfLines={3}>
            {body.bio}
          </Text>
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

      {body.facts.length > 0 || body.details.length > 0 || points ? (
        <Group>
          {body.facts.map((fact) => (
            <FactRow key={`${fact.key} ${fact.value}`} fact={fact} />
          ))}
          {body.details.map((detail) => (
            <View key={detail.id} style={styles.fact} accessible>
              <Text style={styles.factLabel} numberOfLines={1}>
                {detail.label}
              </Text>
              <Text style={styles.factValue} numberOfLines={2} selectable>
                {detail.value}
              </Text>
            </View>
          ))}
          {points ? (
            <PointsRow
              label={WORDS.points(words)}
              total={points.total}
              place={points.place}
              onOpen={history.shown ? () => onHistory(true) : undefined}
            />
          ) : null}
        </Group>
      ) : null}
    </View>
  );
}

/**
 * Points in the card's list: their total, with their place as its word on a
 * tap ("3rd of 47"). For an officer who reads the ledger the row opens
 * their history in the card (`onOpen`).
 */
function PointsRow({
  label,
  total,
  place,
  onOpen,
}: {
  label: string;
  total: string;
  place: string | null;
  onOpen?: () => void;
}) {
  if (onOpen) {
    return (
      <Pressable
        style={styles.fact}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${total}${place ? `, ${place}` : ""}`}
        onPress={onOpen}
      >
        <Text style={styles.factLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.factValue} numberOfLines={1}>
          {total}
        </Text>
        <Symbol name="open" size="small" tint={color.textMuted} />
      </Pressable>
    );
  }
  const figure = <Text style={styles.factValue}>{total}</Text>;
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel} numberOfLines={1}>
        {label}
      </Text>
      {place ? <HoverWord word={place}>{figure}</HoverWord> : figure}
    </View>
  );
}

/**
 * Another member's points (R15Profile; 3D7, #7439), opened from Points in
 * their card: for an officer who reads the ledger, every line behind their
 * number this semester (`useMemberPointsHistory`), as web's card does.
 * Adjust is in "..." (#7898 row 6).
 */
function PointsHistory({
  history,
}: {
  history: ReturnType<typeof useMemberPointsHistory>;
}) {
  const words = usePointWords();
  const { read, lines } = history;
  return (
    <Section
      title={PROFILE_RECORDS_WORDS.history}
      count={lines.length > 0 ? lines.length : undefined}
    >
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
        <Group>
          <EmptyPlace place="pointsHistory" />
        </Group>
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

/**
 * One fact as a plain line, its label and its value. A number or an email
 * opens what can be done with it beside it, as Contacts and WhatsApp do
 * (Paul, 2026-12-17: Call and Text moved onto the number): Call, Text and
 * Copy, or Email and Copy.
 */
function FactRow({ fact }: { fact: MemberFact }) {
  const menu = useMenu();
  const copy = memberFactCopy(fact, false);
  const value = fact.raw ?? fact.value;
  const open = (address: string) =>
    void Linking.openURL(address).catch(() => undefined);
  const entries: MenuEntry[] | null = copy
    ? [
        ...(fact.key === "phone"
          ? [
              {
                label: WORDS.call,
                icon: "phone" as const,
                onSelect: () => open(`tel:${dialable(value)}`),
              },
              {
                label: WORDS.text,
                icon: "message" as const,
                onSelect: () => open(`sms:${dialable(value)}`),
              },
            ]
          : [
              {
                label: WORDS.email,
                icon: "email" as const,
                onSelect: () => open(`mailto:${value}`),
              },
            ]),
        {
          label: copy.label,
          track: "member-card: copy label",
          icon: "copy",
          onSelect: () => {
            copyText(
              value,
              MEMBER_CONTACT_COPY.copied,
              "Copy contact",
              copy.failed,
            );
          },
        },
      ]
    : null;
  const label = (
    <Text style={styles.factLabel} numberOfLines={1}>
      {fact.label}
    </Text>
  );
  if (!entries) {
    return (
      <View style={styles.fact} accessible>
        {label}
        <Text style={styles.factValue} numberOfLines={1} selectable>
          {fact.value}
        </Text>
      </View>
    );
  }
  return (
    <>
      <Pressable
        style={styles.fact}
        accessibilityRole="button"
        accessibilityLabel={`${fact.label}, ${fact.value}`}
        onPress={menu.openAt}
      >
        {label}
        <Text style={[styles.factValue, styles.contact]} numberOfLines={1}>
          {fact.value}
        </Text>
      </Pressable>
      <Menu
        at={menu.at}
        entries={entries}
        onClose={menu.close}
        label={fact.label}
      />
    </>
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
    say: MEMBER_SAY,
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORDS.editNameAndYear}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="main"
            label={WORDS.save}
            pending={edit.pending}
            onPress={edit.submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={WORDS.nameLabel} error={edit.nameError}>
          <TextField value={edit.draftName} onChangeText={edit.setDraftName} />
        </Field>
        <Field label={WORDS.yearLabel} error={edit.yearError}>
          <TextField
            value={edit.draftYear}
            onChangeText={edit.setDraftYear}
            keyboardType="number-pad"
          />
        </Field>
      </View>
    </Dialog>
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
    say: MEMBER_SAY,
  });
  return (
    <Dialog
      track="member-card: remove title"
      open={open}
      onClose={onClose}
      title={WORDS.removeTitle(name, chapterName)}
      line={REMOVE_CONFIRM_BODY}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="danger"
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
  body: { gap: space[4] },
  who: { gap: space[3], paddingHorizontal: size.screenInset },
  nameBlock: { gap: space[1] },
  // The band, under the handle that wears its colour too, with "..." at
  // its end.
  band: {
    height: size.cardBand,
    marginBottom: -space[4],
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "flex-start",
    paddingHorizontal: space[2],
  },
  // The face sits half over the band (as web's card), ringed in the
  // sheet's own colour.
  overBand: {
    alignSelf: "flex-start",
    marginTop: -space[8],
    borderRadius: radius.full,
    borderWidth: space[1],
    borderColor: color.raised,
    backgroundColor: color.raised,
  },
  historyHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  historyName: { ...text("label", "semibold"), flex: 1, color: color.text },
  name: { ...text("display", "light"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[1],
  },
  marks: { flexDirection: "row", alignItems: "center" },
  bio: { ...text("body"), color: color.text },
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
  factValue: {
    ...text("label"),
    flex: 1,
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  // A number or an email opens its menu: underlined, as a link reads.
  contact: { textDecorationLine: "underline" },
  fields: { gap: space[4] },
});
