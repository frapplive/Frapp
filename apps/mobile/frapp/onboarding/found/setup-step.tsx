import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  foundingSetupRowWords,
  type FoundingSetupRow,
} from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";
import { ChapterMark } from "../../shell/chapter-mark";
import {
  accent as houseGold,
  color,
  motion,
  size,
  space,
  text,
} from "../../theme";
import { Face } from "../../ui/face";
import { AccentPreview, useUi } from "../../ui/provider";
import { Group, Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Symbol } from "../../ui/symbol";
import { Wash } from "../../ui/wash";
import { previewAccent } from "../picked-accent";

/**
 * The chapter being set up, on the phone (#8311): what the founder watches
 * between Open <chapter> and the open house. The chapter's mark, its name
 * and its school, then what it now has, one row at a time: the founder as
 * President, its channels, the invite link (`useFoundingSetup` decides the
 * rows and when the screen moves on). Web's `setup-screen.tsx`.
 *
 * It asks nothing and offers nothing to press: the way back is held while
 * the chapter is made, and the screen leaves by itself. Each row fades in
 * where it stays, and a row's mark changes in room it already has, so
 * nothing that has arrived moves. Reduce Motion draws each row at once.
 *
 * The mark wears the colour just picked, not the active chapter's: the
 * chapter becomes the active one partway through, and its colour must not
 * change under the founder's eyes.
 */
export function SetupStep({
  name,
  school,
  logoUrl,
  mark,
  accent,
  founderPhoto,
  rows,
}: {
  name: string;
  school: string;
  logoUrl: string | null;
  /** The mark's chapter (`foundingMarkChapter`); `name` is the heading's. */
  mark: { name: string; branding: Record<string, unknown> };
  /** The colour picked on the step before. */
  accent: string;
  founderPhoto: string | null;
  rows: readonly FoundingSetupRow[];
}) {
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useUi();
  return (
    <View
      style={styles.frame}
      accessibilityLabel={FOUND_WORDS.settingUp(name)}
      testID="setup-step"
    >
      <Wash />
      <View style={[styles.column, { paddingTop: insets.top + space[16] }]}>
        <View style={styles.head}>
          <AccentPreview accent={previewAccent(accent, houseGold)}>
            <ChapterMark
              name={mark.name}
              branding={mark.branding}
              logoUrl={logoUrl}
              size="large"
            />
          </AccentPreview>
          <View style={styles.words}>
            <Text accessibilityRole="header" style={styles.title}>
              {name}
            </Text>
            {school ? <Text style={styles.line}>{school}</Text> : null}
          </View>
        </View>
        <View accessibilityLiveRegion="polite">
          <Group>
            {rows.map((row) => (
              <Animated.View
                key={row.key}
                // A fade alone: the group clips at its edge, and a row
                // rising into it would slide out from under that edge.
                entering={
                  reduceMotion
                    ? undefined
                    : FadeIn.duration(motion.context.duration)
                }
              >
                <SetupRow row={row} founderPhoto={founderPhoto} />
              </Animated.View>
            ))}
          </Group>
        </View>
      </View>
    </View>
  );
}

function SetupRow({
  row,
  founderPhoto,
}: {
  row: FoundingSetupRow;
  founderPhoto: string | null;
}) {
  const { title, meta, spoken } = foundingSetupRowWords(row);
  return (
    <Row
      lead={
        row.kind === "founder" ? (
          <Face name={row.name} src={founderPhoto} />
        ) : (
          <Face
            name={null}
            shape="thing"
            symbol={row.kind === "link" ? "link" : "channel"}
          />
        )
      }
      title={title}
      meta={meta}
      label={spoken}
      trailing={
        // Each is the icon's size, so the mark changes where it stands.
        <View style={styles.mark} testID={`setup-row-${row.state}`}>
          {row.state === "done" ? (
            <Symbol name="done" tint={color.ok} />
          ) : row.state === "doing" ? (
            <Spinner />
          ) : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  column: { flex: 1, gap: space[6] },
  head: {
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  words: { alignItems: "center", gap: space[1] },
  title: { ...text("display", "bold"), color: color.text, textAlign: "center" },
  line: { ...text("body"), color: color.textMuted, textAlign: "center" },
  mark: {
    width: size.icon,
    height: size.icon,
    alignItems: "center",
    justifyContent: "center",
  },
});
