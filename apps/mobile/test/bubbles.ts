import type { ReactTestInstance } from "react-test-renderer";
import { flatStyle } from "@/test/flat-style";

/** The bubbles on a screen that are the viewer's own, or everyone else's. */
export const bubblesOf = (
  root: ReactTestInstance,
  side: "own" | "theirs",
): ReactTestInstance[] =>
  root.findAll(
    (node) =>
      (node.type as unknown) === "View" &&
      node.props.testID === "bubble.frame" &&
      // Someone else's is told from the page by an edge.
      "borderColor" in (flatStyle(node.props.style) as object) ===
        (side === "theirs"),
  );
