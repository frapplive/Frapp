import { useEffect, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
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
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useChapterModules } from "../chat/chapter-modules";
import {
  AskFirst,
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
} from "../chat/moderation-sheets";
import { AdjustSheet } from "../settings/points-tools";
import { TABS, channelPath } from "../shell/places";
import { roleBand } from "@repo/theme/role-tint";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { HoverWord } from "../ui/hover-word";
import { type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import type { SymbolName } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";
import { MemberRoleLine } from "./member-role-line";
import { MemberRolesSheet } from "./member-roles-sheet";

/**
 * A member's page on the phone (R8Phones' second and last screens,
 * R15Directory's alumnus on the phone; #6454 step 3D3, #7898), web's
 * `frapp/directory/member-pane.tsx` as a pushed screen, back to where it
 * was opened from (the Directory, a channel's members, who reacted). It
 * reads like a contact: their face (faded while away), their name, their
 * office, their custom status, and beside the name each mark as a symbol
 * with its word on a tap (a running timeout, a mute, a block on asking for
 * more time, the phone app's reach); then Message, Call and Text sized to
 * their words, their bio, their facts as plain lines (each email and number
 * with Copy), their roles as chips, three and "N more", their More
 * details, and Points with their place as its word. An alumnus leads with
 * where they are now and has Email instead of Call and Text, and no points.
 * An officer on a member who has no base role yet sees it, with Add role
 * beside it.
 *
 * The rest is behind "...", in Paul's order (`memberMenuActions`, #7898
 * row 6): Roles (the toggle list that gives and takes,
 * `member-roles-sheet.tsx`), Adjust points, Restore extension requests,
 * Edit name and year, the moderation (#7529), then after a line Block or
 * Unblock and Remove from the chapter last and red, after asking. Someone
 * with none of those gets Message and Copy first. The moderation forms are
 * chat's own (`chat/moderation-sheets.tsx`).
 */
export function MemberScreen({ userId }: { userId: string }) {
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
    openChannel: (channelId) => router.push(channelPath(channelId)),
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
  const canSetRoles = dir.can.giveRole && givable.length > 0;

  return (
    <Screen
      header={<Header lead="back" thing={name || WORDS.title} more={entries} />}
    >
      <MemberBody
        member={member}
        name={name}
        dir={dir}
        marks={page.marks}
        messaging={messaging}
        onAddRole={canSetRoles ? () => setAsking("role") : undefined}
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
      <AskFirst open={asking === "unblock"} onClose={closeAsk} {...unblock} />
    </Screen>
  );
}

export const MEMBER_MENU_ICONS = {
  role: "people",
  adjust: "points",
  restore: "retry",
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
export const MEMBER_SAY: MemberPageSay = {
  toast: (line) => toast({ line }),
  failedLine: (title, error) => toastLine(title, errorCopy(error)),
};

/**
 * "..."'s Copy for a viewer with nothing rarer to do: the number the page
 * shows, else the email, onto the clipboard with a toast.
 */
function useContactCopy(
  member: { phone?: string | null; email?: string | null } | undefined,
): MemberPlainActions["copy"] | null {
  const phone = member?.phone?.trim() || null;
  const email = member?.email?.trim() || null;
  const value = phone ?? email;
  if (!value) return null;
  const words = phone
    ? {
        label: MEMBER_CONTACT_COPY.copyPhone,
        failed: MEMBER_CONTACT_COPY.copyPhoneFailed,
      }
    : {
        label: MEMBER_CONTACT_COPY.copyEmail,
        failed: MEMBER_CONTACT_COPY.copyEmailFailed,
      };
  return {
    label: words.label,
    onSelect: () => {
      Clipboard.setStringAsync(value).then(
        () => toast({ line: MEMBER_CONTACT_COPY.copied }),
        () => toast({ line: words.failed }),
      );
    },
  };
}

export function MemberBody({
  member,
  name,
  dir,
  marks,
  messaging,
  onAddRole,
  layout = "screen",
  onOpenFull,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** The marks beside their name (`useMemberPage`). */
  marks: readonly MemberMark[];
  messaging: ReturnType<typeof useMemberMessage>;
  /** Absent when the viewer may set none of this member's roles. */
  onAddRole?: () => void;
  /**
   * `sheet` is the profile a name opens (Paul, 2026-12-17;
   * `member-sheet.tsx`): a band in their title's colour, their face over
   * it, the contact and a few facts, and Full profile at its foot for the
   * rest. `screen` is this page.
   */
  layout?: "screen" | "sheet";
  /** With `sheet`: opens this page. */
  onOpenFull?: () => void;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const userId = member.user_id;
  const presence = usePresenceOf(userId);
  const body = useMemberBody(member, dir);
  const { alumnus, line, phone, email, titleRole, cut, missingBase } = body;
  const sheet = layout === "sheet";
  const facts = sheet ? body.cardFacts : body.facts;
  const surface = sheet ? color.raised : color.pane;
  const { state: messageState, pending: messagePending, message } = messaging;
  const open = (address: string) =>
    void Linking.openURL(address).catch(() => undefined);

  const face = (
    <Face
      size={sheet ? "card" : "large"}
      name={name}
      src={faces.avatarFor(userId)}
      tint={faces.avatarTintFor(userId)}
      away={awayWordFor(presence.status)}
    />
  );

  return (
    <View style={[styles.body, sheet && styles.sheetBody]}>
      {sheet ? (
        <View
          testID="member-band"
          style={[
            styles.band,
            { backgroundColor: roleBand(titleRole?.color ?? null, surface) },
          ]}
        />
      ) : null}
      <View style={styles.who}>
        {sheet ? <View style={styles.overBand}>{face}</View> : face}
        <View style={styles.nameBlock}>
          <View style={styles.nameLine}>
            <Text
              style={styles.name}
              numberOfLines={2}
              accessibilityRole="header"
            >
              {name}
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
        {body.bio ? (
          <Text style={styles.bio} numberOfLines={sheet ? 3 : undefined}>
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

      {facts.length > 0 ? (
        <Group>
          {facts.map((fact) => (
            <FactRow key={fact.key} fact={fact} />
          ))}
        </Group>
      ) : null}

      {!sheet && body.details.length > 0 ? (
        <Section title={WORDS.moreDetails}>
          <Group>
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
          </Group>
        </Section>
      ) : null}

      {body.points ? (
        <Group>
          <View style={styles.fact}>
            <Text style={styles.pointsLabel}>{WORDS.points(words)}</Text>
            {body.points.place ? (
              <HoverWord word={body.points.place}>
                <Text style={styles.pointsValue}>{body.points.total}</Text>
              </HoverWord>
            ) : (
              <Text style={styles.pointsValue}>{body.points.total}</Text>
            )}
          </View>
        </Group>
      ) : null}
      {sheet ? (
        onOpenFull ? (
          <View style={styles.foot}>
            <Button
              size="base"
              variant="quiet"
              wide
              label={WORDS.openFullProfile}
              symbol="open"
              onPress={onOpenFull}
            />
          </View>
        ) : null
      ) : (
        <PointsHistory
          userId={userId}
          shows={dir.modules.points && !alumnus && userId !== dir.viewerId}
        />
      )}
    </View>
  );
}

/**
 * Another member's points (R15Profile; 3D7, #7439), web's `PointsHistory`
 * in `member-pane.tsx`: for an officer who reads the ledger, every line
 * behind their number this semester. Adjust is in "..." (#7898 row 6).
 */
function PointsHistory({ userId, shows }: { userId: string; shows: boolean }) {
  const history = useMemberPointsHistory(userId, shows);
  const words = usePointWords();
  if (!history.shown) return null;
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
function FactRow({ fact }: { fact: MemberFact }) {
  const copy = memberFactCopy(fact, false);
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
    say: MEMBER_SAY,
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
  sheetBody: { paddingBottom: 0 },
  who: { gap: space[3], paddingHorizontal: size.screenInset },
  nameBlock: { gap: space[2] },
  // The sheet's band, under the handle that wears its colour too.
  band: { height: size.cardBand, marginBottom: -space[5] },
  // The face sits half over the band (as web's card), ringed in the
  // sheet's own colour.
  overBand: {
    alignSelf: "flex-start",
    marginTop: -space[10],
    borderRadius: radius.full,
    borderWidth: space[1],
    borderColor: color.raised,
    backgroundColor: color.raised,
  },
  foot: { paddingHorizontal: size.screenInset },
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
  factValue: { ...text("label"), flex: 1, color: color.text },
  pointsLabel: { ...text("body", "semibold"), flex: 1, color: color.text },
  pointsValue: { ...text("meta"), color: color.textMuted },
  fields: { gap: space[4] },
});
