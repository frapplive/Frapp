import { useRouter } from "expo-router";
import { useViewerUserId } from "@repo/hooks";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import {
  useWriteToOutside,
  type OutsidePerson,
} from "@repo/hooks/other-chapters";
import type {
  OtherChaptersRow as RowSaid,
  OutsidePersonRow,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS } from "@repo/validation";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { MarkRow } from "@repo/ui/phone/mark-row";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { asRoute } from "@/lib/href";
import { requestPath, SHELL_PATHS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";

const tell = tellAs("other-chapters: already asked");

/** Whose marks stand before the row's words; the page behind it has the rest. */
const MARKS = 3;

/** The way from New message to the other chapters, over the chapter's people. */
export function OtherChaptersRow({ title, line, chapters, coming }: RowSaid) {
  const nav = useShellNav();
  if (coming) {
    return (
      <Skeleton label={BETWEEN_WORDS.chaptersLoading}>
        <Group>
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <Group>
      <Row
        size="large"
        track="Other chapters"
        lead={
          chapters.length > 0 ? (
            <MarkRow chapters={chapters.slice(0, MARKS)} shown={MARKS} />
          ) : undefined
        }
        title={title}
        meta={line ?? undefined}
        onOpen={() => nav(SHELL_PATHS.otherChapters)}
      />
    </Group>
  );
}

/**
 * People at other chapters, under a heading. Found by name, each wears their
 * chapter's letters; on a chapter's own page (`atTheirs`) the page says it.
 */
export function OutsidePeople({
  title,
  people,
  atTheirs = false,
  onPick,
}: {
  title: string;
  people: readonly OutsidePersonRow[];
  atTheirs?: boolean;
  onPick: (person: OutsidePerson) => void;
}) {
  const faceOf = useOutsideFace();
  return (
    <>
      <SectionHeader title={title} />
      <Group>
        {people.map(({ key, person, line }) => {
          const { chapter, ...face } = faceOf(person);
          return (
            <Row
              key={key}
              size={line ? "large" : "base"}
              track="Person at another chapter"
              lead={
                <Face
                  name={person.name}
                  {...face}
                  chapter={atTheirs ? undefined : chapter}
                  size="medium"
                />
              }
              title={person.name}
              meta={line || undefined}
              onOpen={() => onPick(person)}
            />
          );
        })}
      </Group>
    </>
  );
}

/**
 * Picks someone on a screen over New message, as picking them there does: they
 * are in its To when it is back in front. A request there is with them opens in
 * New message's place, so Back from it isn't this screen.
 */
export function usePickOutside(): (person: OutsidePerson) => void {
  const router = useRouter();
  const toNewMessage = () => router.dismissTo(asRoute(SHELL_PATHS.newMessage));
  return useWriteToOutside(useViewerUserId(), {
    openRequest: (requestId) => {
      toNewMessage();
      router.replace(requestPath(requestId));
    },
    openNewMessage: toNewMessage,
    tell,
  });
}
