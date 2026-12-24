import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import {
  useYourChapters,
  type YourChapter,
} from "@repo/hooks/use-your-chapters";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { launchFromSignIn } from "@/lib/chat/last-channel";
import { useSelectChapter } from "@/lib/select-chapter";
import { ChapterMark } from "../../shell/chapter-mark";
import { HOME_PATH } from "../../shell/places";
import { accent, color, opacity, text, timing } from "../../theme";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { AccentPreview } from "../../ui/provider";
import { Skeleton, SkeletonRow } from "../../ui/states";
import { Symbol } from "../../ui/symbol";
import { errorToast } from "../../ui/toast";
import { AwayProvider, useAway } from "../away";
import { Card, CardRow } from "../find/over-panel";
import { useLeaving } from "../leaving";
import { JOIN_FLOW_PATH, SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { Later, Says } from "../words";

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
            through: () => {
              launchFromSignIn();
              router.replace(HOME_PATH);
            },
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
            <Card>
              {chapters ? (
                chapters.map((chapter, index) => (
                  <View
                    key={chapter.id}
                    style={[
                      index > 0 && styles.ruled,
                      // The one pressed stays as it was: it is what opens.
                      yours.picked !== null &&
                        yours.picked !== chapter.id &&
                        styles.behind,
                    ]}
                  >
                    <ChapterRow
                      chapter={chapter}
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
            </Card>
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
  onPress,
}: {
  chapter: YourChapter;
  onPress: () => void;
}) {
  return (
    <CardRow
      track="your-chapters: open"
      label={`${name}, ${school}`}
      onPress={onPress}
    >
      <AccentPreview accent={own ?? accent}>
        <ChapterMark name={name} text={letters} size="house" />
      </AccentPreview>
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.school} numberOfLines={2}>
          {school}
        </Text>
      </View>
      <Symbol name="open" tint={color.textMuted} />
    </CardRow>
  );
}

const styles = StyleSheet.create({
  ruled: { borderTopWidth: 1, borderTopColor: color.line },
  behind: { opacity: opacity.inFlight },
  words: { flex: 1, minWidth: 0 },
  name: { ...text("body", "semibold"), color: color.text },
  school: { ...text("meta"), color: color.textMuted },
});
