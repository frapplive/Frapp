import * as Clipboard from "expo-clipboard";
import { useWindowDimensions } from "react-native";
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
  onFail,
}: {
  /** The words on the clipboard, or null where it has none. */
  onPaste: (words: string | null) => void;
  /** The phone wouldn't let it be read. */
  onFail: () => void;
}) {
  const grown = Math.max(1, useWindowDimensions().fontScale);
  if (Clipboard.isPasteButtonAvailable) {
    return (
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={TAKES}
        backgroundColor={color.held}
        foregroundColor={color.text}
        cornerStyle="capsule"
        displayMode="labelOnly"
        // It has no size of its own.
        style={{
          width: (size.touch + size.touch) * grown,
          height: size.controlLarge * grown,
        }}
        onPress={(pasted) =>
          onPaste(pasted.type === "text" ? pasted.text : null)
        }
      />
    );
  }
  const read = () => void Clipboard.getStringAsync().then(onPaste, onFail);
  return <Button label={START_WORDS.paste} onPress={read} />;
}

const TAKES: Clipboard.AcceptedContentType[] = ["plain-text", "url"];
