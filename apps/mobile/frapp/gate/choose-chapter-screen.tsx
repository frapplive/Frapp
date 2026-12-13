import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useListChapters, type ChapterMembershipSummary } from "@repo/hooks";
import { SWITCH_CHAPTER_FAILED } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { JOIN_FLOW_PATH } from "../onboarding/join/join-paths";
import { ChapterMark } from "../shell/chapter-mark";
import { HOME_PATH } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { GateFrame } from "./gate-frame";

/**
 * The words, as web's `CHOOSE_CHAPTER_WORDS`
 * (`apps/web/frapp/gate/choose-chapter-page.tsx`) has them, plus the phone's
 * way to another chapter.
 */
export const CHOOSE_CHAPTER_WORDS = {
  title: "Open a chapter",
  failed: SWITCH_CHAPTER_FAILED,
  another: "Join or start another",
} as const;

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * Which chapter to open, on the phone (`/x/chapters`, Cutover 4.4, #6562):
 * web's `ChooseChapterPage`. The new Frapp's gate sends a member of several
 * chapters with none chosen here (`choose-chapter`); one row per chapter,
 * and a press opens it through the one chapter switch
 * (`lib/select-chapter.ts`), then the app, whose gate carries on with that
 * chapter's own questions. A switch that fails says so and leaves the list
 * up. Join or start another opens joining. Today's `/chapter-picker` keeps
 * working beside it for today's app.
 */
export function ChooseChapterScreen() {
  const router = useRouter();
  const { status, chapterId } = useAuthSession();
  const chapters = useListChapters({ enabled: status === "authenticated" });
  const selectChapter = useSelectChapter();
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  async function open(id: string) {
    if (opening) return;
    setFailed(false);
    setOpening(id);
    const opened = await selectChapter(id);
    setOpening(null);
    if (opened) router.replace(HOME_PATH);
    else setFailed(true);
  }

  const memberships = Array.isArray(chapters.data)
    ? (chapters.data as ChapterMembershipSummary[])
    : null;

  return (
    <GateFrame>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {CHOOSE_CHAPTER_WORDS.title}
        </Text>
        {chapters.isError ? (
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        ) : memberships === null ? (
          <Skeleton label={CHOOSE_CHAPTER_WORDS.title}>
            <SkeletonRow />
            <SkeletonRow />
          </Skeleton>
        ) : (
          <Group>
            {memberships.map((membership) => {
              const chapter = membership.chapter as
                | (ChapterMembershipSummary["chapter"] & {
                    branding?: Record<string, unknown> | null;
                  })
                | undefined;
              return (
                <Row
                  key={membership.chapter_id}
                  lead={
                    <ChapterMark
                      name={chapter?.name}
                      branding={chapter?.branding ?? null}
                    />
                  }
                  title={chapter?.name ?? ""}
                  meta={chapter?.university}
                  current={membership.chapter_id === chapterId}
                  emphasis={
                    opening === membership.chapter_id ? "read" : "normal"
                  }
                  onOpen={() => void open(membership.chapter_id)}
                />
              );
            })}
          </Group>
        )}
        {failed ? (
          <Text accessibilityRole="alert" style={styles.failed}>
            {CHOOSE_CHAPTER_WORDS.failed}
          </Text>
        ) : null}
        <View style={styles.another}>
          <Button
            label={CHOOSE_CHAPTER_WORDS.another}
            onPress={() => router.push(JOIN_FLOW_PATH)}
          />
        </View>
      </View>
    </GateFrame>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], paddingHorizontal: size.screenInset },
  title: { ...text("heading", "semibold"), color: color.text },
  failed: { ...text("label"), color: color.bad },
  another: { alignItems: "flex-start" },
});
