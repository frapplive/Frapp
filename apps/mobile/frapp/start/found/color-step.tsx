import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { radius, size } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { pressTag } from "@repo/ui/phone/press-name";
import { Swatch } from "@repo/ui/phone/swatch";
import { AwayProvider, useAway } from "../away";
import { Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says } from "../words";
import type { HeldLogo } from "./held-logo";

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
    <View
      collapsable={false}
      style={styles.fill}
      onTouchStart={hanging ? flow.goOn : undefined}
    >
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
      <Swatch hex={hex} picked={picked} as="ringed" />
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
  logo: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.mark,
  },
});
