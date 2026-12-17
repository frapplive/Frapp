"use client";

import { type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  useMemberByUserId,
  useMemberDisplayNames,
  type Directory,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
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
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { HoverWord } from "../ui/hover-word";
import { type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { MemberRolesDialog } from "./member-roles";
import { MemberRoleLine } from "./member-role-line";
import { color } from "@repo/theme/tokens";
import { roleBand } from "@repo/theme/role-tint";
import { IconButton } from "../ui/icon-button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu } from "../ui/menu";
import { CONTROL_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";

/**
 * A member, opened beside the Directory (R8Member, R8Exec, R15Directory's
 * alumnus and officer's "..."; #6454 step 3D3, #7898). It reads like a
 * contact: their face with their presence, their name with its marks (a
 * running timeout, each mute, a block on asking for more time, the phone
 * app's reach: symbols, their word on hover), their custom status, then
 * Message, Call and Text sized to their words, their bio, their facts as
 * plain lines (each email and number with Copy), their roles as chips, three
 * and "N more", their More details, then Points with their place as its
 * hover word. An alumnus leads with where they are now and has Email instead
 * of Call and Text, and no points. An officer on a member who has no base
 * role yet sees it, with Add role beside it.
 *
 * The rest is behind "...", each only for someone who may use it, in one
 * order on both apps (`memberMenuActions`): Roles (gives and takes, a
 * toggle list), Adjust points, Restore extension requests, Edit name and
 * year, Time out or Lift timeout, Mute in all channels and Unmute, then
 * Block or Unblock and Remove from the chapter last and red, after asking.
 * A viewer with none of those gets Message and Copy before Block. The
 * moderation forms are chat's own (`chat/moderation-dialogs.tsx`).
 *
 * As a `card` it is what a name opens in chat (`chat/member-popout.tsx`,
 * Paul 2026-12-17): the same member, read and offered the same way, in a
 * floating card with a band in their title's colour behind their face,
 * "..." and Close on the band, and no History or More details; "Open full
 * profile" at its foot opens this pane in the Directory.
 */
export function MemberPane({
  userId,
  dir,
  gone,
  onClose,
  back,
  layout = "pane",
  onOpenFull,
}: {
  userId: string;
  dir: Directory;
  /** The list was read again and still doesn't hold them. */
  gone: boolean;
  onOpenMember?: (userId: string) => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  /** A pane beside a list, or the card a name opens (`chat/member-popout.tsx`). */
  layout?: "pane" | "card";
  /** The card's "Open full profile". */
  onOpenFull?: () => void;
}) {
  const card = layout === "card";
  const router = useRouter();
  const modules = useChapterModules();
  // Read here as well as in the page's hook (one cached read), so the plain
  // "..." can offer Copy for what the page shows.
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
  const phone = (read?.phone ?? known?.phone ?? "").trim();
  const email = (read?.email ?? known?.email ?? "").trim();
  const plain: MemberPlainActions = {
    ...(messaging.state.kind === "ready" ? { message: messaging.message } : {}),
    ...(phone
      ? {
          copy: {
            label: MEMBER_CONTACT_COPY.copyPhone,
            onSelect: () =>
              copyText(
                phone,
                MEMBER_CONTACT_COPY.copied,
                MEMBER_CONTACT_COPY.copyPhoneFailed,
              ),
          },
        }
      : email
        ? {
            copy: {
              label: MEMBER_CONTACT_COPY.copyEmail,
              onSelect: () =>
                copyText(
                  email,
                  MEMBER_CONTACT_COPY.copied,
                  MEMBER_CONTACT_COPY.copyEmailFailed,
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

  const header = (more?: readonly MenuEntry[]) => (
    <PaneHeader
      title={name || WORDS.title}
      compact
      titleHidden={Boolean(name)}
      back={back}
      more={more}
      onClose={back ? undefined : onClose}
    />
  );

  if (!member) {
    if (card) {
      return (
        <MemberCard onOpenFull={onOpenFull}>
          <CardBand band={roleBand(null)} more={undefined} onClose={onClose} />
          <div className="fr:px-5 fr:pt-4 fr:pb-5">
            {gone || page.read.isError ? (
              <EmptyLine>{WORDS.memberGone}</EmptyLine>
            ) : (
              <Skeleton label={WORDS.memberLoading}>
                <SkeletonRow lead="person" />
                <SkeletonRow lead="none" />
              </Skeleton>
            )}
          </div>
        </MemberCard>
      );
    }
    return (
      <Pane width={back ? "fill" : "side"}>
        {header()}
        <PaneBody>
          {gone || page.read.isError ? (
            <EmptyLine>{WORDS.memberGone}</EmptyLine>
          ) : (
            <Skeleton label={WORDS.memberLoading}>
              <SkeletonRow lead="person" />
              <SkeletonRow lead="none" />
            </Skeleton>
          )}
        </PaneBody>
      </Pane>
    );
  }

  const entries: MenuEntry[] = page.entries;

  const body = (
    <MemberBody
      member={member}
      name={name}
      dir={dir}
      marks={page.marks}
      messaging={messaging}
      onAddRole={
        givable.length > 0 && profile ? () => setAsking("role") : undefined
      }
      card={card ? { more: entries, onClose } : null}
    />
  );
  const dialogs = (
    <>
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
        open={asking === "adjust"}
        onOpenChange={(open) => setAsking(open ? "adjust" : null)}
        title={ADJUST_WORDS.titleFor(name, words)}
      >
        {asking === "adjust" ? (
          <AdjustForm member={userId} onClose={closeAsk} />
        ) : null}
      </Dialog>
      <BlockDialog
        target={
          asking === "block"
            ? { ...target, inDirectory: dir.rowFor(userId) !== null }
            : null
        }
        onClose={closeAsk}
        onNotAMember={closeAsk}
      />
      <AskFirst open={asking === "unblock"} onClose={closeAsk} {...unblock} />
    </>
  );

  if (card) {
    return (
      <MemberCard onOpenFull={onOpenFull}>
        {body}
        {dialogs}
      </MemberCard>
    );
  }

  return (
    <Pane width={back ? "fill" : "side"}>
      {header(entries)}
      <PaneBody>{body}</PaneBody>
      {dialogs}
    </Pane>
  );
}

const MENU_ICONS: Record<MemberMenuIcon, ReactNode> = {
  edit: <S.edit />,
  role: <S.tag />,
  adjust: <S.adjustPoints />,
  restore: <S.retry />,
  message: <S.thread />,
  copy: <S.copy />,
  remove: <S.delete />,
  timeOut: <S.timeOut />,
  mute: <S.mute />,
  block: <S.block />,
};

/** Web's toasts: the title, then why. */
const SAY: MemberPageSay = {
  toast: (line) => toast({ line }),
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
  card,
}: {
  member: MemberPageMember;
  name: string;
  dir: Directory;
  /** A running timeout, each mute, a block on more time, the phone app's reach. */
  marks: readonly MemberMark[];
  messaging: Messaging;
  /** Absent when the viewer may give this member no role. */
  onAddRole?: () => void;
  /** Drawn as the card a name opens: its band's "..." and Close. */
  card: { more: readonly MenuEntry[]; onClose: () => void } | null;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const userId = member.user_id;
  const body = useMemberBody(member, dir);
  const { alumnus, line, phone, email, titleRole, cut, missingBase } = body;
  // The card leaves out what a roster sorts by (Paul, 2026-12-17: the
  // fraternal order "is more of an internal mechanism"); the full profile
  // keeps it.
  const facts = card
    ? body.facts.filter((fact) => fact.key !== "order")
    : body.facts;
  const face = (
    <Face
      size={card ? "card" : "large"}
      name={name}
      src={faces.avatarFor(userId)}
      tint={faces.avatarTintFor(userId)}
      away={awayWordOf(presence, userId)}
    />
  );
  const custom = presence.lineOf(userId);
  const { state: messageState, pending: messagePending, message } = messaging;

  const content = (
    <div
      className={cn("fr:flex fr:flex-col fr:gap-5", card && "fr:px-5 fr:pb-5")}
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        {card ? (
          // Half over the band, ringed in the card's own colour.
          <span className="fr:-mt-10 fr:self-start fr:rounded-full fr:border-4 fr:border-float fr:bg-float">
            {face}
          </span>
        ) : (
          face
        )}
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
          <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-1">
            <h2 className="fr:m-0 fr:min-w-0 fr:truncate fr:text-display">
              {name}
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
          {line && !titleRole ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
          ) : null}
          {!missingBase ? (
            <MemberRoleLine
              titleRole={titleRole}
              cut={cut}
              surface={card ? color.float : color.pane}
              onToggle={body.setRolesOpen}
            />
          ) : null}
          {custom ? (
            <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
              {custom}
            </p>
          ) : null}
        </div>
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
          {messageState.kind !== "hidden" ? (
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
          ) : null}
          {alumnus ? (
            email ? (
              <Button size="small" asChild>
                <a href={`mailto:${email}`}>{WORDS.email}</a>
              </Button>
            ) : null
          ) : phone ? (
            <>
              <Button size="small" asChild>
                <a href={`tel:${dialable(phone)}`}>{WORDS.call}</a>
              </Button>
              <Button size="small" asChild>
                <a href={`sms:${dialable(phone)}`}>{WORDS.text}</a>
              </Button>
            </>
          ) : null}
        </div>
        {messageState.kind === "retry" || messageState.kind === "checking" ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {messageRowDescription(messageState)}
          </p>
        ) : null}
      </div>

      {body.bio ? (
        <p
          className={cn(
            "fr:m-0 fr:whitespace-pre-line fr:text-body fr:text-text",
            card && "fr:line-clamp-3",
          )}
        >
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

      {facts.length > 0 ? (
        <Group aria-label={name}>
          {facts.map((fact) => (
            <FactRow
              key={fact.key}
              label={fact.label}
              value={fact.value}
              copy={memberFactCopy(fact, false)}
              raw={fact.raw}
            />
          ))}
        </Group>
      ) : null}

      {!card && body.details.length > 0 ? (
        <Section title={WORDS.moreDetails}>
          <Group aria-label={WORDS.moreDetails}>
            {body.details.map((detail) => (
              <FactRow
                key={detail.id}
                label={detail.label}
                value={detail.value}
              />
            ))}
          </Group>
        </Section>
      ) : null}

      {body.points ? (
        <Group aria-label={WORDS.points(words)}>
          <div
            role="listitem"
            className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:px-control-inset fr:py-2"
          >
            <span className="fr:text-body fr:font-semibold fr:text-text">
              {WORDS.points(words)}
            </span>
            <PointsTotal total={body.points.total} place={body.points.place} />
          </div>
        </Group>
      ) : null}
      <PointsHistory
        userId={userId}
        shows={
          !card && dir.modules.points && !alumnus && userId !== dir.viewerId
        }
      />
    </div>
  );
  if (!card) return content;
  return (
    <>
      <CardBand
        band={roleBand(titleRole?.color ?? null)}
        more={card.more}
        onClose={card.onClose}
      />
      {content}
    </>
  );
}

/**
 * The card a name opens (`chat/member-popout.tsx`): what it holds, then
 * "Open full profile" at its foot, which opens their page in the Directory.
 */
function MemberCard({
  onOpenFull,
  children,
}: {
  onOpenFull?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fr:flex fr:flex-col">
      {children}
      {onOpenFull ? (
        <div className="fr:border-t fr:border-line fr:p-1.5">
          <button
            type="button"
            onClick={onOpenFull}
            className={cn(
              "fr:flex fr:min-h-row fr:w-full fr:cursor-pointer fr:items-center fr:justify-between fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-3.5 fr:font-sans fr:text-label fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text",
              FOCUS_CLASS,
            )}
          >
            {WORDS.openFullProfile}
            <S.open aria-hidden="true" className="fr:size-icon-small" />
          </button>
        </div>
      ) : null}
    </div>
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
  onClose,
}: {
  band: string;
  more: readonly MenuEntry[] | undefined;
  onClose: () => void;
}) {
  return (
    <div
      className="fr:flex fr:h-card-band fr:shrink-0 fr:items-start fr:justify-end fr:gap-1 fr:p-2"
      style={{ backgroundColor: band }}
    >
      {more && more.length > 0 ? (
        <MoreMenu label={CONTROL_WORDS.more} entries={more} size="small" />
      ) : null}
      <IconButton label={CONTROL_WORDS.close} size="small" onClick={onClose}>
        <S.close aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** Their total, with their place as its word on hover or focus ("3rd of 47"). */
function PointsTotal({
  total,
  place,
}: {
  total: string;
  place: string | null;
}) {
  const figure = (
    <span
      tabIndex={place ? 0 : undefined}
      className="fr:rounded-control fr:text-meta fr:text-text-muted fr:tabular-nums"
    >
      {total}
      {place ? <span className="fr:sr-only">, {place}</span> : null}
    </span>
  );
  return place ? <HoverWord word={place}>{figure}</HoverWord> : figure;
}

/**
 * Another member's points (R15Profile; 3D7, #7439): for an officer who
 * reads the ledger, every line behind their number this semester, as your
 * own Points tab draws yours (`useMemberPointsHistory`). Adjust is in the
 * page's "..." (#7898 row 6). Nothing for anyone else.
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
        <EmptyLine>{PROFILE_RECORDS_WORDS.noPoints(words)}</EmptyLine>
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

/** One fact as a plain line: its label, its value, and Copy for an email or number. */
function FactRow({
  label,
  value,
  raw,
  copy = null,
}: {
  label: string;
  value: string;
  /** What Copy takes, where it differs from what shows. */
  raw?: string;
  copy?: { label: string; failed: string } | null;
}) {
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:border-t fr:border-line fr:px-control-inset fr:py-1 fr:first:border-t-0"
    >
      <span className="fr:w-1/3 fr:shrink-0 fr:truncate fr:text-label fr:text-text-muted">
        {label}
      </span>
      <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
        {value}
      </span>
      {copy ? (
        <CopyButton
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
