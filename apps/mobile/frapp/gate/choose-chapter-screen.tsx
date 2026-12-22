import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  firstOnStreet,
  houseCountsFrom,
  useChapterStreet,
  useCurrentUser,
  useListChapters,
  type ChapterMembershipSummary,
  type ChapterOnStreet,
} from "@repo/hooks";
import { readChapterAccent } from "@repo/hooks/use-chapter-accent";
import {
  CHAPTER_STREET_WORDS,
  CHOOSE_CHAPTER_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { House } from "../onboarding/house";
import { JoinFrame, JoinHeading } from "../onboarding/join/join-frame";
import { JOIN_FLOW_PATH } from "../onboarding/join/join-paths";
import { HOME_PATH } from "../shell/places";
import { accent as houseAccent, color, radius, space, text } from "../theme";
import { Button } from "../ui/button";
import { useFailureToast, type ActionFailure } from "../ui/failure-toast";
import { AccentPreview, useAccent } from "../ui/provider";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { errorToast } from "../ui/toast";

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

type Membership = ChapterMembershipSummary & {
  chapter: ChapterMembershipSummary["chapter"] & {
    branding?: Record<string, unknown> | null;
  };
};

/**
 * "Your chapters" (`/chapters`; Cutover 4.4, #6562, restyled in 4.6,
 * #6564 after `N-PhoneStates` "Two chapters"): web's `ChooseChapterPage`.
 * The new Frapp's gate sends a member of several chapters with none chosen
 * here (`choose-chapter`), which happens at sign-in; after that the app opens
 * the last house. "Where to, Jordan?" over the member's chapters as houses
 * on one street, each with its mark, member count and unread count
 * (`useChapterStreet`). The one this phone last had open is outlined, or the
 * first; a press outlines another, and Open <chapter> opens it through the
 * one chapter switch (`lib/select-chapter.ts`), then the app, whose gate
 * carries on with that chapter's own questions (Welcome back among them).
 *
 * A switch that fails says so and leaves the street up; one the server refuses (the
 * member was removed from that chapter) reads the list again, which drops
 * it, and says to pick another. Join another chapter opens joining, and
 * Sign out is always there, never held by a switch in flight: a member whose
 * every chapter refuses must still have a way out. Today's `/chapter-picker`
 * keeps working beside it for today's app.
 */
export function ChooseChapterScreen() {
  const router = useRouter();
  const { status, chapterId, signOut } = useAuthSession();
  const enabled = status === "authenticated";
  const chapters = useListChapters({ enabled });
  const me = useCurrentUser({ enabled });
  const selectChapter = useSelectChapter();
  const [chosen, setChosen] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { id: string }) | null
  >(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  const memberships = Array.isArray(chapters.data)
    ? (chapters.data as Membership[])
    : null;
  const ids = (memberships ?? []).map((row) => row.chapter_id);
  const street = useChapterStreet(ids, { enabled: enabled && ids.length > 0 });
  const selected =
    chosen && ids.includes(chosen) ? chosen : firstOnStreet(ids, chapterId);
  const selectedRow =
    memberships?.find((row) => row.chapter_id === selected) ?? null;

  async function open(id: string) {
    if (opening) return;
    setFailure(null);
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
      router.replace(HOME_PATH);
      return;
    }
    if (outcome.refused) {
      // A retry can't take: read the list again, without that chapter.
      void chapters.refetch();
      setFailure({ line: CHOOSE_CHAPTER_WORDS.refused, retry: false, id });
      return;
    }
    setFailure({ line: CHOOSE_CHAPTER_WORDS.failed, retry: true, id });
  }
  useFailureToast(failure, {
    track: "choose-chapter-screen: open failed",
    retry: () => {
      if (failure) void open(failure.id);
    },
  });

  async function out() {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      errorToast({ line: TERMS_PROMPT_COPY.signOutFailed });
    } finally {
      setLeaving(false);
    }
  }

  const name =
    (me.data as { display_name?: string | null } | undefined)?.display_name ??
    null;
  const title = CHAPTER_STREET_WORDS.title(name);

  return (
    <JoinFrame
      label={CHAPTER_STREET_WORDS.eyebrow}
      keepHouse
      heading={
        <JoinHeading eyebrow={CHAPTER_STREET_WORDS.eyebrow} title={title} />
      }
      house={(width) =>
        chapters.isError ? (
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        ) : memberships === null ? (
          <Skeleton label={CHOOSE_CHAPTER_WORDS.title}>
            <SkeletonLine width="long" />
            <SkeletonLine width="medium" />
          </Skeleton>
        ) : (
          <View style={styles.street}>
            {memberships.map((membership) => (
              <ChapterHouse
                key={membership.chapter_id}
                membership={membership}
                onStreet={street[membership.chapter_id]}
                width={
                  (width - space[3] * (Math.min(memberships.length, 2) - 1)) /
                  Math.min(Math.max(memberships.length, 1), 2)
                }
                selected={membership.chapter_id === selected}
                onPress={() => setChosen(membership.chapter_id)}
              />
            ))}
          </View>
        )
      }
      panel={
        <>
          {selectedRow ? (
            <Button
              track="choose-chapter-screen: open"
              wide
              variant="main"
              label={CHAPTER_STREET_WORDS.open(selectedRow.chapter.name)}
              pending={opening !== null}
              onPress={() => void open(selectedRow.chapter_id)}
            />
          ) : null}
          <Button
            wide
            variant="quiet"
            label={CHAPTER_STREET_WORDS.another}
            onPress={() => router.push(JOIN_FLOW_PATH)}
          />
          <Button
            wide
            variant="quiet"
            label={CHOOSE_CHAPTER_WORDS.signOut}
            pending={leaving}
            onPress={() => void out()}
          />
        </>
      }
    />
  );
}

