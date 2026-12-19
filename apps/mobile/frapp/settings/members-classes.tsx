import { View } from "react-native";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  useClassWords,
  useGroups,
  useMembers,
  usePledgeClasses,
  useSetGroupMentionable,
  type ClassMember,
  type PledgeClass,
} from "@repo/hooks";
import { usePledgeClassMentions } from "@repo/hooks/members-classes-model";
import {
  CLASS_MENTION_COPY,
  PLEDGE_CLASS_SETTINGS_COPY,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { directoryOrderPath } from "../directory/order-path";
import { useShellNav } from "../shell/use-shell-nav";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { membersStyles as styles, opens } from "./members-parts";

/** The row that says where the order and the class tools went (#6529). */
export const ORDER_MOVED_LINE = "Order and classes are in the Directory";

/**
 * Members and invites › Pledge class on the phone (3F6, #7448; #6529). The
 * fraternal order and the class tools (add, rename, order, delete, and
 * putting members in a class) have one home since #6529, the Directory's
 * order view (`../directory/order-view.tsx`), which the first row opens.
 * What stays here is each class's @mention switch (#6317), one row per
 * class, oldest first. Class years and majors keep theirs on Roles and
 * permissions › Groups.
 *
 * An old link to one class (`&item=<id>`) opens this list.
 */
export function PledgeClassesScreen({
  allowed,
  mayMention,
}: {
  /** Whether the viewer may open the screen: `members:order` (#6529). */
  allowed: boolean;
  /** Whether the @mention switches can be flipped: they keep `roles:manage`. */
  mayMention: boolean;
  item?: string;
}) {
  const { classTerm } = useClassWords();
  return (
    <Screen
      header={<Header lead="back" backTo={WORDS.title} title={classTerm} />}
    >
      {allowed ? (
        <ClassList classTerm={classTerm} mayMention={mayMention} />
      ) : (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      )}
    </Screen>
  );
}

function ClassList({
  classTerm,
  mayMention,
}: {
  classTerm: string;
  mayMention: boolean;
}) {
  const open = useShellNav();
  const read = usePledgeClasses({ enabled: true });
  const membersRead = useMembers();
  const members = membersRead.data as ClassMember[] | undefined;
  const groups = useGroups();
  const mentions = usePledgeClassMentions({
    members,
    groups: groups.data,
    setMentionable: useSetGroupMentionable(),
    say: (line) => toast({ line, track: "members-classes: line" }),
  });
  const classes = read.data ?? [];
  return (
    <View style={styles.groups}>
      <Group>
        <Row
          size="compact"
          title={ORDER_MOVED_LINE}
          trailing={opens}
          onOpen={() => open(directoryOrderPath())}
        />
      </Group>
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
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </Skeleton>
        )
      ) : classes.length > 0 ? (
        <View style={styles.section}>
          <Group>
            {classes.map((entry) => (
              <MentionRow
                key={entry.id}
                entry={entry}
                mentions={mentions}
                mayMention={mayMention}
              />
            ))}
          </Group>
          <GroupNote>{CLASS_MENTION_COPY.footnote}</GroupNote>
        </View>
      ) : null}
    </View>
  );
}

/** One class: its name, its member count, and who may @mention it. */
function MentionRow({
  entry,
  mentions,
  mayMention,
}: {
  entry: PledgeClass;
  mentions: ReturnType<typeof usePledgeClassMentions>;
  mayMention: boolean;
}) {
  const { isOffline } = useConnection();
  const mention = mentions.mentionOf(entry.id);
  return (
    <Row
      size="compact"
      title={entry.name}
      meta={mentions.countLabel(entry.id)}
      trailing={
        mention ? (
          <Switch
            track="members-classes: switch label"
            label={CLASS_MENTION_COPY.switchLabel(entry.name)}
            checked={mention.mentionable}
            disabled={mentions.mentionPending || isOffline}
            locked={!mayMention}
            onCheckedChange={(on) => mentions.setMention(mention.id, on)}
          />
        ) : undefined
      }
    />
  );
}
