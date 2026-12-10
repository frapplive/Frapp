import { useMemo } from "react";
import { View } from "react-native";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  classMemberCounts,
  pledgeClassGroup,
  useClassWords,
  useGroups,
  useMembers,
  usePledgeClasses,
  useSetGroupMentionable,
  type ClassMember,
  type PledgeClass,
} from "@repo/hooks";
import {
  CLASS_MENTION_COPY,
  PLEDGE_CLASS_SETTINGS_COPY,
  memberCountLabel,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { directoryOrderPath } from "../directory/order-path";
import { useShellNav } from "../shell/use-shell-nav";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Footnote, membersStyles as styles, opens } from "./members-parts";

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
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  const groups = useGroups();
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
                count={members ? (counts.get(entry.id) ?? 0) : null}
                mention={pledgeClassGroup(groups.data, entry.id)}
                mayMention={mayMention}
              />
            ))}
          </Group>
          <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
        </View>
      ) : null}
    </View>
  );
}

/** One class: its name, its member count, and who may @mention it. */
function MentionRow({
  entry,
  count,
  mention,
  mayMention,
}: {
  entry: PledgeClass;
  count: number | null;
  mention: { id: string; mentionable: boolean } | undefined;
  mayMention: boolean;
}) {
  const setMentionable = useSetGroupMentionable();
  const { isOffline } = useConnection();
  return (
    <Row
      size="compact"
      title={entry.name}
      meta={count === null ? undefined : memberCountLabel(count)}
      trailing={
        mention ? (
          <Switch
            label={CLASS_MENTION_COPY.switchLabel(entry.name)}
            checked={mention.mentionable}
            disabled={!mayMention || setMentionable.isPending || isOffline}
            onCheckedChange={(on) =>
              setMentionable
                .mutateAsync({ id: mention.id, mentionable: on })
                .catch(() => toast({ line: CLASS_MENTION_COPY.saveFailed }))
            }
          />
        ) : undefined
      }
    />
  );
}
