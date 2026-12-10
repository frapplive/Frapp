"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, UserPlus } from "lucide-react";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  dmChannelIdOf,
  memberFacts,
  useBlockedUserIds,
  useCorrectMemberProfile,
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
  const read = useMemberByUserId(userId);
  const row = dir.rowFor(userId);
  const profile = read.data;
  const name = row?.name ?? profile?.display_name ?? "";
  const [asking, setAsking] = useState<"edit" | "role" | "remove" | null>(null);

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

  if (!row && !profile) {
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
            icon: <Pencil />,
            onSelect: () => setAsking("edit"),
          },
        ]
      : []),
    ...(dir.can.giveRole && givable.length > 0
      ? [
          {
            label: WORDS.giveRole,
            icon: <UserPlus />,
            onSelect: () => setAsking("role"),
          },
        ]
      : []),
    ...(profile?.viewer_can_remove
      ? [
          "separator" as const,
          {
            label: WORDS.removeFrom(dir.chapterName ?? WORDS.title),
            icon: <Trash2 />,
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
          if (channelId) router.push(chatAddress(channelId, "direct"));
          else toast({ line: startDmFailedTitle(name) });
        },
        onError: (error) =>
          toast({ line: `${startDmFailedTitle(name)}. ${errorCopy(error)}` }),
      },
    );
  };

  // Their line: an office (R8Member), an alumnus's class and city, or for a
  // member who joined lately how they came in (R8Exec), from the Invited
  // list an officer reads.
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

  // Roles, highest first, the Everyone role left out (R8Member: three, then
  // "N more").
  const held = dir.heldRolesOf(member.role_ids ?? []);
  const cut = cutChips(held, rolesOpen);
  const missingBase =
    dir.can.giveRole &&
    !alumnus &&
    needsBaseRole(dir.roles, member.role_ids ?? []);

  // Points: the semester's total and place, for an active in a chapter that
  // keeps points (R8Member; the board is readable to every member, as
  // `GET /v1/points/leaderboard` is to anyone with members:view).
  const showsPoints = dir.modules.points && !alumnus;
  const standings = useStandings(showsPoints ? "points" : null, "semester");
  const rank = showsPoints ? standings.rankOf(userId) : null;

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

      {facts.length > 0 || reach ? (
        <Group aria-label={name}>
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
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
            {cut.shown.map((role) => (
              <Chip key={role.id}>{role.name}</Chip>
            ))}
            {cut.toggle ? (
              <LinkButton
                size="meta"
                aria-expanded={!cut.toggle.expands}
                onClick={() => setRolesOpen(cut.toggle!.expands)}
              >
                {cut.toggle.expands
                  ? WORDS.moreRoles(cut.hidden)
                  : WORDS.fewerRoles}
              </LinkButton>
            ) : null}
          </div>
        </Section>
      ) : null}

      {showsPoints && !standings.isLoading && !standings.isError ? (
        <Group aria-label={WORDS.points}>
          <div
            role="listitem"
            className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:px-control-inset fr:py-2"
          >
            <span className="fr:text-body fr:font-semibold fr:text-text">
              {WORDS.points}
            </span>
            <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
              {WORDS.pointsLine(
                standings.figure(standings.totalOf(userId)),
                rank !== null ? WORDS.placeOf(rank, dir.counts.actives) : null,
              )}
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
  const [draftName, setDraftName] = useState(name);
  const [draftYear, setDraftYear] = useState(year ? String(year) : "");
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Opened again (by state, which Radix's onOpenChange never reports): it
  // starts from what is saved, as the phone's does.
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
      onOpenChange(false);
      return;
    }
    save.mutate(
      { id: memberId, ...check.patch },
      {
        onSuccess: () => {
          toast({ line: WORDS.saved });
          onOpenChange(false);
        },
        onError: (error) =>
          toast({ line: `${WORDS.saveFailed}. ${errorCopy(error)}` }),
      },
    );
  };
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
            pending={save.isPending}
            onClick={submit}
          >
            {WORDS.save}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={WORDS.nameLabel} error={tried ? check.nameError : null}>
          <TextField
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
          />
        </Field>
        <Field label={WORDS.yearLabel} error={tried ? check.yearError : null}>
          <TextField
            value={draftYear}
            onChange={(event) => setDraftYear(event.target.value)}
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
  const give = useGiveRole();
  const holds = new Set(held);
  const options = givable
    .filter((role) => !holds.has(role.id))
    .map((role) => ({ value: role.id, label: role.name }));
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
        options={options}
        disabled={give.isPending}
        onChange={(roleId) => {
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
                  onOpenChange(false);
                } else {
                  toast({
                    line: answer?.message ?? WORDS.failed,
                  });
                }
              },
              onError: (error) =>
                toast({ line: `${WORDS.failed}. ${errorCopy(error)}` }),
            },
          );
        }}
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
  const remove = useRemoveMember();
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
            pending={remove.isPending}
            onClick={() =>
              remove.mutate(memberId, {
                onSuccess: () => {
                  toast({ line: WORDS.removed(name) });
                  onOpenChange(false);
                  onRemoved();
                },
                onError: (error) =>
                  toast({
                    line: `${WORDS.removeFailed(name)}. ${errorCopy(error)}`,
                  }),
              })
            }
          >
            {WORDS.remove}
          </Button>
        </>
      }
    />
  );
}
