"use client";

import { Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  addableClassMembers,
  addRow,
  classAssignments,
  classMemberCounts,
  classMentionLists,
  classRowsOf,
  movedList,
  movesFromLabel,
  pledgeClassGroup,
  renumberRows,
  useAssignPledgeClasses,
  useClassWords,
  useCreatePledgeClass,
  useDeletePledgeClass,
  useGroups,
  useMembers,
  usePledgeClassOrder,
  useRenamePledgeClass,
  useSetGroupMentionable,
  type ClassEditorRow,
  type ClassMember,
  type PledgeClass,
} from "@repo/hooks";
import {
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  PLEDGE_CLASS_ASSIGNMENTS_MAX,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  addPledgeClassLabel,
  deletePledgeClassConfirm,
  memberCountLabel,
  moreLabel,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import {
  BackLink,
  Footnote,
  OpenName,
  SavedNameField,
  useRefuseOffline,
} from "./members-parts";

/**
 * Members and invites › Pledge class in the new Frapp (3F6, #7448), opened
 * inside the window: the chapter's classes, oldest first, dragged into
 * order, each with its member count, its name opening the class. The class
 * opens in place with its name, its @mention switch, and its members in
 * the order the Directory lists them, each saved the moment it changes
 * (rulebook § 9). Under the classes, the class years and majors with their
 * @mention switches (#6317). `spec/behavior/members.md` § Pledge class and
 * order number.
 *
 * The chapter's own words name it ("Pledge class", "Line"), drawn as typed,
 * never inflected. Reads take `members:view`; every write `roles:manage`.
 *
 * Today's pages are web's `settings-classes-tab.tsx` and the phone's
 * `pledge-classes.tsx` and `pledge-class.tsx`; the phone's new view is
 * `apps/mobile/frapp/settings/members-classes.tsx`, in the same words
 * (`PLEDGE_CLASS_SETTINGS_COPY`).
 */
export function PledgeClassesView({
  allowed,
  item,
  onBack,
}: {
  /** Whether the viewer can change the classes (`roles:manage`). */
  allowed: boolean;
  /** A class's id to open on. */
  item?: string;
  onBack: () => void;
}) {
  const [open, setOpen] = useState<string | null>(item ?? null);
  const { classTerm, orderTerm } = useClassWords();
  const order = usePledgeClassOrder({ enabled: allowed }, () =>
    toast({ line: WORDS.orderFailed }),
  );
  const membersRead = useMembers({ enabled: allowed });
  const members = membersRead.data as ClassMember[] | undefined;
  const remove = useDeleteClass(members, () => setOpen(null));

  if (!allowed) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <BackLink to={WORDS.title} onBack={onBack} />
        <EmptyLine>{SETTINGS_WINDOW_WORDS.notYours}</EmptyLine>
      </section>
    );
  }
  const read = order.read;
  const saved = read.data ?? [];

  if (open && read.data) {
    const entry = saved.find((candidate) => candidate.id === open);
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <BackLink to={classTerm} onBack={() => setOpen(null)} />
        {entry ? (
          <ClassEditor
            key={entry.id}
            pledgeClass={entry}
            classes={saved}
            members={members}
            membersFailed={membersRead.isError && !members}
            onRetryMembers={() => void membersRead.refetch()}
            orderTerm={orderTerm}
            onDelete={() => remove.ask(entry)}
          />
        ) : (
          <EmptyLine>
            {PLEDGE_CLASS_SETTINGS_COPY.gone}{" "}
            {PLEDGE_CLASS_SETTINGS_COPY.goneDetail}
          </EmptyLine>
        )}
        {remove.dialog}
      </section>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section id="settings-classes" className="fr:flex fr:flex-col fr:gap-1">
        <BackLink to={WORDS.title} onBack={onBack} />
        <SectionHeader
          title={classTerm}
          count={read.data ? saved.length : undefined}
        />
        {read.data === undefined ? (
          read.isError ? (
            <ErrorCard
              title={PLEDGE_CLASS_SETTINGS_COPY.loadFailed}
              error={read.error}
              onRetry={() => void read.refetch()}
            />
          ) : (
            <Skeleton label={classTerm}>
              <Group>
                <SkeletonRow lead="none" />
                <SkeletonRow lead="none" />
              </Group>
            </Skeleton>
          )
        ) : (
          <ClassList
            classes={order.classes}
            members={members}
            classTerm={classTerm}
            saving={order.saving}
            onMove={order.move}
            onOpen={setOpen}
            onDelete={remove.ask}
          />
        )}
        {read.data !== undefined && saved.length === 0 ? (
          <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.empty}</Footnote>
        ) : saved.length > 1 ? (
          <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.footnote}</Footnote>
        ) : null}
        {membersRead.isError && !members ? (
          <p className="fr:m-0 fr:flex fr:gap-2 fr:px-1 fr:text-meta fr:text-text-muted">
            {WORDS.membersFailed}
            <LinkButton size="meta" onClick={() => void membersRead.refetch()}>
              {WORDS.retry}
            </LinkButton>
          </p>
        ) : null}
      </section>
      <MentionLists />
      {remove.dialog}
    </div>
  );
}

