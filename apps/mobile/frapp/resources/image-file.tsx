import { useState } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import type { Size } from "@/lib/chat/image-zoom";
import { ZoomPhoto } from "../ui/zoom-photo";
import { FileFailed } from "./pdf-file";

/**
 * A photo opened from Resources on the phone (3C8, #7300; R4Phones2): drawn
 * natively, never in the WebView, with every photo viewer's pinch, pan and
 * double-tap (`ZoomPhoto`). An `<Image>` decodes the bytes or fails; the
 * file is never loaded as a page (`chapter-docs.md` § Two links).
 *
 * A photo that can't load says so, with Try again (`onRetry`, which fetches
 * fresh links and starts the photo over).
 */
export function ImageFile({
  url,
  title,
  onRetry,
}: {
  url: string;
  title: string;
  onRetry: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const [natural, setNatural] = useState<Size | null>(null);

  if (failed) {
    return <FileFailed onRetry={onRetry} />;
  }

  return (
    <ZoomPhoto natural={natural}>
      <Image
        source={{ uri: url }}
        contentFit="contain"
        // A signed link changes every hour: nothing to reuse from disk.
        cachePolicy="memory"
        accessibilityLabel={title}
        accessibilityIgnoresInvertColors
        style={styles.fill}
        onLoad={(event) =>
          setNatural({ width: event.source.width, height: event.source.height })
        }
        onError={() => setFailed(true)}
      />
    </ZoomPhoto>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
