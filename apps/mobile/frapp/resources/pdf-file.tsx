import { useEffect, useMemo, useReducer, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RESOURCES_WORDS } from "@repo/hooks";
import { sendBytes } from "@/lib/pdf-viewer/inject";
import {
  VIEWER_LOADING,
  readViewerMessage,
  viewerReducer,
} from "@/lib/pdf-viewer/messages";
import { readPdfBase64 } from "@/lib/pdf-viewer/read-file";
import {
  VIEWER_BASE_URL,
  themedViewerHtml,
  viewerHtml,
} from "@/lib/pdf-viewer/viewer-html";
import {
  loadWebView,
  type WebViewHandle,
  type WebViewNavigation,
} from "@/lib/webview";
import { color, radius, size, space, text } from "../theme";
import { Glass } from "../ui/glass";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";

/** Room under the last page, so the page pill never covers it. */
const PILL_ROOM = size.control + space[8];

/**
 * True when this build can draw a PDF: it has the WebView (Expo Go and every
 * store build since #6431) and the viewer page. Off it, a tap hands the PDF
 * to the share sheet as before.
 */
export function canDrawPdf(): boolean {
  return loadWebView() !== null && viewerHtml() !== null;
}

/**
 * Only the page itself, given as a string under `VIEWER_BASE_URL`, may load
 * in the frame: every other navigation is refused, and the page has no links
 * to make one.
 */
export function stayOnViewer(request: WebViewNavigation): boolean {
  return request.url === VIEWER_BASE_URL || request.url === "about:blank";
}

/**
 * A PDF opened from Resources on the phone (3C8, #7300; R4Phones2): every
 * page in a column that scrolls, pinch to zoom, and a floating "Page 1 of
 * N" pill. pdf.js draws it in our own page inside the WebView
 * (`scripts/pdf-viewer/page.js`), from the bytes this downloads and hands
 * over; the file is never loaded as a page (`chapter-docs.md` § Two links).
 *
 * The WebView is held to that one page (#6430's rule, named in
 * `lib/webview.ts`): no file access, no new windows, no navigation, and the
 * page has no `<input>`, so the FileProvider clash it names is never
 * reached.
 */
export function PdfFile({
  docId,
  url,
  title,
  onRetry,
}: {
  docId: string;
  url: string;
  title: string;
  onRetry: () => void;
}) {
  const insets = useSafeAreaInsets();
  const WebView = loadWebView()?.WebView ?? null;
  const page = viewerHtml();
  const [state, dispatch] = useReducer(viewerReducer, VIEWER_LOADING);
  const frame = useRef<WebViewHandle | null>(null);
  const bytes = useRef<ReturnType<typeof readPdfBase64> | null>(null);
  const live = useRef(true);

  // The download starts with the viewer, alongside the page loading. The
  // link is the one the viewer opened with (`FilePreview` holds it): a newer
  // one minted on refocus doesn't download the file again.
  useEffect(() => {
    live.current = true;
    bytes.current = readPdfBase64({ key: docId, url });
    return () => {
      live.current = false;
    };
  }, [docId, url]);

  const html = useMemo(
    () =>
      page
        ? themedViewerHtml(page, {
            background: color.ground,
            padBottom: PILL_ROOM + insets.bottom,
          })
        : null,
    [page, insets.bottom],
  );

  if (!WebView || !html) {
    return <FileFailed onRetry={onRetry} />;
  }

  const handOver = () => {
    void (bytes.current ?? Promise.resolve(null)).then(async (base64) => {
      if (!live.current) return;
      if (base64 === "too-large" || !base64) {
        dispatch({ type: "failed", reason: base64 ?? "download" });
        return;
      }
      try {
        await sendBytes(
          base64,
          (script) => frame.current?.injectJavaScript(script),
          () => live.current,
        );
      } catch {
        if (live.current) dispatch({ type: "failed", reason: "bytes" });
      }
    });
  };

  return (
    <View style={styles.fill}>
      <WebView
        ref={frame}
        source={{ html, baseUrl: VIEWER_BASE_URL }}
        style={styles.frame}
        testID="pdf-viewer"
        // Every request reaches `stayOnViewer`: the library hands one off
        // the whitelist straight to the OS (`Linking.openURL`), any scheme,
        // before asking the app, and it matches the whitelist against the
        // origin, which `VIEWER_BASE_URL`'s slash would never match. So the
        // whitelist is left open and `stayOnViewer` is the one gate, as
        // the video player does (`link-preview-card.tsx`).
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={stayOnViewer}
        javaScriptEnabled
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        incognito
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        onMessage={(event) => {
          const message = readViewerMessage(event.nativeEvent.data);
          if (!message) return;
          if (message.type === "ready") handOver();
          dispatch(message);
        }}
        onContentProcessDidTerminate={() =>
          dispatch({ type: "failed", reason: "terminated" })
        }
        onRenderProcessGone={() =>
          dispatch({ type: "failed", reason: "terminated" })
        }
      />
      {state.status === "loading" ? (
        <View style={styles.cover}>
          <FileSkeleton />
        </View>
      ) : null}
      {state.status === "failed" ? (
        <View style={styles.cover}>
          {state.reason === "too-large" ? (
            <FileFailed body={RESOURCES_WORDS.tooLargeToPreview} />
          ) : (
            <FileFailed onRetry={onRetry} />
          )}
        </View>
      ) : null}
      {state.status === "shown" ? (
        <View
          pointerEvents="none"
          style={[styles.pillPlace, { bottom: insets.bottom + space[4] }]}
        >
          <Glass style={styles.pill}>
            <Text
              style={styles.pillWords}
              accessibilityLabel={RESOURCES_WORDS.pageAlt(
                title,
                state.page,
                state.pages,
              )}
              accessibilityLiveRegion="polite"
            >
              {RESOURCES_WORDS.pageOf(state.page, state.pages)}
            </Text>
          </Glass>
        </View>
      ) : null}
    </View>
  );
}

/** The file's place while it loads; the viewer's screen draws it too. */
export function FileSkeleton() {
  return (
    <Skeleton label={RESOURCES_WORDS.loadingFile}>
      <View style={styles.sheet}>
        <SkeletonLine width="long" />
        <SkeletonLine width="full" />
        <SkeletonLine width="medium" />
      </View>
    </Skeleton>
  );
}

/**
 * The file didn't load: with Try again (which fetches fresh links) unless
 * trying again can't help, as for a file too large to draw here.
 */
export function FileFailed({
  onRetry,
  body = RESOURCES_WORDS.fileDidntArrive,
}: {
  onRetry?: () => void;
  body?: string;
}) {
  return (
    <View style={styles.inset}>
      <ErrorCard
        title={RESOURCES_WORDS.cantShowFile}
        body={body}
        onRetry={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  frame: { flex: 1, backgroundColor: color.ground },
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.ground,
  },
  sheet: {
    gap: space[3],
    padding: size.screenInset,
  },
  inset: { paddingHorizontal: size.screenInset, paddingTop: size.screenInset },
  pillPlace: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  pill: {
    borderRadius: radius.full,
    height: size.control,
    paddingHorizontal: space[4],
    justifyContent: "center",
  },
  pillWords: { ...text("meta"), color: color.text },
});
