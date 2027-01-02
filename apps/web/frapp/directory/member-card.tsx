"use client";

import {
  DIRECTORY_WORDS as WORDS,
  useMemberByUserId,
  useMemberDisplayNames,
  type Directory,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  memberCardPoints,
  memberContactCopy,
  memberFactCopy,
  memberHistoryAsked,
  useEditMemberName,
  useMemberBody,
  useMemberMessage,
  useMemberPage,
  useMemberPointsHistory,
  useRemoveMemberAsk,
  type MemberMenuIcon,
  type MemberPageMember,
  type MemberPageSay,
  type MemberPlainActions,
} from "@repo/hooks/member-page";
import { memberCardStatus, nameCardColour } from "@repo/hooks/name-card";
import { NameCard } from "@repo/ui/web/name-card";
import { messageRowDescription } from "@repo/chat-core/message-member";
import {
  useLiftTimeoutAsk,
  useUnblockAsk,
  useUnmuteAsk,
} from "@repo/hooks/ask-first";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { ADJUST_WORDS } from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { useChapterModules } from "../chat/chapter-modules";
import {
  AskFirst,
  BlockDialog,
  MuteDialog,
  TimeOutDialog,
} from "../chat/moderation-dialogs";
import { AdjustForm } from "../settings/points-tools";
import { chatAddress } from "../shell/open-channel";
import { memberPointsAddress } from "../shell/pages";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { Field, TextField } from "@repo/ui/web/field";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonNameCard } from "@repo/ui/web/skeleton";
import type { SymbolName } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { MemberRolesDialog } from "./member-roles";
import { IconButton } from "@repo/ui/web/icon-button";
import { cn } from "../ui/cn";
import { MoreMenu } from "@repo/ui/web/menu";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { pressAttributes } from "@repo/ui/web/press-name";
import { CONTROL_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";
import { copyText } from "@repo/ui/web/copy";
import { FactRow } from "@repo/ui/web/fact";
import { useOpen, useRouter } from "@repo/ui/web/page-move";

/**
 * A member's card: the one place another member is read on web. Whatever
 * names them floats it beside what was pressed (`member-popout.tsx`), as
 * Discord's member card. Who they are is the name card the phone's member page and your
 * own Profile lead with (#9146), with Close in its corner; then Message, and
 * "..." beside it; then what they share as one short list (each email and
 * number with Copy), Points last with their place as its hover word. For an
 * officer who reads the ledger, Points opens their history at the side
 * (`member-points.tsx`), where a semester of it is readable; Message opens the
 * conversation there.
 *
 * There is no Call or Text: a phone link has nowhere to go on a computer
 * (Paul, 2026-12-17: "why do we have call and text options when you can't
 * do that?"). The number copies. The phone's page offers them.
 *
 * What is behind "..." is each only for someone who may use it, in one order
 * on both apps (`memberMenuActions`). The moderation forms are chat's own
 * (`chat/moderation-dialogs.tsx`).
 */
export function MemberCard({
  userId,
  dir,
  onClose,
}: {
  userId: string;
  dir: Directory;
  onClose: () => void;
}) {
  const open = useOpen();
  const modules = useChapterModules();
  // Read here as well as in the page's hook (one cached read), so the plain
  // "..." can offer Copy for what the card shows.
  const read = useMemberByUserId(userId).data;
  const known = dir.rowFor(userId)?.member;
  const shownName = dir.rowFor(userId)?.name ?? read?.display_name ?? "";
  const messaging = useMemberMessage({
    userId,
    viewerId: dir.viewerId,
    name: shownName,
    openChannel: (channelId) => {
      onClose();
      open(chatAddress(channelId, "direct"), "side");
    },
    say: SAY,
  });
  const contact = memberContactCopy({ ...known, ...read });
  const plain: MemberPlainActions = {
    ...(messaging.state.kind === "ready" ? { message: messaging.message } : {}),
    ...(contact
      ? {
          copy: {
            label: contact.label,
            track: "member-card: contact label",
            onSelect: () =>
              copyText(
                contact.value,
                MEMBER_CONTACT_COPY.copied,
                "Copy contact",
                contact.failed,
              ),
          },
        }
      : {}),
  };
  const page = useMemberPage(userId, dir, MENU_ICONS, {
    tasksOn: modules.status === "ready" && modules.isEnabled("tasks"),
    say: SAY,
    plain,
  });
  const { profile, name, member, givable, asking, setAsking } = page;
  const words = usePointWords();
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

  if (!member) {
    return (
      <div className={MEMBER_CARD_CLASS}>
        {page.missing ? (
          <>
            <CardTop onClose={onClose} />
            {page.missing === "gone" ? (
              <EmptyLine line={WORDS.memberGone} />
            ) : (
              <ErrorCard
                title={WORDS.memberFailed}
                error={page.read.error}
                onRetry={() => void page.read.refetch()}
                retrying={page.read.isFetching}
              />
            )}
          </>
        ) : (
          <Skeleton label={WORDS.memberLoading}>
            <SkeletonNameCard />
          </Skeleton>
        )}
      </div>
    );
  }

  return (
    <div className={MEMBER_CARD_CLASS}>
      <MemberBody
        member={member}
        page={page}
        dir={dir}
        messaging={messaging}
        onAddRole={
          givable.length > 0 && profile ? () => setAsking("role") : undefined
        }
        onClose={onClose}
      />
      {profile ? (
        <>
          <EditNameDialog
            open={asking === "edit"}
            onOpenChange={(open) => setAsking(open ? "edit" : null)}
            memberId={profile.id}
            name={profile.display_name}
            year={profile.graduation_year}
          />
          <MemberRolesDialog
            open={asking === "role"}
            onOpenChange={(open) => setAsking(open ? "role" : null)}
            memberId={profile.id}
            userId={userId}
            name={name}
            dir={dir}
            held={profile.role_ids ?? []}
          />
          <RemoveDialog
            open={asking === "remove"}
            onOpenChange={(open) => setAsking(open ? "remove" : null)}
            memberId={profile.id}
            name={name}
            chapterName={dir.chapterName ?? WORDS.title}
            onRemoved={onClose}
          />
          <TimeOutDialog target={askedFor("timeOut")} onClose={closeAsk} />
          <AskFirst
            open={asking === "liftTimeout"}
            onClose={closeAsk}
            {...lift}
          />
          <MuteDialog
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
      {/* Adjust points, from "..." (#7898 row 6): named in its title, so
            there is no one to pick. */}
      <Dialog
        track="member-card: title for"
        open={asking === "adjust"}
        onOpenChange={(open) => setAsking(open ? "adjust" : null)}
        title={ADJUST_WORDS.titleFor(name, words)}
      >
        {asking === "adjust" ? (
          <AdjustForm member={userId} onClose={closeAsk} />
        ) : null}
      </Dialog>
      <BlockDialog
        target={asking === "block" ? target : null}
        onClose={closeAsk}
        onNotAMember={closeAsk}
      />
      <AskFirst open={asking === "unblock"} onClose={closeAsk} {...unblock} />
    </div>
  );
}

/** How a card is laid out in its popup. */
export const MEMBER_CARD_CLASS = "fr:flex fr:flex-col fr:gap-3 fr:p-3";

const MENU_ICONS: Record<MemberMenuIcon, SymbolName> = {
  edit: "edit",
  role: "tag",
  adjust: "adjustPoints",
  restore: "retry",
  ring: "phoneApp",
  message: "thread",
  copy: "copy",
  remove: "delete",
  timeOut: "timeOut",
  mute: "mute",
  block: "block",
};

/** Web's toasts: the title, then why. */
const SAY: MemberPageSay = {
  toast: tellAs("member-card: line"),
  failedLine: (title, error) => `${title}. ${errorCopy(error)}`,
};

type Messaging = ReturnType<typeof useMemberMessage>;

function MemberBody({
  member,
  page,
  dir,
  messaging,
  onAddRole,
  onClose,
}: {
  member: MemberPageMember;
  page: ReturnType<typeof useMemberPage<SymbolName>>;
  dir: Directory;
  messaging: Messaging;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
  onClose: () => void;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const userId = member.user_id;
  const { name } = page;
  const body = useMemberBody(member, dir, onAddRole);
  // Theirs to open, for an officer who reads the ledger.
  const history = useMemberPointsHistory(
    userId,
    memberHistoryAsked(member, dir),
  );
  const router = useRouter();
  const points = memberCardPoints(body.points, history.shown);
  const { state: messageState, pending: messagePending, message } = messaging;

  return (
    <>
      <NameCard
        color={nameCardColour(userId)}
        face={
          <Face
            size="card"
            name={name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
          />
        }
        name={name}
        line={body.line}
        status={memberCardStatus({
          timedOut: page.timedOut,
          status: presence.isReady ? presence.statusOf(userId) : null,
          line: presence.lineOf(userId),
          isAlumni: member.is_alumni,
        })}
        bio={body.bio}
        roles={body.roles}
        more={body.more?.label}
        around={{
          more: (chip) => (
            <button
              type="button"
              {...pressAttributes("member-card: more roles")}
              onClick={body.more?.press}
              className={cn(PART_PRESS_CLASS, "fr:rounded-full")}
            >
              {chip}
            </button>
          ),
        }}
        menu={<CloseCard surface="card" onClose={onClose} />}
      />
      {messageState.kind !== "hidden" || page.entries.length > 0 ? (
        <div className="fr:flex fr:items-center fr:gap-1 fr:px-1">
          {messageState.kind !== "hidden" ? (
            <Button
              label={WORDS.message}
              variant="main"
              size="small"
              foldsTo="thread"
              pending={messagePending || messageState.kind === "checking"}
              unmet={
                messageState.kind === "waitingForNetwork"
                  ? messageRowDescription(messageState)
                  : null
              }
              onClick={message}
            />
          ) : null}
          <MoreMenu
            label={WORDS.memberActions(name)}
            entries={page.entries}
            size="small"
          />
        </div>
      ) : null}
      {messageState.kind === "retry" || messageState.kind === "checking" ? (
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {messageRowDescription(messageState)}
        </p>
      ) : null}
      {body.facts.length + body.details.length + page.standing.length > 0 ||
      points ? (
        <div
          role="list"
          aria-label={name}
          className="fr:flex fr:flex-col fr:px-1 fr:pb-1"
        >
          {body.facts.map((fact) => {
            const value = fact.raw ?? fact.value;
            const copy = memberFactCopy(fact);
            return (
              <FactRow
                key={`${fact.key} ${fact.value}`}
                plain
                label={fact.label}
                value={fact.value}
                copy={copy && { ...copy, value }}
                // An email opens a draft, as it does on a computer.
                href={fact.key === "email" ? `mailto:${value}` : undefined}
              />
            );
          })}
          {[...body.details, ...page.standing].map((detail) => (
            <FactRow
              key={detail.id}
              plain
              label={detail.label}
              value={detail.value}
            />
          ))}
          {points ? (
            <FactRow
              plain
              label={WORDS.points(words)}
              value={points.total}
              word={points.place}
              opens
              track="Points"
              onPress={
                history.shown
                  ? () => {
                      onClose();
                      router.push(memberPointsAddress(userId));
                    }
                  : undefined
              }
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function CloseCard({
  surface,
  onClose,
}: {
  surface?: "card";
  onClose: () => void;
}) {
  return (
    <IconButton
      symbol="close"
      label={CONTROL_WORDS.close}
      size="small"
      surface={surface}
      onClick={onClose}
    />
  );
}

/** The card's top where there is no name card to hold Close. */
function CardTop({ onClose }: { onClose: () => void }) {
  return (
    <div className="fr:flex fr:justify-end">
      <CloseCard onClose={onClose} />
    </div>
  );
}

/** Edit name and year (R15Directory's officer "..."): a short dialog, saved on Save. */
function EditNameDialog({
  open,
  onOpenChange,
  memberId,
  name,
  year,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberId: string;
  name: string;
  year: number | null;
}) {
  const edit = useEditMemberName({
    open,
    close: () => onOpenChange(false),
    memberId,
    name,
    year,
    say: SAY,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.editNameAndYear}
      actions={
        <>
          <Button
            label={WORDS.cancel}
            size="small"
            onClick={() => onOpenChange(false)}
          />
          <Button
            label={WORDS.save}
            variant="main"
            size="small"
            pending={edit.pending}
            onClick={edit.submit}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={WORDS.nameLabel} error={edit.nameError}>
          <TextField
            value={edit.draftName}
            onChange={(event) => edit.setDraftName(event.target.value)}
          />
        </Field>
        <Field label={WORDS.yearLabel} error={edit.yearError}>
          <TextField
            value={edit.draftYear}
            onChange={(event) => edit.setDraftYear(event.target.value)}
            inputMode="numeric"
          />
        </Field>
      </div>
    </Dialog>
  );
}

/** Removing a member: asked, because it can't be undone from here (R15Directory). */
function RemoveDialog({
  open,
  onOpenChange,
  memberId,
  name,
  chapterName,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberId: string;
  name: string;
  chapterName: string;
  onRemoved: () => void;
}) {
  const ask = useRemoveMemberAsk({
    memberId,
    name,
    close: () => onOpenChange(false),
    onRemoved,
    say: SAY,
  });
  return (
    <Dialog
      track="member-card: remove title"
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.removeTitle(name, chapterName)}
      line={REMOVE_CONFIRM_BODY}
      actions={
        <>
          <Button
            label={WORDS.cancel}
            size="small"
            onClick={() => onOpenChange(false)}
          />
          <Button
            label={WORDS.remove}
            variant="danger"
            size="small"
            pending={ask.pending}
            onClick={ask.remove}
          />
        </>
      }
    />
  );
}
