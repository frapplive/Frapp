import { createRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
const askPick = vi.hoisted(() => ({ landed: 0 }));
vi.mock("./ask-photos", () => ({
  useAskPhotoPick: () => ({
    pick: async () => null,
    pending: false,
    landed: askPick.landed,
  }),
}));

import { ASK_ATTACH_COPY, ASK_COPY } from "@repo/validation";
import { color, radius, sendCorner, size, text } from "../theme";
import { FrappUi } from "../ui/provider";
import type { AskAttachments } from "./ask-attach";
import { AskField } from "./ask-field";

/** A field with nothing attached. */
const NO_ATTACHMENTS: AskAttachments = {
  chips: [],
  full: false,
  has: () => false,
  add: () => undefined,
  remove: () => undefined,
  sent: () => undefined,
  photos: {
    chips: [],
    full: false,
    room: 4,
    failure: null,
    retryFailed: () => undefined,
    unmet: null,
    add: () => null,
    retry: () => undefined,
    remove: () => undefined,
    ready: () => [],
    sent: () => undefined,
  },
};

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : style && typeof style === "object"
      ? (style as Record<string, unknown>)
      : {};

// #7560: Ask's one-row box grows with its words as the composer does, so it
// keeps one line's pill but stops its corner there instead of stretching into
// a capsule.
describe("Ask's field on the phone", () => {
  it("rounds its one-row box with the composer's corner", () => {
    act(() => {
      tree = create(
        <FrappUi>
          <AskField
            field={createRef()}
            value=""
            onChange={() => undefined}
            onSend={() => undefined}
            unmet={null}
            tall={false}
            attach={NO_ATTACHMENTS}
            attachKinds={[]}
          />
        </FrappUi>,
      );
    });
    const boxes = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        flat(node.props.style).minHeight === size.composer &&
        flat(node.props.style).flexDirection === "row",
    );
    expect(boxes).toHaveLength(1);
    expect(flat(boxes[0]!.props.style).borderRadius).toBe(radius.composer);
    // Its own corner, not a search field's (squared to the control corner in #7573).
    expect(radius.composer).not.toBe(radius.field);
  });

  // #7599: Send is concentric with the box, one shape in both layouts.
  it.each([false, true])(
    "draws Send with the composer's Send corner (tall: %s)",
    (tall) => {
      act(() => {
        tree = create(
          <FrappUi>
            <AskField
              field={createRef()}
              value=""
              onChange={() => undefined}
              onSend={() => undefined}
              unmet={null}
              tall={tall}
              attach={NO_ATTACHMENTS}
              attachKinds={[]}
            />
          </FrappUi>,
        );
      });
      const [send] = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === ASK_COPY.send,
      );
      const style: unknown = send!.props.style;
      expect(
        flat(typeof style === "function" ? style({ pressed: false }) : style)
          .borderRadius,
      ).toBe(sendCorner(size.control));
    },
  );

  // #7739: one muted line under the box says answers can be wrong, in both
  // layouts, centred and outside the box.
  it.each([false, true])(
    "says under the box that it can make mistakes (tall: %s)",
    (tall) => {
      act(() => {
        tree = create(
          <FrappUi>
            <AskField
              field={createRef()}
              value=""
              onChange={() => undefined}
              onSend={() => undefined}
              unmet={null}
              tall={tall}
              attach={NO_ATTACHMENTS}
              attachKinds={[]}
            />
          </FrappUi>,
        );
      });
      const lines = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.children === ASK_COPY.disclaimer,
      );
      expect(lines).toHaveLength(1);
      const style = flat(lines[0]!.props.style);
      expect(style.color).toBe(color.textMuted);
      expect(style.textAlign).toBe("center");
      expect(style.fontSize).toBe(text("meta").fontSize);
      const box = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          flat(node.props.style).borderColor === color.clear &&
          flat(node.props.style).backgroundColor === color.fillControl &&
          flat(node.props.style).borderWidth === 1,
      );
      expect(box).toHaveLength(1);
      expect(
        box[0]!.findAll((node) => node.props.children === ASK_COPY.disclaimer),
      ).toHaveLength(0);
      // After the box, not before it, in the order the field draws them.
      const drawn = tree!.root.findAll((node) => typeof node.type === "string");
      expect(drawn.indexOf(box[0]!)).toBeGreaterThanOrEqual(0);
      expect(drawn.indexOf(box[0]!)).toBeLessThan(drawn.indexOf(lines[0]!));
    },
  );
});

// Paul, 2026-12-19: "let user send images" (#8327).
describe("Ask's field with photos on the phone", () => {
  const field = (photos: Partial<typeof NO_ATTACHMENTS.photos>) =>
    act(() => {
      tree = create(
        <FrappUi>
          <AskField
            field={createRef()}
            value="What is this flyer?"
            onChange={() => undefined}
            onSend={() => undefined}
            unmet={null}
            tall
            attach={{
              ...NO_ATTACHMENTS,
              photos: { ...NO_ATTACHMENTS.photos, ...photos },
            }}
            attachKinds={[]}
          />
        </FrappUi>,
      );
    });
  const send = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === ASK_COPY.send,
    )[0]!;

  it("draws a photo going up over the words, and Send waits for it", () => {
    field({
      chips: [
        { key: "p1", url: "file:one", status: "uploading", storagePath: null },
      ],
      unmet: ASK_ATTACH_COPY.photoUploading,
    });
    expect(tree!.root.findAllByProps({ testID: "composer-upload-going" })).not
      .toHaveLength(0);
    expect(send().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("brings the keyboard up when a pick's photos land on the field (#8354)", () => {
    const focus = vi.fn();
    askPick.landed = 0;
    const ui = () => (
      <FrappUi>
        <AskField
          field={createRef()}
          value=""
          onChange={() => undefined}
          onSend={() => undefined}
          unmet={null}
          tall
          attach={NO_ATTACHMENTS}
          attachKinds={[]}
        />
      </FrappUi>
    );
    act(() => {
      tree = create(ui(), { createNodeMock: () => ({ focus }) });
    });
    expect(focus).not.toHaveBeenCalled();
    askPick.landed = 1;
    act(() => {
      tree!.update(ui());
    });
    expect(focus).toHaveBeenCalledOnce();
    askPick.landed = 0;
  });

  it("tries a photo that didn't go up again on a tap", () => {
    const retry = vi.fn();
    field({
      chips: [
        { key: "p1", url: "file:one", status: "failed", storagePath: null },
      ],
      unmet: ASK_ATTACH_COPY.photoNotUp,
      retry,
    });
    const tile = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityHint === ASK_ATTACH_COPY.photoFailed,
    )[0]!;
    act(() => tile.props.onClick?.() ?? tile.props.onPress?.());
    expect(retry).toHaveBeenCalledWith("p1");
  });
});
