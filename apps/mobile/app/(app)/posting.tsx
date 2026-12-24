import { useLocalSearchParams } from "expo-router";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { PostingScreen } from "@/frapp/tasks/posting-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { POSTING_ID_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * A task up for grabs on its own screen (#7840): `/posting?posting=<id>`,
 * pushed over Calendar's Tasks.
 */
export default function NewFrappPosting() {
  const params = useLocalSearchParams<{
    [POSTING_ID_PARAM]?: string | string[];
  }>();
  const postingId = firstParam(params[POSTING_ID_PARAM]);
  if (!postingId) return <GoneScreen line={POSTING_PAGE_WORDS.gone} />;
  return <PostingScreen key={postingId} postingId={postingId} />;
}
