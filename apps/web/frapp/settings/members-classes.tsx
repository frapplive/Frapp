"use client";

import { Trash2, X } from "lucide-react";
import { useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  useAssignPledgeClasses,
  useClassWords,
  useCreatePledgeClass,
  useDeletePledgeClass,
  useGroups,
  useMembers,
  usePledgeClassOrder,
  useRenamePledgeClass,
  useSetGroupMentionable,
  type ClassMember,
  type PledgeClass,
} from "@repo/hooks";
import {
  pledgeClassListFootnote,
  usePledgeClassEditor,
  usePledgeClassList,
  usePledgeClassMembers,
  usePledgeClassRemoval,
} from "@repo/hooks/members-classes-model";
import {
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  PEOPLE_SETTINGS_COPY,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  addPledgeClassLabel,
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
  useRefuseOffline,
} from "./members-parts";
import { SavedField, savedOrSaid } from "./saved-field";

function say(line: string) {
  toast({ line });
}

/**
 * Members and invites › Pledge class in the new Frapp (3F6, #7448), opened
 * inside the window: the chapter's classes, oldest first, dragged into
 * order, each with its member count, its name opening the class. The class
 * opens in place with its name, its @mention switch, and its members in
 * the order the Directory lists them, each saved the moment it changes
 * (rulebook § 9). The class years and majors, whose only setting is their
 * @mention switch (#6317), are listed on Roles and permissions › Groups,
 * their one home. `spec/behavior/members.md` § Pledge class and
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
  const remove = useClassRemoval(members, () => setOpen(null));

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
  const footnote = pledgeClassListFootnote(read.data);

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
        {footnote ? <Footnote>{footnote}</Footnote> : null}
        {membersRead.isError && !members ? (
          <p className="fr:m-0 fr:flex fr:gap-2 fr:px-1 fr:text-meta fr:text-text-muted">
            {WORDS.membersFailed}
            <LinkButton size="meta" onClick={() => void membersRead.refetch()}>
              {WORDS.retry}
            </LinkButton>
          </p>
        ) : null}
      </section>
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
  const list = usePledgeClassList({
    classes,
    members,
    create,
    refuseOffline: useRefuseOffline(),
    say,
  });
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
          meta: list.countLabel(entry.id),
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
          disabled={list.full || create.isPending}
          onAdd={list.add}
        />
      </Sortable>
      {list.full ? (
        <Footnote>{WORDS.classFull(PLEDGE_CLASSES_MAX)}</Footnote>
      ) : null}
    </>
  );
}

/** Delete, confirmed with how many members it leaves without one. */
function useClassRemoval(
  members: readonly ClassMember[] | undefined,
  onDeleted: () => void,
) {
  const removal = usePledgeClassRemoval({
    members,
    del: useDeletePledgeClass(),
    refuseOffline: useRefuseOffline(),
    say,
    onDeleted,
    // The class being asked about stays while the dialog fades out.
    keepWhileClosing: true,
  });
  const { words } = removal;
  return {
    ask: removal.ask,
    dialog: (
      <Dialog
        open={removal.open}
        onOpenChange={(next) => {
          if (!next) removal.close();
        }}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button variant="quiet" onClick={removal.close}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="danger" onClick={removal.confirm}>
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
  const { isOffline } = useNetwork();
  const editor = usePledgeClassEditor({
    pledgeClass,
    groups: useGroups().data,
    rename: useRenamePledgeClass(),
    setMentionable: useSetGroupMentionable(),
    isOffline,
    savedOrSaid,
    say,
  });
  const { mention } = editor;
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
      <SavedField
        label={PEOPLE_SETTINGS_COPY.name}
        value={pledgeClass.name}
        maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
        required
        disabled={isOffline}
        onSave={editor.saveName}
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
                disabled={editor.mentionPending || isOffline}
                onCheckedChange={editor.setMention}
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
  const { isOffline } = useNetwork();
  const { rows, addable, ...edit } = usePledgeClassMembers({
    pledgeClass,
    classes,
    members,
    assign,
    refuseOffline: useRefuseOffline(),
    say,
  });

  return (
    <section id="pledge-class-members" className="fr:flex fr:flex-col fr:gap-1">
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
            options={edit.addOptions}
            onChange={edit.add}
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
          onMove={edit.move}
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
                onSelect: () => edit.remove(row.memberId),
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
