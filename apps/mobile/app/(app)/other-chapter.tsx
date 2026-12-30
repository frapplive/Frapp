import { useLocalSearchParams } from "expo-router";
import { BETWEEN_WORDS } from "@repo/validation";
import { OtherChapterScreen } from "@/frapp/chat/other-chapter-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { OTHER_CHAPTER_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One other chapter, pushed over the list of them. */
export default function NewFrappOtherChapter() {
  const params = useLocalSearchParams<{
    [OTHER_CHAPTER_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[OTHER_CHAPTER_PARAM]);
  if (!id) return <GoneScreen line={BETWEEN_WORDS.noPeople} />;
  return <OtherChapterScreen key={id} chapterId={id} />;
}
