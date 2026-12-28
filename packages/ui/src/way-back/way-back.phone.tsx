import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { countLabel } from "@repo/validation";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { useOnePress } from "../one-press/one-press.phone";
import { pressTag } from "../press-name/press-name.phone";
import { BAR_WORD_MAX_SCALE } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";

/** The way back from an opened page (`useWayBack`). */
export type WayBack = {
  /** "Back to Calendar". */
  spoken: string;
  onPress: () => void;
  /** What is new where it leads, beside the chevron: other chats. */
  count?: { value: number; spoken: string };
};

/** What the page is called, and how far it is read before that has gone. */
type TopName = { name: string; away?: number };

type Top = {
  back: boolean;
  /** Says the page's name, for its small top once the name has gone. */
  name: (name: TopName | null) => void;
};

const TopContext = createContext<Top>({ back: false, name: () => {} });

/** Between the clock and Back, on every page: it never moves between two. */
export const BACK_TOP = space[1];

/** Back's line under the clock: a page's first. */
export const BACK_LINE = BACK_TOP + size.touch;

/** How far the page's name starts after the chevron. */
const BESIDE_BACK = size.iconLarge + space[0.5];

/** The room Back takes before the name on its line: none where there is none. */
export function useBackRoom(): number {
  return useContext(TopContext).back ? BESIDE_BACK : 0;
}

/** How far down the name on an opened ticket, or an opened task, is. */
export const TICKET_NAME_AWAY = space[2] + size.ticketEnd;
export const TASK_NAME_AWAY = space[16];

/**
 * Names the page for its small top, which shows once its own name has gone:
 * at once for one beside Back, and after `away` for one further down.
 */
export function useTopName(
  name: string | null | undefined,
  away?: number,
): void {
  const { name: say } = useContext(TopContext);
  useLayoutEffect(() => {
    if (!name) return;
    say({ name, away });
    return () => say(null);
  }, [name, away, say]);
}

/**
 * Holds an opened page's way back, at its top left on every one of them, a
 * page that failed to load included, and always the same way under the clock. It stays while the page scrolls under
 * it. The page keeps room for it (`useBackRoom`): beside its name, or a line
 * of its own over what has no name (`BackRow`).
 */
export function WayBackPlace({
  back,
  children,
}: {
  back: WayBack | null;
  /** `name` is what the page says it is called (`useTopName`). */
  children: (name: TopName | null) => ReactNode;
}) {
  const [name, setName] = useState<TopName | null>(null);
  const say = useCallback((next: TopName | null) => setName(next), []);
  const has = back !== null;
  const value = useMemo(() => ({ back: has, name: say }), [has, say]);
  return (
    <TopContext value={value}>
      {back ? <BackButton back={back} /> : null}
      {children(name)}
    </TopContext>
  );
}

function BackButton({ back }: { back: WayBack }) {
  const top = useSafeAreaInsets().top + BACK_TOP;
  const once = useOnePress();
  const count = back.count && back.count.value > 0 ? back.count : null;
  return (
    <Pressable
      {...pressTag("Back")}
      accessibilityRole="button"
      accessibilityLabel={
        count ? `${back.spoken}, ${count.spoken}` : back.spoken
      }
      onPress={once(back.onPress)}
      style={({ pressed }) => [styles.back, { top }, pressed && styles.pressed]}
    >
      <Symbol name="back" size="back" />
      {count ? (
        <Text style={styles.count} maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}>
          {countLabel(count.value)}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Back's own line, over a page whose top has no name to stand beside. */
export function BackRow() {
  return useBackRoom() > 0 ? <View style={styles.row} /> : null;
}

const styles = StyleSheet.create({
  back: {
    position: "absolute",
    left: 0,
    zIndex: 2,
    height: size.touch,
    minWidth: size.touch,
    flexDirection: "row",
    alignItems: "center",
    // The chevron itself is at the page's edge, not the box around it.
    paddingLeft: size.screenInset - space[2.5],
    paddingRight: space[2],
  },
  pressed: { opacity: opacity.pressed },
  count: { ...text("body", "semibold"), color: color.text },
  row: { height: size.touch },
});
