import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import {
  useYourChapters,
  type YourChapter,
} from "@repo/hooks/use-your-chapters";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { landInApp } from "../../shell/land-in-app";
import { accent, opacity, timing } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { AccentPreview } from "@repo/ui/phone/around";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { AwayProvider, useAway } from "../away";
import { FindCard, FindRow, FindWords, Opens } from "@repo/ui/phone/find-card";
import { useLeaving } from "../leaving";
import { JOIN_FLOW_PATH, SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says } from "../words";

const OPEN_FAILED = "your-chapters: open failed";

/**
 * Which chapter to open, for an account in several with none chosen
 * (`useYourChapters`): a press puts that chapter's house on the street while it
 * opens, then its door opens onto the app.
 */
export function ChaptersStep() {
  const router = useRouter();
  const { status } = useAuthSession();
  const yours = useYourChapters({
    select: useSelectChapter(),
    say: (line) => errorToast({ line, track: OPEN_FAILED, intoApp: true }),
    enabled: status === "authenticated",
  });
  const leaving = useLeaving();
  useFailureToast(yours.failure, {
    track: OPEN_FAILED,
    retry: yours.tryAgain,
  });

  const { opened, chapters, unread } = yours;
  const outer = useAway();
  const away = useMemo(
    () =>
      opened
        ? {
            words: true,
            through: () => landInApp(router),
          }
        : outer,
    [opened, outer, router],
  );
  // The app is never kept behind a picture of its door.
  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => away.through?.(), timing.doorOpens);
    return () => clearTimeout(timer);
  }, [opened, away]);

  if (status === "unauthenticated")
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  return (
    <AwayProvider value={away}>
      <Stage
        step="chapters"
        label={START_WORDS.chaptersTitle}
        view={yours.house}
        menu={leaving.menu}
      >
        {unread ? (
          <>
            <Says title={unread.title} line={unread.line} />
            <Button
              wide
              variant="main"
              label={START_WORDS.tryAgain}
              pending={unread.retrying}
              onPress={unread.retry}
            />
          </>
        ) : (
          <>
            <Says title={START_WORDS.chaptersTitle} />
            <FindCard>
              {chapters ? (
                chapters.map((chapter, index) => (
                  <View
                    key={chapter.id}
                    collapsable={false}
                    style={
                      // The one pressed stays as it was: it is what opens.
                      yours.picked !== null &&
                      yours.picked !== chapter.id &&
                      styles.behind
                    }
                  >
                    <ChapterRow
                      chapter={chapter}
                      ruled={index > 0}
                      onPress={() => yours.pick(chapter.id)}
                    />
                  </View>
                ))
              ) : (
                <Skeleton label={START_WORDS.chaptersTitle}>
                  <SkeletonRow width="long" />
                  <SkeletonRow width="medium" />
                </Skeleton>
              )}
            </FindCard>
            <Later
              label={START_WORDS.joinAnother}
              held={yours.picked !== null}
              onPress={() => router.push(JOIN_FLOW_PATH)}
            />
          </>
        )}
      </Stage>
      {leaving.dialog}
    </AwayProvider>
  );
}

/** One chapter: its letters on its own colour, its name and its school. */
function ChapterRow({
  chapter: { name, school, letters, accent: own },
  ...row
}: {
  chapter: YourChapter;
  ruled: boolean;
  onPress: () => void;
}) {
  return (
    <FindRow {...row} track="your-chapters: open" label={`${name}, ${school}`}>
      <AccentPreview accent={own ?? accent}>
        <ChapterMark name={name} text={letters} size="large" />
      </AccentPreview>
      <FindWords title={name} detail={school} />
      <Opens />
    </FindRow>
  );
}

const styles = StyleSheet.create({
  behind: { opacity: opacity.inFlight },
});
