import { forwardRef, useImperativeHandle } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResourcesData } from "@repo/hooks";

const state = vi.hoisted(() => ({
  data: null as unknown,
  document: { data: undefined as unknown, isError: false, error: null as unknown },
  refetch: vi.fn(async () => ({})),
  inject: vi.fn(),
  html: null as string | null,
  base64: "JVBERi0xLjQ=" as string | null,
  documentOptions: [] as unknown[],
  props: null as Record<string, unknown> | null,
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
vi.mock("@/lib/more/document-file", () => ({
  shareDocumentFile: vi.fn(async () => true),
}));
vi.mock("@/lib/pdf-viewer/viewer-html", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pdf-viewer/viewer-html")>()),
  viewerHtml: () => state.html,
}));
vi.mock("@/lib/pdf-viewer/read-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pdf-viewer/read-file")>()),
  readPdfBase64: vi.fn(async () => state.base64),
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
      ["meeting-1", { id: "meeting-1", event_id: "event-1", status: "posted" }],
    ]),
    settled: true,
    refetch: () => {},
  }),
  useDocument: (_id: string, options?: unknown) => {
    state.documentOptions.push(options);
    return {
    ...state.document,
    isFetching: false,
    refetch: state.refetch,
    };
  },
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
  useDocumentFolders: () => ({ refetch: vi.fn(async () => ({ data: undefined })) }),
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
import { readPdfBase64 } from "@/lib/pdf-viewer/read-file";
import { VIEWER_BASE_URL } from "@/lib/pdf-viewer/viewer-html";
import { setWebViewLoaderForTests, type WebViewProps } from "@/lib/webview";
import { ResourceFileScreen } from "@/frapp/resources/resource-file-screen";
import { stayOnViewer } from "@/frapp/resources/pdf-file";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const FakeWebView = forwardRef<{ injectJavaScript: (s: string) => void }, WebViewProps>(
  function FakeWebView(props, ref) {
    state.props = props as unknown as Record<string, unknown>;
    useImperativeHandle(ref, () => ({ injectJavaScript: state.inject }));
    return null;
  },
);

