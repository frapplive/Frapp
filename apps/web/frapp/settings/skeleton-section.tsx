import type { ComponentProps } from "react";
import { Group } from "@repo/ui/web/group";
import { SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";

/** A group of a page's rows under its heading, while it is read. */
export function SkeletonSection({
  headed = true,
  rows = 2,
  row = { size: "compact" },
}: {
  /** The group it becomes has a heading over it. */
  headed?: boolean;
  rows?: number;
  row?: Omit<ComponentProps<typeof SkeletonRow>, "lead">;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {headed ? <SkeletonHeading /> : null}
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" {...row} />
        ))}
      </Group>
    </div>
  );
}
