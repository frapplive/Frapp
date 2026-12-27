import { SkeletonFace, SkeletonWords } from "@repo/ui/web/skeleton";

/** A name card that is loading: its face, its name, its line and its status. */
export function NameCardBars() {
  return (
    <div
      aria-hidden="true"
      className="fr:flex fr:items-center fr:gap-3.5 fr:rounded-pane fr:bg-fill-hover fr:p-4"
    >
      <SkeletonFace size="card" />
      <div className="fr:min-w-0 fr:flex-1">
        <SkeletonWords size="display" width="long" />
        <SkeletonWords width="medium" />
        <SkeletonWords width="short" />
      </div>
    </div>
  );
}
