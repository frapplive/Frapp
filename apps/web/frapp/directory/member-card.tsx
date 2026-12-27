"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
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
import { PROFILE_RECORDS_WORDS } from "@repo/hooks/profile-records";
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
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Face } from "../ui/face";
import { FactRow } from "../ui/fact-row";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { MemberRolesDialog } from "./member-roles";
import { IconButton } from "../ui/icon-button";
import { cn } from "../ui/cn";
import { MoreMenu } from "../ui/menu";
import { NameCardBars } from "../ui/name-card-bars";
import { PAPER_PART_CLASS } from "../ui/paper";
import { pressAttributes } from "../ui/press-name";
import { CONTROL_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";

/** The way back from a step inside the card, for whoever holds its Escape. */
export type MemberCardStepBack = RefObject<(() => void) | null>;

/**
 * A member's card: the one place another member is read on web. A name in
 * chat, a row of a channel's members and a row of the Directory all float it
 * beside what was pressed (`chat/member-popout.tsx`), as Discord's member
 * card. Who they are is the paper name card the phone's member page and your
 * own Profile lead with (#9146), with Close in its corner; then Message, and
 * "..." beside it; then what they share as one short list (each email and
 * number with Copy), Points last with their place as its hover word. For an
 * officer who reads the ledger, Points opens their history in the card, with
 * Back.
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
  stepBackRef,
}: {
  userId: string;
  dir: Directory;
  onClose: () => void;
  /** Filled while the card shows a step inside it: what Escape does there. */
  stepBackRef?: MemberCardStepBack;
}) {
  const router = useRouter();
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
    openChannel: (channelId) => router.push(chatAddress(channelId, "direct")),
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
      <div className={CARD_CLASS}>
        {page.missing ? (
          <>
            <CardTop onClose={onClose} />
            {page.missing === "gone" ? (
              <EmptyLine>{WORDS.memberGone}</EmptyLine>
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
            <NameCardBars />
          </Skeleton>
        )}
      </div>
    );
  }

  return (
    <div className={CARD_CLASS}>
      <MemberBody
        member={member}
        page={page}
        dir={dir}
        messaging={messaging}
        onAddRole={
          givable.length > 0 && profile ? () => setAsking("role") : undefined
        }
        stepBackRef={stepBackRef}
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

const CARD_CLASS = "fr:flex fr:flex-col fr:gap-3 fr:p-3";

const MENU_ICONS: Record<MemberMenuIcon, ReactNode> = {
  edit: <S.edit />,
  role: <S.tag />,
  adjust: <S.adjustPoints />,
  restore: <S.retry />,
  ring: <S.phoneApp />,
  message: <S.thread />,
  copy: <S.copy />,
  remove: <S.delete />,
  timeOut: <S.timeOut />,
  mute: <S.mute />,
  block: <S.block />,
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
  stepBackRef,
  onClose,
}: {
  member: MemberPageMember;
  page: ReturnType<typeof useMemberPage<ReactNode>>;
  dir: Directory;
  messaging: Messaging;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
  stepBackRef?: MemberCardStepBack;
  onClose: () => void;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const userId = member.user_id;
  const { name } = page;
  const body = useMemberBody(member, dir, onAddRole);
  // An officer who reads the ledger opens their points history in the card.
  const history = useMemberPointsHistory(
    userId,
    memberHistoryAsked(member, dir),
  );
  const [showsHistory, setShowsHistory] = useState(false);
  // Swapping the card's view takes the focused control away, so focus
  // moves to the control that swaps back (Back, then Points), keeping it
  // inside the card, where the next Tab would otherwise close it.
  const swapped = useRef(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const pointsRef = useRef<HTMLButtonElement>(null);
  const swapTo = (history: boolean) => {
    swapped.current = true;
    setShowsHistory(history);
  };
  useEffect(() => {
    if (!swapped.current) return;
    swapped.current = false;
    (showsHistory ? backRef : pointsRef).current?.focus();
  }, [showsHistory]);
  // Escape in the history steps back to the card, as Back does (#8216).
  const inHistory = showsHistory && history.shown;
  useEffect(() => {
    if (!stepBackRef || !inHistory) return;
    stepBackRef.current = () => swapTo(false);
    return () => {
      stepBackRef.current = null;
    };
  }, [stepBackRef, inHistory]);
  const points = memberCardPoints(body.points, history.shown);
  const { state: messageState, pending: messagePending, message } = messaging;

  if (inHistory) {
    return (
      <>
        <CardTop onClose={onClose}>
          <IconButton
            ref={backRef}
            label={CONTROL_WORDS.back}
            size="small"
            onClick={() => swapTo(false)}
          >
            <S.back aria-hidden="true" />
          </IconButton>
          <h2 className="fr:m-0 fr:min-w-0 fr:truncate fr:text-label fr:font-semibold fr:text-text">
            {name}
          </h2>
        </CardTop>
        <PointsHistory history={history} />
      </>
    );
  }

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
              className={cn(PAPER_PART_CLASS, "fr:rounded-full")}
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
              variant="main"
              size="small"
              glyph={<S.thread aria-hidden="true" />}
              pending={messagePending || messageState.kind === "checking"}
              unmet={
                messageState.kind === "waitingForNetwork"
                  ? messageRowDescription(messageState)
                  : null
              }
              onClick={message}
            >
              {WORDS.message}
            </Button>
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
              ref={pointsRef}
              plain
              label={WORDS.points(words)}
              value={points.total}
              word={points.place}
              opens
              track="Points"
              onPress={history.shown ? () => swapTo(true) : undefined}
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
      label={CONTROL_WORDS.close}
      size="small"
      surface={surface}
      onClick={onClose}
    >
      <S.close aria-hidden="true" />
    </IconButton>
  );
}

/** The card's top where there is no name card to hold Close. */
function CardTop({
  onClose,
  children,
}: {
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:items-center fr:gap-2">
      {children}
      <span className="fr:ml-auto fr:flex">
        <CloseCard onClose={onClose} />
      </span>
    </div>
  );
}

/**
 * Another member's points (R15Profile; 3D7, #7439), opened from Points in
 * their card: for an officer who reads the ledger, every line behind their
 * number this semester, as your own Points tab draws yours
 * (`useMemberPointsHistory`). Adjust is in the card's "..." (#7898 row 6).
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
        <Group aria-label={PROFILE_RECORDS_WORDS.history}>
          {lines.map((line) => (
            <Row
              key={line.id}
              title={line.title}
              meta={line.meta || undefined}
              trailing={
                <span
                  aria-label={line.spoken}
                  className="fr:text-label fr:font-semibold fr:tabular-nums fr:text-text"
                >
                  {line.amount}
                </span>
              }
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
    <section className="fr:flex fr:flex-col fr:gap-2">
      <h3 className="fr:m-0 fr:text-label fr:font-regular fr:text-text-muted">
        {title}
        {count !== undefined ? (
          <span className="fr:ml-2 fr:text-text-faint">{count}</span>
        ) : null}
      </h3>
      {children}
    </section>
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
          <Button size="small" onClick={() => onOpenChange(false)}>
            {WORDS.cancel}
          </Button>
          <Button
            variant="main"
            size="small"
            pending={edit.pending}
            onClick={edit.submit}
          >
            {WORDS.save}
          </Button>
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
          <Button size="small" onClick={() => onOpenChange(false)}>
            {WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            size="small"
            pending={ask.pending}
            onClick={ask.remove}
          >
            {WORDS.remove}
          </Button>
        </>
      }
    />
  );
}
