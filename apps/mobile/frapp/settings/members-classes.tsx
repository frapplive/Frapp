import { useMemo, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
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
  PEOPLE_SETTINGS_COPY,
  PLEDGE_CLASS_ASSIGNMENTS_MAX,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  addPledgeClassLabel,
  deletePledgeClassConfirm,
  memberCountLabel,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import {
  Footnote,
  OpenName,
  OrderNumber,
  SavedNameField,
  membersStyles as styles,
  useRefuseOffline,
} from "./members-parts";

const classRoute = (item?: string) =>
  settingsPageRoute({ id: "members" }, { view: "classes", item });

/**
 * Members and invites › Pledge class on the phone (3F6, #7448): web's view
 * (`apps/web/frapp/settings/members-classes.tsx`) as screens of their own,
 * in the same structure, words and order. The classes (`?view=classes`)
 * and one class (`&item=<id>`). It takes the place of today's
 * `pledge-classes` and `pledge-class` screens for the new tree.
 */
export function PledgeClassesScreen({
  allowed,
  item,
}: {
  allowed: boolean;
  item?: string;
}) {
  const { classTerm } = useClassWords();
  if (!allowed) {
    return (
      <Screen
        header={<Header lead="back" backTo={WORDS.title} title={classTerm} />}
      >
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      </Screen>
    );
  }
  return item ? <ClassScreen id={item} /> : <ClassListScreen />;
}

function ClassListScreen() {
  const open = useShellNav();
  const { classTerm } = useClassWords();
  const order = usePledgeClassOrder({ enabled: true }, () =>
    toast({ line: WORDS.orderFailed }),
  );
  const membersRead = useMembers();
  const members = membersRead.data as ClassMember[] | undefined;
  const remove = useClassRemoval(members, () => undefined);
  const create = useCreatePledgeClass();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  const read = order.read;
  const saved = read.data ?? [];
  const full = order.classes.length >= PLEDGE_CLASSES_MAX;
  return (
    <Screen
      header={<Header lead="back" backTo={WORDS.title} title={classTerm} />}
    >
      <View style={styles.groups}>
        <View style={styles.section}>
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
            <Sortable
              label={classTerm}
              movable={!isOffline && order.classes.length > 1}
              waiting={order.saving}
              onMove={order.move}
              rows={order.classes.map((entry) => ({
                key: entry.id,
                label: entry.name,
                title: entry.name,
                titleControl: (
                  <OpenName
                    name={entry.name}
                    onOpen={() => open(classRoute(entry.id))}
                  />
                ),
                meta: members
                  ? memberCountLabel(counts.get(entry.id) ?? 0)
                  : undefined,
                menu: [
                  {
                    label: `Delete ${entry.name}`,
                    icon: "delete",
                    danger: true,
                    disabled: isOffline,
                    onSelect: () => remove.ask(entry),
                  },
                ],
              }))}
            >
              <AddLine
                label={addPledgeClassLabel(classTerm)}
                placeholder={addPledgeClassLabel(classTerm)}
                maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
                ruled={order.classes.length > 0}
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
          )}
          {full ? (
            <Footnote>{WORDS.classFull(PLEDGE_CLASSES_MAX)}</Footnote>
          ) : null}
          {read.data !== undefined && saved.length === 0 ? (
            <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.empty}</Footnote>
          ) : saved.length > 1 ? (
            <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.footnote}</Footnote>
          ) : null}
          {membersRead.isError && !members ? (
            <View style={styles.section}>
              <Footnote>{WORDS.membersFailed}</Footnote>
              <LinkButton
                label={WORDS.retry}
                size="meta"
                onPress={() => void membersRead.refetch()}
              />
            </View>
          ) : null}
        </View>
        <MentionLists />
      </View>
      {remove.dialog}
    </Screen>
  );
}

/** Delete, confirmed with how many members it leaves without one. */
function useClassRemoval(
  members: readonly ClassMember[] | undefined,
  onDeleted: () => void,
) {
  const del = useDeletePledgeClass();
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState<PledgeClass | null>(null);
  const count =
    asking && members ? (classMemberCounts(members).get(asking.id) ?? 0) : null;
  const words = deletePledgeClassConfirm(asking?.name ?? "", count);
  const confirm = () => {
    if (!asking) return;
    const entry = asking;
    setAsking(null);
    if (refuseOffline()) return;
    del
      .mutateAsync(entry.id)
      .then(onDeleted)
      .catch(() => toast({ line: WORDS.deleteFailed(entry.name) }));
  };
  return {
    ask: setAsking,
    dialog: (
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button
              size="base"
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(null)}
            />
            <Button
              size="base"
              variant="danger"
              label={words.action}
              onPress={confirm}
            />
          </>
        }
      />
    ),
  };
}

