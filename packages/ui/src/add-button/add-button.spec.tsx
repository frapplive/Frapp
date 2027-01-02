import { createElement, type ReactNode } from "react";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { HoverWords } from "../hover-word/hover-word.web";
import { iconButtonLook } from "../icon-button/icon-button.look";
import { IconButton as WebIconButton } from "../icon-button/icon-button.web";
import { MoreMenu as PhoneMenu } from "../menu/menu.phone";
import { Menu as WebMenu } from "../menu/menu.web";
import type { AddButtonProps } from "./add-button.model";
import { AddButton as PhoneAdd } from "./add-button.phone";
import { addButtonStates } from "./add-button.states";
import { AddButton as WebAdd } from "./add-button.web";

vi.mock("../haptics/haptics.phone", () => ({ pressHaptic: vi.fn() }));
// A menu opens over the page, which there is none of here.
vi.mock("../menu/menu.web", () => ({
  Menu: ({ trigger }: { trigger: ReactNode }) => trigger,
}));

const web = (props: AddButtonProps) =>
  draw(HoverWords, { children: createElement(WebAdd, props) });
const phone = (props: AddButtonProps) => draw(PhoneAdd, props);

describe.each(Object.entries(addButtonStates))("%s", (_, { props, opens }) => {
  it("is one plus, named for what it adds to, the same on both", () => {
    const [onWeb, onPhone] = [web(props), phone(props)];
    expect(onWeb.findByType("button").props["aria-label"]).toBe(props.label);
    expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(
      props.label,
    );
    const drawn = drawnAlike(iconButtonLook, onWeb, onPhone);
    expect(drawn.onPhone).toEqual(drawn.onWeb);
  });

  it("opens a list only when there is something to pick", () => {
    const entries = opens ? [props.adds] : [];
    expect(
      web(props)
        .findAllByType(WebMenu)
        .map((menu) => menu.props.entries),
    ).toEqual(entries);
    expect(
      phone(props)
        .findAllByType(PhoneMenu)
        .map((menu) => menu.props.entries),
    ).toEqual(entries);
  });
});

it("starts the one thing there is on the press, and says it to a pointer", () => {
  const onSelect = vi.fn();
  const props: AddButtonProps = {
    label: "Upload to Finance",
    adds: [{ label: "Upload here", icon: "upload", onSelect }],
  };
  const onWeb = web(props);
  expect(onWeb.findByType(WebIconButton).props.word).toBe("Upload here");
  act(() => onWeb.findByType(WebIconButton).props.onClick());
  const onPhone = phone(props);
  act(() => onPhone.findByType(Pressable).props.onPress({}));
  expect(onSelect).toHaveBeenCalledTimes(2);
});

it("is a finger's size at the top of a page on the phone", () => {
  const { props } = addButtonStates["a few to pick from"]!;
  const menu = draw(PhoneAdd, { ...props, size: "large" }).findByType(
    PhoneMenu,
  );
  expect(menu.props.size).toBe("large");
  expect(phone(props).findByType(PhoneMenu).props.size).toBe("small");
});

it("isn't drawn with nothing to add", () => {
  const props: AddButtonProps = { label: "Add files", adds: [] };
  expect(web(props).findAllByType("button")).toEqual([]);
  expect(phone(props).findAllByType(Pressable)).toEqual([]);
});
