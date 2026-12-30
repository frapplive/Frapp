import { StyleSheet, View } from "react-native";
import type { OutsidePerson, OutsideTenant } from "@repo/hooks/other-chapters";
import {
  useOtherChapterPage,
  type OutsidePersonRow,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS as WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { Plate } from "@repo/ui/phone/plate";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { TASK_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { Screen } from "../ui/screen";
import { OutsidePeople, usePickOutside } from "./other-chapters";

/**
 * One other chapter and who can be written to there, pushed over the list of
 * them. A press on someone starts the message to them.
 */
export function OtherChapterScreen({ chapterId }: { chapterId: string }) {
  const page = useOtherChapterPage(chapterId);
  const pick = usePickOutside();
  const { failed, chapter } = page;

  let body;
  if (failed) {
    body = <ErrorCard {...failed} onRetry={failed.retry} />;
  } else if (page.empty) {
    body = <EmptyLine line={page.empty} />;
  } else if (!chapter) {
    body = (
      <Skeleton label={WORDS.chapterLoading}>
        <View style={styles.sections}>
          <SkeletonTicket />
          <View>
            <SkeletonHeading />
            <Group>
              <SkeletonRow />
              <SkeletonRow width="long" />
              <SkeletonRow />
              <SkeletonRow width="short" />
            </Group>
          </View>
        </View>
      </Skeleton>
    );
  } else {
    body = (
      <ChapterPeople
        chapter={chapter}
        school={page.school}
        sections={page.sections}
        onPick={pick}
      />
    );
  }
  return <Screen refreshable>{body}</Screen>;
}

function ChapterPeople({
  chapter,
  school,
  sections,
  onPick,
}: {
  chapter: OutsideTenant;
  school: string | null;
  sections: readonly { title: string; people: OutsidePersonRow[] }[];
  onPick: (person: OutsidePerson) => void;
}) {
  useTopName(chapter.name, TASK_NAME_AWAY);
  return (
    <View style={styles.sections}>
      <AtInset>
        <Plate
          color={chapter.color}
          over={school ?? undefined}
          name={chapter.name}
          lead={
            <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
          }
        />
      </AtInset>
      {sections.map(({ title, people }) => (
        <View key={title}>
          <OutsidePeople
            title={title}
            people={people}
            atTheirs
            onPick={onPick}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[5] },
});
