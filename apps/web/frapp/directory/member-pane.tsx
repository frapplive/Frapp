"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, UserPlus } from "lucide-react";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  dmChannelIdOf,
  useBlockedUserIds,
  useGetOrCreateDm,
  useMemberDisplayNames,
  type Directory,
  type MemberFact,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  memberFactCopy,
  useEditMemberName,
  useGiveMemberRole,
  useMemberBody,
  useMemberPage,
  useRemoveMemberAsk,
  type MemberAsk,
  type MemberPageMember,
  type MemberPageSay,
} from "@repo/hooks/member-page";
import {
  messageRowDescription,
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { chatAddress } from "../shell/open-channel";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextField } from "../ui/field";
import { type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * A member, opened beside the Directory (R8Member, R8Exec, R15Directory's
 * alumnus and officer's "..."; #6454 step 3D3). It reads like a contact:
 * Message, Call and Text sized to their words, then their facts as plain
 * lines (each email and number with Copy), then their roles as chips, three
 * and "N more", then Points with their place in the chapter. An alumnus
 * leads with where they are now and has Email instead of Call and Text, and
 * no points. An officer on a member who has no base role yet sees it, with
 * Add role beside it.
 *
 * The rare actions are behind "...", each only for someone who may use it,
 * as the member read says (`viewer_can_edit_profile`, `viewer_can_remove`,
 * and `roles:manage` for Give a role): Edit name and year, Give a role, and
 * Remove from the chapter last and red, after asking.
 */
export function MemberPane({
  userId,
  dir,
  gone,
  onClose,
  back,
}: {
  userId: string;
  dir: Directory;
  /** The list was read again and still doesn't hold them. */
  gone: boolean;
  onOpenMember?: (userId: string) => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const page = useMemberPage(userId, dir, MENU_ICONS);
  const { read, profile, name, member, givable, asking, setAsking } = page;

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
    return (
      <Pane width={back ? "fill" : "side"}>
        {header()}
        <PaneBody>
          {gone || read.isError ? (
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

  return (
    <Pane width={back ? "fill" : "side"}>
      {header(entries)}
      <PaneBody>
        <MemberBody
          member={member}
          name={name}
          dir={dir}
          onAddRole={givable.length > 0 ? () => setAsking("role") : undefined}
        />
      </PaneBody>
      {profile ? (
        <>
          <EditNameDialog
            open={asking === "edit"}
            onOpenChange={(open) => setAsking(open ? "edit" : null)}
            memberId={profile.id}
            name={profile.display_name}
            year={profile.graduation_year}
          />
          <GiveRoleDialog
            open={asking === "role"}
            onOpenChange={(open) => setAsking(open ? "role" : null)}
            memberId={profile.id}
            name={name}
            dir={dir}
            givable={givable}
            held={profile.role_ids}
          />
          <RemoveDialog
            open={asking === "remove"}
            onOpenChange={(open) => setAsking(open ? "remove" : null)}
            memberId={profile.id}
            name={name}
            chapterName={dir.chapterName ?? WORDS.title}
            onRemoved={onClose}
          />
        </>
      ) : null}
    </Pane>
  );
}

const MENU_ICONS: Record<MemberAsk, ReactNode> = {
  edit: <Pencil />,
  role: <UserPlus />,
  remove: <Trash2 />,
};

/** Web's toasts: the title, then why. */
const SAY: MemberPageSay = {
  toast: (line) => toast({ line }),
  failedLine: (title, error) => `${title}. ${errorCopy(error)}`,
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
          if (channelId) router.push(chatAddress(channelId, "direct"));
          else toast({ line: startDmFailedTitle(name) });
        },
        onError: (error) =>
          toast({ line: SAY.failedLine(startDmFailedTitle(name), error) }),
      },
    );
  };

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <div className="fr:flex fr:flex-col fr:gap-3">
        <Face
          size="large"
          name={name}
          src={faces.avatarFor(userId)}
          tint={faces.avatarTintFor(userId)}
        />
        <div className="fr:min-w-0">
          <h2 className="fr:m-0 fr:truncate fr:text-display">{name}</h2>
          {line ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
          ) : null}
        </div>
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          {messageState.kind !== "hidden" ? (
            <Button
              variant="main"
              size="small"
              pending={dm.isPending || messageState.kind === "checking"}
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

      {missingBase ? (
        <Section title={WORDS.roles}>
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
            <Chip>{WORDS.noBaseRoleYet}</Chip>
            {onAddRole ? (
              <Chip tone="on" onPress={onAddRole}>
                {WORDS.addRole}
              </Chip>
            ) : null}
          </div>
        </Section>
      ) : null}

      {facts.length > 0 || body.reachFact ? (
        <Group aria-label={name}>
          {facts.map((fact) => (
            <FactRow key={fact.key} fact={fact} />
          ))}
          {body.reachFact ? <FactRow fact={body.reachFact} plain /> : null}
        </Group>
      ) : null}

      {!missingBase && held.length > 0 ? (
        <Section title={WORDS.roles} count={held.length}>
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
            {cut.shown.map((role) => (
              <Chip key={role.id}>{role.name}</Chip>
            ))}
            {cut.toggle ? (
              <LinkButton
                size="meta"
                aria-expanded={!cut.toggle.expands}
                onClick={() => body.setRolesOpen(cut.toggle!.expands)}
              >
                {cut.toggle.expands
                  ? WORDS.moreRoles(cut.hidden)
                  : WORDS.fewerRoles}
              </LinkButton>
            ) : null}
          </div>
        </Section>
      ) : null}

      {body.points ? (
        <Group aria-label={WORDS.points}>
          <div
            role="listitem"
            className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:px-control-inset fr:py-2"
          >
            <span className="fr:text-body fr:font-semibold fr:text-text">
              {WORDS.points}
            </span>
            <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
              {body.points}
            </span>
          </div>
        </Group>
      ) : null}
    </div>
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
  fact,
  plain = false,
}: {
  fact: MemberFact;
  plain?: boolean;
}) {
  const copy = memberFactCopy(fact, plain);
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:border-t fr:border-line fr:px-control-inset fr:py-1 fr:first:border-t-0"
    >
      <span className="fr:w-1/3 fr:shrink-0 fr:truncate fr:text-label fr:text-text-muted">
        {fact.label}
      </span>
      <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
        {fact.value}
      </span>
      {copy ? (
        <CopyButton
          value={fact.raw ?? fact.value}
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

/** Give a role to this one member: the roles the viewer may give that they don't hold. */
export function GiveRoleDialog({
  open,
  onOpenChange,
  memberId,
  name,
  dir,
  givable,
  held,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
    close: () => onOpenChange(false),
    say: SAY,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.giveRole}
      line={name}
      actions={
        <Button size="small" onClick={() => onOpenChange(false)}>
          {WORDS.cancel}
        </Button>
      }
    >
      <Picker
        label={WORDS.giveRole}
        placeholder={WORDS.findRole}
        value={null}
        options={role.options}
        disabled={role.pending}
        onChange={role.give}
      />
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
