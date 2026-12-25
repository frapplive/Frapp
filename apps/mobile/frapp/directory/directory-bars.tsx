import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { Group } from "../ui/row";
import { Skeleton, SkeletonRow } from "../ui/states";

const NAMES = ["medium", "short", "medium", "long", "short", "medium"] as const;

/** The Directory's list while it loads. */
export function DirectoryBars() {
  return (
    <Skeleton label={WORDS.loading}>
      <Group>
        {NAMES.map((width, row) => (
          <SkeletonRow key={row} width={width} />
        ))}
      </Group>
    </Skeleton>
  );
}
