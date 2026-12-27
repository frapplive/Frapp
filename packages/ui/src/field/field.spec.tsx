import { color, size } from "@repo/theme/phone";
import type { ReactNode } from "react";
import { Pressable, TextInput } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { OnHouseProvider as PhoneHouse } from "../stands-on/stands-on.phone";
import { OnHouseProvider as WebHouse } from "../stands-on/stands-on.web";
import { fieldLook } from "./field.look";
import * as phone from "./field.phone";
import { fieldStates, searchStates } from "./field.states";
import * as web from "./field.web";

// A search listens for Escape above the page.
vi.stubGlobal("window", {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

const onChange = vi.fn();
type Entry = { value?: string; placeholder?: string; disabled?: boolean };
/** Both of the controls a `Field` holds, by name. */
const ENTRIES = {
  TextField: {
    web: (props: Entry) => <web.TextField {...props} onChange={onChange} />,
    phone: (props: Entry) => <phone.TextField {...props} />,
  },
  TextArea: {
    web: (props: Entry) => <web.TextArea {...props} onChange={onChange} />,
    phone: (props: Entry) => <phone.TextArea {...props} />,
  },
};
const typedIn = (root: ReactTestInstance) =>
  act(() => root.findByType(TextInput).props.onFocus({}));
/** Not what only a screen reader hears. */
const shown = (root: ReactTestInstance) =>
  words(root).filter(
    (said) =>
      !root.findAll(
        ({ type, props, children }) =>
          typeof type === "string" &&
          props.className === "fr:sr-only" &&
          children.includes(String(said)),
      ).length,
  );

describe.each(["on a page", "over the house"])("%s", (where) => {
  const Around = ({
    of: House,
    children,
  }: {
    of: typeof WebHouse;
    children: ReactNode;
  }) => <House value={where === "over the house"}>{children}</House>;

  describe.each(["TextField", "TextArea"] as const)("a %s", (kind) => {
    const part = kind === "TextField" ? "line" : "area";
    const { web: WebEntry, phone: PhoneEntry } = ENTRIES[kind];

    it.each(Object.entries(fieldStates))("%s", (_, state) => {
      const { field, says, ...entry } = state;
      const onWebPage = draw(
        () => (
          <Around of={WebHouse}>
            <web.Field {...field}>
              <WebEntry {...entry} />
            </web.Field>
          </Around>
        ),
        {},
      );
      const onAPhone = draw(
        () => (
          <Around of={PhoneHouse}>
            <phone.Field {...field}>
              <PhoneEntry {...entry} />
            </phone.Field>
          </Around>
        ),
        {},
      );
      const drawn = drawnAlike(fieldLook, onWebPage, onAPhone);
      expect(drawn.onWeb).toEqual(drawn.onPhone);
      expect(partsOnWeb(fieldLook, onWebPage)).toContain(part);
      expect(shown(onWebPage)).toEqual(says);
      expect(words(onAPhone)).toEqual(says);
    });

    it("is edged in the chapter's color while it is typed in", () => {
      const onWebPage = draw(
        () => (
          <Around of={WebHouse}>
            <WebEntry />
          </Around>
        ),
        {},
      );
      const onAPhone = draw(
        () => (
          <Around of={PhoneHouse}>
            <PhoneEntry />
          </Around>
        ),
        {},
      );
      const rest = styleOnPhone(fieldLook, onAPhone, part).borderColor;
      typedIn(onAPhone);
      expect(styleOnPhone(fieldLook, onAPhone, part).borderColor).not.toBe(
        rest,
      );
      const drawn = drawnAlike(fieldLook, onWebPage, onAPhone, "focus");
      expect(drawn.onWeb).toEqual(drawn.onPhone);
    });
  });

  it.each(Object.entries(searchStates))("a search, %s", (_, state) => {
    const onWebPage = draw(
      () => (
        <Around of={WebHouse}>
          <web.SearchField {...state} onChange={onChange} />
        </Around>
      ),
      {},
    );
    const onAPhone = draw(
      () => (
        <Around of={PhoneHouse}>
          <phone.SearchField {...state} onChange={onChange} />
        </Around>
      ),
      {},
    );
    const drawn = drawnAlike(fieldLook, onWebPage, onAPhone);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    const parts = ["search", "query", ...(state.value ? ["clear"] : [])];
    expect(partsOnWeb(fieldLook, onWebPage)).toEqual(parts);
    expect(partsOnPhone(fieldLook, onAPhone)).toEqual(parts);
  });
});

it("says what is wrong over the edge of what is typed in", () => {
  const field = draw(
    () => (
      <phone.Field label="Major" error="Add your major">
        <phone.TextField value="" />
      </phone.Field>
    ),
    {},
  );
  typedIn(field);
  expect(styleOnPhone(fieldLook, field, "line").borderColor).toBe(
    color.badEdge,
  );
  expect(field.findByType(TextInput).props.accessibilityLabel).toBe(
    "Major, Add your major",
  );
});

it("names a search by the field it is in, or by what it searches", () => {
  const inField = draw(
    () => (
      <phone.Field label="Chapter" error="Pick one">
        <phone.SearchField value="" onChange={onChange} />
      </phone.Field>
    ),
    {},
  );
  const alone = draw(phone.SearchField, {
    value: "",
    onChange,
    placeholder: "Search 18 actives",
  });
  const named = (root: ReactTestInstance) =>
    root.findByType(TextInput).props.accessibilityLabel;
  expect(named(inField)).toBe("Chapter, Pick one");
  expect(named(alone)).toBe("Search 18 actives");
});

it.each(["small", "large"] as const)("answers a finger when %s", (step) => {
  const field = draw(phone.TextField, { size: step });
  const { height } = styleOnPhone(fieldLook, field, "line");
  const { top = 0, bottom = 0 } =
    field.findByType(TextInput).props.hitSlop ?? {};
  expect(Number(height) + top + bottom).toBeGreaterThanOrEqual(size.touch);
});

it("is faint in a form that is held, which only the browser knows", () => {
  for (const [Entry, tag] of [
    [web.TextField, "input"],
    [web.TextArea, "textarea"],
  ] as const) {
    const { className } = draw(Entry as typeof web.TextField, {
      onChange,
    }).findByType(tag).props;
    expect(className).toContain("fr:disabled:opacity-disabled");
  }
});

it("clears a search from its end, in a touch's reach", () => {
  const search = draw(phone.SearchField, { value: "Jordan", onChange });
  const clear = search.findByType(Pressable);
  const { width } = styleOnPhone(fieldLook, search, "clear");
  const { left, right, top, bottom } = clear.props.hitSlop;
  expect(Number(width) + left + right).toBeGreaterThanOrEqual(size.touch);
  expect(Number(width) + top + bottom).toBeGreaterThanOrEqual(size.touch);
  clear.props.onPress();
  expect(onChange).toHaveBeenLastCalledWith("");
});

it("draws the line over a list as a field in a dialog", () => {
  const { className } = draw(web.TextField, {
    size: "base",
    onChange,
  }).findByType("input").props;
  const worn = (classes: string) => classes.split(" ").sort();
  expect(worn(web.LIST_SEARCH_CLASS)).toEqual(worn(className));
});
