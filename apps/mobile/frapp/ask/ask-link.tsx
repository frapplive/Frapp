import { StyleSheet, Text, View } from "react-native";
import {
  askLinkMark,
  askLinkName,
  type AskLink,
  type AskLinkMark,
} from "@repo/validation";
import { openBodyLink } from "../chat/open-link";
import { color, font, size, space } from "@repo/theme/phone";
import { BrandMark } from "@repo/ui/phone/brand-mark";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

const MARK_SYMBOLS: Record<Exclude<AskLinkMark, "drive">, SymbolName> = {
  form: "document",
  frapp: "link",
  page: "public",
};

/** What a link goes to, by its address: Drive's own mark, or a symbol. */
export function AskLinkSymbol({
  mark,
  size: step = "regular",
  tint = color.text,
}: {
  mark: AskLinkMark;
  size?: "small" | "regular";
  tint?: string;
}) {
  return mark === "drive" ? (
    <BrandMark name="googleDrive" size={step} />
  ) : (
    <Symbol name={MARK_SYMBOLS[mark]} size={step} tint={tint} />
  );
}

/**
 * A link the server listed, in the answer's sentence (#8555, Paul
 * 2026-12-21: links "should show up more clickable"): its name in place of
 * the address, in the chapter's colour, web's `AskLinkPill`. A page of Frapp
 * opens here in the app, any other in the in-app browser (`openBodyLink`).
 *
 * It is a run inside the block's `Text`, which takes a fill but no padding or
 * radius, as a task's or a document's pill in a message is (`RecordPill`), so
 * no-break spaces hold the fill off the name. The mark is an inline view
 * (`@repo/ui/phone/emoji`), which iOS paints no fill behind, so on both phones it
 * stands against the fill's edge; the fill's own first no-break space holds
 * the two together (the phones' line breaking; a browser breaks beside any
 * inline box).
 */
export function AskLinkPill({ link }: { link: AskLink }) {
  const accent = useAccent();
  const name = askLinkName(link);
  return (
    <Text
      {...pressTag("ask-link: pill")}
      accessibilityRole="link"
      accessibilityLabel={name}
      onPress={() => openBodyLink(link.url)}
      style={[styles.pill, { color: accent.text }]}
    >
      <View style={styles.mark}>
        <AskLinkSymbol
          mark={askLinkMark(link.url)}
          size="small"
          tint={accent.text}
        />
      </View>
      <Text style={{ backgroundColor: accent.subtleBg }}>
        {`\u00A0${name}\u00A0`}
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  pill: { fontFamily: font.semibold },
  // An inline view stands on the baseline; dropped this much, it is level with
  // the capitals beside it.
  mark: {
    width: size.iconSmall,
    height: size.iconSmall,
    transform: [{ translateY: space[0.5] }],
  },
});
