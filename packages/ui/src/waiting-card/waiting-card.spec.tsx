import { act, type ReactTestInstance } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { Button as PhoneAct } from "../button/button.phone";
import { Button as WebAct } from "../button/button.web";
import { chatCardLook } from "../chat-card/chat-card.look";
import { IconButton as PhoneButton } from "../icon-button/icon-button.phone";
import { IconButton as WebButton } from "../icon-button/icon-button.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { landingLook } from "../landing/landing.look";
import { waitingCardLook } from "./waiting-card.look";
import { WaitingCard as PhoneCard } from "./waiting-card.phone";
import { waitingCardStates } from "./waiting-card.states";
import { WaitingCard as WebCard } from "./waiting-card.web";

vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));

type State = (typeof waitingCardStates)[string];
const both = (props: State["props"]) => {
  const does = { onEdit: vi.fn(), onRemove: vi.fn() };
  const all = { ...props, popKey: "1", ...does };
  return { ...does, web: draw(WebCard, all), phone: draw(PhoneCard, all) };
};
const symbols = (
  root: ReactTestInstance,
  of: typeof WebSymbol | typeof PhoneSymbol,
) => root.findAllByType(of as typeof WebSymbol).map(({ props }) => props.name);

describe.each(Object.entries(waitingCardStates))(
  "%s",
  (_, { props, says, symbols: drawn, striped }) => {
    it("looks alike on both, and says what the posted card will", () => {
      const { web, phone } = both(props);
      const frame = drawnAlike(waitingCardLook, web, phone);
      expect(frame.onWeb).toEqual(frame.onPhone);
      const inside = drawnAlike(chatCardLook, web, phone);
      expect(inside.onWeb).toEqual(inside.onPhone);
      expect(inside.onWeb.some(([part]) => part === "stripe")).toBe(
        Boolean(striped),
      );
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
      expect(symbols(web, WebSymbol)).toEqual(drawn);
      expect(symbols(phone, PhoneSymbol)).toEqual(drawn);
    });

    it("opens and comes off from its corner, and from a press on it", () => {
      const { web, phone, onEdit, onRemove } = both(props);
      const [edit, remove] = web.findAllByType(WebButton);
      const press = web
        .findAllByType("button")
        .find((at) => at.props.tabIndex === -1)!.props;
      const [phoneEdit, phoneRemove] = phone.findAllByType(PhoneButton);
      expect(edit!.props.label).toBe(phoneEdit!.props.label);
      expect(remove!.props.label).toBe(phoneRemove!.props.label);
      expect(press.disabled).toBe(props.sending);
      expect(phoneEdit!.props.disabled).toBe(props.sending);
      expect(phoneRemove!.props.disabled).toBe(props.sending);
      const phonePress = phone.findAllByType(Pressable)[0]!.props;
      expect(phonePress.disabled).toBe(props.sending);
      edit!.props.onClick?.();
      remove!.props.onClick?.();
      expect(onEdit).toHaveBeenCalledTimes(props.sending ? 0 : 1);
      expect(onRemove).toHaveBeenCalledTimes(props.sending ? 0 : 1);
      if (props.sending) return;
      press.onClick();
      phonePress.onPress();
      expect(onEdit).toHaveBeenCalledTimes(3);
    });

    it("wears the ring it lands with", () => {
      const { web, phone } = both(props);
      const ring = drawnAlike(landingLook, web, phone);
      expect(ring.onWeb.map(([part]) => part)).toEqual(["ring"]);
      expect(ring.onWeb).toEqual(ring.onPhone);
    });

    it("offers the fix where there is one", () => {
      const { web, phone } = both(props);
      const offered = props.warn?.action ? 1 : 0;
      expect(web.findAllByType(WebAct)).toHaveLength(offered);
      expect(phone.findAllByType(PhoneAct)).toHaveLength(offered);
    });
  },
);

it("on web, wears the ring while its form is open beside it", () => {
  const { props } = waitingCardStates["a poll the plus made"]!;
  const rest = { ...props, popKey: "1", onEdit: vi.fn(), onRemove: vi.fn() };
  const frame = (editing: boolean) =>
    draw(WebCard, { ...rest, editing }).find(
      ({ type, props: { className } }) =>
        type === "div" && String(className).startsWith("ui-waiting-card-frame"),
    ).props.className as string;
  expect(frame(true)).toContain("ui-waiting-card-frame--now-editing");
  expect(frame(true)).not.toContain("translate");
  expect(frame(false)).not.toContain("editing");
  expect(frame(false)).toContain("fr:hover:-translate-y-0.5");
});

it("on the phone, gives the field the cursor once, as it lands", () => {
  const { props } = waitingCardStates["a poll the plus made"]!;
  const onLand = vi.fn();
  const again = { ...props, card: { ...props.card } };
  const all = { popKey: "1", onEdit: vi.fn(), onRemove: vi.fn(), onLand };
  draw(PhoneCard, { ...again, ...all });
  draw(PhoneCard, { ...again, ...all });
  act(() => undefined);
  expect(onLand).toHaveBeenCalledTimes(1);
});
