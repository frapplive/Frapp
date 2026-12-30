import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useOtherChaptersList } from "@repo/hooks/other-chapters-view";
import { NEW_MESSAGE_TITLE } from "@repo/hooks";
import { BETWEEN_WORDS as WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { otherChapterPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { OutsidePeople, usePickOutside } from "./other-chapters";

/**
 * The other chapters someone can write to or ask, pushed over New message: a
 * press on one opens its officers, and the bar's search finds a chapter or a person by
 * name. What it holds is `useOtherChaptersList`'s, as on web.
 */
export function OtherChaptersScreen() {
  const [query, setQuery] = useState("");
  const list = useOtherChaptersList(query);
  const nav = useShellNav();
  const pick = usePickOutside();
  const { failed, peopleFailed } = list;

  let body;
  if (failed) {
    body = <ErrorCard {...failed} onRetry={failed.retry} />;
  } else if (list.loading) {
    body = (
      <Skeleton label={WORDS.chaptersLoading}>
        <Group>
          <SkeletonRow lead="thing" meta={false} />
          <SkeletonRow lead="thing" meta={false} width="long" />
          <SkeletonRow lead="thing" meta={false} />
          <SkeletonRow lead="thing" meta={false} width="short" />
        </Group>
      </Skeleton>
    );
  } else if (list.empty) {
    body = <EmptyLine line={list.empty} />;
  } else {
    body = (
      <View style={styles.sections}>
        {list.chapters.length > 0 ? (
          <Group>
            {list.chapters.map((chapter) => (
              <Row
                key={chapter.id}
                size="large"
                track="Another chapter"
                lead={<ChapterMark {...markOf(chapter)} size="wide" />}
                title={chapter.name}
                onOpen={() => nav(otherChapterPath(chapter.id))}
              />
            ))}
          </Group>
        ) : null}
        {list.people.length > 0 ? (
          <View>
            <OutsidePeople
              title={WORDS.people}
              people={list.people}
              onPick={pick}
            />
          </View>
        ) : list.peopleComing ? (
          <Skeleton label={WORDS.personLoading}>
            <SkeletonHeading />
            <Group>
              <SkeletonRow />
              <SkeletonRow width="long" />
            </Group>
          </Skeleton>
        ) : null}
        {peopleFailed ? (
          <ErrorCard {...peopleFailed} onRetry={peopleFailed.retry} />
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      bar={{
        backTo: NEW_MESSAGE_TITLE,
        search: list.searchable
          ? { value: query, onChange: setQuery, placeholder: WORDS.search }
          : null,
      }}
      refreshable
      header={<Header title={list.title} />}
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[5] },
});