function ClassList({
  classes,
  members,
  classTerm,
  saving,
  onMove,
  onOpen,
  onDelete,
}: {
  classes: readonly PledgeClass[];
  members: readonly ClassMember[] | undefined;
  classTerm: string;
  saving: boolean;
  onMove: (from: number, to: number) => void;
  onOpen: (id: string) => void;
  onDelete: (entry: PledgeClass) => void;
}) {
  const { isOffline } = useNetwork();
  const create = useCreatePledgeClass();
  const refuseOffline = useRefuseOffline();
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  const full = classes.length >= PLEDGE_CLASSES_MAX;
  return (
    <>
      <Sortable
        label={classTerm}
        movable={!isOffline && classes.length > 1}
        gripSpace
        waiting={saving}
        onMove={onMove}
        rows={classes.map((entry) => ({
          key: entry.id,
          label: entry.name,
          title: <OpenName name={entry.name} onOpen={() => onOpen(entry.id)} />,
          meta: members
            ? memberCountLabel(counts.get(entry.id) ?? 0)
            : undefined,
          menu: [
            {
              label: `Delete ${entry.name}`,
              icon: <Trash2 aria-hidden="true" />,
              danger: true,
              disabled: isOffline,
              onSelect: () => onDelete(entry),
            },
          ],
        }))}
      >
        <AddLine
          label={addPledgeClassLabel(classTerm)}
          placeholder={addPledgeClassLabel(classTerm)}
          maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
          gripSpace
          disabled={full || create.isPending}
          onAdd={(typed) => {
            const name = typed.trim();
            if (!name || refuseOffline()) return false;
            create
              .mutateAsync(name)
              .catch(() => toast({ line: WORDS.addFailed(name) }));
            return true;
          }}
        />
      </Sortable>
      {full ? <Footnote>{WORDS.classFull(PLEDGE_CLASSES_MAX)}</Footnote> : null}
    </>
  );
}

/** Delete, confirmed with how many members it leaves without one. */
function useDeleteClass(
  members: readonly ClassMember[] | undefined,
  onDeleted: () => void,
) {
  const del = useDeletePledgeClass();
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState<PledgeClass | null>(null);
  const [open, setOpen] = useState(false);
  const count = asking
    ? members
      ? (classMemberCounts(members).get(asking.id) ?? 0)
      : null
    : null;
  const words = deletePledgeClassConfirm(asking?.name ?? "", count);
  const confirm = () => {
    if (!asking) return;
    const entry = asking;
    setOpen(false);
    if (refuseOffline()) return;
    del
      .mutateAsync(entry.id)
      .then(onDeleted)
      .catch(() => toast({ line: WORDS.deleteFailed(entry.name) }));
  };
  return {
    ask: (entry: PledgeClass) => {
      setAsking(entry);
      setOpen(true);
    },
    dialog: (
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="danger" onClick={confirm}>
              {words.action}
            </Button>
          </>
        }
      />
    ),
  };
}

