import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ChapterCategoryRow } from "@repo/hooks";
import {
  CATEGORY_ACCESS_WORDS as WORDS,
  categoryFollowersLine,
  useCategoryAccessEdit,
} from "@repo/hooks/category-access";
import type { ChannelAccessQuestion } from "@repo/hooks/channel-access";
import { color, size, space, text } from "../theme";
import { Group } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { toast } from "../ui/toast";
import { RolePills } from "./role-pills";

/**
 * A category's who can see and who can post on the phone (#7899 row 11), as
 * web's `CategoryAccessDialog` (`apps/web/frapp/chat/
 * category-access-dialog.tsx`): from the category heading's menu, for
 * whoever may manage channels. Details' pills (`RolePills`), each change
 * saved at once with Undo, and the channels that follow the category named
 * under them as a fact. Done closes it. `category` is `null` while it's
 * closed.
 */
export function CategoryAccessSheet({
  category,
  onClose,
}: {
  category: ChapterCategoryRow | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={category !== null}
      onClose={onClose}
      title={category ? WORDS.titleFor(category.name) : WORDS.title}
    >
      {category ? (
        <CategoryAccess key={category.id} category={category} />
      ) : null}
    </Sheet>
  );
}

function CategoryAccess({ category }: { category: ChapterCategoryRow }) {
  const edit = useCategoryAccessEdit(category, toast);
  let body: ReactNode;
  if (edit.failed) {
    body = <ErrorCard title={WORDS.loadFailed} onRetry={edit.retry} />;
  } else if (!edit.known) {
    body = (
      <Skeleton label={WORDS.title}>
        <SkeletonLine width="long" />
        <SkeletonLine width="medium" />
      </Skeleton>
    );
  } else {
    const pills = (question: ChannelAccessQuestion) => {
      const list = question === "see" ? edit.see : edit.post;
      return (
        <RolePills
          question={question}
          everyone={list === null}
          pills={question === "see" ? edit.seePills : edit.postPills}
          options={edit.options}
          disabled={edit.busy}
          onChange={(next) => void edit.change(question, next)}
        />
      );
    };
    const following = categoryFollowersLine(edit.following);
    body = (
      <Group>
        <AccessFact label={WORDS.whoCanSee}>{pills("see")}</AccessFact>
        <AccessFact label={WORDS.whoCanPost}>{pills("post")}</AccessFact>
        <AccessFact label={WORDS.following} spoken={following}>
          <Text style={styles.value}>{following}</Text>
        </AccessFact>
      </Group>
    );
  }
  return <View style={styles.body}>{body}</View>;
}

/**
 * One row of who can see, who can post and the like, as the channel's
 * details draw their facts: its name in a third of the row, its answer
 * beside it. New channel's lists use it too.
 */
export function AccessFact({
  label,
  spoken,
  children,
}: {
  label: string;
  /** Read out with the label, for an answer that only reads. */
  spoken?: string;
  children: ReactNode;
}) {
  return (
    <View
      accessible={spoken !== undefined}
      accessibilityLabel={spoken !== undefined ? `${label}, ${spoken}` : undefined}
      style={styles.fact}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.answer}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space[4], paddingBottom: space[4] },
  fact: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  // A third of the row, as web's fact rows give the label.
  label: {
    width: "33%",
    ...text("meta"),
    color: color.textMuted,
    paddingTop: space[1],
  },
  answer: { flex: 1, flexDirection: "row" },
  value: { flex: 1, ...text("label"), color: color.text },
});
