import { useCallback, type ReactNode } from "react";
import { MovePageContext, type MovePage } from "@repo/hooks/still-here";

/** What a screen's navigation says about whether it is in front. */
export type FrontOf = {
  isFocused: () => boolean;
  addListener: (event: "focus", listener: () => void) => () => void;
};

/**
 * How a form on this screen leaves once its save lands. The router moves
 * whatever is in front, so a form that something else has covered since (a
 * notification's event, pressed while it was saving) leaves as it is come
 * back to, and nothing over it moves. One that was gone back from is gone.
 */
export function MovesItsScreen({
  navigation,
  children,
}: {
  navigation: FrontOf;
  children: ReactNode;
}) {
  const movePage = useCallback<MovePage>(
    (move, here) => {
      if (!here.current) return;
      if (navigation.isFocused()) return move();
      const unfollow = navigation.addListener("focus", () => {
        unfollow();
        move();
      });
    },
    [navigation],
  );
  return <MovePageContext value={movePage}>{children}</MovePageContext>;
}
