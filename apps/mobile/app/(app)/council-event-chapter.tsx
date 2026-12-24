import { useLocalSearchParams } from "expo-router";
import { COUNCIL_EVENT_WORDS } from "@repo/hooks/council-events";
import { CouncilEventChapterScreen } from "@/frapp/council/event-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  COUNCIL_CHAPTER_PARAM,
  COUNCIL_EVENT_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One chapter at a council's event (#8909), pushed from the event. */
export default function NewFrappCouncilEventChapter() {
  const params = useLocalSearchParams<{
    [COUNCIL_EVENT_PARAM]?: string | string[];
    [COUNCIL_CHAPTER_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[COUNCIL_EVENT_PARAM]);
  const chapterId = firstParam(params[COUNCIL_CHAPTER_PARAM]);
  if (!eventId || !chapterId) {
    return <GoneScreen line={COUNCIL_EVENT_WORDS.chapterGone} />;
  }
  return (
    <CouncilEventChapterScreen
      key={`${eventId}:${chapterId}`}
      eventId={eventId}
      chapterId={chapterId}
    />
  );
}
