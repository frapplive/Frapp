import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { formatDayTime, formatMessageTime } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import { describe, expect, it, vi } from "vitest";

vi.mock("@repo/ui/phone/photo-viewer", async () => {
  const { createElement } = await import("react");
  return {
    PhotoViewer: (props: object) => createElement("PhotoViewer", props),
  };
});
vi.mock("../ui/copy-image", () => ({ useCopyImage: () => null }));
vi.mock("../ui/photo-save", () => ({
  usePhotoSaver: () => ({}),
  savePhotoAction: () => null,
}));
vi.mock("@/lib/share-remote-file", () => ({
  safeFileStem: (name: string) => name,
  shareRemoteFile: vi.fn(),
}));

import { MessagePhotoViewer } from "./photo-viewer";

const SENT = "2026-11-06T18:40:00.000Z";
const photo = (id: string) =>
  ({
    id,
    filename: `${id}.jpg`,
    content_type: "image/jpeg",
    download_url: `https://files.test/${id}`,
    preview_url: null,
  }) as unknown as MessageAttachment;

function metaFor(ids: string[]) {
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(
      <MessagePhotoViewer
        photos={ids.map(photo)}
        openId={ids[0]!}
        onShow={() => {}}
        onClose={() => {}}
        sender="Tess Vaughn"
        sentAt={SENT}
      />,
    );
  });
  return tree!.root.findByType("PhotoViewer" as never).props.meta;
}

describe("the date over a message's photos", () => {
  it("is written in full over a lone photo", () => {
    expect(metaFor(["a"])).toBe(formatDayTime(SENT));
  });

  // "10 of 12 · Wednesday, September 23 · 6:40 PM" lost its day number at 375.
  it("is chat's short one beside a count, so a narrow phone keeps the day", () => {
    expect(metaFor(["a", "b"])).toBe(formatMessageTime(SENT));
  });
});
