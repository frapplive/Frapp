import { Text } from "react-native";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { refusedLook } from "./refused.look";
import { Refused as PhoneRefused } from "./refused.phone";
import { refusedStates } from "./refused.states";
import { Refused as WebRefused } from "./refused.web";

// The phone's own voice, which there is none of here.
const say = vi.hoisted(() => vi.fn());
vi.mock("../says/says.phone", () => ({ useSays: say }));

it.each(Object.entries(refusedStates))("%s looks alike on both", (_, state) => {
  const web = draw(WebRefused, state);
  const { onWeb, onPhone } = drawnAlike(
    refusedLook,
    web,
    draw(PhoneRefused, state),
  );
  expect(onWeb).toEqual(onPhone);
  expect(said(web)).toBe(state.children ?? "");
});

it("has its line before it says anything, so nothing moves for it (#8311)", () => {
  let tree: ReturnType<typeof create>;
  act(() => void (tree = create(<PhoneRefused>{null}</PhoneRefused>)));
  const line = () => tree.root.findByType(Text).props;
  const before = line();
  expect(before).toMatchObject({ children: "\u00a0", accessible: false });
  act(() => tree.update(<PhoneRefused>Not that one.</PhoneRefused>));
  expect(line()).toMatchObject({
    children: "Not that one.",
    accessible: true,
    style: before.style,
  });
  expect(say).toHaveBeenLastCalledWith("Not that one.");
  act(() => tree.unmount());
  const web = draw(WebRefused, { id: "code-wrong", children: null });
  expect(web.findByType("p").props).toMatchObject({
    role: "alert",
    id: "code-wrong",
  });
  expect(web.findByType("p").props.className).toContain("fr:min-h-lh");
});

it("starts where the words do beside the house", () => {
  const at = (beside: boolean) =>
    draw(WebRefused, { beside, children: null }).findByType("p").props
      .className;
  expect(at(false)).toContain("--at-under");
  expect(at(true)).not.toContain("--at-under");
});
