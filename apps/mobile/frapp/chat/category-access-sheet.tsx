import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { ChapterCategoryRow } from "@repo/hooks";
import {
  CATEGORY_ACCESS_WORDS as WORDS,
  useCategoryAccessEdit,
} from "@repo/hooks/category-access";
import type { ChannelAccessQuestion } from "@repo/hooks/channel-access";
import { space } from "@repo/theme/phone";
import { ChannelFact } from "@repo/ui/phone/channel-fact";
import { Group } from "@repo/ui/phone/group";
import { Sheet } from "@repo/ui/phone/sheet";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonLine,
} from "@repo/ui/phone/skeleton";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { RolePills } from "./role-pills";

const TELL_SAVED = tellNoticeAs("category-access-sheet: list");

/**
 * A category's who can see and who can post on the phone (#7899 row 11), as
 * web's `CategoryAccessDialog` (`apps/web/frapp/chat/
 * category-access-dialog.tsx`): from the category heading's menu, for
 * whoever may manage channels. Details' pills (`RolePills`), each change
 * saved at once with Undo, and the channels that follow the category named
 * under them as a fact, with a count for the ones the officer can't read
 * (#7906). Done closes it. `category` is `null` while it's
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
      track="category-access-sheet: title for"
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
  const edit = useCategoryAccessEdit(category, TELL_SAVED);
  let body: ReactNode;
  if (edit.failed) {
    body = <ErrorCard title={WORDS.loadFailed} onRetry={edit.retry} />;
  } else if (!edit.known) {
    body = (
      <Skeleton label={WORDS.title}>
        <Group>
          {[WORDS.whoCanSee, WORDS.whoCanPost, WORDS.following].map((label) => (
            <ChannelFact key={label} label={label}>
              <SkeletonControl size="chip" width="pill" />
            </ChannelFact>
          ))}
        </Group>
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
          allowPeople={false}
          onChange={(next) => void edit.change(question, next)}
        />
      );
    };
    body = (
      <Group>
        <ChannelFact label={WORDS.whoCanSee}>{pills("see")}</ChannelFact>
        <ChannelFact label={WORDS.whoCanPost}>{pills("post")}</ChannelFact>
        {edit.followingFailed ? null : edit.following === null ? (
          <ChannelFact label={WORDS.following}>
            <Skeleton label={WORDS.following}>
              <SkeletonLine width="medium" />
            </Skeleton>
          </ChannelFact>
        ) : (
          <ChannelFact label={WORDS.following} value={edit.following} />
        )}
      </Group>
    );
    if (edit.followingFailed) {
      // Where the row would have been, with Try again, as the roles'
      // failure is drawn.
      body = (
        <View style={styles.stack}>
          {body}
          <ErrorCard
            title={WORDS.followingFailed}
            error={edit.followingError}
            onRetry={edit.retryFollowing}
            retrying={edit.retryingFollowing}
          />
        </View>
      );
    }
  }
  return <View style={styles.body}>{body}</View>;
}

const styles = StyleSheet.create({
  body: { paddingBottom: space[4] },
  stack: { gap: space[3] },
});
