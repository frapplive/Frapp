import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { size } from "@repo/theme/phone";
import { useAuthSession } from "@/lib/auth-session";
import { backworkReader, useReaderPage } from "@/lib/backwork/reader";
import {
  endBackworkUpload,
  endOtherBackworkUploads,
} from "@/lib/backwork/session";
import { ownPage } from "@/lib/own-page";
import { READER_BASE_URL, readerHtml } from "@/lib/pdf-viewer/viewer-html";
import { loadWebView } from "@/lib/webview";

/**
 * The page a Backwork upload reads its files in (`lib/backwork/reader.ts`),
 * seen by nobody and there only while it is wanted. It is over every screen's
 * stack, so files go on being read while the member is elsewhere.
 */
export function BackworkReaderPage() {
  const page = useReaderPage();
  const WebView = loadWebView()?.WebView;
  const html = page === null ? null : readerHtml();
  useEffect(() => backworkReader.leave, []);
  if (!WebView || !html) return null;
  return (
    <View
      style={styles.away}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <WebView
        // A page that was lost is never used again: a new one is.
        key={page}
        ref={(frame) => backworkReader.attach(frame)}
        {...ownPage(html, READER_BASE_URL)}
        testID="backwork-reader"
        onMessage={(event) => backworkReader.hear(event.nativeEvent.data)}
        onContentProcessDidTerminate={backworkReader.leave}
        onRenderProcessGone={backworkReader.leave}
      />
    </View>
  );
}

/** Ends the upload of a chapter or account the member has left. */
export function useEndBackworkUpload() {
  const { status, userId, chapterId } = useAuthSession();
  useEffect(() => {
    if (status === "unauthenticated") endBackworkUpload();
    // Neither is known for a moment as a token is refreshed.
    else if (userId && chapterId)
      endOtherBackworkUploads({ userId, chapterId });
  }, [status, userId, chapterId]);
}

const styles = StyleSheet.create({
  // Not `display: none` or off the screen: iOS gives those pages no time.
  away: { position: "absolute", width: size.dot, height: size.dot, opacity: 0 },
});
