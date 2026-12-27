import { TextInput } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, partsOnWeb, words } from "../../testing/parts";
import { setKeyPress } from "../hold-content/hold-content.model";
import { OnHouseProvider as PhoneHouse } from "../stands-on/stands-on.phone";
import { OnHouseProvider as WebHouse } from "../stands-on/stands-on.web";
import { codeBoxesLook } from "./code-boxes.look";
import { edgeOf } from "./code-boxes.model";
import { CodeBoxes as PhoneBoxes } from "./code-boxes.phone";
import { codeBoxesStates } from "./code-boxes.states";
import { CodeBoxes as WebBoxes } from "./code-boxes.web";

const code = { length: 6, label: "6-digit code", onChange: vi.fn() };

describe.each([
  ["on a page", false],
  ["over the house", true],
])("%s", (_, house) => {
  describe.each(Object.entries(codeBoxesStates))("%s", (_, state) => {
    const web = () =>
      draw(
        () => (
          <WebHouse value={house}>
            <WebBoxes {...code} {...state} />
          </WebHouse>
        ),
        {},
      );
    const phone = () =>
      draw(
        () => (
          <PhoneHouse value={house}>
            <PhoneBoxes {...code} {...state} />
          </PhoneHouse>
        ),
        {},
      );
    const alike = (one: ReactTestInstance, other: ReactTestInstance) => {
      const drawn = drawnAlike(codeBoxesLook, one, other);
      expect(drawn.onWeb).toEqual(drawn.onPhone);
    };

    it("is one box per digit, in one look on both", () => {
      const [onWeb, onPhone] = [web(), phone()];
      alike(onWeb, onPhone);
      expect(partsOnWeb(codeBoxesLook, onWeb)).toEqual([
        "row",
        ...Array(6).fill(["box", "digit"]).flat(),
      ]);
      expect(words(onWeb)).toEqual([...state.value]);
      expect(words(onPhone)).toEqual([...state.value]);
    });

    it("shows where the next digit goes", () => {
      const [onWeb, onPhone] = [web(), phone()];
      act(() => onWeb.findByType("input").props.onFocus());
      act(() => onPhone.findByType(TextInput).props.onFocus());
      alike(onWeb, onPhone);
    });
  });
});

/** What the edges of four boxes say, two of them filled. */
const edges = (said: Partial<Omit<Parameters<typeof edgeOf>[1], "length">>) =>
  [0, 1, 2, 3].map((at) =>
    edgeOf(at, {
      value: "48",
      length: 4,
      focused: false,
      onHouse: false,
      ...said,
    }),
  );
const none = undefined;

it.each([
  ["nothing", {}, [none, none, none, none]],
  ["where the next one goes", { focused: true }, [none, none, "next", none]],
  [
    "that a full one is changed at its last box",
    { focused: true, value: "4829" },
    [none, none, none, "next"],
  ],
  ["what was wrong", { invalid: true }, Array(4).fill("wrong")],
  [
    "where to try again, among what was wrong",
    { invalid: true, focused: true, value: "" },
    ["next", "wrong", "wrong", "wrong"],
  ],
  [
    "nothing more while it is checked",
    { focused: true, checking: true },
    [none, none, none, none],
  ],
  ["what is in, over the house", { onHouse: true }, ["in", "in", none, none]],
  [
    "where the next one goes, over the house",
    { onHouse: true, focused: true },
    ["in", "in", "nextOnHouse", none],
  ],
  [
    "that all of it is being checked, over the house",
    { onHouse: true, focused: true, checking: true },
    Array(4).fill("in"),
  ],
  [
    "what was wrong, over the house",
    { onHouse: true, invalid: true },
    Array(4).fill("wrongOnHouse"),
  ],
])("its edges say %s", (_, said, say) => {
  expect(edges(said)).toEqual(say);
});

it("draws those edges in gold, white and red", () => {
  const { when } = codeBoxesLook.parts.box;
  expect(when?.edge).toMatchObject({
    in: { borderColor: "houseGold" },
    nextOnHouse: { borderColor: "text" },
    wrongOnHouse: { borderColor: "bad" },
  });
});

it("starts the wait for what the last digit opens", () => {
  const press = vi.fn();
  setKeyPress(press);
  const onComplete = vi.fn();
  const last = { ...code, value: "48291", onComplete };
  draw(WebBoxes, last)
    .findByType("input")
    .props.onChange({ target: { value: "482915" } });
  draw(PhoneBoxes, last).findByType(TextInput).props.onChangeText("482915");
  expect(press).toHaveBeenCalledTimes(2);
  expect(onComplete.mock.calls).toEqual([["482915"], ["482915"]]);
});
