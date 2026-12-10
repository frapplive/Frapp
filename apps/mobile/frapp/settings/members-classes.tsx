import { View } from "react-native";
import { useRouter } from "expo-router";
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
  membersStyles as styles,
  useRefuseOffline,
} from "./members-parts";
import { SavedField, savedOrSaid } from "./saved-field";

function say(line: string) {
  toast({ line });
}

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
  const { isOffline } = useConnection();
  const list = usePledgeClassList({
    classes: order.classes,
    members,
    create,
    refuseOffline: useRefuseOffline(),
    say,
  });
  const read = order.read;
  const footnote = pledgeClassListFootnote(read.data);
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
                meta: list.countLabel(entry.id),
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
                disabled={list.full || create.isPending}
                onAdd={list.add}
              />
            </Sortable>
          )}
          {list.full ? (
            <Footnote>{WORDS.classFull(PLEDGE_CLASSES_MAX)}</Footnote>
          ) : null}
          {footnote ? <Footnote>{footnote}</Footnote> : null}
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
  const removal = usePledgeClassRemoval({
    members,
    del: useDeletePledgeClass(),
    refuseOffline: useRefuseOffline(),
    say,
    onDeleted,
    keepWhileClosing: false,
  });
  const { words } = removal;
  return {
    ask: removal.ask,
    dialog: (
      <Dialog
        open={removal.open}
        onClose={removal.close}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button
              size="base"
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={removal.close}
            />
            <Button
              size="base"
              variant="danger"
              label={words.action}
              onPress={removal.confirm}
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
  const { isOffline } = useConnection();
  const read = order.read;
  const classes = read.data ?? [];
  const pledgeClass = classes.find((entry) => entry.id === id);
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
          <SavedField
            label={PEOPLE_SETTINGS_COPY.name}
            value={pledgeClass.name}
            required
            maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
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
  const { isOffline } = useConnection();
  const { rows, addable, ...edit } = usePledgeClassMembers({
    pledgeClass,
    classes,
    members,
    assign,
    refuseOffline: useRefuseOffline(),
    say,
  });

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
            options={edit.addOptions}
            onChange={edit.add}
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
          onMove={edit.move}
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
                onSelect: () => edit.remove(row.memberId),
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
