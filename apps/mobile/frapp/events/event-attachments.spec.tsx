import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTACHED,
  ATTACHED_ANSWERS,
  ATTACH_CANDIDATES,
  useAttachedEvent,
} from "@repo/hooks/event-attachments-fixtures";
import type { FrappLink } from "@repo/validation";

/**
 * What is attached to an event (#7924, #7974) on the phone, web's
 * `event-attachments.spec.tsx`: what a member reads, what an editor
 * attaches, uploads, renames and removes, and each row's menu. The rules are
 * `@repo/hooks/event-attachments`' own spec.
 */

const state = vi.hoisted(() => ({
  resolved: new Map(),
  loading: false,
  candidates: [] as never[],
  documentsOn: true,
  links: [] as FrappLink[],
  picksFiles: true,
  pick: vi.fn(),
  upload: vi.fn(),
  requestUrl: vi.fn(),
  confirm: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
  copyAddress: vi.fn(),
  copyPageLink: vi.fn(),
  share: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push }),
}));
vi.mock("@repo/hooks/use-frapp-links", async () =>
  (await import("@repo/hooks/event-attachments-fixtures")).frappLinksMock(
    state,
  ),
);
vi.mock("@repo/hooks/chapter-gates", async (original) => ({
  ...(await original<typeof import("@repo/hooks/chapter-gates")>()),
  useDocumentsOn: () => state.documentsOn,
  useMeetingsOn: () => true,
}));
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (original) => ({
    ...(await original<
      typeof import("../../../../packages/hooks/src/use-frapp-client")
    >()),
    useFrappClient: () => ({}),
    useActiveChapterId: () => "ch-1",
  }),
);
vi.mock("@repo/hooks", async (original) => ({
  ...(await original<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useDocumentDownloadUrl: () => ({ mutateAsync: vi.fn() }),
  useRequestDocumentUploadUrl: () => ({ mutateAsync: state.requestUrl }),
  useConfirmDocumentUpload: () => ({ mutateAsync: state.confirm }),
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => state.picksFiles,
  pickDocumentFile: () => state.pick("files"),
  pickDocumentPhoto: () => state.pick("photos"),
  uploadDocumentPhoto: state.upload,
  DOCUMENT_UPLOAD_FAILED: "Couldn't upload that file. Try again in a moment.",
}));
vi.mock("../resources/file-links", () => ({
  copyAddress: state.copyAddress,
  copyPageLink: state.copyPageLink,
}));
vi.mock("../resources/share-one-sheet", () => ({
  useShareOneSheet: () => state.share,
}));
vi.mock("../resources/resource-details", async () => {
  const { Text } = await import("react-native");
  return {
    FileDetails: ({ id }: { id: string }) => <Text>{`Details of ${id}`}</Text>,
  };
});
vi.mock("../chat/send-in-chat-picker", async () => {
  const { Text } = await import("react-native");
  return {
    SendInChatPicker: ({ card }: { card: () => unknown }) => (
      <Text>{`Send ${JSON.stringify(card())}`}</Text>
    ),
  };
});
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/phone/toast", async (original) => ({
  ...(await original<typeof import("@repo/ui/phone/toast")>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import * as WebBrowser from "expo-web-browser";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { EventAttachments } from "./event-attachments";

const keepLinks = (links: FrappLink[]) => {
  state.links = links;
};

function Page({ links, canEdit }: { links: FrappLink[]; canEdit: boolean }) {
  const event = useAttachedEvent(links, canEdit, keepLinks);
  return <EventAttachments page={event.page} agenda={event.agenda} />;
}

let tree: ReactTestRenderer | undefined;

async function draw(links: FrappLink[] = ATTACHED, canEdit = true) {
  await act(async () => {
    tree = create(
      <QueryClientProvider client={new QueryClient()}>
        <FrappUi>
          <Page links={links} canEdit={canEdit} />
        </FrappUi>
      </QueryClientProvider>,
    );
  });
}

const words = () => screenText(tree!);
const pressables = () =>
  tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
const named = (name: string, role?: string) =>
  pressables().find(
    (node) =>
      node.props.accessibilityLabel === name &&
      (!role || node.props.accessibilityRole === role),
  );
async function press(name: string, role?: string) {
  const node = named(name, role);
  if (!node) throw new Error(`Nothing to press named "${name}"`);
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
}
const menuItems = () =>
  pressables()
    .filter((node) => node.props.accessibilityRole === "menuitem")
    .map((node) => node.props.accessibilityLabel);
async function type(field: string, value: string) {
  const node = tree!.root.findAll(
    (one) =>
      (one.type as unknown) === "TextInput" &&
      one.props.accessibilityLabel === field,
  )[0];
  if (!node) throw new Error(`No field named "${field}"`);
  await act(async () => node.props.onChangeText(value));
}
const SEARCH = "Search or paste a link";
const IMAGE = {
  uri: "file:///room-layout.pdf",
  filename: "room-layout.pdf",
  contentType: "application/pdf",
  byteSize: 3,
};

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  state.documentsOn = true;
  vi.clearAllMocks();
  state.resolved = new Map(ATTACHED_ANSWERS);
  state.loading = false;
  state.candidates = ATTACH_CANDIDATES as never[];
  state.picksFiles = true;
  state.pick.mockResolvedValue({ status: "picked", image: IMAGE });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("what a member sees", () => {
  it("lists each, opening it, and locks a file that isn't theirs", async () => {
    await draw(ATTACHED, false);
    expect(words()).toContain("Attachments");
    expect(named("You don't have access, Document")).toBeUndefined();
    expect(words()).toContain("You don't have access");
    await press("Spring budget, PDF");
    expect(state.push).toHaveBeenCalledWith(
      "/resource-file?id=d1&opened=event",
    );
    // Minutes go by their own screen, which reads them and hands them on.
    await press("Chapter meeting, Minutes · December 13");
    expect(state.push).toHaveBeenCalledWith("/meeting?id=m1");
    await press("Venue options, docs.google.com");
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://docs.google.com/x",
    );
    expect(named("Attach")).toBeUndefined();
    expect(named("More for You don't have access")).toBeUndefined();
  });

  it("draws nothing when nothing is attached", async () => {
    await draw([], false);
    expect(words()).toBe("");
  });
});

describe("a row's menu", () => {
  it("holds what a file's does, Remove last, and does each", async () => {
    await draw();
    await press("More for Spring budget");
    expect(menuItems()).toEqual([
      "Save or share",
      "Send in chat",
      "Copy link",
      "Details",
      "Remove",
    ]);
    await press("Save or share");
    expect(state.share.mock.calls[0]![0]).toBe("d1");
    await press("More for Spring budget");
    await press("Copy link");
    expect(state.copyPageLink).toHaveBeenCalledWith("/documents?document=d1");
    await press("More for Spring budget");
    await press("Details");
    expect(words()).toContain("Details of d1");
    await press("More for Spring budget");
    await press("Send in chat");
    expect(words()).toMatch(/Send .*Spring budget.*Finance/);
  });

  it("removes one, with Undo putting it back where it was", async () => {
    await draw();
    await press("More for Chapter meeting");
    expect(menuItems()).toEqual(["Copy link", "Remove"]);
    await press("Remove");
    expect(state.links.map((link) => link.id)).toEqual(["l1", "l3", "l4"]);
    const { line, action } = state.toast.mock.calls[0]![0];
    expect([line, action.label]).toEqual(["Removed Chapter meeting", "Undo"]);
    await act(async () => action.onAction());
    expect(state.links).toEqual(ATTACHED);
  });

  it("copies a web link's own address, and renames it", async () => {
    await draw();
    await press("More for Venue options");
    await press("Copy link");
    expect(state.copyAddress).toHaveBeenCalledWith("https://docs.google.com/x");
    await press("More for Venue options");
    await press("Rename");
    await type("Name", "Formal venues");
    await press("Save");
    expect(state.links[2]).toMatchObject({ title: "Formal venues" });
  });
});

describe("Attach", () => {
  it("offers a file, a photo and what is recent, and attaches on a tap", async () => {
    await draw([]);
    await press("Attach");
    expect(named("Upload a file")).toBeDefined();
    expect(named("Photo")).toBeDefined();
    expect(words()).toContain("Recent");
    await press("Fall budget, Finance · added September 4");
    expect(state.links).toMatchObject([
      { kind: "document", document_id: "d9" },
    ]);
    // Closed, and named at once from where it was picked.
    expect(words()).not.toContain("Recent");
    expect(words()).toContain("Fall budget");
  });

  it("offers Photo alone on a build without the file picker", async () => {
    state.picksFiles = false;
    await draw([]);
    await press("Attach");
    expect(named("Upload a file")).toBeUndefined();
    expect(named("Photo")).toBeDefined();
  });

  it("takes no file or photo in a chapter without Documents", async () => {
    state.documentsOn = false;
    await draw([]);
    await press("Attach");
    expect(named("Upload a file")).toBeUndefined();
    expect(named("Photo")).toBeUndefined();
    expect(words()).toContain("Recent");
  });

  it("finds by name, with nothing else to press", async () => {
    await draw([]);
    await press("Attach");
    await type(SEARCH, "formal");
    expect(named("Spring formal, February 20, 2027")).toBeDefined();
    expect(named("Photo")).toBeUndefined();
    await type(SEARCH, "zzz");
    expect(words()).toContain("Nothing here matches.");
  });

  it("takes a pasted address under a name", async () => {
    await draw([]);
    await press("Attach");
    await type(SEARCH, "https://coachbus.com/quote");
    expect(words()).toContain("coachbus.com");
    await type("Name", "Bus quote");
    const attach = pressables().filter(
      (node) => node.props.accessibilityLabel === "Attach",
    );
    await act(async () => attach.at(-1)!.props.onPress({}));
    expect(state.links).toMatchObject([
      { kind: "link", url: "https://coachbus.com/quote", title: "Bus quote" },
    ]);
  });

  it("is greyed at the most an event holds", async () => {
    await draw(
      Array.from({ length: 10 }, (_, at) => ({
        id: `w${at}`,
        kind: "link" as const,
        url: `https://a.com/${at}`,
        title: `Link ${at}`,
      })),
    );
    expect(named("Attach")!.props.disabled).toBe(true);
  });
});

describe("a file from this phone", () => {
  const upload = async () => {
    await draw([]);
    await press("Attach");
    await press("Upload a file");
  };

  it("goes up as the event's own file, then is attached", async () => {
    let land = () => {};
    state.confirm.mockResolvedValue({ id: "d7" });
    state.upload.mockImplementation(async (_image, _draft, wire) => {
      await wire.requestUploadUrl({ filename: "room-layout.pdf" });
      await new Promise<void>((resolve) => {
        land = resolve;
      });
      await wire.confirm({ storage_path: "p", title: "Room layout" });
      return { status: "uploaded", title: "Room layout" };
    });
    await upload();
    expect(state.pick).toHaveBeenCalledWith("files");
    expect(words()).toContain("Room layout");
    expect(words()).toContain("Uploading");
    await act(async () => land());
    expect(state.requestUrl.mock.calls[0]![0].event_id).toBe("e1");
    expect(state.confirm.mock.calls[0]![0].event_id).toBe("e1");
    expect(state.links).toMatchObject([
      { kind: "document", document_id: "d7" },
    ]);
    expect(words()).not.toContain("Uploading");
  });

  it("says a failure with no reason once, on its row", async () => {
    state.upload.mockResolvedValueOnce({
      status: "refused",
      reason: "Couldn't upload that file. Try again in a moment.",
      final: false,
      sent: { image: IMAGE, uploaded: {} },
    });
    await upload();
    expect(words()).toContain("Didn't upload");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("offers Try again, sending the bytes that already went up only once", async () => {
    const sent = { image: IMAGE, uploaded: {} };
    state.upload.mockResolvedValueOnce({
      status: "refused",
      reason: "Couldn't upload that file.",
      final: false,
      sent,
    });
    await upload();
    expect(words()).toContain("Didn't upload");
    expect(state.toast.mock.calls[0]![0].line).toBe(
      "Couldn't upload that file.",
    );
    state.confirm.mockResolvedValue({ id: "d7" });
    state.upload.mockImplementationOnce(async (_image, _draft, wire) => {
      await wire.confirm({});
      return { status: "uploaded", title: "Room layout" };
    });
    await press("Try again");
    expect(state.upload.mock.calls[1]![3]).toBe(sent);
    expect(state.links).toHaveLength(1);
  });

  it("names a file that is too large, and sends nothing", async () => {
    state.pick.mockResolvedValue({
      status: "refused",
      reason: "Documents can be up to 25 MB.",
      file: { name: "retreat.pdf", problem: "size" },
    });
    await upload();
    expect(state.toast.mock.calls[0]![0].line).toBe(
      "retreat.pdf is over 25 MB",
    );
    expect(state.upload).not.toHaveBeenCalled();
  });
});
