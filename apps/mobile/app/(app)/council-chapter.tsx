import { useLocalSearchParams } from "expo-router";
import { COUNCIL_CHAPTER_WORDS } from "@repo/hooks/council-chapter-page";
import { CouncilChapterScreen } from "@/frapp/council/chapter-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { COUNCIL_CHAPTER_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One of a council's chapters (#9148), pushed from its Chapters. */
export default function NewFrappCouncilChapter() {
  const params = useLocalSearchParams<{
    [COUNCIL_CHAPTER_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_CHAPTER_PARAM]);
  if (!id) return <GoneScreen line={COUNCIL_CHAPTER_WORDS.gone} />;
  return <CouncilChapterScreen key={id} chapterId={id} />;
}
