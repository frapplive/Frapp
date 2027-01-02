import { useLocalSearchParams } from "expo-router";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { CouncilRecruitmentChapterScreen } from "@/frapp/council/recruitment-record-screens";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  COUNCIL_CHAPTER_PARAM,
  COUNCIL_SEASON_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One chapter's candidates (#8788), pushed from a council's Recruitment. */
export default function NewFrappCouncilRecruitmentChapter() {
  const params = useLocalSearchParams<{
    [COUNCIL_CHAPTER_PARAM]?: string | string[];
    [COUNCIL_SEASON_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_CHAPTER_PARAM]);
  if (!id) return <GoneScreen line={COUNCIL_RECRUITMENT_WORDS.chapterGone} />;
  return (
    <CouncilRecruitmentChapterScreen
      key={id}
      chapterId={id}
      season={firstParam(params[COUNCIL_SEASON_PARAM]) || undefined}
    />
  );
}
