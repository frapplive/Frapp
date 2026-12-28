import * as Clipboard from "expo-clipboard";
import { StyleSheet, useWindowDimensions } from "react-native";
import { START_WORDS } from "@repo/validation";
import { color, size } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";

/**
 * Paste, which reads the clipboard on its press and never before one.
 *
 * On an iPhone it is Apple's own button, because any other makes iOS ask
 * "Allow Paste?" first. Apple draws its word, and lets it read only while it
 * can be plainly seen, so its fill is solid where our other buttons over the
 * house are see-through.
 */
export function PasteButton({
  onPaste,
}: {
  /** The words on the clipboard, or null where it has none. */
  onPaste: (words: string | null) => void;
}) {
  const { fontScale } = useWindowDimensions();
  if (Clipboard.isPasteButtonAvailable) {
    return (
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={TAKES}
        backgroundColor={color.held}
        foregroundColor={color.text}
        cornerStyle="capsule"
        displayMode="labelOnly"
        // It has no size of its own.
        style={[styles.apple, { width: APPLE_WIDTH * Math.max(1, fontScale) }]}
        onPress={(pasted) =>
          onPaste(pasted.type === "text" ? pasted.text : null)
        }
      />
    );
  }
  const read = async () => {
    // A clipboard that can't be read has nothing for us on it.
    onPaste(await Clipboard.getStringAsync().catch(() => null));
  };
  return <Button label={START_WORDS.paste} onPress={() => void read()} />;
}

const TAKES: Clipboard.AcceptedContentType[] = ["plain-text", "url"];
/** Room for its word at the phone's usual text size. */
const APPLE_WIDTH = size.touch * 2;

const styles = StyleSheet.create({ apple: { height: size.controlLarge } });
