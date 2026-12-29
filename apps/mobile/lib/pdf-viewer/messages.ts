/**
 * What the PDF viewer page (`scripts/pdf-viewer/page.js`) tells the app, and
 * the state the screen keeps from it (3C8, #7300). Kept pure, so the
 * screen's states are tested without a WebView.
 */
export type ViewerMessage =
  | { type: "ready" }
  /** Bytes the page needs, from `begin` up to `end`, which isn't included. */
  | { type: "range"; begin: number; end: number }
  | { type: "pages"; pages: number }
  | { type: "page"; page: number }
  | { type: "error"; reason: string };

/** One message, or null for anything the page never sends. */
export function readViewerMessage(data: string): ViewerMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  switch (message.type) {
    case "ready":
      return { type: "ready" };
    case "range":
      return wholeAtLeastOne(message.end) &&
        (message.begin === 0 || wholeAtLeastOne(message.begin)) &&
        message.begin < message.end
        ? { type: "range", begin: message.begin, end: message.end }
        : null;
    case "pages":
      return wholeAtLeastOne(message.pages)
        ? { type: "pages", pages: message.pages }
        : null;
    case "page":
      return wholeAtLeastOne(message.page)
        ? { type: "page", page: message.page }
        : null;
    case "error":
      return {
        type: "error",
        reason: typeof message.reason === "string" ? message.reason : "unknown",
      };
    default:
      return null;
  }
}

function wholeAtLeastOne(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

/**
 * Where the file stands: its bytes on their way (`loading`), drawn with its
 * page count and the page in view (`shown`), or `failed`. A file that
 * failed stays failed until the screen starts a new viewer.
 */
export type ViewerState =
  | { status: "loading" }
  | { status: "shown"; pages: number; page: number }
  | { status: "failed"; reason: string };

export const VIEWER_LOADING: ViewerState = { status: "loading" };

export type ViewerEvent =
  | ViewerMessage
  /** The app couldn't get the bytes, or the page's process died. */
  | { type: "failed"; reason: string };

export function viewerReducer(
  state: ViewerState,
  event: ViewerEvent,
): ViewerState {
  if (state.status === "failed") return state;
  switch (event.type) {
    case "ready":
    case "range":
      return state;
    case "pages":
      return { status: "shown", pages: event.pages, page: 1 };
    case "page":
      if (state.status !== "shown") return state;
      return {
        ...state,
        page: Math.min(event.page, state.pages),
      };
    case "error":
    case "failed":
      return { status: "failed", reason: event.reason };
  }
}