/**
 * One class: its name, saved as it is left; its @mention switch (#6317),
 * for a class with members; and its members in order. Dragging a member
 * renumbers the class (`renumberRows`); adding one gives them the next
 * number; each change is written at once, whole or not at all.
 */
function ClassEditor({
  pledgeClass,
  classes,
  members,
  membersFailed,
  onRetryMembers,
  orderTerm,
  onDelete,
}: {
  pledgeClass: PledgeClass;
  classes: readonly PledgeClass[];
  members: readonly ClassMember[] | undefined;
  membersFailed: boolean;
  onRetryMembers: () => void;
  orderTerm: string;
  onDelete: () => void;
}) {
  const rename = useRenamePledgeClass();
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useNetwork();
  const mention = pledgeClassGroup(groups.data, pledgeClass.id);
  const menu: MenuEntry[] = [
    {
      label: `Delete ${pledgeClass.name}`,
      icon: <Trash2 aria-hidden="true" />,
      danger: true,
      onSelect: onDelete,
    },
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <SectionHeader
        title={pledgeClass.name}
        action={
          <MoreMenu
            size="small"
            label={moreLabel(pledgeClass.name)}
            entries={menu}
          />
        }
      />
      <SavedNameField
        label={PLEDGE_CLASS_SETTINGS_COPY.rename}
        value={pledgeClass.name}
        maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
        disabled={isOffline}
        onSave={(name) => {
          if (refuseOffline()) return;
          rename
            .mutateAsync({ id: pledgeClass.id, name })
            .catch(() =>
              toast({ line: WORDS.renameFailed(pledgeClass.name) }),
            );
        }}
      />
      {mention ? (
        <Group>
          <Row
            size="compact"
            title={CLASS_MENTION_COPY.pledgeClass}
            trailing={
              <Switch
                label={CLASS_MENTION_COPY.pledgeClass}
                checked={mention.mentionable}
                disabled={setMentionable.isPending || isOffline}
                onCheckedChange={(on) =>
                  setMentionable
                    .mutateAsync({ id: mention.id, mentionable: on })
                    .catch(() => toast({ line: CLASS_MENTION_COPY.saveFailed }))
                }
              />
            }
          />
        </Group>
      ) : null}
      {members ? (
        <ClassMembers
          pledgeClass={pledgeClass}
          classes={classes}
          members={members}
          orderTerm={orderTerm}
        />
      ) : membersFailed ? (
        <ErrorCard
          title={PLEDGE_CLASS_SETTINGS_COPY.membersLoadFailed}
          onRetry={onRetryMembers}
        />
      ) : (
        <Skeleton label={PLEDGE_CLASS_SETTINGS_COPY.members}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      )}
    </div>
  );
}

