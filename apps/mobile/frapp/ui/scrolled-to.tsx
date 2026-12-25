import { useRef, type ReactNode } from "react";
import { View } from "react-native";
import { useOpenedAgain } from "./opened-again";
import { useScrollToView } from "./screen";

/**
 * What a link or a notice named: the screen scrolls to it as it is first laid
 * out (Calendar's held posting, #7713; the card channel's section, #8526). Once,
 * so a later layout doesn't take the member back to it; another notice does.
 */
export function ScrolledTo({
  when = true,
  children,
}: {
  /** Whether this is the one named. */
  when?: boolean;
  children: ReactNode;
}) {
  const node = useRef<View | null>(null);
  const scrollTo = useScrollToView();
  const scrolled = useRef(false);
  useOpenedAgain(() => {
    if (when) scrollTo(node.current);
  });
  return (
    <View
      ref={node}
      collapsable={false}
      onLayout={() => {
        if (!when || scrolled.current) return;
        scrolled.current = true;
        scrollTo(node.current);
      }}
    >
      {children}
    </View>
  );
}