/** One chapter's house on the street, with its name and counts under it. */
function ChapterHouse({
  membership,
  onStreet,
  width,
  selected,
  onPress,
}: {
  membership: Membership;
  onStreet: ChapterOnStreet | undefined;
  width: number;
  selected: boolean;
  onPress: () => void;
}) {
  const accent = useAccent();
  const chapter = membership.chapter;
  // Each house in its own chapter's colour, not the current one's.
  const palette = useMemo(
    () => readChapterAccent(chapter.theme_palette),
    [chapter.theme_palette],
  );
  const house = onStreet?.house;
  const unread = onStreet?.unread ?? 0;
  const members = onStreet?.members ?? null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={[
        chapter.name,
        members !== null ? CHAPTER_STREET_WORDS.members(members) : null,
        unread > 0 ? CHAPTER_STREET_WORDS.unread(unread) : null,
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={[styles.lot, { width }, selected && styles.lotSelected]}
      testID={`street-${membership.chapter_id}`}
    >
      <AccentPreview accent={palette ?? houseAccent}>
        <House
          counts={house ? houseCountsFrom(house) : null}
          state={house ? "lit" : "empty"}
          chapter={{ name: chapter.name, branding: chapter.branding ?? null }}
          width={width - space[3] * 2}
        />
      </AccentPreview>
      <View style={styles.sign}>
        <Text style={styles.name} numberOfLines={2}>
          {chapter.name}
        </Text>
        {members !== null ? (
          <Text style={styles.members}>
            {CHAPTER_STREET_WORDS.members(members)}
          </Text>
        ) : null}
        {unread > 0 ? (
          <View style={[styles.badge, { backgroundColor: accent.subtleBg }]}>
            <Text style={[styles.badgeWords, { color: accent.text }]}>
              {CHAPTER_STREET_WORDS.unread(unread)}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  street: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: space[3],
  },
  lot: {
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  lotSelected: { borderColor: color.textMuted },
  sign: { alignSelf: "stretch", gap: space[1] },
  name: { ...text("label", "semibold"), color: color.text },
  members: { ...text("meta"), color: color.textMuted },
  badge: {
    alignSelf: "flex-start",
    marginTop: space[1],
    paddingHorizontal: space[2],
    paddingVertical: space[0.5],
    borderRadius: radius.chip,
  },
  badgeWords: { ...text("caption", "semibold") },
});
