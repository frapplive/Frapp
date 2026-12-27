import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { color, radius, size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { pressTag } from "@repo/ui/phone/press-name";
import { AwayProvider, useAway } from "../away";
import { Stage } from "../stage";
import { Later, Says } from "../words";
import type { HeldLogo } from "./held-logo";

/** The ring round the picked color, and as much dark inside it. */
const RING = space[0.5];
const RINGED = size.controlSmall + RING + RING + RING + RING;

/**
 * The chapter's color, up on its wall as it is picked, and its logo. While the
 * room is still taking the chapter in, the words wait, and a tap anywhere is
 * enough of that.
 */
export function ColorStep({ flow, logo }: { flow: FoundFlow; logo: HeldLogo }) {
  const away = useAway();
  const hanging = flow.step === "hang";
  const words = useMemo(
    () => (hanging ? { ...away, words: true } : away),
    [away, hanging],
  );
  return (
    <View style={styles.fill} onTouchStart={hanging ? flow.goOn : undefined}>
      <AwayProvider value={words}>
        <Stage
          step="color"
          label={START_WORDS.colorTitle}
          view={flow.house}
          back={flow.back}
        >
          <Says title={START_WORDS.colorTitle} />
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={START_WORDS.colorTitle}
            style={styles.dots}
          >
            {flow.dots.map(({ name, hex }) => (
              <Dot
                key={hex}
                name={name}
                hex={hex}
                picked={hex.toLowerCase() === flow.accent.toLowerCase()}
                onPick={() => flow.pick(hex)}
              />
            ))}
          </View>
          <Button
            wide
            variant="main"
            label={START_WORDS.continue}
            onPress={flow.toName}
          />
          <Later
            label={logo.uri ? START_WORDS.changeLogo : START_WORDS.addLogo}
            lead={
              logo.uri ? (
                <Image source={{ uri: logo.uri }} style={styles.logo} />
              ) : null
            }
            held={logo.picking}
            onPress={() => void logo.pick()}
          />
        </Stage>
      </AwayProvider>
    </View>
  );
}

function Dot({
  name,
  hex,
  picked,
  onPick,
}: {
  name: string;
  hex: string;
  picked: boolean;
  onPick: () => void;
}) {
  return (
    <Pressable
      {...pressTag("color-step: color")}
      accessibilityRole="radio"
      accessibilityLabel={name}
      accessibilityState={{ checked: picked }}
      onPress={onPick}
      style={styles.dot}
    >
      <View style={[styles.ring, picked && styles.ringPicked]}>
        <View style={[styles.paint, { backgroundColor: hex }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dots: { flexDirection: "row" },
  dot: {
    flex: 1,
    height: size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  // As wide as eight of them leave it on the narrowest phone, so the ring
  // never reaches the next one.
  ring: {
    width: "100%",
    maxWidth: RINGED,
    // The shape is worked out before the widest is, so the tallest is set too.
    aspectRatio: 1,
    maxHeight: RINGED,
    padding: RING,
    borderWidth: RING,
    borderColor: color.clear,
    borderRadius: radius.full,
  },
  ringPicked: { borderColor: color.text, backgroundColor: color.ground },
  paint: {
    flex: 1,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.controlEdge,
  },
  logo: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.mark,
  },
});
