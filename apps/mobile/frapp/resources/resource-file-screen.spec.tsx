import { forwardRef, useImperativeHandle } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResourcesData } from "@repo/hooks";
import type { PdfPiecesOptions } from "@/lib/pdf-viewer/read-file";

const state = vi.hoisted(() => ({
  data: null as unknown,
  document: {
    data: undefined as unknown,
    isError: false,
    error: null as unknown,
  },
  refetch: vi.fn(async () => ({}) as { data?: unknown }),
  link: vi.fn(async () => {}),
  inject: vi.fn(),
  html: null as string | null,
  /** What each piece asked for comes back as. */
  piece: vi.fn(),
  opened: [] as PdfPiecesOptions[],
  documentOptions: [] as unknown[],
  props: null as Record<string, unknown> | null,
  preview: undefined as { state: string; url: string | null } | undefined,
  rereadPreview: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// What the facts say is `@repo/hooks/file-facts`' own spec.
vi.mock("@repo/hooks/file-facts", () => ({
  useFileFacts: () => ({
    facts: [
      { label: "Event", value: "Chapter meeting", eventId: "e1" },
      { label: "Added by", value: "Morgan Ellis", eventId: null },
    ],
    readers: [
      { key: "r1", name: "Active Member", look: null },
      { key: "u1", name: "Alex Rivera", look: { src: null, tint: null } },
    ],
  }),
}));
vi.mock("@/lib/more/document-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/document-file")>()),
  shareDocumentFile: vi.fn(async () => true),
}));
vi.mock("@/lib/pdf-viewer/viewer-html", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pdf-viewer/viewer-html")>()),
  viewerHtml: () => state.html,
}));
vi.mock("@/lib/pdf-viewer/read-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pdf-viewer/read-file")>()),
  pdfPieces: vi.fn((options: PdfPiecesOptions) => {
    state.opened.push(options);
    return {
      first: async () => state.piece(0),
      piece: async (begin: number) => state.piece(begin),
    };
  }),
}));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
  useDocument: (_id: string, options?: unknown) => {
    state.documentOptions.push(options);
    return {
      ...state.document,
      isFetching: false,
      refetch: state.refetch,
    };
  },
}));
vi.mock("@/lib/settings/sign-in-link", () => ({
  useSignInMethodLinking: () => ({ link: state.link, busy: null }),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const mutation = () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => ({ downloadUrl: "https://signed/forced" })),
    isPending: false,
  });
  return {
    ...(await importOriginal<typeof import("@repo/hooks")>()),
    useChapterAccent: () => null,
    useResourcesData: () => state.data,
    useMinutesMeetings: () => ({
      meetings: [],
      byId: new Map([
        [
          "meeting-1",
          { id: "meeting-1", event_id: "event-1", status: "posted" },
        ],
      ]),
      settled: true,
      refetch: () => {},
    }),
    useDocumentDownloadUrl: mutation,
    useSetDocumentPin: mutation,
    useSetDocumentStar: mutation,
    useDocumentStars: () => ({ data: undefined }),
    useUpdateDocument: mutation,
    useUpdateDocumentFolder: mutation,
    useDeleteDocument: mutation,
    useDeleteDocumentFolder: mutation,
    useRequestDocumentVersionUploadUrl: mutation,
    useReplaceDocumentFile: mutation,
    useMoveDocuments: mutation,
    useCreateDocumentFolder: mutation,
  };
});

import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  houseFileRow,
  namedFolderRow,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { shareDocumentFile } from "@/lib/more/document-file";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { VIEWER_BASE_URL } from "@/lib/pdf-viewer/viewer-html";
import { setWebViewLoaderForTests, type WebViewProps } from "@/lib/webview";
import { ResourceFileScreen } from "@/frapp/resources/resource-file-screen";
import { phoneMoveTimer } from "@/frapp/ui/content-ready";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const FakeWebView = forwardRef<
  { injectJavaScript: (s: string) => void },
  WebViewProps
>(function FakeWebView(props, ref) {
  state.props = props as unknown as Record<string, unknown>;
  useImperativeHandle(ref, () => ({ injectJavaScript: state.inject }));
  return null;
});

