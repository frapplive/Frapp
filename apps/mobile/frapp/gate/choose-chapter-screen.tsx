import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useListChapters, type ChapterMembershipSummary } from "@repo/hooks";
import { CHOOSE_CHAPTER_WORDS, TERMS_PROMPT_COPY } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { JOIN_FLOW_PATH } from "../onboarding/join/join-paths";
import { endJoinFlow } from "../onboarding/join/join-preview";
import { ChapterMark } from "../shell/chapter-mark";
import { HOME_PATH } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { GateFrame } from "./gate-frame";

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * Which chapter to open, on the phone (`/x/chapters`, Cutover 4.4, #6562):
 * web's `ChooseChapterPage`. The new Frapp's gate sends a member of several
 * chapters with none chosen here (`choose-chapter`); one row per chapter,
 * and a press opens it through the one chapter switch
 * (`lib/select-chapter.ts`), then the app, whose gate carries on with that
 * chapter's own questions. `/x/chapters` sits under the join layout, which
 * latches the join flow, so a switch that takes ends it (`endJoinFlow`)
 * before the app. A switch that fails says so and leaves the list up; one
 * the server refuses (the member was removed from that chapter) reads the
 * list again, which drops it, and says to pick another, as today's picker
 * does. Join or start another opens joining, and Sign out is always there,
 * never held by a switch in flight: a member whose every chapter refuses
 * must still have a way out. Words: `CHOOSE_CHAPTER_WORDS`, shared with web.
 * Today's `/chapter-picker` keeps working beside it for today's app.
 */
export function ChooseChapterScreen() {
  const router = useRouter();
  const { status, chapterId, signOut } = useAuthSession();
  const chapters = useListChapters({ enabled: status === "authenticated" });
  const selectChapter = useSelectChapter();
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<"failed" | "refused" | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  async function open(id: string) {
    if (opening) return;
    setFailed(null);
    setOpening(id);
    // Set by `onRefused`: the server said no, rather than not answering.
    const outcome = { refused: false };
    const opened = await selectChapter(id, {
      onRefused: () => {
        outcome.refused = true;
      },
    });
    setOpening(null);
    if (opened) {
      // The join layout's latch ends at the chapter, as the flow's does.
      endJoinFlow();
      router.replace(HOME_PATH);
      return;
    }
    if (outcome.refused) {
      // A retry can't take: read the list again, without that chapter.
      void chapters.refetch();
      setFailed("refused");
      return;
    }
    setFailed("failed");
  }

  async function out() {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      toast({ line: TERMS_PROMPT_COPY.signOutFailed });
    } finally {
      setLeaving(false);
    }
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
            {failed === "refused"
              ? CHOOSE_CHAPTER_WORDS.refused
              : CHOOSE_CHAPTER_WORDS.failed}
          </Text>
        ) : null}
        <View style={styles.another}>
          <Button
            label={CHOOSE_CHAPTER_WORDS.another}
            onPress={() => router.push(JOIN_FLOW_PATH)}
          />
          <Button
            label={CHOOSE_CHAPTER_WORDS.signOut}
            pending={leaving}
            onPress={() => void out()}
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
  another: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
