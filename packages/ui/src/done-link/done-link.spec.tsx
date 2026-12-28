import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { expect, it, vi } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { doneLinkLook } from "./done-link.look";
import { DoneLink as PhoneLink } from "./done-link.phone";
import { doneLinkStates } from "./done-link.states";
import { DoneLink as WebLink } from "./done-link.web";

vi.mock("next/link", () => ({ default: "a" }));

it.each(Object.entries(doneLinkStates))(
  "%s looks alike on both but for a finger's room, and leads where it went",
  (_, state) => {
    const open = vi.fn();
    const web = draw(WebLink, { ...state, href: "/documents" });
    const phone = draw(PhoneLink, { ...state, onPress: open });
    const { onWeb, onPhone } = drawnAlike(doneLinkLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(state.label);
    expect(web.findByType("a").props).toMatchObject({
      href: "/documents",
      ...pressAttributes(state.label),
    });
    const { props } = phone.findByType(Pressable);
    expect(props).toMatchObject({
      accessibilityRole: "link",
      ...pressTag(state.label),
    });
    act(() => props.onPress());
    expect(open).toHaveBeenCalledOnce();
  },
);
