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
  type MemberMark,
  type MemberMenuIcon,
  type MemberPageMember,
  type MemberPageSay,
  type MemberPlainActions,
} from "@repo/hooks/member-page";
import { awayWordOf } from "@repo/hooks/presence-status";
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
import { Chip } from "../ui/chip";
import { copyText } from "../ui/copy";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { HoverWord } from "../ui/hover-word";
import { type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonFace,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { MemberRolesDialog } from "./member-roles";
import { MemberRoleLine } from "./member-role-line";
import { color } from "@repo/theme/tokens";
import { roleBand } from "@repo/theme/role-tint";
import { IconButton } from "../ui/icon-button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu } from "../ui/menu";
import { CONTROL_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";

/** The way back from a step inside the card, for whoever holds its Escape. */
export type MemberCardStepBack = RefObject<(() => void) | null>;

/**
 * A member's card: the one place another member is read on web (Paul,
 * 2026-12-17: "lets lean those out ... getting rid of the full profile
 * view"). A name in chat, a row of a channel's members and a row of the
 * Directory all float it beside what was pressed (`chat/member-popout.tsx`),
 * as Discord's member card. It reads like a contact, short: a band in their
 * title's colour behind their face, with "..." and Close on it; their name
 * with its marks (a running timeout, each mute, a block on asking for more
 * time, the phone app's reach: symbols, their word on hover); their roles
 * as chips, their title first, three and "N more"; their custom status;
 * Message; their bio; then their facts and the chapter's More details as
 * one short list (each email and number with Copy), Points last with their
 * place as its hover word. For an officer who reads the ledger, Points
 * opens their history in the card, with Back. An alumnus leads with where
 * they are now, and has no points. An officer on a member who has no base
 * role yet sees it, with Add role beside it.
 *
 * There is no Call or Text: a phone link has nowhere to go on a computer
 * (Paul, 2026-12-17: "why do we have call and text options when you can't
 * do that?"). The number copies. The phone's card offers them on the number.
 *
 * The rest is behind "...", each only for someone who may use it, in one
 * order on both apps (`memberMenuActions`): Roles (gives and takes, a
 * toggle list), Adjust points, Restore extension requests, Edit name and
 * year, Time out or Lift timeout, Mute in all channels and Unmute, then
 * Block or Unblock and Remove from the chapter last and red, after asking.
 * A viewer with none of those gets Message and Copy before Block. The
 * moderation forms are chat's own (`chat/moderation-dialogs.tsx`).
 */
export function MemberCard({
  userId,
  dir,
  gone,
  onClose,
  stepBackRef,
}: {
  userId: string;
  dir: Directory;
  /** The list was read again and still doesn't hold them. */
  gone: boolean;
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
      <div className="fr:flex fr:flex-col">
        <CardBand
          band={roleBand(null)}
          more={undefined}
          moreLabel={CONTROL_WORDS.more}
          onClose={onClose}
        />
        <div className="fr:px-5 fr:pb-5">
          {gone || page.read.isError ? (
            <div className="fr:pt-4">
              <EmptyLine>{WORDS.memberGone}</EmptyLine>
            </div>
          ) : (
            <Skeleton
              label={WORDS.memberLoading}
              className="fr:flex fr:flex-col fr:gap-3"
            >
              <span className="fr:-mt-8 fr:self-start fr:rounded-full fr:border-4 fr:border-float fr:bg-float">
                <SkeletonFace size="card" />
              </span>
              <div className="fr:flex fr:flex-col fr:gap-2">
                <SkeletonWords size="display" />
                <SkeletonWords size="meta" width="short" />
              </div>
              <SkeletonWords width="long" />
            </Skeleton>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fr:flex fr:flex-col">
      <MemberBody
        member={member}
        name={name}
        dir={dir}
        marks={page.marks}
        messaging={messaging}
        onAddRole={
          givable.length > 0 && profile ? () => setAsking("role") : undefined
        }
        more={page.entries}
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
  name,
  dir,
  marks,
  messaging,
  onAddRole,
  more,
  stepBackRef,
  onClose,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** The marks beside their name (`useMemberPage`). */
  marks: readonly MemberMark[];
  messaging: Messaging;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
  /** Their "..." on the band. */
  more: readonly MenuEntry[];
  stepBackRef?: MemberCardStepBack;
  onClose: () => void;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const userId = member.user_id;
  const body = useMemberBody(member, dir);
  const { line, titleRole, cut, missingBase } = body;
  // A nickname is their name on the card, with the real name under it (#8231).
  const shown = body.nickname ?? name;
  // An officer who reads the ledger opens their points history in the card.
  const history = useMemberPointsHistory(
    userId,
    memberHistoryAsked(member, dir),
  );
  const [showsHistory, setShowsHistory] = useState(false);
  // Swapping the card's view takes the focused control away, so focus
  // moves to the control that swaps back (Back, then Points), keeping it
  // inside the card, where the next Tab would otherwise close it.
  const focusAfterSwap = useRef<"back" | "points" | null>(null);
  const swapTo = (history: boolean) => {
    focusAfterSwap.current = history ? "back" : "points";
    setShowsHistory(history);
  };
  useEffect(() => {
    const next = focusAfterSwap.current;
    focusAfterSwap.current = null;
    if (next) {
      document
        .querySelector<HTMLElement>(`[data-card-focus="${next}"]`)
        ?.focus();
    }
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
  const custom = presence.lineOf(userId);
  const { state: messageState, pending: messagePending, message } = messaging;

  const band = (
    <CardBand
      band={roleBand(titleRole?.color ?? null)}
      more={more}
      moreLabel={WORDS.memberActions(name)}
      onClose={onClose}
    />
  );

  if (inHistory) {
    return (
      <>
        {band}
        <div className="fr:flex fr:flex-col fr:gap-3 fr:px-5 fr:pt-3 fr:pb-5">
          <div className="fr:flex fr:items-center fr:gap-2">
            <IconButton
              label={CONTROL_WORDS.back}
              size="small"
              data-card-focus="back"
              onClick={() => swapTo(false)}
            >
              <S.back aria-hidden="true" />
            </IconButton>
            <h2 className="fr:m-0 fr:min-w-0 fr:truncate fr:text-label fr:font-semibold fr:text-text">
              {shown}
            </h2>
          </div>
          <PointsHistory history={history} />
        </div>
      </>
    );
  }

  return (
    <>
      {band}
      <div className="fr:flex fr:flex-col fr:gap-4 fr:px-5 fr:pb-5">
        <div className="fr:flex fr:flex-col fr:gap-3">
          {/* Half over the band, ringed in the card's own colour. */}
          <span className="fr:-mt-8 fr:self-start fr:rounded-full fr:border-4 fr:border-float fr:bg-float">
            <Face
              size="card"
              name={name}
              src={faces.avatarFor(userId)}
              tint={faces.avatarTintFor(userId)}
              away={awayWordOf(presence, userId)}
            />
          </span>
          <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
            <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-1">
              <h2 className="fr:m-0 fr:min-w-0 fr:truncate fr:text-display-small">
                {shown}
              </h2>
              {marks.map((mark) => (
                <StatusSymbol
                  key={mark.key}
                  status={mark.status}
                  word={mark.word}
                  detail={mark.detail}
                />
              ))}
            </div>
            {body.nickname ? (
              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
                {name}
              </p>
            ) : null}
            {/* The title chip says the office, except beside No base role
                yet, where the roles stay folded and the line says it. */}
            {line && (!titleRole || missingBase) ? (
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
            ) : null}
            {!missingBase ? (
              <MemberRoleLine
                titleRole={titleRole}
                cut={cut}
                surface={color.float}
                onToggle={body.setRolesOpen}
              />
            ) : null}
            {custom ? (
              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
                {custom}
              </p>
            ) : null}
          </div>
          {messageState.kind !== "hidden" ? (
            <div className="fr:flex fr:items-center">
              <Button
                variant="main"
                size="small"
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
            </div>
          ) : null}
          {messageState.kind === "retry" || messageState.kind === "checking" ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {messageRowDescription(messageState)}
            </p>
          ) : null}
        </div>

        {body.bio ? (
          <p className="fr:m-0 fr:line-clamp-3 fr:whitespace-pre-line fr:text-body fr:text-text">
            {body.bio}
          </p>
        ) : null}

        {missingBase ? (
          <Section title={WORDS.roles}>
            <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
              <Chip>{WORDS.noBaseRoleYet}</Chip>
              {onAddRole ? (
                <Chip tone="on" onPress={onAddRole}>
                  {WORDS.addRole}
                </Chip>
              ) : null}
            </div>
          </Section>
        ) : null}

        {body.facts.length + body.details.length > 0 || points ? (
          <div role="list" aria-label={name} className="fr:flex fr:flex-col">
            {body.facts.map((fact) => (
              <FactRow
                key={`${fact.key} ${fact.value}`}
                label={fact.label}
                value={fact.value}
                copy={memberFactCopy(fact, false)}
                raw={fact.raw}
                // An email opens a draft, as it does on a computer; a
                // number only copies here, since a phone link has nowhere
                // to go on one (Paul, 2026-12-17).
                href={
                  fact.key === "email"
                    ? `mailto:${fact.raw ?? fact.value}`
                    : undefined
                }
              />
            ))}
            {body.details.map((detail) => (
              <FactRow
                key={detail.id}
                label={detail.label}
                value={detail.value}
              />
            ))}
            {points ? (
              <FactRow
                label={WORDS.points(words)}
                value={
                  <PointsTotal
                    total={points.total}
                    place={points.place}
                    onOpen={history.shown ? () => swapTo(true) : undefined}
                  />
                }
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

/**
 * The band atop a member's card, in their title's colour (`roleBand`), with
 * "..." and Close on it. Its colour is computed from the role, so it is a
 * style, not a class.
 */
function CardBand({
  band,
  more,
  moreLabel,
  onClose,
}: {
  band: string;
  more: readonly MenuEntry[] | undefined;
  /** "More for Cole Hartman". */
  moreLabel: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fr:flex fr:h-card-band fr:shrink-0 fr:items-start fr:justify-end fr:gap-1 fr:p-2"
      style={{ backgroundColor: band }}
    >
      {more && more.length > 0 ? (
        <MoreMenu label={moreLabel} entries={more} size="small" />
      ) : null}
      <IconButton label={CONTROL_WORDS.close} size="small" onClick={onClose}>
        <S.close aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/**
 * Their total, with their place as its word on hover or focus ("3rd of 47").
 * For an officer who reads the ledger it opens their history (`onOpen`).
 */
function PointsTotal({
  total,
  place,
  onOpen,
}: {
  total: string;
  place: string | null;
  onOpen?: () => void;
}) {
  const said = (
    <>
      {total}
      {place ? <span className="fr:sr-only">, {place}</span> : null}
    </>
  );
  const figure = onOpen ? (
    <button
      type="button"
      data-card-focus="points"
      onClick={onOpen}
      className={cn(
        "fr:inline-flex fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-label fr:text-text fr:tabular-nums fr:underline fr:decoration-line-strong fr:underline-offset-4 fr:hover:decoration-text",
        FOCUS_CLASS,
      )}
    >
      {said}
      <S.open
        aria-hidden="true"
        className="fr:size-icon-small fr:text-text-muted"
      />
    </button>
  ) : (
    <span
      tabIndex={place ? 0 : undefined}
      className="fr:rounded-control fr:text-label fr:text-text fr:tabular-nums"
    >
      {said}
    </span>
  );
  return place ? <HoverWord word={place}>{figure}</HoverWord> : figure;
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

/**
 * An address whole, on two lines when it needs them, broken before its "@":
 * two of one person's can differ only at the end.
 */
function Address({ value }: { value: string }) {
  const at = value.lastIndexOf("@");
  if (at < 1) return value;
  return (
    <>
      {value.slice(0, at)}
      <wbr />
      {value.slice(at)}
    </>
  );
}

/**
 * One fact as a short line: its label, its value, and Copy for an email or
 * number. No rule between lines, so the card reads as a contact's few
 * lines rather than a settings table (Paul, 2026-12-17: "could we make
 * these shorter?").
 */
function FactRow({
  label,
  value,
  raw,
  copy = null,
  href,
}: {
  label: string;
  value: ReactNode;
  /** What Copy takes, where it differs from what shows. */
  raw?: string;
  copy?: { label: string; failed: string } | null;
  /** The value as a link: an email's `mailto:`. */
  href?: string;
}) {
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-control-small fr:items-center fr:gap-3"
    >
      <span className="fr:w-1/3 fr:shrink-0 fr:truncate fr:text-label fr:text-text-muted">
        {label}
      </span>
      {href ? (
        <a
          href={href}
          className={cn(
            "fr:min-w-0 fr:flex-1 fr:break-words fr:rounded-control fr:text-label fr:text-text fr:underline fr:decoration-line-strong fr:underline-offset-4 fr:hover:decoration-text",
            FOCUS_CLASS,
          )}
        >
          {typeof value === "string" ? <Address value={value} /> : value}
        </a>
      ) : (
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
          {value}
        </span>
      )}
      {copy && typeof value === "string" ? (
        <CopyButton
          track="member-card: copy label"
          value={raw ?? value}
          label={copy.label}
          failed={copy.failed}
        />
      ) : null}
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
