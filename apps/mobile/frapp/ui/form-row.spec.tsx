import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { TypeRow } from "@repo/ui/phone/form-row";

it("starts typing from a press anywhere on a typed row", () => {
  const focus = vi.fn();
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(<TypeRow title="Major" value="" onChange={vi.fn()} />, {
      createNodeMock: ({ type }) =>
        (type as unknown) === "TextInput" ? { focus } : null,
    });
  });
  act(() => tree.root.findByProps({ accessible: false }).props.onPress());
  expect(focus).toHaveBeenCalledOnce();
});
