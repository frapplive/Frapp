import { useEffect, useMemo, useReducer, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { RESOURCES_WORDS } from "@repo/hooks";
import { ownPage } from "@/lib/own-page";
import { sendBytes } from "@/lib/pdf-viewer/inject";
import {
  VIEWER_LOADING,
  readViewerMessage,
  viewerReducer,
} from "@/lib/pdf-viewer/messages";
import {
  type NoPiece,
  type PdfPiece,
  type PdfPieces,
  pdfPieces,
} from "@/lib/pdf-viewer/read-file";
import {
  VIEWER_BASE_URL,
  themedViewerHtml,
  viewerHtml,
} from "@/lib/pdf-viewer/viewer-html";
import { loadWebView, type WebViewHandle } from "@/lib/webview";
import { color, size, space } from "@repo/theme/phone";
import { useFloatingBarRoom } from "@repo/ui/phone/bar-foot";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";
import { phoneMoveTimer } from "../ui/content-ready";
import {
  type FileFrom,
  type OpeningRecord,
  recordOpening,
} from "@repo/hooks/file-opened";

/**
 * True when this build can draw a PDF: it has the WebView (Expo Go and every
 * store build since #6431) and the viewer page. Off it, a tap hands the PDF
 * to the share sheet as before.
 */
export function canDrawPdf(): boolean {
  return loadWebView() !== null && viewerHtml() !== null;
}

/**
 * A PDF opened on the phone (3C8, #7300; R4Phones2): every
 * page in a column that scrolls, pinch to zoom, and the page being read,
 * which the bar says (`onPage`). pdf.js draws it in our own page inside the WebView
 * (`scripts/pdf-viewer/page.js`), from the bytes this downloads and hands
 * over; the file is never loaded as a page (`chapter-docs.md` § Two links).
 * The bytes come a piece at a time, as pdf.js asks for them, so the first
 * page shows before a large file is all here (#9236). Leaving stops what is
 * still on its way.
 *
 * The WebView is held to that one page (`lib/own-page.ts`), which has no
 * `<input>`, so the FileProvider clash `lib/webview.ts` names (#6430) is
 * never reached.
 */
export function PdfFile({
  docId,
  url,
  onPage,
  onRetry,
  from,
  type = "pdf",
  since,
  freshUrl,
}: {
  docId: string;
  url: string;
  /** The page being read, and how many there are; null while none is shown. */
  onPage: (at: { page: number; pages: number } | null) => void;
  onRetry: () => void;
  /** Where it was opened, for the record of how that went (`file-opened`). */
  from: FileFrom;
  /** What the member opened, by its extension, when this is an Office file's copy. */
  type?: string;
  /** When it was asked for, where its copy had to be waited for (`useLinkRecord`). */
  since?: () => number | undefined;
  /** A newly signed link, for when `url` stops working. */
  freshUrl: () => Promise<string | null>;
}) {
  // Under the last page, so the bar never covers it.
  const room = useFloatingBarRoom();
  const WebView = loadWebView()?.WebView ?? null;
  const viewer = viewerHtml();
  const [state, dispatch] = useReducer(viewerReducer, VIEWER_LOADING);
  const frame = useRef<WebViewHandle | null>(null);
  const opened = useRef<{
    pieces: PdfPieces;
    first: ReturnType<PdfPieces["first"]>;
    closing: AbortController;
    /** The pieces going over to the page, one after another. */
    sending: Promise<unknown>;
    record: OpeningRecord;
  } | null>(null);
  const latest = useRef({ showing: false, freshUrl });
  useEffect(() => {
    latest.current = { showing: state.status === "shown", freshUrl };
  }, [state.status, freshUrl]);

  // The download starts with the viewer, alongside the page loading. The
  // link is the one the viewer opened with (`useHeldLink`): a newer
  // one minted on refocus doesn't download the file again.
  useEffect(() => {
    const closing = new AbortController();
    const record = recordOpening({
      way: "viewer",
      from,
      type,
      since: since?.(),
    });
    const pieces = pdfPieces({
      key: docId,
      url,
      signal: closing.signal,
      showing: () => latest.current.showing,
      freshUrl: () => latest.current.freshUrl(),
      stuck: () => record.failed("piece"),
      reading: () => phoneMoveTimer.fileRead(),
    });
    opened.current = {
      pieces,
      first: pieces.first(),
      closing,
      sending: Promise.resolve(),
      record,
    };
    return () => {
      record.left();
      closing.abort();
    };
  }, [docId, url, from, type, since]);

  const failure = state.status === "failed" ? state.reason : null;
  useEffect(() => {
    if (state.status === "shown") opened.current?.record.shown();
    if (failure === null) return;
    opened.current?.record.failed(failure);
    // Nothing is left to draw what is still on its way.
    opened.current?.closing.abort();
  }, [state.status, failure]);

  const page = state.status === "shown" ? state.page : null;
  const pages = state.status === "shown" ? state.pages : null;
  useEffect(() => {
    onPage(page !== null && pages !== null ? { page: page, pages } : null);
    return () => onPage(null);
  }, [onPage, page, pages]);

  const html = useMemo(
    () =>
      viewer
        ? themedViewerHtml(viewer, {
            background: color.ground,
            padBottom: room,
          })
        : null,
    [viewer, room],
  );

  if (!WebView || !html) {
    return <FileFailed onRetry={onRetry} />;
  }

  const handOver = async (asked: Promise<PdfPiece | NoPiece>) => {
    const file = opened.current;
    if (!file) return;
    const piece = await asked;
    const { signal } = file.closing;
    if (signal.aborted || piece === "closed") return;
    if (typeof piece === "string") {
      dispatch({ type: "failed", reason: piece });
      return;
    }
    file.record.sized(piece.total);
    const sent = file.sending.then(() =>
      sendBytes(
        piece,
        (script) => frame.current?.injectJavaScript(script),
        () => !signal.aborted,
      ),
    );
    file.sending = sent.catch(() => {
      if (!signal.aborted) dispatch({ type: "failed", reason: "bytes" });
    });
  };

  return (
    <View style={styles.fill}>
      <WebView
        ref={frame}
        {...ownPage(html, VIEWER_BASE_URL)}
        style={styles.frame}
        testID="pdf-viewer"
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        onMessage={(event) => {
          const message = readViewerMessage(event.nativeEvent.data);
          if (!message) return;
          const file = opened.current;
          if (message.type === "ready" && file) void handOver(file.first);
          if (message.type === "range" && file) {
            void handOver(file.pieces.piece(message.begin, message.end));
          }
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
    <View style={styles.failed}>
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
  failed: { paddingTop: size.screenInset },
});