const DOCS = [
  houseFileRow("bylaws", "Chapter bylaws"),
  houseFileRow("photo", "Formal photo", {
    content_type: "image/jpeg",
    storage_path: "chapter-1/photo.jpg",
  }),
  houseFileRow("budget", "Rush budget", {
    content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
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
    state.base64 = "JVBERi0xLjQ=";
    state.props = null;
    state.documentOptions = [];
    setWebViewLoaderForTests(() => ({ WebView: FakeWebView }));
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    setWebViewLoaderForTests(null);
  });

  const draw = async (id: string) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourceFileScreen id={id} onBack={onBack} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const named = (start: string) =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) =>
        (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
      );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () => node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }));
  };
  const say = async (message: unknown) => {
    const onMessage = state.props!.onMessage as (event: {
      nativeEvent: { data: string };
    }) => void;
    await act(async () => onMessage({ nativeEvent: { data: JSON.stringify(message) } }));
  };

  it("draws a PDF in the viewer page, handing it the bytes once it is ready", async () => {
    await draw("bylaws");
    expect(screenText(tree!)).toContain("Chapter bylaws");
    expect(readPdfBase64).toHaveBeenCalledWith({
      key: "bylaws",
      url: "https://signed/inline",
    });
    const source = state.props!.source as { html: string; baseUrl: string };
    expect(source.baseUrl).toBe(VIEWER_BASE_URL);
    expect(source.html).toContain("--page-bg:#0b0a0d");
    expect(source.html).not.toContain("signed");
    expect(state.props!.allowFileAccess).toBe(false);
    expect(state.props!.allowFileAccessFromFileURLs).toBe(false);
    expect(state.props!.allowUniversalAccessFromFileURLs).toBe(false);
    expect(state.props!.javaScriptCanOpenWindowsAutomatically).toBe(false);
    expect(state.props!.incognito).toBe(true);
    // The library sends anything off its whitelist to the OS before asking
    // the app, so the whitelist is open and `stayOnViewer` is the one gate.
    expect(state.props!.originWhitelist).toEqual(["*"]);
    expect(state.props!.onShouldStartLoadWithRequest).toBe(stayOnViewer);
    expect(state.props!.setSupportMultipleWindows).toBe(false);
    expect(state.inject).not.toHaveBeenCalled();

    await say({ type: "ready" });
    // The pieces go one at a time, a pause between each.
    await vi.waitFor(() =>
      expect(state.inject.mock.calls.map(([script]) => script)).toEqual([
        'window.frappPdf.chunk("JVBERi0xLjQ=");true;',
        "window.frappPdf.end();true;",
      ]),
    );
    await say({ type: "pages", pages: 40 });
    expect(screenText(tree!)).toContain("Page 1 of 40");
    await say({ type: "page", page: 12 });
    expect(screenText(tree!)).toContain("Page 12 of 40");
  });

  it("keeps the frame on its own page: every navigation is refused", () => {
    expect(stayOnViewer({ url: VIEWER_BASE_URL })).toBe(true);
    expect(stayOnViewer({ url: "about:blank" })).toBe(true);
    expect(stayOnViewer({ url: "https://signed/inline" })).toBe(false);
    expect(stayOnViewer({ url: `${VIEWER_BASE_URL}other` })).toBe(false);
    expect(stayOnViewer({ url: "file:///cache/documents/x.pdf" })).toBe(false);
  });

  it("says the file didn't load when the page can't draw it, and tries again with fresh links", async () => {
    await draw("bylaws");
    await say({ type: "error", reason: "InvalidPDFException" });
    expect(screenText(tree!)).toContain("The file didn't load");
    state.document = { ...state.document, data: { downloadUrl: "https://signed/fresh" } };
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
    // A new viewer, on the fresh link, starting over.
    expect(readPdfBase64).toHaveBeenLastCalledWith({
      key: "bylaws",
      url: "https://signed/fresh",
    });
    expect(screenText(tree!)).not.toContain("The file didn't load");
  });

  it("keeps the link it opened with when a newer one arrives, so it doesn't download again", async () => {
    await draw("bylaws");
    state.document = { ...state.document, data: { downloadUrl: "https://signed/refocus" } };
    await act(async () => {
      tree!.update(
        <FrappUi>
          <ResourceFileScreen id="bylaws" onBack={onBack} />
        </FrappUi>,
      );
    });
    expect(readPdfBase64).toHaveBeenCalledTimes(1);
  });

  it("says a file too large to draw here is, with no Try again", async () => {
    state.base64 = "too-large";
    await draw("bylaws");
    await say({ type: "ready" });
    expect(screenText(tree!)).toContain("This file is too large to preview here");
    expect(named("Try again")).toBeUndefined();
    expect(state.inject).not.toHaveBeenCalled();
  });

  it("gives a PDF recorded past the cap the card, without asking for its link", async () => {
    state.data = resources();
    const big = (state.data as ResourcesData).index!.documents.find((d) => d.id === "bylaws")!;
    big.byte_size = 60 * 1024 * 1024;
    await draw("bylaws");
    expect(state.props).toBeNull();
    expect(screenText(tree!)).toContain("PDFs can't be previewed yet");
    expect(state.documentOptions.at(-1)).toEqual({ enabled: false });
    big.byte_size = 1024;
  });

  it("says so when the download fails", async () => {
    state.base64 = null;
    await draw("bylaws");
    await say({ type: "ready" });
    expect(screenText(tree!)).toContain("The file didn't load");
    expect(state.inject).not.toHaveBeenCalled();
  });

  it("gives a PDF the card on a build without the WebView", async () => {
    setWebViewLoaderForTests(() => null);
    await draw("bylaws");
    expect(state.props).toBeNull();
    expect(screenText(tree!)).toContain("PDFs can't be previewed yet");
    await press("Save or share");
    expect(shareDocumentFile).toHaveBeenCalled();
  });

  it("draws a photo natively, never in the WebView", async () => {
    await draw("photo");
    expect(state.props).toBeNull();
    const image = tree!.root.findAllByType("ExpoImage" as never)[0];
    expect(image?.props.source).toEqual({ uri: "https://signed/inline" });
  });

  it("says a photo didn't load, with Try again", async () => {
    await draw("photo");
    const image = tree!.root.findAllByType("ExpoImage" as never)[0]!;
    await act(async () => image.props.onError());
    expect(screenText(tree!)).toContain("The file didn't load");
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
    expect(tree!.root.findAllByType("ExpoImage" as never)).toHaveLength(1);
  });

  it("offers Open in Google Drive first on a Drive copy it can't preview", async () => {
    await draw("budget");
    const text = screenText(tree!);
    expect(text).toContain("can't be previewed yet");
    // The Drive mark after the name, read as words.
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "From Google Drive",
      ).length,
    ).toBeGreaterThan(0);
    await press("Open in Google Drive");
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://docs.google.com/spreadsheets/d/drive-1",
    );
  });

  it("asks for no link for a file it doesn't draw", async () => {
    await draw("notes");
    expect(screenText(tree!)).toContain("Text files can't be previewed yet");
    expect(readPdfBase64).not.toHaveBeenCalled();
    expect(state.documentOptions.at(-1)).toEqual({ enabled: false });
  });

  it("says from its name where it is and who can see it, so More has no Details (#7974)", async () => {
    await draw("bylaws");
    await press("More for Chapter bylaws");
    expect(named("Save or share")).toBeDefined();
    expect(named("Details")!.props.accessibilityRole).toBe("button");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "menuitem" &&
          node.props.accessibilityLabel === "Details",
      ),
    ).toEqual([]);
    await press("Close");
    await press("Details");
    const text = screenText(tree!);
    expect(text).toContain("Morgan Ellis");
    expect(text).toContain("Who can see");
    expect(text).toContain("Active Member");
    expect(text).toContain("Alex Rivera");
    await press("Chapter meeting");
    expect(router.push).toHaveBeenCalledWith("/event?id=e1");
    expect(screenText(tree!)).not.toContain("Who can see");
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
    expect(screenText(tree!)).toContain("This file isn't here, or you can't see it");
  });
});
