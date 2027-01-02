import { useContext } from "react";
import { SETTINGS_WINDOW_WORDS } from "@repo/hooks";
import { Skeleton } from "@repo/ui/web/skeleton";
import { TwoColumns } from "../ui/two-columns";
import { LevelComingContext } from "./level-back";
import { SkeletonSection } from "./skeleton-section";

/** A page whose code, or whose viewer's grants, are on their way. */
export function PageLoading() {
  return (
    <div ref={useContext(LevelComingContext)}>
      <Skeleton label={SETTINGS_WINDOW_WORDS.loading}>
        <TwoColumns first={<SkeletonSection />} side={<SkeletonSection />} />
      </Skeleton>
    </div>
  );
}
