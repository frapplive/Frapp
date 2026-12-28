import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { EMAIL_CODE_WORDS } from "@repo/hooks/email-code-form";
import { draw, drawnAlike, partsOnPhone, words } from "../../testing/parts";
import { Button as PhoneButton } from "../button/button.phone";
import { Button as WebButton } from "../button/button.web";
import { CodeBoxes as PhoneBoxes } from "../code-boxes/code-boxes.phone";
import { CodeBoxes as WebBoxes } from "../code-boxes/code-boxes.web";
import { Dialog } from "../dialog/dialog.web";
import {
  Field as PhoneField,
  TextField as PhoneText,
} from "../field/field.phone";
import { Field as WebField, TextField as WebText } from "../field/field.web";
import { useSays } from "../says/says.phone";
import { Sheet } from "../sheet/sheet.phone";
import { emailCodeLook } from "./email-code.look";
import { emailCodeDrawn } from "./email-code.model";
import { EmailCode as PhoneForm } from "./email-code.phone";
import { emailCodeStates } from "./email-code.states";
import { EmailCode as WebForm } from "./email-code.web";

vi.mock("../dialog/dialog.web", () => ({
  Dialog: ({
    children,
    actions,
  }: {
    children: React.ReactNode;
    actions: React.ReactNode;
  }) => (
    <>
      {children}
      {actions}
    </>
  ),
  DialogCancel: () => null,
}));
vi.mock("../sheet/sheet.phone", () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../field/field.web", () => ({
  Field: ({ children }: { children: React.ReactNode }) => children,
  TextField: () => null,
}));
vi.mock("../field/field.phone", () => ({
  Field: ({ children }: { children: React.ReactNode }) => children,
  TextField: () => null,
}));
vi.mock("../says/says.phone", () => ({ useSays: vi.fn() }));
vi.mock("../button/button.web", () => ({ Button: () => null }));
vi.mock("../button/button.phone", () => ({ Button: () => null }));
vi.mock("../code-boxes/code-boxes.web", () => ({ CodeBoxes: () => null }));
vi.mock("../code-boxes/code-boxes.phone", () => ({ CodeBoxes: () => null }));

const ADDRESS = emailCodeStates["the address"]!;
const CODE = emailCodeStates["the code"]!;
const onClose = vi.fn();
const both = (state: typeof ADDRESS) => {
  const props = { ...state, open: true, onClose };
  return { web: draw(WebForm, props), phone: draw(PhoneForm, props) };
};

describe.each(Object.entries(emailCodeStates))("%s", (_, state) => {
  const { step, says, wait } = emailCodeDrawn(state);

  it("draws the step alike on both", () => {
    const { web, phone } = both(state);
    const { onWeb, onPhone } = drawnAlike(emailCodeLook, web, phone);
    // Web says it under the dialog's title.
    expect(onPhone.filter(([part]) => part !== "says")).toEqual(onWeb);
    expect(partsOnPhone(emailCodeLook, phone)).toContain("says");
    expect(web.findByType(Dialog).props.line).toBe(says);
    const lines = [step === "code" && state.form.error, wait].filter(Boolean);
    expect(words(web)).toEqual(lines);
    expect(words(phone)).toEqual([says, ...lines]);
    const fields = step === "address" ? 1 : 0;
    expect(web.findAllByType(WebField)).toHaveLength(fields);
    expect(phone.findAllByType(PhoneField)).toHaveLength(fields);
    expect(web.findAllByType(WebBoxes)).toHaveLength(1 - fields);
    expect(phone.findAllByType(PhoneBoxes)).toHaveLength(1 - fields);
  });

  it("offers a new code once the last one's wait is over", () => {
    const { web, phone } = both(state);
    const resend = ({ props }: { props: { label?: string } }) =>
      props.label === EMAIL_CODE_WORDS.resend;
    const offered = step === "code" && !wait ? 1 : 0;
    expect(web.findAllByType(WebButton).filter(resend)).toHaveLength(offered);
    expect(phone.findAllByType(PhoneButton).filter(resend)).toHaveLength(
      offered,
    );
  });
});

it("goes on, and back to the address, from either", () => {
  const [press, useAnother] = [vi.fn(), vi.fn()];
  const form = { ...CODE.form, useAnother, main: { ...CODE.form.main, press } };
  const { web, phone } = both({ ...CODE, form });
  const [another, main] = web
    .findAllByType(WebButton)
    .filter(({ props }) => props.label !== EMAIL_CODE_WORDS.resend);
  const sheet = phone.findByType(Sheet).props;
  act(() => main!.props.onClick());
  act(() => sheet.commit.onPress());
  expect(press).toHaveBeenCalledTimes(2);
  act(() => another!.props.onClick());
  act(() => sheet.onStepBack());
  expect(useAnother).toHaveBeenCalledTimes(2);
  expect(both(ADDRESS).phone.findByType(Sheet).props.onStepBack).toBe(
    undefined,
  );
});

it("types into the form, and sends on Return", () => {
  const [setEmail, press] = [vi.fn(), vi.fn()];
  const form = {
    ...ADDRESS.form,
    setEmail,
    main: { ...ADDRESS.form.main, press },
  };
  const { web, phone } = both({ ...ADDRESS, form });
  act(() =>
    web.findByType(WebText).props.onChange({ target: { value: "a@b.co" } }),
  );
  act(() => phone.findByType(PhoneText).props.onChangeText("a@b.co"));
  expect(setEmail.mock.calls).toEqual([["a@b.co"], ["a@b.co"]]);
  const preventDefault = vi.fn();
  act(() => web.findByType("form").props.onSubmit({ preventDefault }));
  act(() => phone.findByType(PhoneText).props.onSubmitEditing());
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(press).toHaveBeenCalledTimes(2);
});

it("closes the way it was opened", () => {
  onClose.mockClear();
  const { web, phone } = both(ADDRESS);
  act(() => web.findByType(Dialog).props.onOpenChange(false));
  act(() => phone.findByType(Sheet).props.onClose());
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("reads a wrong code out, and leaves a wrong address to its field", () => {
  for (const state of ["a wrong code", "an address that isn't one"]) {
    vi.mocked(useSays).mockClear();
    both(emailCodeStates[state]!);
    expect(vi.mocked(useSays).mock.calls).toEqual([
      [state === "a wrong code" ? "That code is wrong." : null],
    ]);
  }
});