/** One class (web's `ClassEditor`), each change saved at once. */
function ClassScreen({ id }: { id: string }) {
  const router = useRouter();
  const { classTerm, orderTerm } = useClassWords();
  const order = usePledgeClassOrder({ enabled: true }, () => undefined);
  const membersRead = useMembers();
  const members = membersRead.data as ClassMember[] | undefined;
  const remove = useClassRemoval(members, () => router.back());
  const rename = useRenamePledgeClass();
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const read = order.read;
  const classes = read.data ?? [];
  const pledgeClass = classes.find((entry) => entry.id === id);
  const mention = pledgeClass
    ? pledgeClassGroup(groups.data, pledgeClass.id)
    : undefined;
  const more: MenuEntry[] | undefined = pledgeClass
    ? [
        {
          label: `Delete ${pledgeClass.name}`,
          icon: "delete",
          danger: true,
          onSelect: () => remove.ask(pledgeClass),
        },
      ]
    : undefined;
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={classTerm}
          title={pledgeClass?.name ?? classTerm}
          more={more}
        />
      }
    >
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
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </Skeleton>
        )
      ) : !pledgeClass ? (
        <EmptyLine
          line={`${PLEDGE_CLASS_SETTINGS_COPY.gone} ${PLEDGE_CLASS_SETTINGS_COPY.goneDetail}`}
        />
      ) : (
        <View style={styles.groups}>
          <SavedNameField
            label={PEOPLE_SETTINGS_COPY.name}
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
                        .catch(() =>
                          toast({ line: CLASS_MENTION_COPY.saveFailed }),
                        )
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
          ) : membersRead.isError ? (
            <ErrorCard
              title={PLEDGE_CLASS_SETTINGS_COPY.membersLoadFailed}
              onRetry={() => void membersRead.refetch()}
            />
          ) : (
            <Skeleton label={PLEDGE_CLASS_SETTINGS_COPY.members}>
              <Group>
                <SkeletonRow lead="none" size="compact" />
              </Group>
            </Skeleton>
          )}
        </View>
      )}
      {remove.dialog}
    </Screen>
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
  const { isOffline } = useConnection();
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
    <View style={styles.section}>
      <SectionHeader
        title={PLEDGE_CLASS_SETTINGS_COPY.members}
        count={WORDS.membersCount(rows.length, orderTerm)}
        action={
          <Picker<string>
            size="chip"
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
              if (entry) change(addRow(rows, { memberId, name: entry.name }));
            }}
          />
        }
      />
      {rows.length === 0 ? (
        <Group>
          <EmptyLine line={PLEDGE_CLASS_SETTINGS_COPY.nobodyYet} />
        </Group>
      ) : (
        <Sortable
          label={PLEDGE_CLASS_SETTINGS_COPY.members}
          movable={!isOffline && rows.length > 1}
          waiting={assign.isPending}
          onMove={(from, to) => change(renumberRows(movedList(rows, from, to)))}
          rows={rows.map((row) => ({
            key: row.memberId,
            label: row.name,
            title: row.name,
            // The number follows the row's place, not a field.
            lead: <OrderNumber>{row.number}</OrderNumber>,
            menu: [
              {
                label: WORDS.removeFromClass(row.name, pledgeClass.name),
                icon: "close",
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
    </View>
  );
}

/** The class years and majors with their @mention switches (web's `MentionLists`). */
function MentionLists() {
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const { isOffline } = useConnection();
  const lists = classMentionLists(groups.data);
  if (lists.length === 0) return null;
  return (
    <View style={styles.groups}>
      {lists.map((list) => (
        <View key={list.key} style={styles.section}>
          <SectionHeader title={list.heading} />
          <Group>
            {list.groups.map((group) => (
              <Row
                key={group.id}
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
        </View>
      ))}
      <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
    </View>
  );
}
