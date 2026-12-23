import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { type LayoutChangeEvent, View } from "react-native";
import type { ReadsState } from "@repo/hooks/first-try";
import { useHomePlaces, type HomePart } from "@repo/hooks/home-places";
import { Group } from "../ui/row";
import { SkeletonHeading, SkeletonRow } from "../ui/states";

/**
 * One section's place over the channel list, web's `HomePlace`: while its
 * reads are out it is as tall as it was last time (`home-places.ts`), so
 * nothing under it moves when it lands. On a first visit it draws nothing
 * until every section can be drawn with the channels.
 */
export function HomePlace({
  part,
  state,
  asLoaded = true,
  children,
}: {
  part: HomePart;
  state: ReadsState;
  /** False while the member has it unfolded further than it opens. */
  asLoaded?: boolean;
  /** The section, or `null` while it has nothing to show. */
  children: ReactNode;
}) {
  const { held, settled, waiting, landed } = useHomePlaces();
  const height = useRef<number | null>(null);
  const coming = state === "coming";
  const settles = state === "in" && asLoaded && !waiting;
  const tell = useCallback(() => {
    if (settles && height.current !== null) settled(part, height.current);
  }, [settles, settled, part]);
  useEffect(tell, [tell]);
  useEffect(() => {
    if (!coming) landed(part);
  }, [coming, landed, part]);
  return (
    <View
      onLayout={(event: LayoutChangeEvent) => {
        height.current = event.nativeEvent.layout.height;
        tell();
      }}
      style={coming ? { minHeight: held[part] } : undefined}
    >
      {waiting
        ? null
        : (children ?? (coming && held[part] ? <PlaceBars /> : null))}
    </View>
  );
}

/** A heading and a line under it. Not the kit's `Skeleton`: that holds the screen as not ready, and the channels are there to use the whole time. */
function PlaceBars() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SkeletonHeading over="section" />
      <Group>
        <SkeletonRow lead="none" size="compact" width="long" />
      </Group>
    </View>
  );
}
