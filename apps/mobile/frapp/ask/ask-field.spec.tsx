import { createRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { ASK_COPY } from "@repo/validation";
import { color, radius, sendCorner, size, text } from "../theme";
import { FrappUi } from "../ui/provider";
import { AskField } from "./ask-field";

/** A field with nothing attached. */
const NO_ATTACHMENTS = {
  chips: [],
  full: false,
  has: () => false,
  add: () => undefined,
  remove: () => undefined,
  sent: () => undefined,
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
          flat(node.props.style).borderColor === color.fieldEdge,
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
