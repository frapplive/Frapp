import { Pressable, StyleSheet, View } from "react-native";
import { useAskThreadRows, useAskThreads } from "@repo/hooks";
import type { ReadsState } from "@repo/hooks/first-try";
import { ASK_THREADS_COPY } from "@repo/validation";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { useMayAsk } from "../ask/ask-access";
import { FrappIntelligenceMark } from "../ask/wordmark";
import { HomePlace } from "../chat/home-place";
import { ElbowRow } from "../chat/thread-rows";
import { color, radius, size, space } from "../theme";
import { pressTag } from "../ui/press-name";
import { Group } from "../ui/row";
import { Symbol } from "../ui/symbol";
import { askThreadPath } from "./places";

/** The chat list names the newest few; All threads has the rest. */
const LATEST = 2;

/**
 * Frapp Intelligence in the chat list (#8548): its row, which starts a new
 * thread, and the member's latest threads under it, drawn as a channel's are.
 * Last over the channels, so their + and filter still read as theirs. Web's
 * `frapp/shell/ask-rows.tsx` mirrored.
 *
 * Nothing is drawn for a member without it, whatever the reason: a row that
 * can't be used would only say what they are missing.
 */
export function AskRows({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const access = useMayAsk();
  const { startThread, openThread } = useAskThreads();
  const { rows, isPending, isError } = useAskThreadRows({
    enabled: access === "yes",
  });
  const start = useGuardedBySwipe(() =>
    onOpenPath(askThreadPath(startThread())),
  );
  const latest = rows.slice(0, LATEST);
  // The channels under it wait for how many threads there are, at the height
  // these rows had last time.
  const state: ReadsState =
    access === "no"
      ? "in"
      : access === "unknown" || isPending
        ? "coming"
        : isError
          ? "missing"
          : "in";
  return (
    <HomePlace part="ask" state={state}>
      {access === "yes" ? (
        <View style={styles.rows}>
          <Group look="bare">
            <Pressable
              {...pressTag("Frapp Intelligence row")}
              accessibilityRole="button"
              accessibilityLabel={ASK_THREADS_COPY.row}
              onPress={start ?? undefined}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.name}>
                <FrappIntelligenceMark size="title" />
              </View>
              <Symbol name="compose" size="small" tint={color.textMuted} />
            </Pressable>
            {latest.length > 0 ? (
              <View accessibilityLabel={ASK_THREADS_COPY.rowsLabel}>
                {latest.map((row, index) => (
                  <ElbowRow
                    key={row.key}
                    title={row.title}
                    track="Frapp Intelligence thread"
                    last={index === latest.length - 1}
                    onOpen={() => onOpenPath(askThreadPath(openThread(row)))}
                  />
                ))}
              </View>
            ) : null}
          </Group>
        </View>
      ) : null}
    </HomePlace>
  );
}

const styles = StyleSheet.create({
  rows: { paddingTop: space[3] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
    borderRadius: radius.control,
  },
  pressed: { backgroundColor: color.fillHover },
  name: { flex: 1, flexDirection: "row" },
});