const DOCS = [
  houseFileRow("bylaws", "Chapter bylaws"),
  houseFileRow("photo", "Formal photo", {
    content_type: "image/jpeg",
    storage_path: "chapter-1/photo.jpg",
  }),
  houseFileRow("budget", "Rush budget", {
    content_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    storage_path: "chapter-1/budget.xlsx",
    drive_file_id: "drive-1",
    drive_url: "https://docs.google.com/spreadsheets/d/drive-1",
  }),
  houseFileRow("notes", "Rush notes", {
    content_type: "text/plain",
    storage_path: "chapter-1/notes.txt",
  }),
  houseFileRow("minutes", "Committee meeting", {
    meeting_id: "meeting-1",
    content_type: null,
    storage_path: null,
  }),
];

function resources(over: Partial<ResourcesData> = {}): ResourcesData {
  return resourcesDataFixture({
    folders: [namedFolderRow("House")],
    documents: DOCS,
    tiers: [],
    over: { error: undefined, ...over },
  });
}

/** A file opened on the phone (3C8, #7300; R4Phones2). */
describe("the phone's file viewer", () => {
  let tree: ReactTestRenderer | undefined;
  const onBack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    state.data = resources();
    state.document = {
      data: { downloadUrl: "https://signed/inline" },
      isError: false,
      error: null,
    };
    state.html = "<html>/*FRAPP_THEME*/</html>";
    state.piece.mockImplementation((begin: number) => ({
      begin,
      total: 3 * 1024 * 1024,
      base64: "JVBERi0xLjQ=",
    }));
    state.opened = [];
    state.props = null;
    state.documentOptions = [];
    state.preview = undefined;
    setWebViewLoaderForTests(() => ({ WebView: FakeWebView }));
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    setWebViewLoaderForTests(null);
  });

  const screen = (id: string) => (
    <FrappUi>
      <ResourceFileScreen id={id} from="find" onBack={onBack} />
    </FrappUi>
  );
  const draw = async (id: string) => {
    await act(async () => {
      tree = create(screen(id));
    });
    return tree!;
  };
  /** Draws it again, as the app does when what it reads has changed. */
  const redraw = (id: string) => act(async () => tree!.update(screen(id)));
  const named = (start: string) =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) =>
        (node.props.accessibilityLabel as string | undefined)?.startsWith(
          start,
        ),
      );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const say = async (message: unknown) => {
    const onMessage = state.props!.onMessage as (event: {
      nativeEvent: { data: string };
    }) => void;
    await act(async () =>
      onMessage({ nativeEvent: { data: JSON.stringify(message) } }),
    );
  };

  const scripts = () => state.inject.mock.calls.map(([script]) => script);
  /** How each opening was recorded to have gone. */
  const openings = () =>
    vi
      .mocked(captureUiEvent)
      .mock.calls.filter(([event]) => event === "file-opened")
      .map(([, facts]) => facts);

  it("draws a PDF in the viewer page, handing it each piece it asks for", async () => {
    await draw("bylaws");
    expect(screenText(tree!)).toContain("Chapter bylaws");
    expect(state.opened).toMatchObject([
      { key: "bylaws", url: "https://signed/inline" },
    ]);
    const source = state.props!.source as { html: string; baseUrl: string };
    expect(source.baseUrl).toBe(VIEWER_BASE_URL);
    expect(source.html).toContain("--page-bg:#0b0a0d");
    expect(source.html).not.toContain("signed");
    expect(state.props!.allowFileAccess).toBe(false);
    expect(state.props!.allowFileAccessFromFileURLs).toBe(false);
    expect(state.props!.allowUniversalAccessFromFileURLs).toBe(false);
    expect(state.props!.javaScriptCanOpenWindowsAutomatically).toBe(false);
    expect(state.props!.incognito).toBe(true);
    expect(state.props!.setSupportMultipleWindows).toBe(false);
    expect(state.inject).not.toHaveBeenCalled();

    await say({ type: "ready" });
    // A piece's parts go one at a time, a pause between each.
    await vi.waitFor(() =>
      expect(scripts()).toEqual([
        'window.frappPdf.chunk(0,"JVBERi0xLjQ=");true;',
        "window.frappPdf.end(0,3145728);true;",
      ]),
    );
    state.inject.mockClear();
    await say({ type: "range", begin: 1048576, end: 1310720 });
    await vi.waitFor(() =>
      expect(scripts()).toEqual([
        'window.frappPdf.chunk(1048576,"JVBERi0xLjQ=");true;',
        "window.frappPdf.end(1048576,3145728);true;",
      ]),
    );
    expect(state.opened[0]!.showing()).toBe(false);
    await say({ type: "pages", pages: 40 });
    expect(state.opened[0]!.showing()).toBe(true);
    expect(screenText(tree!)).toContain("Page 1 of 40");
    await say({ type: "page", page: 12 });
    expect(screenText(tree!)).toContain("Page 12 of 40");
    expect(openings()).toMatchObject([
      {
        way: "viewer",
        from: "find",
        type: "pdf",
        outcome: "shown",
        mb: 3,
      },
    ]);
  });

  it("has its downloads counted by the stall alarm", async () => {
    const fileRead = vi.spyOn(phoneMoveTimer, "fileRead");
    await draw("bylaws");
    state.opened[0]!.reading!();
    expect(fileRead).toHaveBeenCalledTimes(1);
    fileRead.mockRestore();
  });

  it("records a file the member left before its link came", async () => {
    state.document = { ...state.document, data: undefined };
    await draw("bylaws");
    expect(state.opened).toEqual([]);
    act(() => tree!.unmount());
    expect(openings()).toMatchObject([
      { way: "viewer", from: "find", type: "pdf", outcome: "left" },
    ]);
  });

  it("records a link that couldn't be had, each time it is asked for", async () => {
    const coming = { data: undefined, isError: false, error: null };
    const failed = { ...coming, isError: true, error: new Error("offline") };
    state.document = failed;
    await draw("photo");
    for (const next of [coming, failed, coming]) {
      state.document = next;
      await redraw("photo");
    }
    act(() => tree!.unmount());
    expect(openings()).toMatchObject([
      { type: "jpg", outcome: "failed", code: "link" },
      { type: "jpg", outcome: "failed", code: "link" },
      { type: "jpg", outcome: "left" },
    ]);
  });

  it("stops the download when the member leaves, and records that they did", async () => {
    await draw("bylaws");
    await say({ type: "ready" });
    const { signal } = state.opened[0]!;
    expect(signal.aborted).toBe(false);
    act(() => tree!.unmount());
    expect(signal.aborted).toBe(true);
    expect(openings()).toMatchObject([{ way: "viewer", outcome: "left" }]);
  });

  it("gets a fresh link for a piece that stopped coming, without starting over", async () => {
    state.refetch.mockResolvedValueOnce({
      data: { downloadUrl: "https://signed/fresh" },
    });
    await draw("bylaws");
    await expect(state.opened[0]!.freshUrl!()).resolves.toBe(
      "https://signed/fresh",
    );
    expect(state.opened).toHaveLength(1);
  });

  it("records a file whose rest stopped coming while it was being read", async () => {
    await draw("bylaws");
    await say({ type: "pages", pages: 40 });
    act(() => state.opened[0]!.stuck!());
    expect(openings()).toMatchObject([
      { outcome: "shown" },
      { outcome: "lost", code: "piece" },
    ]);
    // What has come stays to be read.
    expect(screenText(tree!)).toContain("Page 1 of 40");
  });

  it("says the file didn't load when the page can't draw it, and tries again with fresh links", async () => {
    await draw("bylaws");
    await say({ type: "error", reason: "InvalidPDFException" });
    expect(screenText(tree!)).toContain("The file didn't load");
    expect(state.opened[0]!.signal.aborted).toBe(true);
    state.document = {
      ...state.document,
      data: { downloadUrl: "https://signed/fresh" },
    };
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
    // A new viewer, on the fresh link, starting over.
    expect(state.opened.at(-1)).toMatchObject({
      key: "bylaws",
      url: "https://signed/fresh",
    });
    expect(screenText(tree!)).not.toContain("The file didn't load");
    expect(openings()).toMatchObject([
      { outcome: "failed", code: "InvalidPDFException" },
    ]);
  });

  it("keeps the link it opened with when a newer one arrives, so it doesn't download again", async () => {
    await draw("bylaws");
    state.document = {
      ...state.document,
      data: { downloadUrl: "https://signed/refocus" },
    };
    await redraw("bylaws");
    expect(state.opened).toHaveLength(1);
  });

  it("says a file too large to draw here is, with no Try again", async () => {
    state.piece.mockReturnValue("too-large");
    await draw("bylaws");
    await say({ type: "ready" });
    expect(screenText(tree!)).toContain(
      "This file is too large to preview here",
    );
    expect(named("Try again")).toBeUndefined();
    expect(state.inject).not.toHaveBeenCalled();
  });

  it("gives a PDF recorded past the cap the card, without asking for its link", async () => {
    state.data = resources();
    const big = (state.data as ResourcesData).index!.documents.find(
      (d) => d.id === "bylaws",
    )!;
    big.byte_size = 60 * 1024 * 1024;
    await draw("bylaws");
    expect(state.props).toBeNull();
    expect(screenText(tree!)).toContain("PDFs can't be previewed");
    expect(state.documentOptions.at(-1)).toEqual({ enabled: false });
    big.byte_size = 1024;
  });

  it("says so when the download fails", async () => {
    state.piece.mockReturnValue("download");
    await draw("bylaws");
    await say({ type: "ready" });
    expect(screenText(tree!)).toContain("The file didn't load");
    expect(state.inject).not.toHaveBeenCalled();
  });

  it("gives a PDF the card on a build without the WebView", async () => {
    setWebViewLoaderForTests(() => null);
    await draw("bylaws");
    expect(state.props).toBeNull();
    expect(screenText(tree!)).toContain("PDFs can't be previewed");
    await press("Save or share");
    expect(shareDocumentFile).toHaveBeenCalled();
  });

  it("draws a photo natively, never in the WebView", async () => {
    await draw("photo");
    expect(state.props).toBeNull();
    const image = tree!.root.findAllByType("ExpoImage" as never)[0];
    expect(image?.props.source).toEqual({ uri: "https://signed/inline" });
    await act(async () =>
      image!.props.onLoad({ source: { width: 800, height: 600 } }),
    );
    expect(openings()).toMatchObject([
      { way: "viewer", from: "find", type: "jpg", outcome: "shown" },
    ]);
    // A new version changes its row, not the photo being looked at.
    state.data = resourcesDataFixture({
      folders: [namedFolderRow("House")],
      documents: DOCS.map((row) =>
        row.id === "photo" ? { ...row, byte_size: 900_000 } : row,
      ),
      tiers: [],
      over: { error: undefined },
    });
    await redraw("photo");
    act(() => tree!.unmount());
    expect(openings()).toHaveLength(1);
  });

  it("says a photo didn't load, with Try again", async () => {
    await draw("photo");
    const image = tree!.root.findAllByType("ExpoImage" as never)[0]!;
    await act(async () => image.props.onError());
    expect(screenText(tree!)).toContain("The file didn't load");
    expect(openings()).toMatchObject([
      { type: "jpg", outcome: "failed", code: "load" },
    ]);
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
    expect(tree!.root.findAllByType("ExpoImage" as never)).toHaveLength(1);
  });

  it("draws an Office file from its PDF copy, once that is made", async () => {
    state.preview = { state: "converting", url: null };
    await draw("budget");
    expect(state.opened).toEqual([]);
    expect(screenText(tree!)).not.toContain("can't be previewed");
    // The bar is the same before and after, so nothing moves under the thumb.
    const bar = () =>
      ["Open in Google Drive", "Save or share"].map(
        (name) => named(name)?.props.accessibilityLabel,
      );
    const before = bar();
    expect(before).toEqual(["Open in Google Drive", "Save or share"]);
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 4_000);

    state.preview = { state: "ready", url: "https://signed/copy" };
    await redraw("budget");
    expect(state.opened).toMatchObject([
      { key: "budget", url: "https://signed/copy" },
    ]);
    await say({ type: "ready" });
    await say({ type: "pages", pages: 2 });
    expect(screenText(tree!)).toContain("Page 1 of 2");
    expect(bar()).toEqual(before);
    expect(openings()).toMatchObject([{ type: "xlsx", outcome: "shown" }]);
    expect(openings()[0]!.ms).toBeGreaterThanOrEqual(4_000);
    now.mockRestore();
    expect(state.documentOptions.at(-1)).toEqual({ enabled: false });
  });

  it("draws a new version of an open file, not the one it replaced", async () => {
    state.preview = { state: "ready", url: "https://signed/copy" };
    await draw("budget");
    state.preview = { state: "converting", url: null };
    await redraw("budget");
    expect(state.opened[0]!.signal.aborted).toBe(true);
    state.preview = { state: "ready", url: "https://signed/new-copy" };
    await redraw("budget");
    expect(state.opened.at(-1)).toMatchObject({
      url: "https://signed/new-copy",
    });
  });

  it("says an Office file didn't load when its copy couldn't be made, with Try again", async () => {
    state.preview = { state: "failed", url: null };
    state.rereadPreview.mockImplementation(() => {
      state.preview = { state: "ready", url: "https://signed/copy" };
    });
    await draw("budget");
    expect(screenText(tree!)).toContain("The file didn't load");
    await press("Try again");
    expect(state.opened).toMatchObject([{ url: "https://signed/copy" }]);
    expect(openings()).toMatchObject([{ type: "xlsx", code: "link" }]);
  });

  it("offers Open in Google Drive first on a Drive copy it can't preview", async () => {
    await draw("budget");
    expect(openings()).toMatchObject([{ type: "xlsx", code: "no-copy" }]);
    const text = screenText(tree!);
    expect(text).toContain("can't be previewed");
    expect(text).toContain(", from Google Drive");
    expect(named("Save or share")).toBeDefined();
    await press("Open in Google Drive");
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://docs.google.com/spreadsheets/d/drive-1",
    );
  });

  it("asks a member with no Google account to link one before Drive (#6598)", async () => {
    state.data = resources({ linkGoogle: true });
    await draw("budget");
    await press("Open in Google Drive");
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(
      "Link a Google account to open this in Drive",
    );
    await press("Link Google");
    expect(state.link).toHaveBeenCalledWith("google");
    expect(screenText(tree!)).not.toContain("Link a Google account");
  });

  it("asks for no link for a file it doesn't draw", async () => {
    await draw("notes");
    expect(screenText(tree!)).toContain("Text files can't be previewed");
    expect(state.opened).toEqual([]);
    expect(state.documentOptions.at(-1)).toEqual({ enabled: false });
  });

  it("says under its name what it is and where, and in Details who can see it (#7974)", async () => {
    await draw("bylaws");
    expect(screenText(tree!)).toContain("PDF in House");
    await press("More for Chapter bylaws");
    await press("Details");
    const text = screenText(tree!);
    expect(text).toContain("Morgan Ellis");
    expect(text).toContain("Permissions");
    expect(text).toContain("Active Member");
    expect(text).toContain("Alex Rivera");
    await press("Chapter meeting");
    expect(router.push).toHaveBeenCalledWith("/event?id=e1");
    expect(screenText(tree!)).not.toContain("Permissions");
  });

  it("goes back to the file's folder", async () => {
    await draw("bylaws");
    await press("Back to House");
    expect(onBack).toHaveBeenCalled();
  });

  it("opens minutes on their meeting", async () => {
    await draw("minutes");
    // Where Resources' rows open them: the meeting's screen.
    expect(router.replace).toHaveBeenCalledWith("/event?id=event-1");
  });

  it("says a file isn't there", async () => {
    await draw("gone");
    expect(screenText(tree!)).toContain(
      "This file isn't here, or you can't see it",
    );
  });
});