function ClassMembers({
  pledgeClass,
  classes,
  members,
  orderTerm,
}: {
  pledgeClass: PledgeClass;
  classes: readonly PledgeClass[];
  members: readonly ClassMember[];
  orderTerm: string;
}) {
  const assign = useAssignPledgeClasses();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useNetwork();
  // The rows as just changed, shown until the write and the re-read answer.
  const [pending, setPending] = useState<ClassEditorRow[] | null>(null);
  const rows = pending ?? classRowsOf(members, pledgeClass.id, classes);
  const classNames = useMemo(
    () => new Map(classes.map((entry) => [entry.id, entry.name])),
    [classes],
  );
  const addable = addableClassMembers(
    members,
    new Set(rows.map((row) => row.memberId)),
    classNames,
  );

  const change = (next: ClassEditorRow[]) => {
    if (refuseOffline()) return;
    // Worked out against the roster as read, so only what changed is sent.
    const assignments = classAssignments(pledgeClass.id, next, members);
    if (!assignments || assignments.length === 0) return;
    if (assignments.length > PLEDGE_CLASS_ASSIGNMENTS_MAX) {
      toast({ line: WORDS.tooManyChanges(PLEDGE_CLASS_ASSIGNMENTS_MAX) });
      return;
    }
    setPending(next);
    assign
      .mutateAsync(assignments)
      .catch(() => toast({ line: WORDS.saveClassFailed(pledgeClass.name) }))
      .finally(() => setPending(null));
  };

  return (
    <section
      id="pledge-class-members"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={PLEDGE_CLASS_SETTINGS_COPY.members}
        count={WORDS.membersCount(rows.length, orderTerm)}
        action={
          <Picker<string>
            size="chip"
            align="end"
            label={PLEDGE_CLASS_SETTINGS_COPY.addMember}
            placeholder={PLEDGE_CLASS_SETTINGS_COPY.addMember}
            value={null}
            disabled={isOffline || assign.isPending || addable.length === 0}
            options={addable.map((entry) => ({
              value: entry.member.id,
              label: entry.name,
              detail: entry.movesFrom
                ? movesFromLabel(entry.movesFrom)
                : undefined,
            }))}
            onChange={(memberId) => {
              const entry = addable.find((each) => each.member.id === memberId);
              if (entry) {
                change(addRow(rows, { memberId, name: entry.name }));
              }
            }}
          />
        }
      />
      {rows.length === 0 ? (
        <Group>
          <EmptyLine>{PLEDGE_CLASS_SETTINGS_COPY.nobodyYet}</EmptyLine>
        </Group>
      ) : (
        <Sortable
          label={PLEDGE_CLASS_SETTINGS_COPY.members}
          movable={!isOffline && rows.length > 1}
          gripSpace
          waiting={assign.isPending}
          onMove={(from, to) => change(renumberRows(movedList(rows, from, to)))}
          rows={rows.map((row) => ({
            key: row.memberId,
            label: row.name,
            title: row.name,
            // The number follows the row's place, not a field.
            lead: (
              <span className="fr:w-6 fr:text-right fr:text-label fr:tabular-nums fr:text-text-muted">
                {row.number}
              </span>
            ),
            menu: [
              {
                label: WORDS.removeFromClass(row.name, pledgeClass.name),
                icon: <X aria-hidden="true" />,
                danger: true,
                disabled: isOffline,
                onSelect: () =>
                  change(rows.filter((each) => each.memberId !== row.memberId)),
              },
            ],
          }))}
        />
      )}
      {addable.length === 0 ? (
        <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.everyoneIn}</Footnote>
      ) : null}
    </section>
  );
}

/**
 * The chapter's class years and majors, each with its @mention switch
 * (#6317): members set their own year and major, so they have no page, and
 * sit under the classes, one switch a row, as Slack lists its user groups.
 * A list nobody is in is left out.
 */
function MentionLists() {
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const { isOffline } = useNetwork();
  const lists = classMentionLists(groups.data);
  if (lists.length === 0) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-6">
      {lists.map((list) => (
        <div
          key={list.key}
          id={`settings-${list.key}`}
          className="fr:flex fr:flex-col fr:gap-1"
        >
          <SectionHeader title={list.heading} />
          <Group>
            {list.groups.map((group) => (
              <Row
                key={group.id}
                size="compact"
                title={group.name}
                meta={memberCountLabel(group.member_ids.length)}
                trailing={
                  <Switch
                    label={CLASS_MENTION_COPY.switchLabel(group.name)}
                    checked={group.mentionable}
                    disabled={setMentionable.isPending || isOffline}
                    onCheckedChange={(on) =>
                      setMentionable
                        .mutateAsync({ id: group.id, mentionable: on })
                        .catch(() =>
                          toast({ line: CLASS_MENTION_COPY.saveFailed }),
                        )
                    }
                  />
                }
              />
            ))}
          </Group>
        </div>
      ))}
      <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
    </section>
  );
}
