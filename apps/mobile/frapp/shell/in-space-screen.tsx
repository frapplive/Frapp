import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { SETTINGS_WINDOW_WORDS, useActiveChapterId } from "@repo/hooks";
import { SWITCH_CHAPTER_FAILED } from "@repo/validation";
import { Group } from "@repo/ui/phone/group";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { asRoute } from "@/lib/href";
import { switchToPushChapter } from "@/lib/notifications/push-chapter-switch";
import { useSelectChapter } from "@/lib/select-chapter";
import { Screen } from "../ui/screen";
import { HOME_PATH, isTabPath } from "./places";

/**
 * On the way to a link's screen in one of the member's chapters (#9371): it
 * switches to that chapter first, as a tapped notification from another
 * chapter does (`use-push-runtime.ts`), then gives its place to the screen. A
 * chapter they aren't in leaves them in the one that is open, where the screen
 * says what it can't show; web's gate does the same (`use-space-from-link.ts`).
 */
export function InSpaceScreen({
  spaceId,
  to,
}: {
  spaceId: string | null;
  to: string;
}) {
  const router = useRouter();
  const activeId = useActiveChapterId();
  const select = useSelectChapter();
  const [answer, setAnswer] = useState<"asked" | "switched" | "stays" | null>(
    null,
  );
  const gone = useRef(false);
  // A token with no chapter named is a sole membership: nothing to switch.
  const there = !spaceId || !activeId || spaceId === activeId;

  useEffect(() => {
    if (gone.current) return;
    if (there || answer === "stays") {
      gone.current = true;
      // A tab is gone down to, never opened over the tabs.
      if (isTabPath(to)) router.dismissTo(asRoute(to));
      else if (answer === "switched") {
        // What is under this was the chapter just left's.
        router.dismissTo(asRoute(HOME_PATH));
        router.push(asRoute(to));
      } else router.replace(asRoute(to));
      return;
    }
    if (answer !== null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one switch per link, asked once the open chapter is known
    setAnswer("asked");
    void switchToPushChapter(select, spaceId).then((outcome) => {
      if (outcome === "failed") {
        errorToast({
          line: SWITCH_CHAPTER_FAILED,
          track: "in-space: switch failed",
        });
      }
      setAnswer(outcome === "switched" ? "switched" : "stays");
    });
  }, [there, answer, spaceId, select, router, to]);

  return (
    <Screen>
      <Skeleton label={SETTINGS_WINDOW_WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    </Screen>
  );
}
